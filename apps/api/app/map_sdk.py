import urllib.error
import urllib.parse
import urllib.request

from fastapi import APIRouter, HTTPException, Request, Response

from app.board import router as board_router
from app.config import Settings

router = APIRouter()
router.include_router(board_router)


@router.get("/api/board/capabilities")
def capabilities(request: Request) -> dict[str, bool]:
    settings = request.app.state.settings
    return {
        "map": bool(settings.amap_web_js_key and settings.amap_web_js_security_code),
        "queries": bool(settings.amap_web_service_key),
    }


@router.get("/api/map-config")
def config(request: Request) -> dict[str, str]:
    key = request.app.state.settings.amap_web_js_key.get_secret_value()
    if not key or not request.app.state.settings.amap_web_js_security_code:
        raise HTTPException(503, "请配置高德 Web 端 Key 和安全密钥")
    return {"key": key}


@router.get("/_AMapService/{path:path}")
def sdk_proxy(path: str, request: Request) -> Response:
    return proxy_with_settings(path, request, request.app.state.settings)


def proxy_with_settings(path: str, request: Request, settings: Settings) -> Response:
    if path not in {"v4/map/styles", "v4/map/styles/", "v3/vectormap", "v3/log/init"}:
        raise HTTPException(403, "不支持的地图服务路径")
    if not settings.amap_web_js_key or not settings.amap_web_js_security_code:
        raise HTTPException(503, "地图配置缺失")
    params = dict(request.query_params)
    params["key"] = settings.amap_web_js_key.get_secret_value()
    params["jscode"] = settings.amap_web_js_security_code.get_secret_value()
    host = "webapi.amap.com" if path.startswith("v4/map/styles") else "restapi.amap.com"
    url = "https://" + host + "/" + path + "?" + urllib.parse.urlencode(params)
    try:
        with urllib.request.urlopen(url, timeout=15) as result:
            body = result.read(8_000_001)
            if len(body) > 8_000_000:
                raise HTTPException(502, "地图响应过大")
            content_type = result.headers.get("Content-Type", "application/octet-stream")
    except (urllib.error.URLError, TimeoutError):
        raise HTTPException(502, "地图服务暂不可用") from None
    return Response(body, headers={"Content-Type": content_type, "Cache-Control": "no-store"})
