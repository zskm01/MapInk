import type { Line } from "../components/amap";
import { distance, type Point } from "./model";

// Arc length, not vertex count, determines drawing speed. No overshoot past
// the destination. The map SDK handles projection during camera movement.
export function traceRoute(line: Line, points: Point[], path: number[][]) {
  const quiet = matchMedia("(prefers-reduced-motion: reduce)");
  // AMap reprocesses the full prefix at each setPath. Draw very dense
  // routes once at full fidelity instead of repeatedly rebuilding them.
  if (quiet.matches || document.hidden || path.length > 2000) {
    line.setPath(path);
    return;
  }
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i-1] + distance(points[i-1],points[i]));
  }
  const total = lengths[lengths.length-1];
  if (!(total > 0)) {
    line.setPath(path);
    return;
  }
  let frame = 0, segment = 1;
  let lastDraw = -Infinity;
  const duration = Math.min(1550, 510 + 12 * Math.sqrt(total));
  const start = performance.now();
  function stop() {
    cancelAnimationFrame(frame);
    quiet.removeEventListener("change",finish);
    document.removeEventListener("visibilitychange",finish);
  }
  function finish() {
    stop();
    line.setPath(path);
  }
  function draw(now: number) {
    const t = Math.max(0, (now-start)/duration);
    if (t >= 1) return finish();
    if (path.length > 500 && now - lastDraw < 32) {
      frame = requestAnimationFrame(draw);
      return;
    }
    lastDraw = now;
    const at = t*t*(3-2*t)*total;
    while (segment < path.length-1 && lengths[segment] <= at) segment++;
    const prev = segment-1;
    const ratio = (at-lengths[prev]) / (lengths[segment]-lengths[prev] || 1);
    const tip = path[prev].map((v,i) => v + (path[segment][i]-v)*ratio);
    line.setPath([...path.slice(0,segment),tip]);
    frame = requestAnimationFrame(draw);
  }
  quiet.addEventListener("change",finish);
  document.addEventListener("visibilitychange",finish);
  frame = requestAnimationFrame(draw);
  return stop;
}
