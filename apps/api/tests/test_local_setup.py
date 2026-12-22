import os
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app import local_setup as local
from app.config import Settings
from app.providers.contracts import ProviderError

PUBLIC = "fixtureKey000"
PRIVATE = "fixtureCode001"
SEARCH = "fixtureQuery002"
PREVIEW = {"action": "preview", "group": "map", "key": PUBLIC, "code": PRIVATE}
TEST = {"action": "test-save", "group": "queries", "key": SEARCH}
READ = {"x-mapink": "setup"}


def make(tmp_path, **values):
    config = Settings.model_construct(**values)
    return TestClient(local.create_release(tmp_path, config), base_url=local.ORIGIN)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(local, "dpapi", lambda data, **kwargs: data[::-1])
    monkeypatch.setattr(local.BoardProvider, "places", Mock(return_value=[]))
    return make(tmp_path)


def status(c):
    return c.get("/api/setup", headers=READ).json()


def post(c, body, **headers):
    h = {"origin": local.ORIGIN, "x-mapink": status(c)["token"], **headers}
    result = c.post("/api/setup", headers=h, json=body)
    for s in (PUBLIC, PRIVATE, SEARCH):
        assert s not in result.text
    return result


def test_setup_preview_save_and_restart(client, tmp_path):
    assert client.get("/api/board/capabilities").json() == {"map": False, "queries": False}
    assert not status(client)["map"]
    ticket = post(client, PREVIEW).json()["ticket"]
    url = "/preview-api/" + ticket + "/api/map-config"
    assert client.get(url).json() == {"key": PUBLIC}
    assert client.get("/api/map-config").status_code == 503
    assert post(client, {"group": "map", "action": "confirm", "ticket": ticket}).json()["map"]
    assert client.get(url).status_code == 410
    assert not status(client)["queries"]
    assert client.get("/api/board/capabilities").json() == {"map": True, "queries": False}
    assert post(client, TEST).json()["queries"]
    assert client.get("/api/board/capabilities").json() == {"map": True, "queries": True}
    other = make(tmp_path)
    assert other.get("/api/map-config").json() == {"key": PUBLIC}
    assert status(other)["queries"]
    assert not post(other, {"action": "remove", "group": "queries"}).json()["queries"]
    assert status(other)["map"]


def test_expiry_cancel_and_stale_token(client, monkeypatch):
    first = status(client)["token"]
    action = {"action": "cancel", "group": "map", "ticket": post(client, PREVIEW).json()["ticket"]}
    assert post(client, action).status_code == 200
    assert post(client, action).status_code == 410
    action["ticket"] = post(client, PREVIEW).json()["ticket"]
    monkeypatch.setattr(local, "time", Mock(monotonic=lambda: float("inf")))
    assert post(client, action).status_code == 410
    post(client, TEST)
    assert post(client, TEST, **{"x-mapink": first}).status_code == 409


def test_reject_unsafe_and_malformed(client):
    assert client.get("/api/setup").status_code == 403
    assert post(client, TEST, origin="https://example.org").status_code == 403
    assert post(client, TEST, **{"x-mapink": "wrong"}).status_code == 409
    assert post(client, {**TEST, "extra": PRIVATE}).status_code == 422
    assert post(client, {**PREVIEW, "key": " "}).status_code == 422
    assert post(client, {"group": []}).status_code == 422
    assert not status(client)["queries"]


def test_failure_preserves_existing_config(client, tmp_path, monkeypatch):
    post(client, TEST)
    path = tmp_path / "map-config.bin"
    saved = path.read_bytes()
    local.BoardProvider.places.side_effect = ProviderError("amap", "unauthorized")
    assert post(client, {**TEST, "key": "wrongSecret"}).status_code == 503
    monkeypatch.setattr(local.os, "replace", Mock(side_effect=OSError))
    assert post(client, {"group": "queries", "action": "remove"}).status_code == 503
    assert path.read_bytes() == saved and status(client)["queries"]


def test_external_group_and_unreadable_config(client, tmp_path):
    other = make(tmp_path, amap_web_js_key=SecretStr(PUBLIC))
    assert status(other)["managed"] == ["map"]
    assert not status(other)["map"]
    assert post(other, PREVIEW).status_code == 409
    (tmp_path / "map-config.bin").write_bytes(b"broken")
    bad = make(tmp_path)
    assert status(bad)["broken"]
    assert post(bad, TEST).status_code == 409


@pytest.mark.skipif(os.name != "nt", reason="Windows DPAPI")
def test_windows_round_trip(tmp_path, monkeypatch):
    monkeypatch.setattr(local.BoardProvider, "places", Mock(return_value=[]))
    assert post(make(tmp_path), TEST).json()["queries"]
    assert SEARCH.encode() not in (tmp_path / "map-config.bin").read_bytes()
    assert status(make(tmp_path))["queries"]
