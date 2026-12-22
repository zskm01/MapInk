from fastapi.testclient import TestClient

from app.board_app import app
from app.config import Settings


def test_public_surface_and_unconfigured_startup(monkeypatch):
    empty = Settings(amap_web_js_key="", amap_web_js_security_code="", amap_web_service_key="")
    monkeypatch.setattr(app.state, "settings", empty)
    with TestClient(app) as client:
        assert set(client.get("/openapi.json").json()["paths"]) == {
            "/api/health/ready",
            "/api/health/live",
            "/api/map-config",
            "/api/board/capabilities",
            "/api/board/places",
            "/api/board/route",
            "/_AMapService/{path}",
        }
        status = client.get("/api/health/ready").json()
        assert status["map"] == status["queries"] == "missing"
        assert client.get("/api/map-config").status_code == 503
        assert client.get("/_AMapService/v3/vectormap").status_code == 503
        assert client.post("/api/board/places", json={"query": "公园"}).status_code == 503


def test_public_config_only_contains_browser_key(monkeypatch):
    settings = Settings(
        amap_web_js_key="demo-browser",
        amap_web_js_security_code="demo-security",
        amap_web_service_key="demo-service",
    )
    monkeypatch.setattr(app.state, "settings", settings)
    with TestClient(app) as client:
        response = client.get("/api/map-config")
        assert response.json() == {"key": "demo-browser"}
        assert response.headers["cache-control"] == "no-store"
        assert client.get("/_AMapService/unsupported").status_code == 403
        health = client.get("/api/health/ready")
        assert "demo-" not in health.text
        assert health.json()["queries"] == health.json()["map"] == "configured"
