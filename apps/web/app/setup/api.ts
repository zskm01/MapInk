export const localEdition = process.env.NEXT_PUBLIC_MAPINK_LOCAL === "1";
export type Group = "map" | "queries";
export type State = {map:boolean; queries:boolean; token:string; managed:Group[]; broken:boolean};

async function request<T>(signal?: AbortSignal, token?: string, data?: Record<string,string>): Promise<T> {
  const response = await fetch("/api/setup", {
    method:data ? "POST" : "GET", cache:"no-store", signal,
    headers:{"X-MapInk":token ?? "setup","Content-Type":"application/json"},
    body:data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "请重新打开设置。");
  return result;
}
export async function getState(signal?:AbortSignal):Promise<State> {
  if (localEdition) return request<State>(signal);
  const response = await fetch("/api/board/capabilities",{cache:"no-store",signal});
  if (!response.ok) throw new Error("暂时无法读取配置，请检查源码版白板后端是否已更新并启动。");
  const {map,queries} = await response.json();
  if (typeof map!=="boolean" || typeof queries!=="boolean") throw new Error("无法识别白板配置状态。");
  return {map,queries,managed:["map","queries"],broken:false,token:""};
}
export const preview = (token:string,key:string,code:string) =>
  request<{ticket:string}>(undefined,token,{action:"preview",group:"map",key,code});
export const update = (token:string,data:Record<string,string>) => request<State>(undefined,token,data);
export const explain = (error:unknown) => error instanceof Error && !(error instanceof TypeError) &&
  !(error instanceof SyntaxError) ? error.message : "无法连接本机服务，请检查 MapInk 启动窗口后重试。";
