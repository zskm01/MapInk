"""Default local entry point. Drafts stay in the browser."""

from fastapi import FastAPI
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.config import Settings
from app.hardening import install_hardening
from app.map_sdk import router

app = FastAPI(title="MapInk·地图白板", version="0.2.0-beta.1")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])
install_hardening(app)
app.state.settings = Settings()
app.include_router(router)


@app.get("/api/health/live")
@app.get("/api/health/ready")
def health() -> dict[str, str]:
    settings = app.state.settings
    return {
        "service": "mapink-api",
        "status": "ready",
        "map": "configured"
        if settings.amap_web_js_key and settings.amap_web_js_security_code
        else "missing",
        "queries": "configured" if settings.amap_web_service_key else "missing",
    }
