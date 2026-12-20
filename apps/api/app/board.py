"""Stateless queries for the personal map board. Drafts stay on the device."""

from math import isfinite
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from app.providers.amap import AmapProvider, parse_point
from app.providers.contracts import Point, ProviderError, Route

router = APIRouter(prefix="/api/board")


class BoardPoint(Point):
    coordinate_system: Literal["GCJ-02"] = "GCJ-02"


class Search(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    query: str = Field(min_length=1, max_length=100)
    center: BoardPoint | None = None
    radius: Literal[1000, 3000] = 1000


class Journey(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    origin: BoardPoint
    destination: BoardPoint
    mode: Literal["walking", "driving", "transit", "bicycling", "electrobike"]
    preference: Literal["fast", "transfers", "walk"] = "fast"
    city: str = Field(default="", max_length=40)
    destination_city: str | None = Field(default=None, max_length=40)
    departure: str = Field(default="", pattern=r"^$|^([01][0-9]|2[0-3]):[0-5][0-9]$")


class Place(BaseModel):
    name: str
    address: str
    point: Point


class Ride(BaseModel):
    name: str
    start: str
    end: str
    first: str | None = None
    last: str | None = None
    stops: int | None = None


class Plan(Route):
    instructions: list[str]
    fetched_at: str
    departure: str = ""
    city: str = ""
    destination_city: str = ""
    rides: list[Ride] = Field(default_factory=list)
    walking_meters: float | None = None
    fare: float | None = None
    congestion_meters: float | None = None
    via: str = ""


class Options(Plan):
    alternatives: list[Plan]


class BoardProvider(AmapProvider):
    def places(self, search: Search) -> list[Place]:
        params = {"keywords": search.query, "offset": "10", "page": "1"}
        if search.center:
            params.update(
                location=search.center.amap_value(), radius=str(search.radius), sortrule="distance"
            )
        path = "/v3/place/around" if search.center else "/v3/place/text"
        data, _ = self._get(path, params)
        try:
            return [
                Place(
                    name=poi["name"],
                    address="".join(
                        s
                        for k in ("cityname", "adname", "address")
                        if isinstance(s := poi.get(k), str)
                    ),
                    point=parse_point(poi["location"]),
                )
                for poi in data["pois"]
                if poi.get("location")
            ]
        except (KeyError, AttributeError, TypeError, ValueError):
            raise ProviderError("amap", "invalid_response") from None

    def _transit_city(self, location: str, label: str) -> str:
        data, _ = self._get("/v3/geocode/regeo", {"location": location, "extensions": "base"})
        geo = data.get("regeocode")
        address = geo.get("addressComponent") if isinstance(geo, dict) else None
        if isinstance(address, dict):
            city = address.get("city")
            if isinstance(city, str) and city.strip():
                return city.strip()
            # Municipalities can return [] for city. Never pass an ordinary province.
            province = address.get("province")
            if isinstance(province, str) and province in ("北京市", "上海市", "天津市", "重庆市"):
                return province
            code = address.get("citycode")
            if isinstance(code, str) and code.isdigit():
                return code
        raise HTTPException(422, f"未能识别{label}所在城市，请调整{label}位置后重试")

    def plan(self, trip: Journey) -> Options:
        params = {"origin": trip.origin.amap_value(), "destination": trip.destination.amap_value()}
        if params["origin"] == params["destination"]:
            raise HTTPException(422, "起点和终点太近，请重新选点")
        endpoint = "/v3/direction/" + trip.mode
        if trip.mode == "transit":
            city = trip.city or self._transit_city(params["origin"], "起点")
            # Older clients provided one city for a local trip. An explicit empty
            # destination means that endpoint has moved and needs a fresh lookup.
            destination = trip.city if trip.destination_city is None else trip.destination_city
            destination = destination or self._transit_city(params["destination"], "终点")
            trip = trip.model_copy(update={"city": city, "destination_city": destination})
            if destination != city:
                params["cityd"] = destination
            strategy = {"fast": "0", "transfers": "2", "walk": "3"}[trip.preference]
            params.update(city=city, extensions="all", strategy=strategy)
            if trip.departure:
                params.update(time=trip.departure, nightflag="1")
            endpoint = "/v3/direction/transit/integrated"
        elif trip.mode in {"bicycling", "electrobike"}:
            endpoint = "/v5/direction/" + trip.mode
            params.update(show_fields="cost,polyline", alternative_route="3")
        elif trip.mode == "driving":
            params.update(extensions="all", strategy="10")
        data, source = self._get(endpoint, params)
        field = "transits" if trip.mode == "transit" else "paths"
        route = data.get("route")
        paths = route.get(field) if isinstance(route, dict) else None
        if not isinstance(paths, list):
            raise ProviderError("amap", "invalid_response")
        plans: list[Plan] = []
        invalid = False
        for path in paths:
            try:
                plan = parse_plan(path, trip, source.fetched_at.isoformat())
            except (KeyError, AttributeError, ValueError, TypeError, IndexError):
                # One bad alternative must not discard every valid local route.
                invalid = True
                continue
            if plan and plan not in plans:
                plans.append(plan)
            if len(plans) == 3:
                break
        if not plans:
            if invalid:
                raise ProviderError("amap", "invalid_response")
            raise HTTPException(404, "没有可显示的路线，请调整时间、端点或出行方式")
        return Options(**dict(plans[0]), alternatives=plans[1:])


def amount(value: Any) -> float | None:
    try:
        n = float(value)
    except (ValueError, TypeError):
        return None
    return n if isfinite(n) and n >= 0 else None


def timetable(value: Any) -> str | None:
    if isinstance(value, str) and len(value) == 4 and value.isdigit():
        if int(value[:2]) < 24 and int(value[2:]) < 60:
            return value[:2] + ":" + value[2:]
    return None


def transit_steps(path: dict[str, Any]) -> tuple[list[dict[str, Any]], list[Ride]]:
    steps: list[dict[str, Any]] = []
    rides: list[Ride] = []
    for segment in path["segments"]:
        # AMap includes a railway object populated with empty arrays even for metro trips.
        rail = segment.get("railway") or {}
        if segment.get("taxi") or any(rail.get(k) for k in ("id", "name", "trip", "distance")):
            return [], []
        walk = segment.get("walking") or {}
        walking = walk.get("steps") or []
        if not walking and amount(walk.get("distance")):
            return [], []
        steps.extend(walking)
        lines = (segment.get("bus") or {}).get("buslines")
        if lines:
            bus = lines[0]
            start, end = bus["departure_stop"]["name"], bus["arrival_stop"]["name"]
            count = amount(bus.get("via_num"))
            rides.append(
                Ride(
                    name=bus["name"],
                    start=start,
                    end=end,
                    first=timetable(bus.get("station_start_time")),
                    last=timetable(bus.get("station_end_time")),
                    stops=int(count) if count is not None else None,
                )
            )
            steps.append(
                {
                    "instruction": f"{bus['name']} · {start} → {end}",
                    "polyline": bus["polyline"],
                    "distance": bus.get("distance", ""),
                }
            )
    return (steps, rides) if rides else ([], [])


def congestion(steps: list[dict[str, Any]]) -> float | None:
    total = 0.0
    known = False
    for step in steps:
        for tmc in step.get("tmcs") or []:
            status = tmc.get("status")
            length = amount(tmc.get("distance"))
            if length is None or status not in ("畅通", "缓行", "拥堵", "严重拥堵"):
                continue
            known = True
            if status in ("拥堵", "严重拥堵"):
                total += length
    return total if known else None


def parse_plan(path: dict[str, Any], trip: Journey, fetched_at: str) -> Plan | None:
    transit = trip.mode == "transit"
    steps, rides = transit_steps(path) if transit else (path["steps"], [])
    if not steps:
        return None
    line: list[Point] = []
    roads: list[str] = []
    instructions: list[str] = []
    for step in steps:
        coordinates = step["polyline"].strip(";")
        if not coordinates:
            return None
        for pair in coordinates.split(";"):
            p = parse_point(pair)
            line.append(p)
        road = step.get("road_name") or step.get("road")
        if isinstance(road, str) and road not in roads:
            roads.append(road)
        if isinstance(step.get("instruction"), str) and step["instruction"]:
            instructions.append(step["instruction"])
    if len(line) < 2 or all(p == line[0] for p in line):
        return None
    duration = amount(path.get("duration"))
    if duration is None and isinstance(path.get("cost"), dict):
        duration = amount(path["cost"].get("duration"))
    if duration is None:
        raise ValueError("missing duration")
    length = amount(path.get("distance"))
    if length is None:
        length = sum(float(s["distance"]) for s in steps)
    return Plan(
        mode=trip.mode,
        distance_meters=length,
        duration_seconds=duration,
        polyline=line,
        instructions=instructions,
        fetched_at=fetched_at,
        departure=trip.departure if transit else "",
        city=trip.city if transit else "",
        destination_city=(trip.destination_city or "") if transit else "",
        rides=rides,
        walking_meters=amount(path.get("walking_distance")) if transit else None,
        fare=amount(path.get("cost")) if transit else None,
        congestion_meters=congestion(steps) if trip.mode == "driving" else None,
        via="、".join(roads[:3]),
    )


def unavailable(error: ProviderError) -> HTTPException:
    message = {
        "missing_credentials": "未配置高德 Web 服务密钥",
        "quota_exceeded": "高德查询额度已用完",
        "unauthorized": "高德服务授权失败",
        "permission_denied": "当前高德密钥未开通该服务",
        "rate_limited": "查询过于频繁，请稍后重试",
    }.get(error.code.split(":")[0], "高德查询暂不可用，请稍后重试")
    return HTTPException(503, message)


@router.post("/places")
def places(search: Search, request: Request) -> list[Place]:
    try:
        return BoardProvider(request.app.state.settings.amap_web_service_key).places(search)
    except ProviderError as error:
        raise unavailable(error) from None


@router.post("/route")
def plan(trip: Journey, request: Request) -> Options:
    try:
        return BoardProvider(request.app.state.settings.amap_web_service_key).plan(trip)
    except ProviderError as error:
        raise unavailable(error) from None
