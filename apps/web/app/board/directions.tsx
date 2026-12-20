import { useEffect, useEffectEvent, useState } from "react";
import {
  ArrowClockwiseIcon, BookmarkSimpleIcon, LinkIcon, CompassIcon, SpinnerGapIcon, PathIcon, WarningCircleIcon,
  ArrowsDownUpIcon, BusIcon, CarIcon, MotorcycleIcon, PersonSimpleBikeIcon, PersonSimpleWalkIcon,
} from "@phosphor-icons/react";
import {
  colors, distance, meters, modes, preferences, queryMap,
  type Mode, type Preference, type RouteMark, type Stop,
} from "./model";
import { queryFor, unpack, type Choice, type Cities, type Options, type Trip } from "./commute";
import { Glass, Track } from "./motion";
import { Panel, useRequest } from "./panels";
import { summary, TripNotes } from "./trip-notes";

const icons = { walking:PersonSimpleWalkIcon, bicycling:PersonSimpleBikeIcon, electrobike:MotorcycleIcon,
  transit:BusIcon, driving:CarIcon };
export function TravelIcon({mode}: {mode:Mode}) {
  const Icon = icons[mode];
  return <Icon weight="duotone" />;
}
const shades = { walking:0, bicycling:1, electrobike:3, transit:2, driving:4 };
type Results = { options: RouteMark[]; index: number; trip: Trip };

function Instructions({plan}: {plan: RouteMark["plan"]}) {
  const [open,setOpen] = useState(false);
  if (!plan.instructions.length) return null;
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><CompassIcon />沿途指引 · {new Date(plan.fetched_at).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"})} 查询</summary>
    {open && <ol>{plan.instructions.map((s,i) => <li key={i}>{s}</li>)}</ol>}
  </details>;
}

export function Directions({ from, to, close, preview, save, reverse }: {
  from: Stop; to: Stop; close: () => void; preview: (m?: RouteMark) => void;
  save: (m: RouteMark, choices?: Choice[]) => void; reverse: () => void;
}) {
  const [swapped, setSwapped] = useState(false);
  const [all,setAll] = useState(false);
  const [mode,setMode] = useState<Mode>("walking");
  const [cities,setCities] = useState<Cities>({});
  const [departure,setDeparture] = useState("");
  const [preference,setPreference] = useState<Preference>("fast");
  const [results,setResults] = useState<Partial<Record<Mode,Results>>>({});
  const { busy, error, request } = useRequest();
  const [failedMode, setFailedMode] = useState<Mode>();
  const title = from.title + " → " + to.title;
  const batch = results[mode];
  const selected = batch?.options[batch.index];
  const queried = Object.values(results).filter((r): r is Results => !!r);
  const fastest = Math.min(...queried.map(r => r.options[r.index].plan.duration_seconds));
  const multiple = all && queried.length > 1;
  const choices = (batch ? [batch,...(multiple ? queried.filter(r => r !== batch) : [])] : [])
    .map(r => ({ route:r.options[r.index],trip:r.trip }));
  const scope = choices.map(({trip}) => modes[trip.mode]).join("、");
  const cityLabel = cities.city === cities.destination_city ? cities.city :
    [cities.city,cities.destination_city].filter(Boolean).join(" → ");
  function choose(next: Mode) {
    if (next === mode) return;
    const saved = results[next];
    setMode(next);
    preview(saved?.options[saved.index]);
  }
  function select(batch: Results, index: number) {
    setResults(prev => ({...prev,[mode]:{...batch,index}}));
    preview(batch.options[index]);
  }
  function clearTransit() {
    setResults(prev => ({...prev,transit:undefined}));
    setFailedMode(undefined);
    preview();
  }
  function submit() {
    const trip = queryFor(from.point,to.point,mode,cities,departure,preference);
    setFailedMode(mode);
    request<Options>("route", trip, response => {
      if (mode === "transit") setCities({city:response.city,destination_city:response.destination_city});
      const options: RouteMark[] = unpack(response).map(data => ({
        ...data, id:crypto.randomUUID(), kind:"route", title:title.slice(0,100), note:"", color:colors[shades[mode]],
      }));
      select({options, index:0, trip},0);
    });
  }
  return <Panel lightweight title="路线比较" close={close}>
    <div className="row endpoints">
      <div><strong key={title} className="stops" data-swapped={swapped}><span><b>{from.title}</b></span><span><b>{to.title}</b></span></strong><small>两点直线 {meters(distance(from.point,to.point))}</small></div>
      <button title="交换起终点" aria-label="交换起终点" disabled={busy} onClick={() => {
        setResults({}); setFailedMode(undefined); setAll(false); setSwapped(true);
        setCities({city:cities.destination_city,destination_city:cities.city});
        reverse();
      }}><ArrowsDownUpIcon /></button>
    </div>
    <Track lightweight className="travel-modes">{(Object.keys(modes) as Mode[]).map(m => {
      const r = results[m];
      const time = r?.options[r.index].plan.duration_seconds;
      return <button key={m} aria-label={m === "transit" ? "公交地铁" : modes[m]} title={m === "transit" ? "公交地铁" : modes[m]}
        disabled={busy} aria-pressed={mode === m} onClick={() => choose(m)}>
        <TravelIcon mode={m} />{modes[m]}
        {queried.length > 0 && <small className={time === fastest && queried.length > 1 ? "fast" : ""}>
          {time == null ? "—" : Math.ceil(time/60) + " 分"}</small>}
      </button>;
    })}</Track>
    {mode === "transit" && <>
      <label className="row journey-inputs">
        <span>出发时间 <small>可选</small></span>
        <input className="field" type="time" aria-label="出发时间" value={departure} disabled={busy}
          onChange={e => { setDeparture(e.target.value); clearTransit(); }} />
      </label>
      {cityLabel && <small className="transit-city">公交区域 · {cityLabel}</small>}
      <Track lightweight className="row actions">{(Object.keys(preferences) as Preference[]).map(p =>
        <button key={p} disabled={busy} aria-pressed={preference === p}
          onClick={() => { if (preference !== p) { setPreference(p); clearTransit(); } }}>{preferences[p]}</button>)}</Track>
    </>}
    {failedMode === mode && error && <small role="alert"><WarningCircleIcon />{error}</small>}
    {!selected || !batch ? <button className="primary" disabled={busy}
      onClick={submit}>{busy ? <><SpinnerGapIcon className="spin" />{mode === "transit" && !cityLabel ? "正在识别城市并查询公交…" : "正在查询…"}</> : <><PathIcon />查询高德路线</>}</button> : <>
      <Track lightweight key={mode} className="alternatives">
        {batch.options.map(({id,plan},i) => {
          const path = plan.rides?.map(r => r.name.split(/[（(]/)[0]).join(" → ") || plan.via;
          return <button key={id} aria-pressed={batch.index === i} onClick={() => { if (batch.index !== i) select(batch,i); }}>
            <b>{i === 0 ? "推荐" : "备选 " + i}</b><strong>{Math.ceil(plan.duration_seconds/60)} 分钟</strong>
            <span>{meters(plan.distance_meters)}</span>
            {path && <small>{path}</small>}
            {batch.options.length > 1 && summary(plan) && <small>{summary(plan)}</small>}
          </button>;
        })}
      </Track>
      <TripNotes plan={selected.plan} />
      <Instructions key={selected.id} plan={selected.plan} />
      <div className="commute-scope" data-multiple={multiple}>
        {queried.length > 1 && <label className="link-all">
          <input type="checkbox" checked={multiple} onChange={e => setAll(e.target.checked)} />
          同时关联已查的 {queried.length} 种通勤方式
        </label>}
        <small role="status" aria-atomic="true">{multiple ? "将关联" : "仅关联"}{scope}，拖动起终点后自动重算。</small>
      </div>
      <div className="row actions route-actions">
        <button onClick={() => save(selected)} title="仅保存当前路线，移动端点后不会重算">
          <BookmarkSimpleIcon />{multiple ? "仅存当前路线" : "保存到地图"}
        </button>
        <button className="primary" onClick={() => save(selected,choices)}>
          <LinkIcon />设为通勤{multiple && " · " + choices.length + " 种"}
        </button>
      </div>
    </>}
  </Panel>;
}

export function Recalculate({ requestKey, order, resolve, detach }: {
  requestKey: string; order: number;
  resolve: (result: ReturnType<typeof unpack>[number]) => void;
  detach: () => void;
}) {
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [delay] = useState(420 + order * 450);
  const accept = useEffectEvent(resolve);
  const trip: Trip = JSON.parse(requestKey);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const body: Trip = JSON.parse(requestKey);
        const result = await queryMap<Options>("route",body,controller.signal);
        if (!controller.signal.aborted) accept(unpack(result)[0]);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "重算失败");
      }
    },delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [requestKey,retry,delay]);
  return <Glass className="row refresh-trip" role="status">
    {error ? <WarningCircleIcon /> : <SpinnerGapIcon className="spin" />}<span>{modes[trip.mode]} · {error || "正在重算通勤…"}</span>
    {error && <>
      <button onClick={() => { setError(""); setRetry(n => n + 1); }}><ArrowClockwiseIcon />重试</button>
      <button onClick={detach} title="取消关联，保留上次成功的路线">保留旧路线</button>
    </>}
  </Glass>;
}
