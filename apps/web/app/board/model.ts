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
// Shared by existing local drafts, the write lock and v1 backups. Independent of the product name.
export const storageKey = "mapink.board.v1";
export const startView = { center: { lon: 116.40, lat: 39.91 }, zoom: 12 };

export function newDraft(name: string, view = startView, marks: Mark[] = []): Draft {
  return { id: crypto.randomUUID(), name, view, marks };
}
const text = (v: unknown): v is string => typeof v === "string";
const amount = (v: number) => Number.isFinite(v) && v >= 0;
const point = (p: Point) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon);

function uniqueIds(items: {id:string}[]) {
  const seen = new Set<string>();
  for (const item of items) {
    if (!text(item?.id) || !item.id.trim() || seen.has(item.id)) return false;
    seen.add(item.id);
  }
  return true;
}

function validPlan(p: Plan, endpoints: Set<string>) {
  if (!p || !text(p.mode) || !Object.hasOwn(modes,p.mode) ||
    !amount(p.distance_meters) || !amount(p.duration_seconds) ||
    !text(p.fetched_at) || !Number.isFinite(Date.parse(p.fetched_at)) ||
    !Array.isArray(p.instructions) || !p.instructions.every(text) ||
    ![p.city,p.destination_city,p.departure,p.via].every(v => v === undefined || text(v)) ||
    ![p.walking_meters,p.congestion_meters,p.fare].every(v => v == null || amount(v))) return false;
  if (p.rides !== undefined && (!Array.isArray(p.rides) || !p.rides.every(r =>
    text(r?.name) && text(r.start) && text(r.end) && (r.stops == null || amount(r.stops)) &&
    (r.first == null || text(r.first)) && (r.last == null || text(r.last))))) return false;
  const link = p.link;
  if (link === undefined) return true;
  if (!link || !endpoints.has(link.from) || !endpoints.has(link.to) || link.from === link.to ||
    !point(link.origin) || !point(link.destination) || !text(link.city) ||
    !text(link.preference) || !Object.hasOwn(preferences,link.preference)) return false;
  const prev = link.previous;
  return prev === undefined || (!!prev && point(prev.origin) && point(prev.destination) &&
    amount(prev.duration) && amount(prev.distance));
}

function validDraft(d: Draft) {
  if (!text(d.name) || !point(d.view?.center) || !Number.isFinite(d.view.zoom) ||
    !Array.isArray(d.marks) || !uniqueIds(d.marks)) return false;
  // Object IDs are local to a draft. A whole-draft copy preserves its internal links.
  const endpoints = new Set(d.marks.filter(m => m.kind === "pin" || m.kind === "text").map(m => m.id));
  return d.marks.every(m => text(m.kind) && Object.hasOwn(names,m.kind) &&
    text(m.title) && text(m.note) && colors.includes(m.color) &&
    (m.width === undefined || [2,4,8].includes(m.width)) &&
    Array.isArray(m.points) && m.points.length >= (["pin","text"].includes(m.kind) ? 1 : 2) &&
    m.points.every(point) && (m.kind !== "route" || validPlan(m.plan,endpoints)));
}

export function openBook(raw: string | null): Book {
  if (raw === null) {
    const draft = newDraft("我的地图");
    return { active: draft.id, drafts: [draft] };
  }
  return validateBook(JSON.parse(raw));
}

export function validateBook(book: Book): Book {
  if (!Array.isArray(book?.drafts) || !uniqueIds(book.drafts) ||
    !book.drafts.some(d => d.id === book.active) || !book.drafts.every(validDraft)) {
    throw new Error("草稿字段或关联不完整");
  }
  return book;
}

export function backupText(book: Book) {
  return JSON.stringify({ format: storageKey, book });
}

export function readBackup(raw: string): Book {
  const data = JSON.parse(raw);
  // Accept explicitly selected pre-rename files, without touching other local storage keys.
  if (data?.format !== storageKey && data?.format !== "tracelucent.board.v1") throw new Error("不是受支持的白板备份");
  return validateBook(data.book);
}

export function restoreCopies(current: Book, incoming: Book): Book {
  const copies = incoming.drafts.map(d => newDraft(
    (d.name || "未命名地图").slice(0,55) + " · 恢复", structuredClone(d.view), structuredClone(d.marks)
  ));
  return { ...current, drafts: [...current.drafts, ...copies] };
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
