import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from pydantic import SecretStr

from app.providers.contracts import Point, ProviderError, Source


def parse_point(value: str) -> Point:
    lon, lat = value.split(",")
    return Point(lon=float(lon), lat=float(lat))


class AmapProvider:
    def __init__(self, key: SecretStr) -> None:
        self.key = key

    def _get(self, path: str, params: dict[str, str]) -> tuple[dict[str, Any], Source]:
        if not self.key.get_secret_value():
            raise ProviderError("amap", "missing_credentials")
        started = time.monotonic()
        url = (
            "https://restapi.amap.com"
            + path
            + "?"
            + urllib.parse.urlencode(
                {**params, "key": self.key.get_secret_value(), "output": "JSON"}
            )
        )
        try:
            with urllib.request.urlopen(url, timeout=20) as response:
                raw = response.read(4_000_001)
                if len(raw) > 4_000_000:
                    raise ProviderError("amap", "response_too_large")
                data = json.loads(raw)
        except urllib.error.HTTPError as error:
            raise ProviderError(
                "amap", "rate_limited" if error.code == 429 else "http_error"
            ) from None
        except (urllib.error.URLError, TimeoutError):
            raise ProviderError("amap", "network_error") from None
        except (ValueError, UnicodeError):
            raise ProviderError("amap", "invalid_response") from None
        if not isinstance(data, dict):
            raise ProviderError("amap", "invalid_response")
        if data.get("status") != "1":
            code = str(data.get("infocode", "unknown"))
            category = {
                "10001": "unauthorized",
                "10003": "quota_exceeded",
                "10004": "rate_limited",
                "10009": "permission_denied",
                "10044": "permission_denied",
            }.get(code, "upstream_error")
            raise ProviderError("amap", category + ":" + code)
        return data, Source(
            provider="amap", operation=path, latency_ms=round((time.monotonic() - started) * 1000)
        )
