import type { Line, Marker, Overlay, Ring, SDK } from "../components/amap";
import { traceRoute } from "./route-motion";
import { movement } from "./commute";
import { anchor, distance, metric, names, type Mark, type Point } from "./model";

export const pair = (p: Point) => [p.lon, p.lat];
export type Graphic = {
  mark: Mark; active: boolean; editable: boolean; handles: boolean;
  dispose: () => void; parts: Overlay[]; render: (m: Mark, source?: Marker) => void;
};
type Events = {
  pick: (p: Point, m: Mark) => void;
  drag: (m: Mark, target: Point, handle: number | undefined, source: Marker, done: boolean) => void;
};

function badge(mark: Mark, active: boolean) {
  const element = document.createElement("div");
  element.className = "map-tag tag-" + mark.kind + (active ? " chosen" : "");
  element.style.setProperty("--tone", mark.color);
  const title = document.createElement("strong");
  title.textContent = mark.title || (metric(mark) ? "" : names[mark.kind]);
  if (title.textContent) element.append(title);
  if (metric(mark)) {
    const stat = document.createElement("span");
    stat.textContent = metric(mark);
    element.append(stat);
  }
  if (mark.kind === "route" && mark.plan.link) {
    const delta = document.createElement("small");
    delta.textContent = movement(mark.plan) || "通勤 · 拖动端点重算";
    element.append(delta);
  }
  if (mark.note) element.classList.add("has-note");
  return element;
}

export function makeGraphic(sdk: SDK, mark: Mark, active: boolean, editable: boolean,
  handles: boolean, events: Events, entering: boolean): Graphic {
  const parts: Overlay[] = [];
  const a = anchor(mark);
  const style = {
    strokeColor: mark.color, strokeWeight: (mark.width ?? 4) + (active ? 1 : 0),
    strokeOpacity: .9, bubble: false,
  };
  let cancel: (() => void) | undefined;
  let circle: Ring | undefined;
  let line: Line | undefined;
  if (mark.kind === "circle") {
    circle = new sdk.Circle({ ...style, center: pair(a), radius: distance(a,mark.points[1]),
      fillColor: mark.color, fillOpacity: active ? .18 : .09, zIndex: 10 });
    parts.push(circle);
  } else if (mark.kind !== "text" && mark.kind !== "pin") {
    const path = mark.points.map(pair);
    const reveal = entering && mark.kind === "route";
    if (mark.kind === "route") {
      // This continuous casing also gives setFitView the full bounds from frame one.
      const casing = new sdk.Polyline({path, strokeWeight:style.strokeWeight+5, strokeColor:"#fff",
        strokeOpacity:.84, lineJoin:"round", lineCap:"round", clickable:false, bubble:false, zIndex:29});
      parts.push(casing);
    }
    line = new sdk.Polyline({ ...style, path:reveal ? [path[0],path[0]] : path, lineJoin:"round", lineCap:"round",
      strokeStyle: mark.kind === "measure" ? "dashed" : "solid", zIndex: 30 });
    parts.push(line);
    if (reveal) cancel = traceRoute(line,mark.points,path);
  }
  for (const item of parts) item.on("click", e => events.pick(e.lnglat ?
    {lon:e.lnglat.getLng(), lat:e.lnglat.getLat()} : a, mark));

  function listen(marker: Marker, index?: number) {
    const onDrag = (done: boolean) => {
      const location = marker.getPosition();
      events.drag(mark, { lon: location.getLng(), lat: location.getLat() }, index, marker, done);
    };
    marker.on("dragging", () => onDrag(false));
    marker.on("dragend", () => onDrag(true));
  }

  let label: Marker | undefined;
  const element = badge(mark, active);
  if (entering) element.classList.add("arriving");
  const move = editable && mark.kind !== "route";
  if (mark.kind !== "pen" || mark.title.trim() || active) {
    label = new sdk.Marker({
      position: pair(a), anchor: mark.kind === "pin" || mark.kind === "text" ? "bottom-center" : "center",
      content: element, bubble: false, zIndex: active ? 200 : 100,
      draggable: move, cursor: move ? "grab" : "pointer",
    });
    label.on("click", () => events.pick(a,mark));
    if (move) listen(label);
    parts.push(label);
  }
  const dots = new Map<number, Marker>();
  if (handles && (mark.kind === "circle" || mark.kind === "measure")) {
    for (const index of mark.kind === "circle" ? [1] : [0,1]) {
      const handle = document.createElement("div");
      handle.className = "grip";
      handle.title = mark.kind === "circle" ? "拖动调整半径" : "拖动调整端点";
      const dot = new sdk.Marker({ content: handle, draggable: true, position: pair(mark.points[index]),
        anchor: "center", cursor: "move", bubble: false, zIndex: 350 });
      listen(dot,index);
      dots.set(index,dot);
      parts.push(dot);
    }
  }

  function render(m: Mark, source?: Marker) {
    if (label && label !== source) label.setPosition(pair(anchor(m)));
    circle?.setCenter(pair(m.points[0]));
    circle?.setRadius(distance(m.points[0],m.points[1]));
    line?.setPath(m.points.map(pair));
    const stat = element.querySelector("span");
    if (stat) stat.textContent = metric(m);
    dots.forEach((dot,i) => { if (dot !== source) dot.setPosition(pair(m.points[i])); });
  }
  function dispose() {
    cancel?.();
    parts.forEach(o => o.setMap(null));
  }
  return { mark, active, editable, handles, parts, render, dispose };
}
