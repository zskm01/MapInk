from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from pydantic import SecretStr, ValidationError

from app.board import BoardPoint, BoardProvider, Journey, Search
from app.providers.contracts import ProviderError, Source

START = BoardPoint(lon=120.3, lat=31.5)
END = BoardPoint(lon=120.4, lat=31.6)
SOURCE = Source(provider="amap", operation="fixture", latency_ms=1)


def fixture(data, monkeypatch):
    provider = BoardProvider(SecretStr(""))
    fetch = Mock(return_value=(data, SOURCE))
    monkeypatch.setattr(provider, "_get", fetch)
    return provider, fetch


def test_places_and_nearby_do_not_need_a_target(monkeypatch):
    provider, fetch = fixture(
        {"pois": [{"name": "超市", "location": "120.3,31.5", "address": []}]}, monkeypatch
    )
    place = provider.places(Search(query="超市"))[0]
    assert place.point.lon == START.lon and place.address == ""
    assert fetch.call_args.args[0] == "/v3/place/text"
    provider.places(Search(query="超市", center=START, radius=3000))
    path, params = fetch.call_args.args
    assert path == "/v3/place/around"
    assert params["location"] == START.amap_value() and params["radius"] == "3000"
    with pytest.raises(ValidationError):
        Search(query="超市", radius=20000)
    with pytest.raises(ValidationError):
        BoardPoint(lon=1, lat=1, coordinate_system="BD-09")


@pytest.mark.parametrize("mode", ["walking", "driving"])
def test_route_preserves_source_geometry_and_time(monkeypatch, mode):
    path = {
        "distance": "900",
        "duration": "120",
        "steps": [{"polyline": "120.3,31.5;120.4,31.6", "instruction": "向东"}],
    }
    provider, fetch = fixture({"route": {"paths": [path]}}, monkeypatch)
    result = provider.plan(Journey(origin=START, destination=END, mode=mode))
    assert result.fetched_at == SOURCE.fetched_at.isoformat()
    assert result.duration_seconds == 120 and result.distance_meters == 900
    assert result.instructions == ["向东"] and len(result.polyline) == 2
    assert fetch.call_args.args[0] == "/v3/direction/" + mode


def test_transit_keeps_walk_and_station_names(monkeypatch):
    line = {
        "departure_stop": {"name": "甲站"},
        "arrival_stop": {"name": "乙站"},
        "name": "示例线",
        "polyline": "120.32,31.52;120.4,31.6",
        "distance": "800",
    }
    walk = {"steps": [{"distance": "200", "polyline": "120.3,31.5;120.32,31.52"}]}
    segments = [{"walking": walk, "bus": {"buslines": [line]}}]
    path = {"duration": "600", "segments": segments}
    provider, fetch = fixture({"route": {"transits": [path]}}, monkeypatch)
    trip = Journey(origin=START, destination=END, mode="transit")
    geo = {"regeocode": {"addressComponent": {"city": "无锡市"}}}
    fetch.side_effect = [(geo, SOURCE), (geo, SOURCE), fetch.return_value]
    result = provider.plan(trip.model_copy(update={"departure": "21:30"}))
    assert result.city == result.destination_city == "无锡市"
    assert [c.args[1]["location"] for c in fetch.call_args_list[:2]] == [
        START.amap_value(),
        END.amap_value(),
    ]
    assert fetch.call_args.args[0] == "/v3/direction/transit/integrated"
    assert "cityd" not in fetch.call_args.args[1]
    assert result.departure == "21:30" and fetch.call_args.args[1]["time"] == "21:30"
    with pytest.raises(ValidationError):
        Journey(origin=START, destination=END, mode="transit", city="无锡", departure="25:00")
    assert result.distance_meters == 1000 and len(result.polyline) == 4
    assert result.instructions == ["示例线 · 甲站 → 乙站"]
    assert fetch.call_args.args[1]["city"] == "无锡市"


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ({"city": [], "province": "上海市"}, "上海市"),
        ({"city": [], "province": "江苏省", "citycode": "0512"}, "0512"),
    ],
)
def test_transit_refreshes_only_moved_destination(monkeypatch, address, expected):
    provider, fetch = fixture({"route": {"transits": []}}, monkeypatch)
    geo = {"regeocode": {"addressComponent": address}}
    fetch.side_effect = [(geo, SOURCE), fetch.return_value]
    trip = Journey(
        origin=START, destination=END, mode="transit", city="无锡市", destination_city=""
    )
    with pytest.raises(HTTPException) as error:
        provider.plan(trip)
    assert error.value.status_code == 404
    first, second = fetch.call_args_list
    assert first.args[0] == "/v3/geocode/regeo"
    assert first.args[1]["location"] == END.amap_value()
    assert second.args[1]["city"] == "无锡市" and second.args[1]["cityd"] == expected


def test_transit_reuses_swapped_cities_without_extra_lookups(monkeypatch):
    provider, fetch = fixture({"route": {"transits": []}}, monkeypatch)
    for start, end, city, destination in (
        (START, END, "无锡市", "苏州市"),
        (END, START, "苏州市", "无锡市"),
    ):
        trip = Journey(
            origin=start, destination=end, mode="transit", city=city, destination_city=destination
        )
        with pytest.raises(HTTPException) as error:
            provider.plan(trip)
        assert error.value.status_code == 404
        params = fetch.call_args.args[1]
        assert params["city"] == city and params["cityd"] == destination
        assert params["origin"] == start.amap_value() and params["destination"] == end.amap_value()
    assert fetch.call_count == 2


def test_transit_stops_when_city_unknown(monkeypatch):
    provider, fetch = fixture({"regeocode": {"addressComponent": {"city": []}}}, monkeypatch)
    with pytest.raises(HTTPException) as error:
        provider.plan(Journey(origin=START, destination=END, mode="transit"))
    assert error.value.status_code == 422 and "起点" in error.value.detail
    assert fetch.call_count == 1 and fetch.call_args.args[0] == "/v3/geocode/regeo"


def test_no_fabricated_geometry(monkeypatch):
    trip = Journey(origin=START, destination=END, mode="walking")
    provider, fetch = fixture({"route": {"paths": []}}, monkeypatch)
    with pytest.raises(HTTPException) as error:
        provider.plan(trip)
    assert error.value.status_code == 404
    fetch.return_value = ({"route": {"paths": [{"steps": [{}]}]}}, SOURCE)
    with pytest.raises(ProviderError, match="invalid_response"):
        provider.plan(trip)


@pytest.mark.parametrize("mode", ["bicycling", "electrobike"])
def test_ride_modes_use_v5_and_keep_alternatives(monkeypatch, mode):
    steps = [{"polyline": "120.3,31.5;120.4,31.6", "road_name": "示例路"}]
    first = {"distance": "900", "duration": "300", "steps": steps}
    second = {"distance": "800", "cost": {"duration": "320"}, "steps": steps}
    data = {"route": {"paths": [{"steps": [{}]}, first, second, first]}}
    provider, fetch = fixture(data, monkeypatch)
    result = provider.plan(Journey(origin=START, destination=END, mode=mode))
    assert result.mode == mode and result.via == "示例路"
    assert result.duration_seconds == 300
    assert [p.duration_seconds for p in result.alternatives] == [320]
    path, params = fetch.call_args.args
    assert path == "/v5/direction/" + mode
    assert params["alternative_route"] == "3" and params["show_fields"] == "cost,polyline"


def test_transit_ignores_empty_railway_but_not_real_trains(monkeypatch):
    bus = {
        "name": "示例线",
        "departure_stop": {"name": "甲"},
        "arrival_stop": {"name": "乙"},
        "station_start_time": "0620",
        "station_end_time": "2330",
        "via_num": "3",
        "polyline": "120.3,31.5;120.4,31.6",
    }
    step = {"bus": {"buslines": [bus]}, "railway": {"name": [], "id": []}}
    trip = {
        "duration": "1550",
        "cost": "3",
        "distance": "5600",
        "walking_distance": "680",
        "segments": [step],
    }
    train = {**trip, "segments": [{**step, "railway": {"name": "火车"}}]}
    provider, fetch = fixture({"route": {"transits": [train, trip]}}, monkeypatch)
    result = provider.plan(
        Journey(origin=START, destination=END, mode="transit", city="无锡", preference="walk")
    )
    assert fetch.call_args.args[1]["strategy"] == "3"
    assert result.walking_meters == 680 and result.fare == 3 and not result.alternatives
    assert result.rides[0].first == "06:20" and result.rides[0].last == "23:30"


def test_driving_distinguishes_unknown_from_known_congestion(monkeypatch):
    step = {"polyline": "120.3,31.5;120.4,31.6"}
    path = {"duration": "300", "distance": "1200"}
    paths = [
        {**path, "steps": [{**step, "tmcs": [{"status": s, "distance": "900"}]}]}
        for s in ("未知", "畅通", "拥堵")
    ]
    provider, fetch = fixture({"route": {"paths": paths}}, monkeypatch)
    plan = provider.plan(Journey(origin=START, destination=END, mode="driving"))
    assert fetch.call_args.args[1]["strategy"] == "10"
    assert plan.congestion_meters is None
    assert [p.congestion_meters for p in plan.alternatives] == [0, 900]
