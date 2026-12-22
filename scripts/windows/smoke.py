"""Offline release checks executed with the bundled interpreter. Never bind a socket."""

import asyncio
import importlib
import json
import os
import re
from pathlib import Path

import desktop
from app.local_setup import dpapi
from desktop import app, uvicorn


async def get(path: str):
    messages = []

    async def receive():
        await asyncio.Event().wait()

    async def send(message):
        messages.append(message)

    await app(
        {
            "type": "http",
            "asgi": {"version": "3.0"},
            "method": "GET",
            "path": path,
            "scheme": "http",
            "http_version": "1.1",
            "query_string": b"",
            "client": ("127.0.0.1", 21000),
            "server": ("127.0.0.1", 3100),
            "headers": [(b"host", b"127.0.0.1:3100"), (b"x-mapink", b"setup")],
        },
        receive,
        send,
    )
    return (
        messages[0]["status"],
        dict(messages[0]["headers"]),
        b"".join(m["body"] for m in messages[1:]),
    )


async def main():
    uvicorn.Config(app, access_log=False).load()
    assert dpapi(dpapi(b"test"), decrypt=True) == b"test"
    for name in ("/", "/setup/", "/preview/", "/status/"):
        code, headers, body = await get(name)
        assert code == 200 and b"MapInk" in body, name
        refs = re.findall(rb'(?:src|href)="(/_next/[^"]+\.(?:js|css))"', body)
        assert refs
        for ref in refs:
            code, headers, asset = await get(ref.decode())
            assert code == 200 and asset
            assert (b"javascript" if ref.endswith(b".js") else b"text/css") in headers[
                b"content-type"
            ]
    assert (await get("/api/map-config"))[0] == 503
    assert json.loads((await get("/api/setup"))[2])["map"] is False
    assert (await get("/legacy/"))[0] == 404
    for file in Path(".").rglob("*"):
        assert file.name not in (".env", "map-config.bin", ".env.local")
    home = Path(os.environ["MAPINK_DATA_HOME"])
    assert home == Path.cwd().parent / "isolated-user"
    home.mkdir()
    fixture = {"amap_web_js_key": "fixtureOnly", "amap_web_js_security_code": "fixture123"}
    (home / "map-config.bin").write_bytes(dpapi(json.dumps(fixture).encode()))
    loaded = importlib.reload(desktop).app.state.settings
    assert loaded.amap_web_js_key.get_secret_value() == fixture["amap_web_js_key"]
    print("Offline package checks passed")


asyncio.run(main())
