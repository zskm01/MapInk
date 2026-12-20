import { useRef, type PointerEvent } from "react";
import type { MapObject } from "../components/amap";
import { hitsStroke, inBox, type XY } from "./edit";
import type { Brush, Mark, Point } from "./model";

export function project(map: MapObject, p: Point): XY {
  const v = map.lngLatToContainer(new window.AMap!.LngLat(p.lon,p.lat));
  return { x: v.getX(), y: v.getY() };
}

type Gesture = {
  id: number; start: XY; last: XY; path: Point[]; erased: Set<string>;
  strokes: { id: string; path: XY[]; width: number }[];
};
type PenEvent = PointerEvent<HTMLCanvasElement>;

export default function Surface({ map, marks, brush, box, draw, select, erase }: {
  map: MapObject; marks: Mark[]; brush: Brush; box: boolean;
  draw: (points: Point[]) => void; select: (ids: string[], extend: boolean) => void;
  erase: (ids: Set<string>) => void;
}) {
  const active = useRef<Gesture | null>(null);
  function coords(e: PenEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function geo(p: XY) {
    const v = map.containerToLngLat(new window.AMap!.Pixel(p.x,p.y));
    return { lon: v.getLng(), lat: v.getLat() };
  }
  function begin(e: PenEvent) {
    if (active.current || !e.isPrimary || e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const start = coords(e);
    const scale = window.devicePixelRatio || 1;
    el.width = Math.round(el.clientWidth * scale);
    el.height = Math.round(el.clientHeight * scale);
    const ctx = el.getContext("2d")!;
    ctx.scale(scale,scale);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    active.current = {
      id: e.pointerId, start, last: start, path: [geo(start)], erased: new Set(),
      strokes: !box && brush.erase ? marks.filter(m => m.kind === "pen")
        .map(m => ({ id: m.id, width: m.width ?? 4, path: m.points.map(p => project(map,p)) })) : [],
    };
    trace(e);
  }
  function trace(e: PenEvent) {
    const g = active.current;
    if (!g || g.id !== e.pointerId) return;
    const el = e.currentTarget;
    const ctx = el.getContext("2d")!;
    const p = coords(e);
    const { last, start } = g;
    const len = Math.hypot(p.x - last.x,p.y - last.y);
    if (box) {
      ctx.clearRect(0,0,el.clientWidth,el.clientHeight);
      ctx.fillStyle = "#1966d51a";
      ctx.strokeStyle = "#246bd6";
      ctx.setLineDash([5,3]);
      ctx.fillRect(start.x,start.y,p.x - start.x,p.y - start.y);
      ctx.strokeRect(start.x,start.y,p.x - start.x,p.y - start.y);
    } else if (brush.erase) {
      const samples = Math.max(1, Math.ceil(len / 6));
      for (const stroke of g.strokes) {
        if (g.erased.has(stroke.id)) continue;
        for (let i = 1; i <= samples; i++) {
          const pos = { x: last.x + (p.x-last.x)*i/samples, y: last.y + (p.y-last.y)*i/samples };
          if (!hitsStroke(stroke.path, pos, 9 + stroke.width/2)) continue;
          g.erased.add(stroke.id);
          ctx.strokeStyle = "#ffffffde";
          ctx.lineWidth = stroke.width + 3;
          ctx.beginPath();
          stroke.path.forEach(v => ctx.lineTo(v.x,v.y));
          ctx.stroke();
          break;
        }
      }
    } else {
      if (len < 1.5) return;
      ctx.lineWidth = brush.width;
      ctx.strokeStyle = brush.color;
      ctx.beginPath();
      ctx.moveTo(last.x,last.y);
      ctx.lineTo(p.x,p.y);
      ctx.stroke();
      g.path.push(geo(p));
    }
    g.last = p;
  }
  function clear(e: PenEvent) {
    if (active.current?.id !== e.pointerId) return;
    active.current = null;
    const el = e.currentTarget;
    el.getContext("2d")!.clearRect(0,0,el.clientWidth,el.clientHeight);
  }
  function finish(e: PenEvent) {
    const g = active.current;
    if (!g || g.id !== e.pointerId) return;
    trace(e);
    clear(e);
    if (box) {
      const { start, last } = g;
      const click = Math.hypot(last.x-start.x,last.y-start.y) < 5;
      const a = click ? {x:start.x-15, y:start.y-15} : start;
      const b = click ? {x:start.x+15, y:start.y+32} : last;
      select(marks.filter(m => inBox(m,p => project(map,p),a,b)).map(m => m.id), e.shiftKey);
    } else if (brush.erase) {
      if (g.erased.size) erase(g.erased);
    } else if (g.path.length > 1) draw(g.path);
  }
  return <canvas className={"ink" + (!box && brush.erase ? " erasing" : "")}
    aria-label={box ? "框选区域" : brush.erase ? "擦除笔迹" : "自由画笔"}
    onPointerDown={begin} onPointerMove={trace} onPointerUp={finish}
    onPointerCancel={clear} onLostPointerCapture={clear} />;
}
