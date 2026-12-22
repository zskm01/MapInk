export type LngLat = { getLng(): number; getLat(): number };
export type Overlay = {
  setMap(map: MapObject | null): void;
  on(event: string, callback: (event: { lnglat: LngLat }) => void): void;
};
export type Pixel = { getX(): number; getY(): number };
export type Marker = Overlay & { getPosition(): LngLat; setPosition(position: number[]): void };
export type Line = Overlay & { setPath(path: number[][]): void };
export type Ring = Overlay & { setCenter(position: number[]): void; setRadius(meters: number): void };
export type MapObject = {
  destroy(): void;
  setZoomAndCenter(zoom: number, center: number[], immediately?: boolean): void;
  setFitView(overlays: Overlay[], immediately: boolean, padding: number[], maxZoom: number): void;
  getCenter(): LngLat;
  lngLatToContainer(position: LngLat): Pixel;
  off: Overlay["on"];
  getZoom(): number;
  zoomIn(): void;
  zoomOut(): void;
  add(layer: object): void;
  remove(layer: object): void;
  containerToLngLat(pixel: object): LngLat;
  on: Overlay["on"];
};
export type SDK = {
  Map: new (element: HTMLElement, options: object) => MapObject;
  TileLayer?: { Traffic?: new (options: object) => object };
  Marker: new (options: object) => Marker;
  Polyline: new (options: object) => Line;
  Circle: new (options: object) => Ring;
  Pixel: new (x: number, y: number) => object;
  LngLat: new (lon: number, lat: number) => LngLat;
};
declare global { interface Window { AMap?: SDK; _AMapSecurityConfig?: { serviceHost: string } } }

let sdkPromise: Promise<SDK> | undefined;
export function loadMap(prefix = ""): Promise<SDK> {
  if (window.AMap) return Promise.resolve(window.AMap);
  if (!sdkPromise) sdkPromise = new Promise<SDK>((resolve, reject) => {
    fetch(prefix + "/api/map-config").then(async r => {
      if (!r.ok) throw new Error("地图配置暂不可用");
      const config = await r.json() as { key: string };
      window._AMapSecurityConfig = { serviceHost: window.location.origin + prefix + "/_AMapService" };
      const script = document.createElement("script");
      script.src = "https://webapi.amap.com/maps?v=2.0&key=" + encodeURIComponent(config.key);
      const timer = setTimeout(() => reject(new Error("地图加载超时，请检查网络后刷新")), 20000);
      script.onload = () => { clearTimeout(timer); if (window.AMap) resolve(window.AMap); else reject(new Error("地图初始化失败")); };
      script.onerror = () => { clearTimeout(timer); reject(new Error("地图加载失败，请检查网络后刷新")); };
      document.head.append(script);
    }).catch(reject);
  }).catch((reason: unknown) => {
    sdkPromise = undefined;
    throw reason;
  });
  return sdkPromise;
}
