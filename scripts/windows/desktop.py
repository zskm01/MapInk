"""Entry point exclusively for the local Windows edition."""

import asyncio
import os
import sys
from pathlib import Path

import uvicorn
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles

from app.local_setup import create_release

ROOT = Path(__file__).resolve().parent
ADDRESS = "http://127.0.0.1:3100/"
app = create_release(Path(os.environ.get("MAPINK_DATA_HOME", ROOT.parent)))


@app.get("/api/edition", response_class=PlainTextResponse)
def edition() -> str:
    return sys.argv[1]


app.mount("/", StaticFiles(directory=ROOT / "web", html=True))


def open_page() -> None:
    try:
        os.startfile(ADDRESS)
    except OSError:
        print("请在浏览器打开", ADDRESS)


class Desktop(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets)
        if self.started:
            self.controls = asyncio.create_task(self.menu())

    async def menu(self):
        print("MapInk 已启动", ADDRESS)
        open_page()
        try:
            await self.read_commands()
        except (EOFError, OSError):
            self.should_exit = True

    async def read_commands(self):
        while not self.should_exit:
            choice = await asyncio.to_thread(input, "回车重新打开网页，输入 Q 后回车停止 MapInk > ")
            if choice.strip().lower() == "q":
                confirm = await asyncio.to_thread(input, "请确认草稿已保存。输入 Y 确认退出 > ")
                if confirm.strip().lower() == "y":
                    self.should_exit = True
            else:
                open_page()


if __name__ == "__main__":
    Desktop(
        uvicorn.Config(
            app,
            host="127.0.0.1",
            port=3100,
            access_log=False,
            proxy_headers=False,
            log_level="warning",
        )
    ).run()
