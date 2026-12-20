import asyncio
import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse


@dataclass(frozen=True)
class Limit:
    requests: int
    window_seconds: int


class SlidingWindowLimiter:
    """Single-process limiter for this localhost-only application."""

    def __init__(self) -> None:
        self.events: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self.lock = asyncio.Lock()

    async def allow(self, client: str, bucket: str, limit: Limit) -> tuple[bool, int]:
        now = time.monotonic()
        async with self.lock:
            events = self.events[(client, bucket)]
            cutoff = now - limit.window_seconds
            while events and events[0] <= cutoff:
                events.popleft()
            if len(events) >= limit.requests:
                retry = max(1, int(limit.window_seconds - (now - events[0])) + 1)
                return False, retry
            events.append(now)
            return True, 0


def bucket_for(request: Request) -> tuple[str, Limit] | None:
    if request.method not in {"POST", "PUT", "DELETE"}:
        return None
    return "mutation", Limit(60, 60)


def install_hardening(app: FastAPI) -> None:
    limiter = SlidingWindowLimiter()

    @app.middleware("http")
    async def hardening(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        request_id = getattr(request.state, "request_id", "")
        length = request.headers.get("content-length")
        if length:
            try:
                if int(length) > 1_000_000:
                    return JSONResponse(
                        {"detail": "请求内容过大", "code": "request_too_large"},
                        status_code=413,
                    )
            except ValueError:
                return JSONResponse(
                    {"detail": "Content-Length 无效", "code": "invalid_content_length"},
                    status_code=400,
                )
        bucket = bucket_for(request)
        if bucket:
            client = request.client.host if request.client else "local"
            allowed, retry = await limiter.allow(client, bucket[0], bucket[1])
            if not allowed:
                return JSONResponse(
                    {"detail": "请求过于频繁，请稍后重试", "code": "rate_limited"},
                    status_code=429,
                    headers={"Retry-After": str(retry)},
                )
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault(
            "Permissions-Policy", "geolocation=(), camera=(), microphone=()"
        )
        response.headers.setdefault("Cache-Control", "no-store")
        if request_id:
            response.headers.setdefault("X-Request-ID", request_id)
        return response
