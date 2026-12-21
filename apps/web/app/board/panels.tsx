import { useEffect, useRef, useState, type ReactNode } from "react";
import { Track, useGlass } from "./motion";
import { useRefraction } from "./_glisse/refraction";
import { CheckIcon, CopyIcon, PlusIcon, TrashIcon, XIcon, MapTrifoldIcon, ListBulletsIcon, PencilLineIcon,
  PathIcon, MagnifyingGlassIcon, NavigationArrowIcon, ShoppingCartIcon, TrainIcon, BusIcon, ForkKnifeIcon,
  TreeIcon, FirstAidKitIcon, SpinnerGapIcon, PushPinIcon, LinkBreakIcon, CompassIcon, WarningCircleIcon } from "@phosphor-icons/react";
import {
  colors, distance, meters, metric, names, newDraft, queryMap,
  type Book, type Draft, type Mark, type Place,
} from "./model";

import { movement, snapshot } from "./commute";
import { TripNotes } from "./trip-notes";
import { Backup } from "./backup";

export function Panel({ title, close, left, lightweight, children }: {
  title: string; close: () => void; left?: boolean; lightweight?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useGlass(ref, lightweight ? "static" : "sheet");
  const Icon = title === "路线比较" ? PathIcon : title === "我的草稿" ? MapTrifoldIcon :
    title.startsWith("草稿内容") ? ListBulletsIcon : left ? MagnifyingGlassIcon : PencilLineIcon;
  function dismiss() {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return close();
    if (el.inert) return;
    el.inert = true;
    const exit = el.animate([{opacity:0,scale:.965,translate:"var(--dx) var(--dy)"}],
      {duration:145,easing:"cubic-bezier(.5,0,.85,.5)",fill:"forwards"});
    exit.onfinish = () => { if (el.isConnected) close(); };
  }
  return <section ref={ref} className={"lg-glass float sheet" + (left ? " left" : "") + (lightweight ? " lightweight" : "")} aria-label={title}>
    <div className="row heading"><b><Icon weight="duotone" />{title}</b><button aria-label="关闭" onClick={dismiss}><XIcon /></button></div>
    {children}
  </section>;
}

export function Drafts({ book, draft, change, rename, close }: {
  book: Book; draft: Draft; change: (book: Book) => void; rename: (name: string) => void; close: () => void;
}) {
  function add(copy: boolean) {
    const next = newDraft(copy ? draft.name + " 副本" : "地图 " + (book.drafts.length + 1),
      draft.view, copy ? structuredClone(draft.marks) : []);
    change({ active: next.id, drafts: [next, ...book.drafts] });
  }
  function remove() {
    if (!window.confirm("删除「" + draft.name + "」和其中的全部标注？此操作无法撤销。")) return;
    const drafts = book.drafts.filter(d => d.id !== draft.id);
    if (!drafts.length) drafts.push(newDraft("我的地图", draft.view));
    change({ active: drafts[0].id, drafts });
  }
  return <Panel title="我的草稿" left close={close}>
    <input className="field" aria-label="草稿名称" value={draft.name} maxLength={60} onChange={e => rename(e.target.value)}
      onBlur={e => { rename(e.target.value.trim() || "未命名地图"); }}
      onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
    <div className="row actions">
      <button className="primary" onClick={() => add(false)}><PlusIcon />新建</button>
      <button onClick={() => add(true)}><CopyIcon />复制</button>
      <button className="remove" aria-label="删除当前草稿" title="删除当前草稿" onClick={remove}><TrashIcon /></button>
    </div>
    <Backup book={book} change={change} />
    <div className="entries">
      {book.drafts.map(d => <button key={d.id} aria-current={d.id === draft.id ? "true" : undefined} onClick={() => {
        if (d.id !== draft.id) change({ ...book, active: d.id });
        close();
      }}>
        {d.id === draft.id ? <CheckIcon /> : <MapTrifoldIcon weight="duotone" />}<strong>{d.name}</strong><small>{d.marks.length} 项</small>
      </button>)}
    </div>
    <small>自动保存到此浏览器。清除网站数据会删除草稿。</small>
  </Panel>;
}

export function Editor({ mark, update, remove, close, nearby, route }: {
  mark: Mark; update: (m: Mark) => void; remove: () => void; close: () => void;
  nearby: () => void; route: () => void;
}) {
  const place = mark.kind === "pin" || mark.kind === "text";
  return <Panel title={names[mark.kind]} close={close}>
    <input className="field" aria-label="标注名称" placeholder="写下名称或一句话" maxLength={100} autoFocus
      onFocus={e => e.target.select()} value={mark.title} onChange={e => update({ ...mark, title: e.target.value })} />
    {metric(mark) && <strong className="stat">{metric(mark)}</strong>}
    {mark.kind === "route" && <>
      <small>高德 · {new Date(mark.plan.fetched_at).toLocaleString("zh-CN")}<br />
        {mark.plan.link ? "通勤路线 · 移动任一端点后重新查询" : "固定快照 · 移动地点后保持原样"}</small>
      {mark.plan.link?.previous && <small>上次 {meters(mark.plan.link.previous.distance)} · 约 {Math.ceil(mark.plan.link.previous.duration/60)} 分钟，{movement(mark.plan)}</small>}
      <TripNotes plan={mark.plan} />
      {mark.plan.link && <button onClick={() => update(snapshot(mark))}><LinkBreakIcon />停止联动，保留当前路线</button>}
      {!!mark.plan.instructions.length && <details>
        <summary><CompassIcon />沿途指引</summary>
        <ol>{mark.plan.instructions.map((s,i) => <li key={i}>{s}</li>)}</ol>
      </details>}
    </>}
    <textarea className="field" aria-label="备注" placeholder="添加备注…" rows={3} maxLength={2000}
      value={mark.note} onChange={e => update({ ...mark, note: e.target.value })} />
    <div className="row swatches">
      {colors.map((color,i) => <button key={color} aria-pressed={mark.color === color}
        aria-label={["松绿", "蓝色", "橘红", "紫色", "琥珀"][i]} style={{ backgroundColor: color }}
        onClick={() => update({ ...mark, color })}>{mark.color === color && <CheckIcon />}</button>)}
      <button className="remove" aria-label="删除标注" title="删除标注" onClick={remove}><TrashIcon /></button>
    </div>
    {place && <div className="row actions">
      <button onClick={nearby}><MagnifyingGlassIcon />搜周边</button><button onClick={route}><NavigationArrowIcon />从这里出发</button>
    </div>}
    <button className="primary wide" onClick={close}><CheckIcon />完成</button>
  </Panel>;
}

export function useRequest() {
  const controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => controller.current?.abort(), []);
  async function request<T>(path: "places" | "route", data: object, receive: (v: T) => void) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setError("");
    try {
      const result = await queryMap<T>(path, data, current.signal);
      if (!current.signal.aborted) receive(result);
    } catch (e) {
      if (!current.signal.aborted) setError(e instanceof Error ? e.message : "请检查网络后重试");
    } finally {
      if (!current.signal.aborted) setBusy(false);
    }
  }
  return { busy, error, request };
}

export function Search({ near, preview, add, close }: {
  near?: Mark; preview: (place?: Place) => void; add: (place: Place) => void; close: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useRefraction(input);
  const [query, setQuery] = useState("");
  const [radius, setRadius] = useState(1000);
  const [results, setResults] = useState<Place[]>();
  const { busy, error, request } = useRequest();
  const center = near?.points[0];
  function search(term: string) {
    if (!term.trim()) return;
    preview();
    setResults(undefined);
    setQuery(term);
    request<Place[]>("places", { query: term, center, radius }, setResults);
  }
  return <Panel title={near ? (near.title || "标记") + "周边" : "搜索地点"} left close={close}>
    <form className="row place-search" onSubmit={e => { e.preventDefault(); search(query); }}>
      <input ref={input} className="field" aria-label="地点关键词" disabled={busy} autoFocus maxLength={100} placeholder={near ? "超市、地铁站…" : "城市、小区、公司或地址"}
        value={query} onChange={e => setQuery(e.target.value)} />
      <button className="primary" disabled={busy || !query.trim()}><MagnifyingGlassIcon />搜索</button>
    </form>
    {near && <>
      <Track className="row actions">{[1000,3000].map(n => <button key={n} aria-pressed={radius === n}
        disabled={busy} onClick={() => { setRadius(n); setResults(undefined); preview(); }}>{n/1000} 公里内</button>)}</Track>
      <div className="row shortcuts">{Object.entries({超市:ShoppingCartIcon,地铁站:TrainIcon,公交站:BusIcon,
        餐馆:ForkKnifeIcon,公园:TreeIcon,医院:FirstAidKitIcon}).map(([s,Icon]) =>
        <button key={s} disabled={busy} onClick={() => search(s)}><Icon weight="duotone" />{s}</button>)}</div>
    </>}
    {busy && <small role="status"><SpinnerGapIcon className="spin" />正在搜索…</small>}
    {error && <small role="alert"><WarningCircleIcon />{error}</small>}
    {results && !results.length && <small>没有找到地点，试试更具体的名称或扩大范围。</small>}
    <div className="entries">{results?.map((place,i) => <div key={i} className="row result">
      <button className="place" title="在地图上预览" onClick={() => preview(place)}>
        <strong><PushPinIcon />{place.name}</strong><small>{center && "直线 " + meters(distance(center, place.point)) + " · "}{place.address}</small>
      </button>
      <button title="添加到草稿" aria-label={"添加" + place.name} onClick={() => add(place)}><PlusIcon /></button>
    </div>)}</div>
    {results && results.length > 0 && <small>点名称预览位置，点加号留在草稿中。</small>}
  </Panel>;
}
