type Motion = {
  press: (left: number) => void;
  follow: (left: number) => void;
  settle: (left: number) => void;
};

// Compare button centres in layout coordinates. Transforms on the pressed
// icon or the toolbar's entrance animation must not change the hit regions.
export function toolPosition(centres: number[], x: number, width: number, grab = 0, travel = width) {
  const clamp = (p: number) => Math.min(centres[centres.length - 1], Math.max(centres[0], p));
  const centre = clamp(x);
  let index = 0;
  for (let i = 1; i < centres.length; i++) {
    if (Math.abs(centre - centres[i]) < Math.abs(centre - centres[index])) index = i;
  }
  // Keep the original grip at first, then centre the lens under the pointer.
  // Crossing a button midpoint changes the preview, never the drag position.
  const offset = grab * Math.max(0, 1 - Math.abs(travel) / Math.max(width, 1));
  return { index, left: clamp(x - offset) - width / 2 };
}

export function bindToolDrag(host: HTMLElement, motion: Motion) {
  type Press = {
    id: number; x: number; y: number; start: HTMLButtonElement;
    buttons: HTMLButtonElement[]; centres: number[]; width: number;
    dragged: boolean; over?: HTMLButtonElement;
  };
  const doc = host.ownerDocument;
  const view = doc.defaultView!;
  let held: Press | undefined;
  let suppressClick = false;
  const active = () => host.querySelector<HTMLButtonElement>(":scope > button[aria-pressed=true]");

  function preview(s: Press, button?: HTMLButtonElement) {
    if (button === s.over) return;
    s.over?.removeAttribute("data-preview");
    button?.setAttribute("data-preview", "");
    s.over = button;
  }

  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0 || held) return;
    suppressClick = false;
    const start = e.target instanceof view.Element ? e.target.closest("button") : null;
    if (!start || start.parentElement !== host || start.disabled) return;
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>(":scope > button:enabled"));
    start.setPointerCapture(e.pointerId);
    held = {
      id: e.pointerId, x: e.clientX, y: e.clientY, start, buttons, dragged: false,
      width: start.offsetWidth, centres: buttons.map(b => b.offsetLeft + b.offsetWidth / 2),
    };
    host.setAttribute("data-held", "");
    preview(held, start);
    motion.press(start.offsetLeft);
  }

  function move(e: PointerEvent) {
    const s = held;
    if (!s || e.pointerId !== s.id) return;
    if (!s.dragged && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 4) return;
    s.dragged = true;
    const box = host.getBoundingClientRect();
    if (!box.width || e.clientY < box.top || e.clientY > box.bottom ||
        e.clientX < box.left || e.clientX > box.right) {
      if (s.over) motion.settle(active()?.offsetLeft ?? s.start.offsetLeft);
      preview(s);
      return;
    }
    const scale = host.offsetWidth / box.width;
    const local = (e.clientX - box.left) * scale;
    const grab = (s.x - box.left) * scale - s.start.offsetLeft - s.width / 2;
    const point = toolPosition(s.centres, local, s.width, grab, (e.clientX - s.x) * scale);
    preview(s, s.buttons[point.index]);
    motion.follow(point.left);
  }

  function finish(commit: boolean) {
    const s = held;
    if (!s) return;
    held = undefined;
    const current = active();
    const target = commit && s.over && !s.over.disabled ? s.over : current;
    suppressClick = !commit || s.dragged;
    host.removeAttribute("data-held");
    preview(s);
    if (s.start.hasPointerCapture(s.id)) s.start.releasePointerCapture(s.id);
    motion.settle((target ?? s.start).offsetLeft);
    // A tap keeps its native click, including the existing toggle behaviour.
    // A drag returning to the current tool must not toggle that tool off.
    if (s.dragged && target && target !== current) {
      target.focus({preventScroll:true});
      target.click();
    }
  }

  function up(e: PointerEvent) {
    if (e.pointerId !== held?.id) return;
    move(e);
    finish(true);
  }
  function interrupted(e: PointerEvent) {
    if (e.pointerId === held?.id) finish(false);
  }
  function cancel() { finish(false); }
  function key(e: KeyboardEvent) {
    if (!held || e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    cancel();
  }
  function click(e: MouseEvent) {
    // Pointer capture sends a compatibility click back to the starting button.
    // Keyboard and programmatic activation have detail zero.
    if (suppressClick && e.detail > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  const controller = new AbortController();
  const { signal } = controller;
  host.addEventListener("pointerdown", down, {signal});
  host.addEventListener("pointermove", move, {signal});
  host.addEventListener("pointerup", up, {signal});
  host.addEventListener("pointercancel", interrupted, {signal});
  host.addEventListener("lostpointercapture", interrupted, {signal});
  host.addEventListener("click", click, {capture:true,signal});
  view.addEventListener("keydown", key, {capture:true,signal});
  view.addEventListener("blur", cancel, {signal});
  view.addEventListener("resize", cancel, {signal});
  doc.addEventListener("visibilitychange", cancel, {signal});
  return { cancel, dispose() { controller.abort(); cancel(); } };
}
