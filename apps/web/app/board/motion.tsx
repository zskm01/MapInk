import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type RefObject } from "react";
import { useRefraction } from "./_glisse/refraction";
import { createSpring } from "./_glisse/spring";
import { liquidShape } from "./liquid";
import { bindToolDrag } from "./tool-drag";

type Props = ComponentPropsWithoutRef<"div">;

// Move the light, never the hit targets. The opposite edge carries a fainter
// reflection. Normalised coordinates also work on scrollable sheets.
export function useGlass(ref: RefObject<HTMLElement | null>, surface: "control" | "sheet" | "static" = "control") {
  // Only one sheet is open. Share one lens across its list, including tall results.
  useRefraction(surface === "static" ? null : ref, false, true, surface === "sheet" ? 320_000 : undefined);
  useLayoutEffect(() => {
    if (surface === "static") return;
    const el = ref.current!;
    const quiet = matchMedia("(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce)");
    let frame = 0, x = 0, y = 0;
    const paint = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const percent = (n: number) => Math.min(100, Math.max(0, n * 100)).toFixed(1) + "%";
      el.style.setProperty("--light-x", percent((x - box.left) / box.width));
      el.style.setProperty("--light-y", percent((y - box.top) / box.height));
      el.toggleAttribute("data-lit", true);
    };
    const follow = (e: PointerEvent) => {
      if (quiet.matches) return;
      x = e.clientX;
      y = e.clientY;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      el.removeAttribute("data-lit");
    };
    const release = (e: PointerEvent) => { if (e.pointerType !== "mouse") clear(); };
    el.addEventListener("pointermove", follow);
    el.addEventListener("pointerdown", follow);
    el.addEventListener("pointerleave", clear);
    el.addEventListener("pointercancel", clear);
    el.addEventListener("pointerup", release);
    quiet.addEventListener("change", clear);
    return () => {
      clear();
      quiet.removeEventListener("change", clear);
      el.removeEventListener("pointermove", follow);
      el.removeEventListener("pointerdown", follow);
      el.removeEventListener("pointerleave", clear);
      el.removeEventListener("pointercancel", clear);
      el.removeEventListener("pointerup", release);
    };
  }, [ref, surface]);
}

export function Glass({className, ...props}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useGlass(ref);
  return <div {...props} ref={ref} className={"lg-glass float " + className} />;
}

export function Track({children, className, glass, lightweight, ...props}: Props & { glass?: boolean; lightweight?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Fit the optics to the resting size. Stretch the fitted surface inside
  // the moving silhouette instead of generating a new SVG filter per frame.
  const pane = useRef<HTMLSpanElement>(null);
  useRefraction(lightweight ? null : pane);
  useLayoutEffect(() => {
    const lens = ref.current!;
    const host = lens.parentElement!;
    const tools = host.classList.contains("tools");
    const px = (prop: string, value: number) => lens.style.setProperty(prop, value + "px");
    let front = 0, tail = 0, width = 0, height = 0, limit = 0;
    const size = (axis: "x" | "y", value: number) => {
      const base = axis === "x" ? width : height;
      px(axis === "x" ? "--w" : "--h", value);
      lens.style.setProperty("--scale-" + axis, String(base ? value / base : 1));
    };
    const y = createSpring(0, 540, 38, n => px("--y", n));
    const w = createSpring(0, 540, 43, n => size("x", n));
    const h = createSpring(0, 540, 43, n => size("y", n));
    const flow = () => {
      const shape = liquidShape(front, tail, width, height);
      px("--x", shape.left);
      size("x", shape.width);
      lens.style.setProperty("--contour", shape.clip);
      lens.style.setProperty("--crest", shape.shine + "%");
    };
    const bound = (n: number) => Math.max(0, Math.min(limit, n));
    const x = createSpring(0, tools ? 640 : 540, tools ? 46 : 38, n => {
      if (!tools) return px("--x", n);
      front = bound(n);
      flow();
    });
    const wake = tools ? createSpring(0, 275, 26, n => { tail = bound(n); flow(); }) : null;
    const glide = (left: number, snap = false) => {
      x.set(left, snap);
      wake?.set(left, snap);
    };
    const drag = tools ? bindToolDrag(host, {
      press: left => glide(left),
      follow: left => {
        // Keep the leading end under direct control and let the rear
        // retain momentum. On release both ends return to their springs.
        x.set(left, true);
        wake?.set(left);
      },
      settle: left => glide(left),
    }) : undefined;
    let previous: HTMLElement | null = null;
    let geometry = "";
    const sync = () => {
      const target = host.querySelector<HTMLElement>(":scope > button[aria-pressed=true]");
      lens.hidden = !target;
      if (!target) { drag?.cancel(); previous = null; return; }
      const {offsetLeft:left, offsetTop:top, offsetWidth:across, offsetHeight:down} = target;
      const next = [left,top,across,down].join();
      if (next === geometry && target === previous) return;
      const snap = !previous || target === previous || (tools && (across !== width || down !== height));
      drag?.cancel();
      width = across;
      height = down;
      if (tools) limit = host.clientWidth - width;
      px("--pane-w", width);
      px("--pane-h", height);
      // Both springs keep their velocity on interruption. Resizing and
      // reduced motion settle both ends at the same button immediately.
      glide(left,snap);
      y.set(top,snap);
      if (!tools) w.set(width,snap);
      h.set(height,snap);
      previous = target;
      geometry = next;
    };
    const sizes = new ResizeObserver(sync);
    const observe = () => {
      sizes.disconnect();
      sizes.observe(host);
      host.querySelectorAll(":scope > button").forEach(button => sizes.observe(button));
      sync();
    };
    const changes = new MutationObserver(records => {
      if (records.some(r => r.type === "childList")) observe();
      else sync();
    });
    changes.observe(host, {childList:true, subtree:true, attributes:true, attributeFilter:["aria-pressed"]});
    const quiet = matchMedia("(prefers-reduced-motion: reduce)");
    const settle = () => { previous = null; sync(); };
    quiet.addEventListener("change",settle);
    observe();
    return () => {
      quiet.removeEventListener("change",settle);
      changes.disconnect(); sizes.disconnect();
      drag?.dispose();
      [x,y,w,h,wake].forEach(s => s?.stop());
    };
  }, []);
  const content = <><span className="lens" aria-hidden="true" ref={ref}>
    <span className="lens-glass" ref={pane} />
  </span>{children}</>;
  const classes = "track " + className;
  return glass
    ? <Glass {...props} className={"row " + classes}>{content}</Glass>
    : <div {...props} className={classes}>{content}</div>;
}
