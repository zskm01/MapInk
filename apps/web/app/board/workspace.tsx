import { useEffect, useEffectEvent, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  ArrowArcLeftIcon, ArrowArcRightIcon, CaretDownIcon, CircleDashedIcon, HandIcon, ListBulletsIcon,
  MagnifyingGlassIcon, MapPinIcon, NoteIcon, PencilSimpleIcon, RulerIcon, PathIcon, MapTrifoldIcon, XIcon,
  SelectionIcon, CornersOutIcon, CornersInIcon, GearSixIcon,
} from "@phosphor-icons/react";
import {
  anchor, colors, distance, metric, names, type Brush, type Book, type Draft, type Mark,
  type Place, type Point, type Tool, type Stop, type RouteMark, modes,
} from "./model";
import { copies, editableTarget, toggle, type Clipboard } from "./edit";
import Canvas from "./canvas";
import { Drafts, Editor, Panel, Search } from "./panels";
import { Glass, Track } from "./motion";
import { Directions, Recalculate, TravelIcon } from "./directions";
import { applyTrip, connect, detachMissing, movement, pendingTrips, previousPlace, snapshot } from "./commute";
import { Action, Pens, QuickEdit, SelectionBar } from "./tools";
import { localEdition } from "../setup/api";
import { LessonCard } from "./lesson";
import { completed, lesson } from "./learning";

const tools = { move: HandIcon, select: SelectionIcon, pin: MapPinIcon, text: NoteIcon, pen: PencilSimpleIcon,
  circle: CircleDashedIcon, measure: RulerIcon, route: PathIcon };
function MarkIcon({mark}: {mark:Mark}) {
  const Icon = tools[mark.kind];
  return <Icon style={{color:mark.color}} weight="duotone" />;
}
const labels = { ...names, move: "移动", select: "框选" };
const hints = {
  move: "", select: "拖动框选，按住 Shift 可加选", pin: "点击地图放置标记", text: "点击地图贴便签", pen: "",
  circle: "点击地图确定圆心", measure: "选择起点，可直接点已有标记", route: "选择起点，可直接点已有标记",
};
type Open = "drafts" | "search" | "list" | "details" | "settings";
function pin(place: Place): Mark {
  return { id: crypto.randomUUID(), kind: "pin", title: place.name, note: place.address, color: colors[0], points: [place.point] };
}
function label(point: Point, kind: "pin" | "text"): Mark {
  return { id: crypto.randomUUID(), kind, title: "", note: "", color: colors[kind === "text" ? 4 : 0], points: [point] };
}

export default function Workspace({ draft, book, changeBook, patch, clipboard, copy,
  queries, practice, saved, startPractice, leavePractice }: {
  draft: Draft; book: Book; changeBook: Dispatch<SetStateAction<Book | undefined>>; patch: (change: Partial<Draft>) => void;
  clipboard?: Clipboard; copy: (c: Clipboard) => void;
  queries:boolean; practice:boolean; saved:boolean; startPractice:()=>void; leavePractice:()=>void;
}) {
  const [step, advance] = useState(0);
  const task = practice ? lesson(step,queries) : undefined;
  const [tool, setTool] = useState<Tool>("move");
  const [panel, open] = useState<Open>();
  const [selection, select] = useState<string[]>([]);
  const [writing, write] = useState<Mark>();
  const [notice, notify] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => notify(""), 1800);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [comparing, compare] = useState<string[]>([]);
  const [primary, highlight] = useState("");
  const [hidden, hide] = useState(false);
  const [pan, setPan] = useState(false);
  const [brush, setBrush] = useState<Brush>({ color:colors[0], width:4, erase:false });
  const [focus, locate] = useState<{ id: string }>();
  const [preview, show] = useState<Mark>();
  const [from, start] = useState<Stop>();
  const [to, end] = useState<Stop>();
  const [near, around] = useState<Mark>();
  const [past, undoStack] = useState<Mark[][]>([]);
  const [future, redoStack] = useState<Mark[][]>([]);
  const typing = useRef("");
  const shift = useRef(false);
  const clickTime = useRef(0);
  const lastPick = useRef<{ id: string; time: number } | null>(null);
  const { marks } = draft;
  const pending = pendingTrips(marks);
  const refreshes = queries ? [...new Set([...pending.values()].map(trip => JSON.stringify(trip)))] : [];
  const commutes = marks.filter((m): m is RouteMark => m.kind === "route" && !!m.plan.link);
  const compared = commutes.filter(m => comparing.includes(m.id));
  const shown = new Map<string,string>();
  for (const m of commutes) {
    if (pending.has(m.id)) continue;
    const link = m.plan.link!;
    const key = link.from + "/" + link.to;
    if (!shown.has(key) || primary === m.id || selection.includes(m.id)) shown.set(key,m.id);
  }
  const foreground = new Set(shown.values());
  const reference = compared.find(m => foreground.has(m.id)) ?? compared[0];
  const visible = commutes.length ? marks.filter(m => m.kind !== "route" || !m.plan.link || foreground.has(m.id)) : marks;
  function showCommutes(ids: string[]) {
    const routes = commutes.filter(m => ids.includes(m.plan.link!.from) || ids.includes(m.plan.link!.to));
    compare(routes.map(m => m.id));
    return routes.length;
  }
  const items = marks.filter(m => selection.includes(m.id));
  const selected = items.length === 1 ? items[0] : undefined;
  const hint = from ? tool === "circle" ? "点击圆周上的一点确定半径" : "选择终点，可直接点已有标记" : hints[tool];

  function reset(next: Tool = "move", panel?: Open) {
    start(undefined); end(undefined); select([]); open(panel); show(undefined); write(undefined);
    compare([]);
    setTool(next); around(undefined); typing.current = ""; lastPick.current = null;
  }
  function close() { reset(); }
  function change(next: Mark[], field = "") {
    if (task && completed(task,marks,next)) advance(step+1);
    if (!field || typing.current !== field) undoStack([...past.slice(-39), marks]);
    typing.current = field;
    redoStack([]);
    patch({ marks: detachMissing(next) });
  }
  function history(back: boolean) {
    const stack = back ? past : future;
    if (!stack.length) return;
    reset(tool === "pen" ? "pen" : "move");
    undoStack(back ? past.slice(0,-1) : [...past, marks]);
    redoStack(back ? [...future, marks] : future.slice(0,-1));
    patch({ marks: stack[stack.length-1] });
  }
  function update(mark: Mark) {
    const field = mark.title !== selected?.title ? "title" : mark.note !== selected.note ? "note" : "";
    change(marks.map(m => m.id === mark.id ? mark : m), field);
  }
  function add(mark: Mark, center = false) {
    change([...marks, mark]);
    close();
    select([mark.id]);
    if (center) locate({ id: mark.id });
  }
  function remove() {
    if (!selection.length) return;
    change(marks.filter(m => !selection.includes(m.id)));
    close();
  }
  function insert(source: Clipboard) {
    const same = source.draftId === draft.id;
    if (!source.marks.length) return;
    if (same && source.marks.some(m => m.kind === "route")) {
      notify("导航路线保留原坐标，可粘贴到其他草稿");
      return;
    }
    notify("");
    const next = copies(source.marks, draft.view.zoom, same);
    change([...marks, ...next]);
    close();
    select(next.map(m => m.id));
    if (!same) locate({ id: next[0].id });
  }
  function duplicate() { insert({ draftId: draft.id, marks: items }); }
  function draw(points: Point[]) {
    change([...marks, { id: crypto.randomUUID(), kind:"pen", points, title:"", note:"", color:brush.color, width:brush.width }]);
  }
  function pick(point: Point, mark?: Mark) {
    if (hidden || writing || pan || to || tool === "pen" || tool === "select") return;
    if (tool === "move") {
      if (preview && preview.id === mark?.id) { add(preview); return; }
      const last = lastPick.current;
      close();
      if (!mark) return;
      if (shift.current) { select(toggle(selection,mark.id)); return; }
      select([mark.id]);
      if (mark.kind === "route" && mark.plan.link) {
        highlight(mark.id);
        const link = mark.plan.link;
        compare(commutes.filter(m => m.plan.link?.from === link.from && m.plan.link?.to === link.to).map(m => m.id));
      } else showCommutes([mark.id]);
      if (last?.id === mark.id && clickTime.current - last.time < 450) write(mark);
      else lastPick.current = { id:mark.id, time:clickTime.current };
      return;
    }
    if (tool === "pin" || tool === "text") {
      close();
      write(label(point,tool));
      return;
    }
    const id = mark && (mark.kind === "pin" || mark.kind === "text") ? mark.id : undefined;
    if (!from) { start({ id, point, title: mark?.title || "起点" }); return; }
    if (distance(from.point, point) < 1) return;
    if (tool === "route") {
      end({ id, point, title: mark?.title || "终点" });
    } else {
      add({ id:crypto.randomUUID(), title:"", note:"", color:colors[0], points:[from.point,point], kind:tool });
    }
  }
  function previewMark(mark?: Mark) {
    show(mark);
    if (mark) locate({ id: mark.id });
  }
  function nearby() { if (!queries) { reset("move","settings"); return; } reset("move","search"); around(selected); }
  function route() {
    if (!queries) { reset("move","settings"); return; }
    if (!selected) return;
    reset("route");
    start({ id:selected.id, point:selected.points[0], title:selected.title || "起点" });
  }
  function focusMode() { close(); hide(!hidden); }
  function enterTool(key: Tool) {
    if (!queries && key === "route") { reset("move","settings"); return; }
    if (key === "pen") setBrush({ ...brush, erase:false });
    if (key === "select" && tool !== key) {
      reset(key);
      select(selection);
    } else reset(tool === key ? "move" : key);
  }

  const keydown = useEffectEvent((e: KeyboardEvent) => {
    if (e.isComposing) return;
    shift.current = e.shiftKey;
    if (e.key === "Escape") { hide(false); close(); return; }
    if (editableTarget(e.target) || hidden || writing) return;
    if (e.code === "Space" && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (e.target instanceof HTMLButtonElement && e.target.matches(":focus-visible") && tool === "move") return;
      e.preventDefault();
      setPan(true);
      return;
    }
    if (pan || e.altKey) return;
    if (e.metaKey || e.ctrlKey) {
      const key = e.key.toLowerCase();
      if (key === "z" || key === "y") {
        e.preventDefault();
        history(key === "z" && !e.shiftKey);
      } else if (!panel && !to) {
        if (key === "a" && marks.length) { e.preventDefault(); close(); select(marks.map(m => m.id)); }
        if (key === "d" && items.length) { e.preventDefault(); duplicate(); }
        if (key === "c" && items.length) { e.preventDefault(); copy({ draftId:draft.id, marks:items }); notify("已复制 " + items.length + " 项，可粘贴到其他草稿"); }
        if (key === "v" && clipboard) { e.preventDefault(); insert(clipboard); }
      }
      return;
    }
    if (panel || to) return;
    if (e.key === "Enter" && selected && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault(); write(selected);
    }
    if ((e.key === "Delete" || e.key === "Backspace") && items.length) { e.preventDefault(); remove(); }
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => keydown(e);
    const up = (e: KeyboardEvent) => {
      shift.current = e.shiftKey;
      if (e.code === "Space") setPan(false);
    };
    const release = () => { shift.current = false; setPan(false); };
    const outside = (e: PointerEvent) => {
      clickTime.current = e.timeStamp;
      shift.current = e.shiftKey;
      if (document.activeElement instanceof HTMLTextAreaElement &&
          document.activeElement.closest(".quick-edit") && e.target instanceof Element && !e.target.closest(".quick-edit")) {
        document.activeElement.blur();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    window.addEventListener("pointerdown", outside,true);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
      window.removeEventListener("pointerdown", outside,true);
    };
  }, []);

  const floating = writing ? {
    at:anchor(writing), inline:true,
    content:<QuickEdit key={writing.id} mark={writing} cancel={() => write(undefined)} save={title => {
      write(undefined);
      if (selected?.id === writing.id) {
        if (title !== selected.title) change(marks.map(m => m === selected ? {...m,title} : m));
      } else if (title || writing.kind === "pin") add({...writing,title});
    }} />
  } : items.length && !panel && tool === "move" && !pan ? {
    at:anchor(items[items.length-1]),
    content:<SelectionBar key={selection.join()} items={items} rename={() => write(selected)}
      details={() => open("details")} close={close} remove={remove} nearby={nearby} route={route}
      duplicate={duplicate} style={style => change(marks.map(m => selection.includes(m.id) ? {...m,...style} : m))} />
  } : undefined;

  const HintIcon = tools[tool];
  return <>
    <Canvas previous={reference && !panel && !hidden ? previousPlace(reference,pending.get(reference.id)) : undefined}
      view={draft.view} onView={view => patch({ view })} tool={tool} marks={preview ? [...visible,preview] : visible}
      selected={preview ? [preview.id] : selection} focus={focus} previewId={preview?.id} start={from?.point} end={to?.point}
      onPick={pick} onDraw={draw} brush={brush} hidden={hidden} pan={pan} floating={floating}
      onDouble={p => { if (!hidden && !pan && !panel && !writing && tool === "move") {
        close(); write(label(p,"text"));
      } }}
      onBox={(ids, extend) => { close(); select(extend ? [...new Set([...selection,...ids])] : ids); }}
      onErase={ids => change(marks.filter(m => !ids.has(m.id)))}
      onMove={(next,ids) => {
        const moved = new Map(next.map(m => [m.id,m]));
        close();
        change(marks.map(m => ids.includes(m.id) ? moved.get(m.id) ?? m : m));
        if (!showCommutes(ids)) select(ids);
      }} />
    <div className="recalcs" hidden={hidden}>
      {refreshes.map((key,order) => <Recalculate key={key} requestKey={key} order={order}
        resolve={result => changeBook(old => !old || old.active !== draft.id ? old : {
          ...old, drafts:old.drafts.map(d => d.id === draft.id ? {...d,marks:applyTrip(d.marks,key,result)} : d),
        })}
        detach={() => change(marks.map(m => m.kind === "route" && JSON.stringify(pending.get(m.id)) === key ? snapshot(m) : m))} />)}
    </div>
    {hidden ? <Glass className="restore">
      <Action label="显示工具" onClick={focusMode}><CornersInIcon /></Action>
    </Glass> : <>
    <div className="top">
      <Glass className="row identity">
        <button className="switch" aria-label="我的草稿" aria-expanded={panel === "drafts"} onClick={() => reset("move", panel === "drafts" ? undefined : "drafts")}>
          <span className="brand"><MapTrifoldIcon weight="duotone" /></span><strong>{draft.name || "未命名地图"}</strong><CaretDownIcon size={14} />
        </button>
        <button className="find" aria-label="搜索地点" aria-expanded={panel === "search"} onClick={() => reset("move", !queries ? "settings" : panel === "search" ? undefined : "search")}>
          <MagnifyingGlassIcon /><span>搜索地点</span>
        </button>
      </Glass>
      <Glass className="row history">
        <button title="撤销 (Ctrl+Z)" aria-label="撤销" disabled={!past.length} onClick={() => history(true)}><ArrowArcLeftIcon /></button>
        <button title="重做 (Ctrl+Shift+Z)" aria-label="重做" disabled={!future.length} onClick={() => history(false)}><ArrowArcRightIcon /></button>
        <button title="草稿内容" aria-label="草稿内容" aria-expanded={panel === "list"} onClick={() => reset("move", panel === "list" ? undefined : "list")}>
          <ListBulletsIcon /><span key={marks.length}>{marks.length}</span>
        </button>
        <button aria-label="设置与帮助" title="设置与帮助" aria-expanded={panel==="settings"}
          onClick={() => reset("move",panel==="settings"?undefined:"settings")}><GearSixIcon/></button>
        <Action label="隐藏工具" onClick={focusMode}><CornersOutIcon /></Action>
      </Glass>
    </div>
    {panel==="settings" && <Panel title="设置与帮助" close={close}>
      <strong>{localEdition?"安装版":"源码版"} · {queries?"高德地图服务":"搜索与路线尚未开启"}</strong>
      <small>{queries?"进入配置页会离开白板，撤销记录和未提交的预览不会保留。":"仍可使用标记、便签、画圈和测距。配置 Web 服务 Key 后可查询地点与路线。"}</small>
      <button className="primary" disabled={!saved} onClick={() => location.assign(queries?"/setup/":"/setup/#queries")}>
        {queries?"管理地图服务":"开启搜索与路线"}</button>
      <button disabled={!saved} onClick={startPractice}>新建练习稿，跟着学一次</button>
      {saved && <a href="/setup/#welcome">重看首次使用引导</a>}
      <button onClick={() => reset("move","drafts")}>我的草稿与备份</button>
      <a href="/status/" target="_blank" rel="noreferrer">运行状态与诊断 ↗</a>
      <small>{saved?"已保存到当前浏览器。":"请先完成草稿保存。"}</small>
    </Panel>}
    {task && !panel && !writing && !to && <LessonCard step={step} task={task} saved={saved}
      advance={advance} leave={leavePractice} drafts={() => { leavePractice(); reset("move","drafts"); }}/>}
    {panel === "drafts" && <Drafts book={book} draft={draft} change={changeBook} close={close}
      rename={name => patch({ name })} />}
    {panel === "list" && <Panel title={"草稿内容 · " + marks.length} close={close}>
      <div className="entries">{[...marks].reverse().map(m => <button key={m.id} disabled={pending.has(m.id)} onClick={() => {
        close(); select([m.id]); locate({ id: m.id });
        if (m.kind === "route" && m.plan.link) highlight(m.id);
      }}><MarkIcon mark={m} /><strong>{m.title || names[m.kind]}</strong><small>{pending.has(m.id) ? "待重算" : metric(m) || names[m.kind]}</small></button>)}</div>
      {!marks.length && <small>点击下方「标记」，在地图上放下第一个地点。</small>}
      <small>双击空白处贴便签，双击标注改字。按住空格可临时拖动地图。</small>
      <small>Shift 点选多项，Ctrl+C 复制，Ctrl+V 粘贴，Ctrl+D 创建副本。Mac 使用 ⌘。</small>
    </Panel>}
    {panel === "search" && <Search near={near} close={close} preview={p => previewMark(p && pin(p))} add={p => add(pin(p), true)} />}
    {panel === "details" && selected && <Editor key={selected.id} mark={selected} update={update} close={close}
      remove={remove} nearby={nearby} route={route} />}
    {from && to && <Directions from={from} to={to} close={close} preview={previewMark}
      reverse={() => { start(to); end(from); show(undefined); }}
      save={(m,choices) => {
        if (!choices) { add(m); return; }
        change(connect(marks,choices,from,to,colors[0]));
        close();
        highlight(m.id);
        compare(choices.map(c => c.route.id));
        notify("已关联 " + choices.length + " 种通勤方式");
      }} />}
    <div className="dock">
      {compared.length > 0 && !panel && !writing && <Track glass className="commute-strip" aria-label="通勤比较" role="group">
        {compared.map(m => <button key={m.id} disabled={pending.has(m.id)} aria-pressed={foreground.has(m.id)}
          title={m.title} onClick={() => { highlight(m.id); select([]); locate({id:m.id}); }}>
          <strong><TravelIcon mode={m.plan.mode} />{modes[m.plan.mode]} · {pending.has(m.id) ? "待重算" : Math.ceil(m.plan.duration_seconds/60) + " 分钟"}</strong>
          {!pending.has(m.id) && <small>{movement(m.plan) || "拖动端点重算"}</small>}
        </button>)}
        <Action label="收起通勤比较" onClick={() => compare([])}><XIcon /></Action>
      </Track>}
      {notice && <Glass className="copy-notice" role="status">{notice}</Glass>}
      {tool === "pen" && <Pens brush={brush} setBrush={setBrush} close={close} />}
      {hint && !to && <Glass key={hint} className="row hint" role="status"><HintIcon weight="duotone" />{hint}<button onClick={close} aria-label="取消"><XIcon /></button></Glass>}
      <Track glass className="tools" role="toolbar" aria-label="白板工具">
        {(Object.keys(tools) as Tool[]).map(key => {
          const Icon = tools[key];
          return <button key={key} data-lesson={task?.tool === key || undefined} aria-pressed={key === tool} onClick={() => enterTool(key)}
            title={key === "move" ? "拖动地图，双击空白处贴便签" : labels[key]}>
            <Icon weight={key === tool ? "fill" : "duotone"} />{labels[key]}
          </button>;
        })}
      </Track>
    </div>
    </>}
  </>;
}
