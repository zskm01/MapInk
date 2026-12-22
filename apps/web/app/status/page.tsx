"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { localEdition } from "../setup/api";
type Readiness = { service: string; status: string; database?: string; migration?: string; map?: string; queries?: string };
export default function StatusPage() {
  const [state, setState] = useState<Readiness | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/health/ready", { signal: controller.signal })
      .then(async (response) => {
        const body: Readiness = await response.json();
        if (body.service !== "mapink-api") throw new Error("Unexpected service");
        setState(body);
      })
      .catch((reason: Error) => { if (reason.name !== "AbortError") setError(true); });
    return () => controller.abort();
  }, []);
  return <main className="status-page">
    <Link href="/">← 返回地图白板</Link><h1>{localEdition?"本机运行状态":"开发环境状态"}</h1>
    <a href="/setup/">管理地图服务</a>
    <p>地图白板 · 草稿保存在当前浏览器。配置状态不代表高德服务实际可用。</p>
    <div role="status" aria-live="polite">
      {error ? <p>后端暂不可用，请运行项目根目录的启动脚本。</p> : !state ? <p>正在检查后端…</p> : <dl>
        <dt>前端模式</dt><dd>{process.env.NODE_ENV === "development" ? "开发模式 · 热更新已开启" : "生产模式"}</dd>
        <dt>后端服务</dt><dd>{state.service}</dd>
        {state.map ? <>
          <dt>高德底图</dt><dd>{state.map === "configured" ? "已配置" : "未配置"}</dd>
          <dt>地点与路线</dt><dd>{state.queries === "configured" ? "已配置" : "未配置"}</dd>
        </> : <>
        <dt>数据库 / PostGIS</dt><dd>{state.database === "ready" ? "已连接" : "未就绪"}</dd>
        <dt>数据库迁移</dt><dd>{state.migration === "ready" ? "已更新" : "未就绪"}</dd>
        </>}
        <dt>整体状态</dt><dd>{state.status === "ready" ? "基础服务就绪" : "需要处理"}</dd>
      </dl>}
    </div>
  </main>;
}
