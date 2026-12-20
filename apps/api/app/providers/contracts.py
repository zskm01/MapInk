from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, Field


class ProviderError(Exception):
    def __init__(self, provider: str, code: str) -> None:
        self.provider, self.code = provider, code
        super().__init__(f"{provider}:{code}")


class Point(BaseModel):
    lon: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)
    coordinate_system: Literal["GCJ-02", "WGS84", "BD-09"] = "GCJ-02"

    def amap_value(self) -> str:
        if self.coordinate_system != "GCJ-02":
            raise ProviderError("amap", "coordinate_system_mismatch")
        return f"{self.lon:.6f},{self.lat:.6f}"


class Source(BaseModel):
    provider: str
    operation: str
    fetched_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    latency_ms: int


class Route(BaseModel):
    mode: str
    distance_meters: float = Field(ge=0)
    duration_seconds: float = Field(ge=0)
    polyline: list[Point]
