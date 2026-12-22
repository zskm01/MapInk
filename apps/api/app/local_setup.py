"""Local-edition configuration. Never mounted in development or in the legacy app."""

import ctypes
import json
import os
import re
import secrets
import tempfile
import time
from pathlib import Path
from threading import Lock
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import SecretStr
from pydantic_settings import SettingsConfigDict
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.board import BoardProvider, Search, unavailable
from app.config import Settings
from app.hardening import install_hardening
from app.map_sdk import proxy_with_settings, router
from app.providers.contracts import ProviderError

ORIGIN = "http://127.0.0.1:3100"
GROUPS = {
    "map": ("amap_web_js_key", "amap_web_js_security_code"),
    "queries": ("amap_web_service_key",),
}


class Blob(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("data", ctypes.c_void_p)]


def dpapi(data: bytes, *, decrypt: bool = False) -> bytes:
    """Current-user DPAPI with CRYPTPROTECT_UI_FORBIDDEN and no machine scope."""
    if os.name != "nt":
        raise OSError("Windows required")
    source = ctypes.create_string_buffer(data)
    before = Blob(len(data), ctypes.addressof(source))
    after = Blob()
    crypt = ctypes.windll.crypt32
    call = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    if not call(ctypes.byref(before), None, None, None, None, 1, ctypes.byref(after)):
        raise OSError("DPAPI failed")
    try:
        return ctypes.string_at(after.data, after.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(after.data))


def valid(value: object) -> bool:
    return isinstance(value, str) and bool(re.fullmatch(r"[a-zA-Z0-9_-]{8,128}", value))


class Store:
    def __init__(self, home: Path, external: Settings):
        self.path = home / "map-config.bin"
        self.external = external
        self.lock = Lock()
        self.token = secrets.token_urlsafe()
        self.pending: tuple[str, float, Settings] | None = None
        self.local: dict[str, str] = {}
        self.broken = False
        try:
            if self.path.exists():
                values = json.loads(dpapi(self.path.read_bytes(), decrypt=True))
                fields = {field for group in GROUPS.values() for field in group}
                if not isinstance(values, dict) or any(
                    k not in fields or not valid(v) for k, v in values.items()
                ):
                    raise ValueError()
                self.local = values
        except (OSError, ValueError):
            self.broken = True

    def managed(self, group: str) -> bool:
        return any(getattr(self.external, name) for name in GROUPS[group])

    def settings(self) -> Settings:
        updates = {
            name: SecretStr(self.local[name])
            for group, names in GROUPS.items()
            if not self.managed(group)
            for name in names
            if name in self.local
        }
        return self.external.model_copy(update=updates)

    def status(self) -> dict[str, Any]:
        current = self.settings()
        return {
            "token": self.token,
            "broken": self.broken,
            "managed": [group for group in GROUPS if self.managed(group)],
            **{
                group: all(getattr(current, field) for field in fields)
                for group, fields in GROUPS.items()
            },
        }

    def save(self, group: str, values: dict[str, str]) -> None:
        updated = {k: v for k, v in self.local.items() if k not in GROUPS[group]}
        updated.update(values)
        try:
            payload = dpapi(json.dumps(updated).encode())
            stage = tempfile.NamedTemporaryFile(dir=self.path.parent, delete=False)
            try:
                with stage:
                    stage.write(payload)
                    stage.flush()
                    os.fsync(stage.fileno())
                os.replace(stage.name, self.path)
            finally:
                Path(stage.name).unlink(missing_ok=True)
        except OSError:
            raise HTTPException(503, "无法保存配置，请检查当前用户的目录权限和可用空间。") from None
        self.local = updated
        self.pending = None
        self.token = secrets.token_urlsafe()

    def preview(self, ticket: str) -> Settings:
        if self.pending and time.monotonic() >= self.pending[1]:
            self.pending = None
        if not self.pending or ticket != self.pending[0]:
            raise HTTPException(410, "预览已结束，请重新填写。")
        return self.pending[2]


def check_search(key: SecretStr) -> None:
    try:
        BoardProvider(key).places(Search(query="天安门"))
    except ProviderError as error:
        raise unavailable(error) from None


def create_release(home: Path, external: Settings | None = None) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])
    install_hardening(app)

    class ReleaseSettings(Settings):
        model_config = SettingsConfigDict(env_file=home / ".env", extra="ignore")

    store = Store(home, external or ReleaseSettings())
    app.state.settings = store.settings()
    app.include_router(router)

    @app.get("/api/health/ready")
    def health() -> dict[str, str]:
        state = store.status()
        return {
            "service": "mapink-api",
            "status": "ready",
            **{k: "configured" if state[k] else "missing" for k in GROUPS},
        }

    @app.get("/api/setup")
    def status(request: Request) -> dict[str, Any]:
        if request.headers.get("x-mapink") != "setup":
            raise HTTPException(403)
        with store.lock:
            return store.status()

    @app.get("/preview-api/{ticket}/_AMapService/{path:path}")
    def preview_proxy(ticket: str, path: str, request: Request) -> Response:
        with store.lock:
            settings = store.preview(ticket)
        return proxy_with_settings(path, request, settings)

    @app.get("/preview-api/{ticket}/api/map-config")
    def preview_key(ticket: str) -> dict[str, str]:
        with store.lock:
            return {"key": store.preview(ticket).amap_web_js_key.get_secret_value()}

    @app.post("/api/setup")
    async def update(request: Request) -> dict[str, Any]:
        headers = request.headers
        if (
            headers.get("origin") != ORIGIN
            or headers.get("host") != "127.0.0.1:3100"
            or headers.get("content-type") != "application/json"
            or headers.get("sec-fetch-site", "same-origin") != "same-origin"
        ):
            raise HTTPException(403)
        # FastAPI validation responses include rejected input. Never echo a credential.
        invalid = HTTPException(422, "请核对 Key 类型，检查是否粘贴了额外的字符。")
        if len(await request.body()) > 2048:
            raise invalid
        try:
            body = await request.json()
        except (ValueError, RecursionError):
            raise invalid from None
        if not isinstance(body, dict):
            raise invalid
        action = body.get("action")
        group = body.get("group")
        if not isinstance(group, str) or group not in GROUPS:
            raise invalid
        token = headers.get("x-mapink", "")
        with store.lock:
            if token != store.token:
                raise HTTPException(409, "配置已变化，请刷新设置后重试。")
            if store.managed(group) or store.broken:
                raise HTTPException(409, "配置由外部管理或无法解密，未覆盖原有文件。")
            fields = set(body) - {"action", "group"}
            names = GROUPS[group]
            if action == "remove" and not fields:
                values = {}
            elif action == "preview" and group == "map" and fields == {"key", "code"}:
                if not valid(body["key"]) or not valid(body["code"]):
                    raise invalid
                ticket = secrets.token_urlsafe()
                candidate = store.settings().model_copy(
                    update={names[0]: SecretStr(body["key"]), names[1]: SecretStr(body["code"])}
                )
                store.pending = (ticket, time.monotonic() + 300, candidate)
                return {"ticket": ticket}
            elif action in ("confirm", "cancel") and group == "map" and fields == {"ticket"}:
                preview = store.preview(body["ticket"])
                if action == "cancel":
                    store.pending = None
                    return store.status()
                values = {name: getattr(preview, name).get_secret_value() for name in names}
            elif action == "test-save" and group == "queries" and fields == {"key"}:
                if not valid(body["key"]):
                    raise invalid
                values = {names[0]: body["key"]}
            else:
                raise invalid
        if action == "test-save":
            await run_in_threadpool(check_search, SecretStr(body["key"]))
        with store.lock:
            if store.token != token:
                raise HTTPException(409, "其他窗口已修改配置，请刷新。")
            store.save(group, values)
            app.state.settings = store.settings()
            return store.status()

    return app
