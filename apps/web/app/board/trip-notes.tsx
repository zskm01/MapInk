import { meters, type Plan } from "./model";

export function summary(p: Plan) {
  const facts: string[] = [];
  if (p.rides?.length) facts.push(p.rides.length > 1 ? "换乘 " + (p.rides.length-1) + " 次" : "直达");
  if (p.walking_meters != null) facts.push("步行 " + meters(p.walking_meters));
  if (p.fare != null) facts.push("约 ¥" + p.fare);
  if (p.congestion_meters != null) facts.push("已知拥堵 " + meters(p.congestion_meters));
  return facts.join(" · ");
}

export function TripNotes({plan}: {plan: Plan}) {
  return <div className="trip-notes">
    {summary(plan) && <small>{summary(plan)}</small>}
    {plan.rides?.map((ride,i) => <div key={i}>
      <b>{ride.name}</b>
      <span>{ride.start} → {ride.end}{ride.stops != null && ride.stops > 0 && " · 途经 " + ride.stops + " 站"}</span>
      {(ride.first || ride.last) && <small>上车站{ride.first && "首班 " + ride.first} {ride.last && "末班 " + ride.last}</small>}
    </div>)}
    {plan.mode === "transit" && <small>班次与用时为规划信息，实际到站以现场为准。</small>}
    {plan.mode === "driving" && <small>拥堵里程仅统计查询时有路况数据的路段。</small>}
  </div>;
}
