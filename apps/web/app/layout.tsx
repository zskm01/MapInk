import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "MapInk·地图白板",
  description: "在地图上标地点、画范围、写便签，比较出行路线。",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
