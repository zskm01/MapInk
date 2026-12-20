import type { Mark, Point } from "./model";

export type XY = { x: number; y: number };
export type Project = (p: Point) => XY;
export type Clipboard = { draftId: string; marks: Mark[] };

export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
}

// The route geometry belongs to a provider snapshot. Never translate its coordinates.
export function shifted(mark: Mark, origin: Point, target: Point): Mark {
  if (mark.kind === "route") return mark;
  const dy = target.lat - origin.lat;
  const dx = target.lon - origin.lon;
  const base = mark.points[0];
  const cos = (lat: number) => Math.cos(lat * Math.PI / 180);
  const scale = cos(base.lat) / Math.max(0.01, cos(base.lat + dy));
  return { ...mark, points: mark.points.map(p => ({
    lon: base.lon + dx + (p.lon - base.lon) * scale,
    lat: p.lat + dy,
  })) };
}

export function copies(marks: Mark[], zoom: number, sameDraft: boolean) {
  const step = 36 * 360 / (256 * Math.pow(2, zoom));
  const source = marks[0]?.points[0];
  const ids = new Map(marks.map(m => [m.id,crypto.randomUUID()]));
  return marks.map(mark => {
    const copy = structuredClone(mark);
    copy.id = ids.get(mark.id)!;
    if (copy.kind === "route" && copy.plan.link) {
      const link = copy.plan.link;
      const from = ids.get(link.from), to = ids.get(link.to);
      if (from && to) copy.plan.link = {...link,from,to};
      else delete copy.plan.link;
    }
    return sameDraft ? shifted(copy, source, {
      lon: source.lon + step, lat: source.lat - step * Math.cos(source.lat * Math.PI / 180),
    }) : copy;
  });
}

function squaredDistance(p: XY, a: XY, b: XY) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const k = Math.max(0, Math.min(1, t));
  return (a.x + dx * k - p.x) ** 2 + (a.y + dy * k - p.y) ** 2;
}

export function hitsStroke(path: XY[], p: XY, radius: number) {
  return path.some((v,i) => i > 0 && squaredDistance(p, path[i-1], v) <= radius ** 2);
}

// Use screen-space hit testing so the selection and eraser feel the same at any zoom.
export function inBox(mark: Mark, project: Project, a: XY, b: XY) {
  const left = Math.min(a.x,b.x), right = Math.max(a.x,b.x);
  const top = Math.min(a.y,b.y), bottom = Math.max(a.y,b.y);
  const inside = (p: XY) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;
  if (mark.kind === "circle") return inside(project(mark.points[0]));
  const line = mark.points.map(project);
  if (line.some(inside)) return true;
  // A long, straight segment can cross a small selection without a vertex inside.
  return line.some((p,i) => {
    if (!i) return false;
    const q = line[i-1];
    const dx = q.x - p.x, dy = q.y - p.y;
    return (!!dx && [left,right].some(x => {
      const t = (x - p.x) / dx;
      return t >= 0 && t <= 1 && inside({ x, y: p.y + t * dy });
    })) || (!!dy && [top,bottom].some(y => {
      const t = (y - p.y) / dy;
      return t >= 0 && t <= 1 && inside({ x: p.x + t * dx, y });
    }));
  });
}

export function editableTarget(el: EventTarget | null) {
  return el instanceof HTMLElement && !!el.closest("input, textarea, select, [contenteditable=true]");
}
