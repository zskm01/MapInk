export type Point = { lon: number; lat: number };
export type View = { center: Point; zoom: number };
export type Place = { name: string; address: string; point: Point };
export const modes = { walking: "步行", bicycling: "骑行", electrobike: "电动车", transit: "公交", driving: "驾车" };
export const preferences = { fast: "快捷", transfers: "少换乘", walk: "少步行" };
export type Preference = keyof typeof preferences;
export type Stop = { point: Point; title: string; id?: string };
export type Commute = {
  from: string; to: string; origin: Point; destination: Point;
  city: string; preference: Preference;
  previous?: { duration: number; distance: number; origin: Point; destination: Point };
};
export type Ride = {
  name: string; start: string; end: string; stops?: number | null;
  first?: string | null; last?: string | null;
};
export type Mode = keyof typeof modes;
export type Plan = {
  mode: Mode;
  distance_meters: number;
  duration_seconds: number;
  instructions: string[];
  fetched_at: string;
  departure?: string;
  city?: string;
  destination_city?: string;
  via?: string;
  rides?: Ride[];
  walking_meters?: number | null;
  congestion_meters?: number | null;
  fare?: number | null;
  link?: Commute;
};
export type RouteResult = Plan & { polyline: Point[] };
export const names = { pin: "标记", text: "便签", pen: "画笔", circle: "画圈", measure: "测距", route: "路线" };
export type Kind = keyof typeof names;
export type Tool = "move" | "select" | Kind;
export type Brush = { color: string; width: 2 | 4 | 8; erase: boolean };
export const colors = ["#116b60", "#2864cb", "#c35030", "#9657b0", "#bd760c"];
export type Mark = {
  id: string;
  title: string;
  note: string;
  color: string;
  points: Point[];
  width?: Brush["width"];
} & ({kind: Exclude<Kind, "route">} | {kind: "route"; plan: Plan});
export type RouteMark = Extract<Mark, {kind:"route"}>;
export type Draft = { id: string; name: string; view: View; marks: Mark[] };
export type Book = { active: string; drafts: Draft[] };
export const storageKey = "mapink.board.v1";
export const startView = { center: { lon: 116.40, lat: 39.91 }, zoom: 12 };

export function newDraft(name: string, view = startView, marks: Mark[] = []): Draft {
  return { id: crypto.randomUUID(), name, view, marks };
}
export function openBook(raw: string | null): Book {
  if (!raw) {
    const draft = newDraft("我的地图");
    return { active: draft.id, drafts: [draft] };
  }
  const book: Book = JSON.parse(raw);
  const valid = (p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lon);
  if (!book.drafts.some(d => d.id === book.active) || !book.drafts.every(d =>
    typeof d.name === "string" && valid(d.view.center) && Number.isFinite(d.view.zoom) &&
    d.marks.every(m => Object.hasOwn(names, m.kind) && typeof m.title === "string" &&
      typeof m.note === "string" && colors.includes(m.color) &&
      (m.width === undefined || [2,4,8].includes(m.width)) &&
      m.points.length >= (["pin", "text"].includes(m.kind) ? 1 : 2) && m.points.every(valid) &&
      (m.kind !== "route" || (Object.hasOwn(modes, m.plan.mode) && Array.isArray(m.plan.instructions) &&
        (!m.plan.link || (valid(m.plan.link.origin) && valid(m.plan.link.destination) &&
          typeof m.plan.link.city === "string" && Object.hasOwn(preferences,m.plan.link.preference)))))))) {
    throw new Error("无法读取草稿");
  }
  return book;
}
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((a.lat - b.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((a.lon - b.lon) * rad / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function meters(n: number) {
  return n < 1000 ? Math.round(n) + " 米" : (n / 1000).toFixed(2) + " 公里";
}
export function metric(mark: Mark) {
  if (mark.kind === "route") {
    const p = mark.plan;
    return (p.departure ? p.departure + " 出发 · " : "") + (p.mode === "transit" ? "公交地铁" : modes[p.mode]) + " · " + meters(p.distance_meters) + " · 约 " + Math.ceil(p.duration_seconds / 60) + " 分钟";
  }
  if (mark.kind === "circle" || mark.kind === "measure")
    return (mark.kind === "circle" ? "半径 " : "直线 ") + meters(distance(mark.points[0], mark.points[1]));
  return "";
}
export function anchor(mark: Mark) {
  const [a,b] = mark.points;
  if (mark.kind === "measure") return { lon: (a.lon+b.lon)/2, lat: (a.lat+b.lat)/2 };
  if (mark.kind === "route") return mark.points[Math.floor(mark.points.length / 2)];
  return a;
}

export async function queryMap<T>(path: "places" | "route", data: object, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/board/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(typeof result?.detail === "string" ? result.detail : "地图服务不可用，请检查后端");
  return result as T;
}
