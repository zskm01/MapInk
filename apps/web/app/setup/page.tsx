"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRightIcon, ArrowSquareOutIcon, MapTrifoldIcon, MapPinIcon, NoteIcon, PathIcon } from "@phosphor-icons/react";
import { Glass } from "../board/motion";
import { backupText, openBook, storageKey } from "../board/model";
import { downloadDrafts } from "../board/storage";
import { explain, getState, localEdition, preview, update, type Group, type State } from "./api";
import "../board/board.css";
import "./setup.css";

type Step = Group | "welcome" | "features" | "settings" | "account" | "done";

function Illustration() {
  return <div className="atlas" aria-hidden="true">
    <svg viewBox="0 0 380 400" preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id="blocks" width="104" height="76" patternUnits="userSpaceOnUse" patternTransform="rotate(-23)">
          <rect width="96" height="69" rx="9" fill="#c7dcef"/>
          <path d="M46 0V69M0 32H96" stroke="#e8f3fc" strokeWidth="4"/>
        </pattern>
      </defs>
      <rect width="380" height="400" fill="url(#blocks)"/>
      <path d="M-10 330L97 279L120 338L20 390ZM244 0L298 119L380 81V0" fill="#a0d6bf"/>
      <path d="M-20 30C155 62 52 210 215 265S349 361 421 380" fill="none" stroke="#87c6f1" strokeWidth="43"/>
      <path d="M-25 252L414 62M103 -30L304 442" fill="none" stroke="white" strokeWidth="13"/>
      <path d="M100 284L83 243Q79 234 90 230L270 151L253 110" fill="none" stroke="#175fd6" strokeWidth="7" strokeLinecap="round"/>
      <circle cx="100" cy="284" r="10" fill="#1861da" stroke="white" strokeWidth="5"/>
      <path d="M253 111Q233 89 233 78A20 20 0 1 1 273 78Q273 89 253 111Z" fill="#1659c9" stroke="white" strokeWidth="4"/>
      <circle cx="253" cy="78" r="6" fill="white"/>
    </svg>
    <span>周六，沿河走走</span>
  </div>;
}

function credentials(group:Group) {
  return group === "map" ? "Web端（JS API）" : "Web 服务";
}

export default function Setup() {
  const [state, setState] = useState<State>();
  const [step, go] = useState<Step>("welcome");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [verified, verify] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getState(controller.signal).then(s => {
      setState(s);
      if (location.hash === "#welcome") go("welcome");
      else if (localEdition && location.hash === "#connected" && s.map) go(s.queries ? "done" : "queries");
      else if (location.hash === "#map") go("map");
      else if (location.hash === "#queries") go("queries");
      else if (s.map || s.broken || (localEdition && s.managed.includes("map"))) go("settings");
      history.replaceState(null,"","/setup/");
    }).catch(e => { if (!controller.signal.aborted) fail(explain(e)); });
    return () => controller.abort();
  }, []);
  function change(next:Step) { fail(""); go(next); }
  function exportAll() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) { fail("当前浏览器还没有草稿。"); return; }
      downloadDrafts(backupText(openBook(raw)));
    } catch { fail("请返回首页查看草稿恢复提示。"); }
  }
  async function submit(e:FormEvent<HTMLFormElement>,group:Group) {
    e.preventDefault();
    if (!state || busy) return;
    const form = e.currentTarget;
    const fields = new FormData(form);
    const key = String(fields.get("key")).trim();
    wait(true); fail("");
    try {
      if (group === "map") {
        const result = await preview(state.token,key,String(fields.get("code")).trim());
        form.reset();
        location.replace("/preview/#"+result.ticket);
        return;
      }
      setState(await update(state.token,{action:"test-save",group,key}));
      form.reset(); verify(true); change("done");
    } catch (reason) { fail(explain(reason)); }
    finally { wait(false); }
  }
  async function remove(group:Group) {
    if (!state || !confirm("移除此设备的 "+credentials(group)+" 配置？以后需要重新填写。草稿不会删除。")) return;
    wait(true); fail("");
    try {
      setState(await update(state.token,{action:"remove",group}));
      if (group === "queries") verify(false);
    } catch (e) { fail(explain(e)); }
    finally { wait(false); }
  }
  const next = (label:string,to:Step,primary=false) => <button disabled={busy} className={primary?"primary":""}
    onClick={() => change(to)}>{label}{primary && <ArrowRightIcon/>}</button>;
  const enter = (tutorial=false) => <button className="primary" onClick={() => location.replace(tutorial?"/#learn":"/")}>
    {tutorial?"跟着做一张地图":"进入白板"}<ArrowRightIcon/></button>;
  const platform = <a href="https://console.amap.com/" target="_blank" rel="noreferrer">打开高德控制台 <ArrowSquareOutIcon/></a>;
  function configure(s:State,group:Group) {
    const map = group==="map";
    return <>
      <small>{map?"02　/　03　·　地图显示":"03　/　03　·　可选功能"}</small>
      <h1>{map?"连接高德底图":"开启搜索与路线"}</h1>
      {!localEdition ? <>
        <p>{platform}，在「我的应用」里添加 <b>{credentials(group)}</b> 类型的 Key。</p>
        <p>源码版使用项目根目录的 .env。{map?"填写 AMAP_WEB_JS_KEY 和配套的 AMAP_WEB_JS_SECURITY_CODE。":"填写 AMAP_WEB_SERVICE_KEY。"}</p>
        <p>修改后重启源码版后端，再重新检查。安装版的加密配置独立保留。</p>
        <div className="setup-actions"><button onClick={() => location.reload()}>重新检查</button>
          {map && next("查看搜索与路线配置","queries")}{s.map && enter()}</div>
      </> : s.managed.includes(group) || s.broken ? <p>此配置由外部管理或无法读取，请在设置中查看详情。</p> :
        <form key={group} autoComplete="off" onSubmit={e => submit(e,group)}>
          <p>{platform}，在「我的应用」里{map?"选择应用":"选中同一个应用"}，点击「添加 Key」。服务平台选 <b>{credentials(group)}</b>。</p>
          <a href={map?"https://lbs.amap.com/api/javascript-api-v2/prerequisites":"https://lbs.amap.com/api/webservice/create-project-and-key"} target="_blank" rel="noreferrer">查看官方图文步骤 ↗</a>
          <label>{credentials(group)} Key<input required className="field" autoComplete="off" name="key" type="password" maxLength={128} placeholder={map?"粘贴地图 Key":"填写另一枚 Web 服务 Key"}/></label>
          {map && <label>配套安全密钥<input required className="field" type="password" name="code" maxLength={128} autoComplete="off" placeholder="与上面的 Key 在同一行"/></label>}
          <p>{map?"预览会连接高德。看到地图后再确认保存，原配置在此之前保持不变。":"将向高德搜索一次「天安门」，可能消耗额度。成功后保存，路线权限在实际查询时确认。"}</p>
          <button disabled={busy} className="primary" type="submit">{busy?"正在连接…":map?"预览地图":"测试搜索并保存"}<ArrowRightIcon/></button>
        </form>}
      <div className="setup-actions">{next("返回",s.map?"settings":"account")}
        {!map && s.map && next("稍后配置","done")}</div>
    </>;
  }
  return <main className="board onboarding">
    <Glass className="setup-card">
      <Illustration/>
      <section>
        <div className="setup-logo"><MapTrifoldIcon weight="duotone"/> MapInk</div>
        {!state ? !error && <p>正在检查本机配置…</p> : <>
            {step === "welcome" && <>
              <h1>从一个地点开始</h1>
              <p>把住处、公司和沿途想去的地方标在一起。画出几种走法，看看哪一条更适合你。</p>
              <p>草稿留在当前浏览器。使用地图需要自己的高德开发者账号，密钥保存在这台电脑上。</p>
              <div className="setup-actions">{state.map ? enter() : next("开始设置","account",true)}{next(state.map?"查看配置":"已有 Key",state.map?"settings":"map")}</div>
              {next("先看看能做什么","features")}
            </>}
            {step === "features" && <>
              <h1>试着规划一趟下班路</h1>
              <p><MapPinIcon/> 点一下，在公司附近标出地铁站。</p>
              <p><NoteIcon/> 双击空白处，写下「周五去看看」。</p>
              <p><PathIcon/> 选两个地点，对比步行、公交和骑行。</p>
              <div className="setup-actions">{next("开始设置","account",true)}{next("返回","welcome")}</div>
            </>}
            {step === "account" && <>
              <small>01　/　03　·　准备账号</small><h1>创建一个高德应用</h1>
              <ol><li>{platform}，注册或登录并按要求完成开发者认证。</li>
                <li>选择「应用管理」里的「我的应用」，点击「创建新应用」。名称可填 MapInk。</li>
                <li>保留控制台标签页，回到这里。已有应用可直接继续。</li></ol>
              <p>MapInk 不需要你的高德密码。使用范围和费用以<a href="https://lbs.amap.com/pages/terms/" target="_blank" rel="noreferrer">高德服务协议</a>为准。</p>
              <div className="setup-actions">{next("添加地图 Key","map",true)}{next("返回","welcome")}</div>
            </>}
            {(step==="map" || step==="queries") && configure(state,step)}
            {step==="done" && <>
              <h1>可以开始画了</h1><p>底图已配置。{verified?"搜索测试成功，路线尚未测试。":state.queries?"地点和路线已配置。":"搜索与路线可稍后在设置中开启。"}</p>
              <p>练习会新建一张独立草稿，已有内容会保留。</p>
              <div className="setup-actions">{enter(true)}{enter()}</div>
            </>}
            {step==="settings" && <>
              <h1>地图服务</h1>
              {state.broken && <p role="alert">无法读取本机密钥文件。请切回安装时的 Windows 账号，保留原配置文件。草稿仍可导出。</p>}
              {!localEdition && <p>源码版使用环境变量或项目 .env。网页不会改写这些配置，也不会读取安装版的加密文件。</p>}
              {localEdition && state.managed.includes("map") && !state.map && <p role="alert">外部底图配置缺少 Key 或配套安全密钥。请补齐这两项，或移除外部覆盖后重新启动本机版。</p>}
              {(["map","queries"] as const).map(g => <div className="service-row" key={g}>
                <strong>{g==="map"?"高德底图":"搜索与路线"}</strong>
                <small>{state[g]?"已配置":"缺少配置"}</small>
                {!localEdition ? next("配置说明",g) : state.managed.includes(g)?<small>由环境变量或 .env 管理</small>:!state.broken && <>
                  {next(state[g]?"修改":"配置",g)}
                  {state[g] && <button disabled={busy} onClick={() => remove(g)}>移除</button>}</>}
              </div>)}
              <p>修改后请从这里重新进入白板。其他已打开的页面请先保存再刷新。搜索词和出行坐标会发送给高德。</p>
              {state.map && enter()}
            </>}
            <div className="setup-links">
              {step!=="settings" && next("配置管理","settings")}
              {step==="settings" && next("申请教程","account")}
              <button disabled={busy} onClick={exportAll}>导出草稿</button>
              <a href="/status/" target="_blank" rel="noreferrer">运行状态</a>
            </div>
          </>}
        {error && <div role="alert">{error} <button onClick={() => location.reload()}>重新读取</button></div>}
      </section>
    </Glass>
  </main>;
}
