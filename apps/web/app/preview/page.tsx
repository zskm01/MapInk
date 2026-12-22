"use client";
import { useEffect, useState, useRef } from "react";
import { loadMap, type MapObject } from "../components/amap";
import { startView } from "../board/model";
import { Glass } from "../board/motion";
import { explain, getState, localEdition, update } from "../setup/api";
import "../board/board.css";
import "../setup/setup.css";

export default function Preview() {
  const host = useRef<HTMLDivElement>(null);
  const [candidate, set] = useState<{ticket:string; token:string}>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    let view:MapObject|undefined;
    const ticket = location.hash.slice(1);
    if (!localEdition || !/^[\w-]{43}$/.test(ticket)) return;
    const controller = new AbortController();
    getState(controller.signal).then(async state => {
      const sdk = await loadMap("/preview-api/"+ticket);
      if (!active || !host.current) return;
      view = new sdk.Map(host.current,{zoom:12,center:[startView.center.lon,startView.center.lat]});
      set({ticket,token:state.token});
    }).catch(e => { if (active) fail(explain(e)); });
    return () => { active=false; controller.abort(); view?.destroy(); };
  }, []);
  async function finish(accept:boolean) {
    if (!candidate) { location.replace("/setup/#map"); return; }
    wait(true);
    try {
      await update(candidate.token,{action:accept?"confirm":"cancel",group:"map",ticket:candidate.ticket});
      location.replace(accept?"/setup/#connected":"/setup/#map");
    } catch (e) { fail(explain(e)); wait(false); }
  }
  return <main className="board onboarding">
    <Glass className="setup-card map-check"><section>
      <h1>能看到街道和地名吗？</h1>
      <p>请拖动下方地图，确认显示正常再保存。空白时检查网络、应用类型和配套安全密钥。预览保留 5 分钟。</p>
      <div ref={host} className="check-map" aria-label="底图预览"/>
      {error && <p role="alert">{error}</p>}
      <div className="setup-actions">
        <button className="primary" disabled={!candidate || !!error || busy} onClick={() => finish(true)}>看到了，保存底图</button>
        <button disabled={busy} onClick={() => error ? location.replace("/setup/#map") : finish(false)}>返回修改</button>
      </div>
    </section></Glass>
  </main>;
}
