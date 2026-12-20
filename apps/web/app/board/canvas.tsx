import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MinusIcon, PlusIcon, TrafficSignalIcon, MapTrifoldIcon, ArrowClockwiseIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { loadMap, type LngLat, type MapObject, type Marker } from "../components/amap";
import { anchor, distance, meters, type Brush, type Mark, type Point, type Tool, type View } from "./model";
import { shifted } from "./edit";
import { makeGraphic, pair, type Graphic } from "./overlays";
import { Glass, useGlass } from "./motion";
import { prefersReducedMotion } from "./_glisse/spring";
import Surface, { project } from "./surface";

const point = (p: LngLat) => ({ lon: p.getLng(), lat: p.getLat() });
type Floating = { at: Point; content: ReactNode; inline?: boolean };

function Popover({ map, at, content, inline }: Floating & { map: MapObject }) {
  const ref = useRef<HTMLDivElement>(null);
  useGlass(ref);
  useLayoutEffect(() => {
    const box = ref.current!;
    function place() {
      const { x,y } = project(map,at);
      const w = box.offsetWidth, h = box.offsetHeight;
      const width = window.innerWidth, height = window.innerHeight;
      const top = width < 720 ? 65 : 82;
      const below = y + 30;
      const above = y - h - (inline ? 8 : 70);
      const target = above < top ? below : above;
      box.dataset.side = above < top ? "below" : "above";
      box.style.left = Math.max(8, Math.min(width-w-8,x-w/2)) + "px";
      box.style.top = Math.max(top, Math.min(height-h-116,target)) + "px";
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    map.on("mapmove",place);
    map.on("zoomchange",place);
    window.addEventListener("resize",place);
    return () => {
      observer.disconnect();
      map.off("mapmove",place);
      map.off("zoomchange",place);
      window.removeEventListener("resize",place);
    };
  }, [at, map, inline]);
  return <div ref={ref} className={"lg-glass float floating" + (inline ? " writing" : "")}>{content}</div>;
}

type Props = {
  view: View; marks: Mark[]; selected: string[]; tool: Tool; start?: Point; end?: Point;
  previewId?: string; focus?: { id: string }; floating?: Floating; brush: Brush;
  hidden: boolean; pan: boolean; previous?: Point;
  onView: (view: View) => void; onPick: (p: Point, m?: Mark) => void;
  onDraw: (points: Point[]) => void; onMove: (marks: Mark[], ids: string[]) => void;
  onDouble: (p: Point) => void; onBox: (ids: string[], extend: boolean) => void;
  onErase: (ids: Set<string>) => void;
};

export default function Canvas({ view, marks, selected, tool, start, end, previewId, focus,
  onView, onPick, onDraw, onMove, onDouble, onBox, onErase, hidden, floating, brush, pan, previous }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const initial = useRef(view);
  const [map, ready] = useState<MapObject>();
  const [error, fail] = useState("");
  const [traffic, setTraffic] = useState(false);
  const [trafficError, setTrafficError] = useState(false);
  const layer = useRef<object | null>(null);
  function toggleTraffic() {
    if (!map) return;
    try {
      if (layer.current) {
        map.remove(layer.current);
        layer.current = null;
      } else {
        const Traffic = window.AMap?.TileLayer?.Traffic;
        if (!Traffic) throw new Error("unavailable");
        const item = new Traffic({autoRefresh:true});
        map.add(item);
        layer.current = item;
      }
      setTraffic(!!layer.current);
      setTrafficError(false);
    } catch {
      setTrafficError(true);
    }
  }
  const hydrated = useRef(false);
  const overlays = useRef(new Map<string, Graphic>());
  const pick = useEffectEvent(onPick);
  const double = useEffectEvent(onDouble);
  const save = useEffectEvent(onView);
  const drag = useEffectEvent((mark: Mark, p: Point, index: number | undefined, source: Marker, done: boolean) => {
    const group = selected.includes(mark.id) ? selected : [mark.id];
    if (host.current) host.current.classList.toggle("dragging",!done);
    const next = marks.map(item => {
      if (!group.includes(item.id) || item.kind === "route") return item;
      let changed: Mark;
      if (index === undefined) {
        changed = shifted(item,anchor(mark),p);
      } else {
        if (item.id !== mark.id) return item;
        if (distance(item.points[1-index],p) < 1) {
          if (done) overlays.current.get(item.id)?.render(item);
          return item;
        }
        changed = { ...item, points: item.points.map((v,i) => i === index ? p : v) };
      }
      overlays.current.get(item.id)?.render(changed,source);
      return changed;
    });
    if (done && next.some((item,i) => item !== marks[i])) onMove(next,group);
  });

  useEffect(() => {
    let disposed = false;
    let instance: MapObject | undefined;
    const cache = overlays.current;
    loadMap().then(sdk => {
      if (disposed || !host.current) return;
      const { center, zoom } = initial.current;
      const m = new sdk.Map(host.current, {
        center: pair(center), zoom, viewMode: "2D", doubleClickZoom: false, keyboardEnable: false,
      });
      instance = m;
      m.on("click", e => pick(point(e.lnglat)));
      m.on("dblclick", e => double(point(e.lnglat)));
      const changed = () => {
        if (!disposed) save({ center: point(m.getCenter()), zoom: m.getZoom() });
      };
      m.on("moveend", changed);
      m.on("zoomend", changed);
      ready(m);
    }).catch(e => { if (!disposed) fail(e.message); });
    return () => {
      disposed = true;
      cache.forEach(g => g.dispose());
      cache.clear();
      if (layer.current) instance?.remove(layer.current);
      layer.current = null;
      instance?.destroy();
    };
  }, []);

  useEffect(() => {
    const sdk = window.AMap;
    if (!map || !sdk) return;
    const groups = overlays.current;
    const keep = new Set<string>();
    const locked = marks.some(m => m.kind === "route" && selected.includes(m.id));
    for (const mark of marks) {
      keep.add(mark.id);
      const active = selected.includes(mark.id);
      const editable = mark.kind !== "route" && !hidden && !pan && tool === "move" && mark.id !== previewId && !(locked && active);
      const handles = editable && active && selected.length === 1;
      const old = groups.get(mark.id);
      if (old?.mark === mark && old.active === active && old.editable === editable && old.handles === handles) continue;
      old?.dispose();
      const graphic = makeGraphic(sdk,mark,active,editable,handles,{pick,drag},
        hydrated.current && (!old || (mark.kind === "route" && mark.points !== old.mark.points)));
      graphic.parts.forEach(o => o.setMap(map));
      groups.set(mark.id,graphic);
    }
    hydrated.current = true;
    groups.forEach((group,id) => {
      if (keep.has(id)) return;
      group.dispose();
      groups.delete(id);
    });
  }, [map, marks, selected, tool, previewId, hidden, pan]);

  useEffect(() => {
    if (!map || !focus) return;
    const group = overlays.current.get(focus.id);
    if (group) {
      const narrow = window.innerWidth < 720;
      const sheet = host.current?.parentElement?.querySelector<HTMLElement>(".sheet");
      const inset = sheet ? sheet.offsetWidth + 42 : 96;
      const left = sheet?.classList.contains("left");
      const bottom = sheet ? Math.min(window.innerHeight - 160, sheet.offsetHeight + 126) : 146;
      map.setFitView(group.parts, prefersReducedMotion(), narrow
        ? [78, 36, bottom, 36]
        : [108, left ? 96 : inset, 146, left ? inset : 96], 16);
    }
  }, [map, focus]);

  useEffect(() => {
    const sdk = window.AMap;
    if (!map || !sdk || !previous) return;
    const tag = document.createElement("div");
    tag.className = "former-position";
    tag.textContent = "上次位置";
    const marker = new sdk.Marker({ content:tag, anchor:"top-center", position:pair(previous),
      clickable:false, bubble:true, zIndex:50 });
    marker.setMap(map);
    return () => marker.setMap(null);
  }, [map,previous]);

  useEffect(() => {
    const sdk = window.AMap;
    if (!map || !sdk || !start) return;
    const dot = document.createElement("div");
    dot.className = "map-start";
    const origin = new sdk.Marker({ position: pair(start), content: dot, anchor: "center", zIndex: 300 });
    origin.setMap(map);
    const target = dot.cloneNode(true) as HTMLElement;
    target.classList.add("map-end");
    const destination = end && new sdk.Marker({ position: pair(end), content: target, anchor: "center", zIndex: 300 });
    destination?.setMap(map);
    return () => { origin.setMap(null); destination?.setMap(null); };
  }, [map, start, end]);

  useEffect(() => {
    const sdk = window.AMap;
    if (!map || !sdk || !start || pan || (tool !== "circle" && tool !== "measure")) return;
    const origin = pair(start);
    const style = { strokeColor:"#116b60", strokeOpacity:.75, strokeWeight:2,
      strokeStyle:"dashed", bubble:true, clickable:false };
    const ring = tool === "circle" ? new sdk.Circle({ ...style, center:origin, radius:1,
      fillColor:"#116b60", fillOpacity:.07 }) : undefined;
    const line = new sdk.Polyline({ ...style, path:[origin,origin] });
    const text = document.createElement("div");
    text.className = "measure-preview";
    const info = new sdk.Marker({ content:text, position:origin, anchor:"bottom-center",
      bubble:true, clickable:false, offset:new sdk.Pixel(0,-16) });
    let visible = false;
    const follow = (e: { lnglat: LngLat }) => {
      const current = point(e.lnglat);
      const d = distance(start,current);
      if (!visible) {
        if (d < 1) return;
        ring?.setMap(map);
        line.setMap(map);
        info.setMap(map);
        visible = true;
      }
      ring?.setRadius(d);
      line.setPath([origin,pair(current)]);
      text.textContent = (ring ? "半径 " : "直线 ") + meters(d);
      info.setPosition(pair(current));
    };
    map.on("mousemove",follow);
    return () => {
      map.off("mousemove",follow);
      ring?.setMap(null);
      line.setMap(null);
      info.setMap(null);
    };
  }, [map,pan,start,tool]);

  return <>
    <div ref={host} className="board-map" role="region" aria-label="高德地图" />
    {!map && <div className="map-message" role="status">{error ? <>
      <MapTrifoldIcon weight="duotone" /><strong>{error}</strong>
      <button onClick={() => location.reload()}><ArrowClockwiseIcon />重新加载</button>
    </> : <><SpinnerGapIcon className="spin" />正在加载高德地图…</>}</div>}
    {map && !pan && (tool === "pen" || tool === "select") &&
      <Surface key={tool} map={map} brush={brush} box={tool === "select"} marks={marks} draw={onDraw} select={onBox} erase={onErase} />}
    {floating && (map ? <Popover map={map} {...floating} /> : <div className="float floating offline">{floating.content}</div>)}
    {map && !hidden && <Glass className="zoom">
      {trafficError && <small className="float traffic-failure" role="status">当前路况图层不可用</small>}
      <button className="traffic" title="高德实时路况" aria-label="实时路况" aria-pressed={traffic} onClick={toggleTraffic}>
        <TrafficSignalIcon /><span>路况</span>
      </button>
      <button aria-label="放大" onClick={() => map.zoomIn()}><PlusIcon /></button>
      <button aria-label="缩小" onClick={() => map.zoomOut()}><MinusIcon /></button>
    </Glass>}
  </>;
}
