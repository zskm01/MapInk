import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const map = (page: Page) => page.getByRole("region", { name: "高德地图" });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/board/capabilities", route => route.fulfill({json:{map:true,queries:true}}));
  await page.addInitScript(() => {
    class Overlay {
      setMap() {}
      on() {}
      setPath(path:number[][]) {
        const host = document.querySelector<HTMLElement>(".board-map")!;
        const paths = JSON.parse(host.dataset.paths || "[]");
        paths.push(path);
        host.dataset.paths = JSON.stringify(paths);
      }
      setPosition() {}
      setRadius() {}
    }
    Object.assign(window, { AMap: {
      TileLayer: {Traffic:class {}},
      Map: class {
        constructor(private host: HTMLElement) { host.dataset.ready = "true"; }
        on(name: string, cb: (event: object) => void) {
          const handler = (event: MouseEvent) => cb({
            lnglat: this.containerToLngLat({x:event.clientX,y:event.clientY}),
          });
          if (name === "click") this.host.onclick = handler;
          if (name === "dblclick") this.host.ondblclick = handler;
        }
        off() {}
        add() { this.host.dataset.traffic = "on"; }
        remove() { this.host.dataset.traffic = "off"; }
        containerToLngLat(p: {x:number;y:number}) {
          return {getLng: () => 120 + p.x/10000, getLat: () => 31.53 - p.y/10000};
        }
        lngLatToContainer(p: {lon:number;lat:number}) {
          return { getX: () => (p.lon-120)*10000, getY: () => (31.53-p.lat)*10000 };
        }
        destroy() {}
        setFitView() {}
      },
      Marker: class {
        constructor(private options:{position:number[];content:HTMLElement}) {}
        private listeners: Record<string, () => void> = {};
        private move = (e:Event) => {
          if (this.options.content.textContent !== "起点") return;
          this.options.position = (e as CustomEvent).detail;
          this.listeners.dragend?.();
        };
        on(key:string, cb:()=>void) { this.listeners[key] = cb; }
        getPosition() { return {getLng:()=>this.options.position[0],getLat:()=>this.options.position[1]}; }
        setPosition(next:number[]) {this.options.position = next;}
        setMap(map:object|null) {
          if (map) window.addEventListener("test-move-origin",this.move);
          else window.removeEventListener("test-move-origin",this.move);
        }
      }, Polyline: Overlay, Circle: Overlay,
      LngLat: class { constructor(public lon: number, public lat: number) {} },
      Pixel: class { constructor(public x: number, public y: number) {} },
    } });
  });
  await page.goto("/");
  await expect(map(page)).toHaveAttribute("data-ready", "true");
});

test("independent drafts, copy, undo and reload", async ({ page }) => {
  await expect(page).toHaveTitle("MapInk·地图白板");
  await button(page, "标记").click();
  await map(page).click();
  await page.getByLabel("标注名称").fill("住处");
  await button(page, "完成").click();
  await button(page, "我的草稿").click();
  await button(page, "复制").click();
  await button(page, "草稿内容").click();
  await page.getByRole("button", { name: /住处/ }).click();
  await button(page, "删除标注").click();
  await button(page, "撤销").click();
  await button(page, "重做").click();
  await page.reload();
  await button(page, "草稿内容").click();
  await expect(page.getByText(/放下第一个地点/)).toBeVisible();
  await button(page, "我的草稿").click();
  await page.getByRole("button", { name: /我的地图.*1 项/ }).click();
  await button(page, "草稿内容").click();
  await expect(page.getByRole("button", { name: /住处/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("local backup previews without writing, restores a copy and rejects a broken file", async ({page}) => {
  await button(page,"我的草稿").click();
  await page.getByText("备份与恢复",{exact:true}).click();
  const file = page.waitForEvent("download");
  await button(page,"导出全部").click();
  const download = await file;
  expect(download.suggestedFilename()).toMatch(/^MapInk-.*[.]json$/);
  const backup = await download.path();
  const input = page.getByLabel("选择草稿备份");
  await input.setInputFiles(backup);
  await expect(page.getByText("待导入 · 1 张草稿")).toBeVisible();
  await button(page,"取消导入").click();
  await expect(page.getByText("我的地图 · 恢复")).toHaveCount(0);
  await input.setInputFiles(backup);
  await button(page,"追加副本").click();
  await expect(page.getByText("我的地图 · 恢复")).toBeVisible();
  await input.setInputFiles({name:"bad.json",mimeType:"application/json",buffer:Buffer.from("{}")});
  await expect(page.getByRole("alert")).toContainText("现有草稿未改动");
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem("mapink.board.v1") || "{}").drafts?.length)).toBe(2);
  await page.reload();
  await button(page,"我的草稿").click();
  await expect(page.getByText("我的地图 · 恢复")).toHaveCount(1);
});

test("broken storage stays untouched and allows a raw download", async ({page}) => {
  await page.evaluate(() => localStorage.setItem("mapink.board.v1","broken"));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("无法打开本地草稿");
  const file = page.waitForEvent("download");
  await button(page,"下载原始数据").click();
  expect((await file).suggestedFilename()).toMatch(/^MapInk-raw-.*\.txt$/);
  expect(await page.evaluate(() => localStorage.getItem("mapink.board.v1"))).toBe("broken");
});

test("distance is local, route is saved explicitly", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/board/route", async route => {
    calls++;
    const { origin, destination } = route.request().postDataJSON();
    await route.fulfill({ json: {
      mode: "walking", duration_seconds: 1200, distance_meters: 1500, instructions: ["向东"],
      fetched_at: "2026-12-20T05:00:00Z", polyline: [origin, destination],
    } });
  });
  for (const tool of ["测距", "路线"]) {
    await button(page, tool).click();
    await map(page).click({ position: { x: 310, y: 300 } });
    await map(page).click({ position: { x: 410, y: 300 } });
    if (tool === "测距") await button(page, "详细编辑").click();
    await expect(page.getByText(/直线 94\d 米/)).toBeVisible();
  }
  expect(calls).toBe(0);
  await button(page, "查询高德路线").click();
  await button(page, "保存到地图").click();
  expect(calls).toBe(1);
  await page.reload();
  await button(page, "草稿内容").click();
  await expect(page.getByText(/步行 · 1.50 公里 · 约 20 分钟/)).toBeVisible();
});

test("a late search cannot add places to a new draft", async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/board/places", async route => {
    await wait;
    await route.fulfill({ json: [{ name: "迟到的结果", address: "", point: { lon: 120, lat: 31 } }] });
  });
  await button(page, "搜索地点").click();
  await page.getByLabel("地点关键词").fill("测试");
  await button(page, "搜索").click();
  await expect(page.getByText("正在搜索…")).toBeVisible();
  await button(page, "我的草稿").click();
  await button(page, "新建").click();
  release();
  await button(page, "草稿内容").click();
  await expect(page.getByText(/放下第一个地点/)).toBeVisible();
  await expect(page.getByText("迟到的结果")).toHaveCount(0);
});

test("double-click writes in place, duplicates undo atomically, clean view is reversible", async ({page}) => {
  await map(page).dblclick({position:{x:600,y:300}});
  await page.getByLabel("标注名称").fill("晚上来看一眼");
  await page.keyboard.press("Enter");
  await expect(button(page,"详细编辑")).toBeVisible();
  await expect(page.getByLabel("备注")).toHaveCount(0);
  await page.keyboard.press("Control+d");
  await expect(button(page,"草稿内容")).toHaveText("2");
  await page.keyboard.press("Control+z");
  await expect(button(page,"草稿内容")).toHaveText("1");
  await button(page,"隐藏工具").click();
  await expect(button(page,"画笔")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page,"画笔")).toBeVisible();
});

test("pen stays active, erases whole strokes and box selection edits together", async ({page}) => {
  async function drag(x:number,y:number,endX:number,endY:number) {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(endX,endY,{steps:12});
    await page.mouse.up();
  }
  await button(page,"画笔").click();
  await button(page,"粗线").click();
  await drag(300,200,500,200);
  await drag(300,300,500,300);
  await expect(button(page,"草稿内容")).toHaveText("2");
  await button(page,"整笔橡皮擦").click();
  await drag(400,140,400,230);
  await expect(button(page,"草稿内容")).toHaveText("1");
  await button(page,"撤销").click();
  await button(page,"框选").click();
  await drag(250,150,550,350);
  await expect(page.getByText("2 项",{exact:true})).toBeVisible();
  await button(page,"删除标注").click();
  await expect(button(page,"草稿内容")).toHaveText("0");
  await button(page,"撤销").click();
  await expect(button(page,"草稿内容")).toHaveText("2");
});

test("copy to another draft at original coordinates, cancel empty note", async ({page}) => {
  await button(page,"便签").click();
  await map(page).click();
  await page.keyboard.press("Escape");
  await expect(button(page,"草稿内容")).toHaveText("0");
  await button(page,"标记").click();
  await map(page).click();
  await page.getByLabel("标注名称").fill("超市");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+c");
  await button(page,"我的草稿").click();
  await button(page,"新建").click();
  await page.keyboard.press("Control+v");
  await expect(button(page,"草稿内容")).toHaveText("1");
  await button(page,"草稿内容").click();
  await expect(page.getByRole("button",{name:/超市/})).toBeVisible();
});

test("commute keeps transport options and recalculates only after a move", async ({page}) => {
  const calls: string[] = [];
  await page.route("**/api/board/route", async route => {
    const {origin,destination,mode} = route.request().postDataJSON();
    calls.push(mode);
    const moved = origin.lon === 120.05;
    const data = {mode, distance_meters:1800, duration_seconds:moved ? 360 : 600, instructions:[],
      fetched_at:"2026-12-20T06:00:00Z",polyline:[origin,destination]};
    await route.fulfill({json:{...data,alternatives:[{...data,duration_seconds:720}]}});
  });
  await button(page,"路线").click();
  await map(page).click({position:{x:210,y:300}});
  await map(page).click({position:{x:610,y:300}});
  for (const mode of ["骑行","电动车"]) {
    await button(page,mode).click();
    await button(page,"查询高德路线").click();
    await expect(button(page,"设为通勤")).toBeVisible();
  }
  const link = page.getByRole("checkbox",{name:/同时关联已查/});
  await expect(page.getByText(/仅关联电动车/)).toBeVisible();
  await page.getByText(/同时关联已查/).click();
  await expect(link).toBeChecked();
  await expect(page.getByText(/将关联电动车、骑行/)).toBeVisible();
  await expect(button(page,"设为通勤 · 2 种")).toBeVisible();
  await link.uncheck();
  await expect(button(page,"设为通勤")).toBeVisible();
  await link.check();
  await button(page,"设为通勤 · 2 种").click();
  await expect(page.getByText("已关联 2 种通勤方式")).toBeVisible();
  await expect(button(page,"草稿内容")).toHaveText("4");
  expect(calls.length).toBe(2);
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("test-move-origin",{detail:[120.05,31.51]}));
  });
  await expect(page.getByText("比上次快 4 分钟")).toHaveCount(2);
  expect(calls.length).toBe(4);
  await button(page,"撤销").click();
  await button(page,"草稿内容").click();
  await expect(page.getByText(/约 10 分钟/)).toHaveCount(2);
});

test("transit resolves cities on demand and swaps them with the endpoints", async ({page}) => {
  const calls: {city:string;destination_city:string;departure:string}[] = [];
  await page.route("**/api/board/route", async route => {
    const body = route.request().postDataJSON();
    calls.push(body);
    await route.fulfill({json:{...body,city:body.city || "无锡市",destination_city:body.destination_city || "苏州市",
      distance_meters:3500,duration_seconds:900,instructions:["在甲站上车"],
      fetched_at:"2026-12-20T05:00:00Z",polyline:[body.origin,body.destination]}});
  });
  await button(page,"路线").click();
  await map(page).click({position:{x:200,y:300}});
  await map(page).click({position:{x:600,y:300}});
  await button(page,"公交地铁").click();
  await expect(page.getByLabel("公交城市")).toHaveCount(0);
  await expect(button(page,"查询高德路线")).toBeEnabled();
  await page.getByLabel("出发时间").fill("08:00");
  expect(calls).toHaveLength(0);
  await button(page,"查询高德路线").click();
  await expect(page.getByText("公交区域 · 无锡市 → 苏州市")).toBeVisible();
  expect(calls[0]).toMatchObject({city:"",destination_city:"",departure:"08:00"});
  await expect(page.getByText("在甲站上车")).toHaveCount(0);
  await page.getByText(/沿途指引/).click();
  await expect(page.getByText("在甲站上车")).toBeVisible();
  await button(page,"少步行").click();
  await button(page,"查询高德路线").click();
  await expect(button(page,"设为通勤")).toBeVisible();
  expect(calls[1]).toMatchObject({city:"无锡市",destination_city:"苏州市",preference:"walk"});
  await button(page,"交换起终点").click();
  await button(page,"查询高德路线").click();
  await expect(button(page,"设为通勤")).toBeVisible();
  expect(calls[2]).toMatchObject({city:"苏州市",destination_city:"无锡市"});
});

test("traffic can be switched without editing the draft", async ({page}) => {
  await button(page,"实时路况").click();
  await expect(map(page)).toHaveAttribute("data-traffic","on");
  await button(page,"实时路况").click();
  await expect(map(page)).toHaveAttribute("data-traffic","off");
  await expect(button(page,"撤销")).toBeDisabled();
});

test("holding a tool previews the drag, commits once on release and cancels on Escape", async ({page}) => {
  const bar = page.getByRole("toolbar", {name:"白板工具"});
  const move = button(page, "移动");
  const pen = button(page, "画笔");
  const route = button(page, "路线");
  const centre = async (item: typeof move) => {
    const rect = (await item.boundingBox())!;
    return [rect.x + rect.width / 2, rect.y + rect.height / 2] as const;
  };
  await move.hover();
  await page.mouse.down();
  await page.mouse.move(...await centre(route), {steps:10});
  await expect(route).toHaveAttribute("data-preview", "");
  await expect(move).toHaveAttribute("aria-pressed", "true");
  await expect(bar.locator(".lens-glass")).toBeVisible();
  await page.mouse.move(...await centre(pen), {steps:5});
  await page.mouse.up();
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("toolbar", {name:"画笔设置"})).toBeVisible();
  await page.mouse.down();
  await page.mouse.move(...await centre(route), {steps:5});
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  await expect(bar.locator("[data-preview]")).toHaveCount(0);
  await pen.click();
  await expect(move).toHaveAttribute("aria-pressed", "true");
});

test("interrupted tool selection settles at the active target after resize",async ({page}) => {
  await button(page,"路线").click();
  await button(page,"画笔").click();
  await button(page,"标记").click();
  const distance = () => page.locator(".tools").evaluate(el => {
    const lens = el.querySelector(".lens")!.getBoundingClientRect();
    const item = el.querySelector("[aria-pressed=true]")!.getBoundingClientRect();
    return Math.max(Math.abs(item.left-lens.left), Math.abs(item.width-lens.width));
  });
  await expect.poll(distance).toBeLessThan(1.1);
  for (const width of [320,390,768]) {
    await page.setViewportSize({width,height:760});
    await expect.poll(distance).toBeLessThan(1.1);
    await expect(button(page,"标记")).toHaveAttribute("aria-pressed","true");
    await button(page,"画笔").click();
    await expect.poll(() => page.evaluate(() => {
      const pen = document.querySelector(".pens")!.getBoundingClientRect();
      const zoom = document.querySelector(".zoom")!.getBoundingClientRect();
      return pen.right <= innerWidth && pen.left >= 0 && (zoom.bottom <= pen.top || zoom.left >= pen.right);
    })).toBe(true);
    await button(page,"标记").click();
  }
});

for (const reduced of [true,false]) {
  test("route follows bends and stops drawing on removal, reduced=" + reduced,async ({page}) => {
    await page.emulateMedia({reducedMotion:reduced ? "reduce" : "no-preference"});
    const expected = [[120.02,31.5],[120.02,31.48],[120.06,31.48]];
    await page.route("**/api/board/route",route => route.fulfill({json:{
      mode:"walking",duration_seconds:1800,distance_meters:5000,instructions:[],
      fetched_at:"2026-12-20T05:00:00Z",polyline:expected.map(([lon,lat]) => ({lon,lat})),
    }}));
    await button(page,"路线").click();
    await map(page).click({position:{x:200,y:300}});
    await map(page).click({position:{x:600,y:500}});
    const paths = async ():Promise<number[][][]> => JSON.parse((await map(page).getAttribute("data-paths")) || "[]");
    await button(page,"查询高德路线").click();
    await expect.poll(async () => (await paths()).at(-1)).toEqual(expected);
    const frames = await paths();
    if (reduced) {
      expect(frames).toEqual([expected]);
    } else {
      expect(frames.length).toBeGreaterThan(2);
      for (const path of frames) {
        const [x,y] = path.at(-1)!;
        expect(x === expected[0][0] || y === expected[1][1]).toBe(true);
      }
      await button(page,"骑行").click();
      await button(page,"步行").click();
      await expect.poll(async () => (await paths()).length).toBeGreaterThan(frames.length);
      await button(page,"骑行").click();
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const stopped = await paths();
      await page.waitForTimeout(120);
      expect(await paths()).toEqual(stopped);
    }
    await button(page,"关闭").click();
    await expect(page.locator(".sheet")).toHaveCount(0);
  });
}
