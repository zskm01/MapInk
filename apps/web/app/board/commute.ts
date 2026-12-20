import type { Mark, Mode, Plan, Point, Preference, RouteMark, RouteResult, Stop } from "./model";

export type Cities = Pick<Plan, "city" | "destination_city">;
export type Trip = Cities & {
  origin: Point; destination: Point; mode: Mode;
  departure?: string; preference?: Preference;
};
export type Options = RouteResult & { alternatives?: RouteResult[] };

export function queryFor(origin: Point, destination: Point, mode: Mode, cities: Cities,
  departure: string, preference: Preference): Trip {
  const coords = (p: Point) => ({lon:+p.lon.toFixed(6),lat:+p.lat.toFixed(6)});
  return { origin:coords(origin),destination:coords(destination),mode,
    ...(mode === "transit" ? {city:cities.city ?? "",destination_city:cities.destination_city ?? "",departure,preference} : {}) };
}

export function geometry(result: RouteResult) {
  const { polyline, ...plan } = result;
  const points = polyline.filter((p,i) => !i || p.lon !== polyline[i-1].lon || p.lat !== polyline[i-1].lat)
    .map(({lon,lat}) => ({lon,lat}));
  return { plan, points };
}

export function unpack(result: Options) {
  const { alternatives = [], ...primary } = result;
  return [primary,...alternatives].slice(0,3).map(geometry);
}

export function movement(plan: Plan) {
  const before = plan.link?.previous;
  if (!before) return "";
  const seconds = plan.duration_seconds - before.duration;
  const minutes = Math.round(Math.abs(seconds)/60);
  return Math.abs(seconds) < 60 ? "与上次相差不到 1 分钟" :
    "比上次" + (seconds < 0 ? "快 " : "慢 ") + minutes + " 分钟";
}

export type Choice = { route: RouteMark; trip: Trip };
export function connect(marks: Mark[], choices: Choice[], from: Stop, to: Stop, color: string) {
  const next = [...marks];
  const endpoint = (stop: Stop) => {
    const existing = next.find(m => m.id === stop.id && (m.kind === "pin" || m.kind === "text"));
    if (existing) return existing.id;
    const id = crypto.randomUUID();
    next.push({id,kind:"pin",points:[stop.point],color,title:stop.title,note:""});
    return id;
  };
  const a = endpoint(from), b = endpoint(to);
  for (const {route,trip} of choices) {
    const link = {
      from:a, to:b, origin:trip.origin, destination:trip.destination,
      city:route.plan.city || trip.city || "", preference:trip.preference ?? "fast",
    };
    next.push({...route,plan:{...route.plan,link}});
  }
  return next;
}

export function previousPlace(mark: RouteMark, pending?: Trip) {
  const link = mark.plan.link;
  const now = pending ?? link;
  const last = pending ? link : link?.previous;
  if (!last || !now) return;
  if (last.origin.lon !== now.origin.lon || last.origin.lat !== now.origin.lat) return last.origin;
  if (last.destination.lon !== now.destination.lon || last.destination.lat !== now.destination.lat) return last.destination;
}

export function snapshot(mark: RouteMark): RouteMark {
  const plan = {...mark.plan};
  delete plan.link;
  return {...mark,plan};
}

export function detachMissing(marks: Mark[]) {
  const ids = new Set(marks.filter(m => m.kind === "pin" || m.kind === "text").map(m => m.id));
  return marks.map(m => {
    if (m.kind !== "route" || !m.plan.link) return m;
    const {from,to} = m.plan.link;
    return ids.has(from) && ids.has(to) ? m : snapshot(m);
  });
}

export function pendingTrips(marks: Mark[]) {
  const points = new Map(marks.filter(m => m.kind === "pin" || m.kind === "text")
    .map(m => [m.id,m.points[0]]));
  const pending = new Map<string,Trip>();
  for (const m of marks) {
    if (m.kind !== "route" || !m.plan.link) continue;
    const {from,to,origin,destination,preference} = m.plan.link;
    const start = points.get(from), end = points.get(to);
    if (!start || !end) continue;
    const trip = queryFor(start,end,m.plan.mode,m.plan,m.plan.departure || "",preference);
    const movedStart = trip.origin.lon !== origin.lon || trip.origin.lat !== origin.lat;
    const movedEnd = trip.destination.lon !== destination.lon || trip.destination.lat !== destination.lat;
    if (!movedStart && !movedEnd) continue;
    // Only reuse a city resolved at the same coordinates. Legacy drafts have
    // no resolved cities on the plan, so their first move refreshes both.
    if (trip.mode === "transit") {
      if (movedStart) trip.city = "";
      if (movedEnd) trip.destination_city = "";
    }
    pending.set(m.id,trip);
  }
  return pending;
}

// Only refresh the still-linked route at exactly the requested coordinates.
// Preserve edits made while awaiting the provider, including names, styling and unrelated marks.
export function applyTrip(marks: Mark[], requestKey: string, result: ReturnType<typeof geometry>) {
  const pending = pendingTrips(marks);
  return marks.map(m => {
    if (m.kind !== "route" || !m.plan.link || JSON.stringify(pending.get(m.id)) !== requestKey) return m;
    const trip = pending.get(m.id)!;
    if (result.plan.mode !== trip.mode) return m;
    const old = m.plan.link;
    const previous = {duration:m.plan.duration_seconds, distance:m.plan.distance_meters,
      origin:old.origin, destination:old.destination};
    return {...m,points:result.points,plan:{...result.plan,link:{
      ...old,city:result.plan.city || "",origin:trip.origin,destination:trip.destination,previous,
    }}};
  });
}
