import { useRef, useState, type ReactNode } from "react";
import {
  CheckIcon, CopySimpleIcon, DotsThreeIcon, EraserIcon, MagnifyingGlassIcon, NavigationArrowIcon,
  PencilLineIcon, TrashSimpleIcon, XIcon,
} from "@phosphor-icons/react";
import { Glass } from "./motion";
import { colors, type Mark, type Brush } from "./model";

export function Action({ label, title, children, onClick, danger }: {
  label: string; title?: string; children: ReactNode; onClick: () => void; danger?: boolean;
}) {
  return <button type="button" aria-label={label} title={title || label}
    className={danger ? "remove" : undefined} onClick={onClick}>{children}</button>;
}

function Palette({ color, choose }: { color?: string; choose: (color: string) => void }) {
  return <div className="row palette">
    {colors.map((value,i) => <button key={value} style={{backgroundColor:value}}
      aria-label={["松绿","蓝色","橘红","紫色","琥珀"][i]} aria-pressed={value === color}
      onClick={() => choose(value)}>{value === color && <CheckIcon weight="bold" />}</button>)}
  </div>;
}

function Widths({ width, choose }: { width?: Brush["width"]; choose: (width: Brush["width"]) => void }) {
  return <div className="row weights">
    {([2,4,8] as const).map((size,i) => <button key={size} aria-label={["细线","中线","粗线"][i]}
      aria-pressed={size === width} onClick={() => choose(size)}><i style={{width:size+2,height:size+2}} /></button>)}
  </div>;
}

export function Pens({ brush, setBrush, close }: { brush: Brush; setBrush: (next: Brush) => void; close: () => void }) {
  return <Glass className="row pens" role="toolbar" aria-label="画笔设置">
    <Palette color={brush.erase ? undefined : brush.color} choose={color => setBrush({...brush,color,erase:false})} />
    <Widths width={brush.erase ? undefined : brush.width} choose={width => setBrush({...brush,width,erase:false})} />
    <button aria-label="整笔橡皮擦" title="整笔橡皮擦" aria-pressed={brush.erase}
      onClick={() => setBrush({...brush,erase:!brush.erase})}><EraserIcon /></button>
    <Action label="结束绘制" onClick={close}><CheckIcon /></Action>
  </Glass>;
}

export function QuickEdit({ mark, save, cancel }: { mark: Mark; save: (name: string) => void; cancel: () => void }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);
  function finish(discard = false) {
    if (finished.current) return;
    finished.current = true;
    if (discard) cancel();
    else save(input.current?.value.trim() || "");
  }
  return <div className="row quick-edit" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) finish();
  }}>
    <textarea ref={input} autoFocus rows={mark.kind === "text" ? 3 : 1} defaultValue={mark.title} maxLength={100}
      aria-label="标注名称" placeholder={mark.kind === "text" ? "写下想法…" : "给标注起个名字…"}
      onFocus={e => e.target.select()} onKeyDown={e => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finish(); }
        if (e.key === "Escape") { e.stopPropagation(); finish(true); }
      }} />
    <Action label="完成" onClick={() => finish()}><CheckIcon weight="bold" /></Action>
  </div>;
}

export function SelectionBar({ items, rename, details, style, duplicate, remove, nearby, route, close }: {
  items: Mark[]; rename: () => void; details: () => void;
  style: (change: { color?: string; width?: Brush["width"] }) => void;
  duplicate: () => void; remove: () => void; nearby: () => void; route: () => void; close: () => void;
}) {
  const [paint, togglePaint] = useState(false);
  const one = items.length === 1 ? items[0] : undefined;
  const place = one && (one.kind === "pin" || one.kind === "text");
  const locked = items.some(m => m.kind === "route");
  const color = items.every(m => m.color === items[0].color) ? items[0].color : undefined;
  return <div className="selection-bar" role="toolbar" aria-label="选中对象">
    <div className="row commands">
      {!one && <span className="count">{items.length} 项</span>}
      {one && <Action label="改字" title="改字 · Enter" onClick={rename}><PencilLineIcon /></Action>}
      <button aria-label="颜色与线宽" title="颜色与线宽" aria-expanded={paint} onClick={() => togglePaint(!paint)}>
        <i className="tone" style={{backgroundColor:color || "#899697"}} />
      </button>
      {place && <>
        <Action label="搜周边" onClick={nearby}><MagnifyingGlassIcon /></Action>
        <Action label="从这里出发" onClick={route}><NavigationArrowIcon /></Action>
      </>}
      {!locked && <Action label="创建副本" title="创建副本 · Ctrl+D" onClick={duplicate}><CopySimpleIcon /></Action>}
      {one && <Action label="详细编辑" title="备注与详情" onClick={details}><DotsThreeIcon weight="bold" /></Action>}
      <Action label="删除标注" onClick={remove} danger><TrashSimpleIcon /></Action>
      <Action label="取消选择" onClick={close}><XIcon /></Action>
    </div>
    {paint && <div className="row paint-options">
      <Palette color={color} choose={color => style({color})} />
      {items.every(m => m.kind === "pen") &&
        <Widths width={items[0].width ?? 4} choose={width => style({width})} />}
    </div>}
    {!one && locked && <small>包含导航路线，整组选区的位置已固定</small>}
  </div>;
}
