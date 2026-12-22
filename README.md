# MapInk·地图白板

**简体中文** · [English](README.en.md) · [v0.2.0-beta.1](https://github.com/zskm01/MapInk/releases/tag/v0.2.0-beta.1) · [源码部署](#源码部署)

**Windows x64 · 图形安装测试版** · [更新记录](CHANGELOG.md)

**把地图当白板用。** 搜到一个地点，随手标下来，圈出附近想逛的街区，写上备注，再把几条路线放到同一张图上比较。

MapInk 源于一个很日常的困扰。周末约朋友看展，查完地铁站，再查展馆和咖啡店，最后还得翻聊天记录，回想说好了在哪个出口见。用 MapInk，你可以把「在哪里」「怎么走」「到了要做什么」都留在地图上。下次打开同一个浏览器，就能接着规划。

## Windows 快速安装

**[下载完整包 · Windows x64](https://github.com/zskm01/MapInk/releases/download/v0.2.0-beta.1/MapInk-Windows-x64.zip)**　·　[在线安装程序](https://github.com/zskm01/MapInk/releases/download/v0.2.0-beta.1/MapInk-Setup.exe)　·　[SHA-256 校验值](https://github.com/zskm01/MapInk/releases/download/v0.2.0-beta.1/SHA256SUMS.txt)

1. **解压并安装。** 首次使用推荐完整包。解压外层 ZIP，保留里面的 Python ZIP 原样，双击 `MapInk-Setup.exe`。也可以单独下载 EXE，首次安装会从 python.org 下载并校验运行环境。两种方式都无需预装 Node.js、Python 或 Docker。
2. **选择位置。** 点击「浏览」或输入本机路径，选择是否创建桌面快捷方式和安装后启动。再次安装前可打开已有版本，也可以确认安装到新版本文件夹。旧版本会保留。
3. **连接地图。** 按网页提示登录[高德开放平台](https://console.amap.com/)，创建应用，添加「Web 端（JS API）」Key 和配套安全密钥。看到地图预览中的街道后确认保存。添加另一枚「Web 服务」Key 可开启搜索和路线，也可以稍后配置。测试搜索会查询一次公开地名。
4. **开始画图。** 点击「跟着做一张地图」新建练习稿。右上角「设置与帮助」可以重看引导、管理地图服务或导出备份。保留前台服务窗口，按回车可重新打开网页。退出前确认草稿已保存，输入 `Q` 回车，再输入 `Y` 回车。

这是未签名的测试版。完整包支持离线安装，地图和出行查询需要联网。安装版使用当前 Windows 用户的 DPAPI 保护密钥，自定义程序路径不会迁移密钥。草稿仍保存在浏览器中。

**从旧版升级**　先在「我的草稿 → 备份与恢复」导出全部。关闭原服务，继续使用同一个浏览器配置和 [127.0.0.1:3100](http://127.0.0.1:3100/)。公开版沿用 `mapink.board.v1`，更早的本地试用版可手动导入 v1 JSON。源码版的 `.env` 不会自动复制到安装版。遇到 10048 时请确认 3100 是否被另一个实例占用，勿清除站点数据。

## 功能演示

用 36 秒看 MapInk 怎么画西湖散步路线、圈出看房范围、比较五种出行方式的预计用时。

https://github.com/user-attachments/assets/91fd3565-8d68-4716-b86d-4b73d97f7cb2

*本文截图来自 MapInk 界面，底图、地点和路线均为模拟数据。实际使用时加载高德地图。*

## 第一次用，试着安排一个下午

1. **留下集合点。** 点「搜索地点」，输入地铁站名。点结果名称预览位置，点右侧的 **＋** 添加到草稿。也可以选「标记」直接点地图。
2. **写下约定。** 在移动模式下双击地图空白处，写上「14:00 在这里集合」。选择「画圈」，先点圆心，再点圆周上的一点。用「画笔」圈出想去的街区。
3. **找下一站。** 选中地点，在「详细编辑」里点「搜周边」，查找 1 或 3 公里内的咖啡店。「测距」显示直线距离，实际路程要用「路线」查询。
4. **留个备选。** 在「我的草稿」中复制地图，分别安排晴天和雨天的行程。点「隐藏工具」可以截一张干净的图，按 `Esc` 恢复。

## 比较路线与通勤

![路线比较面板显示步行和骑行时间，以及如何同时关联两种通勤方式](docs/routes.png)

选择「路线」，依次点起点和终点，也可以直接点已有标记。选择步行、骑行、电动车、公交地铁或驾车，点「查询高德路线」。切换方式后分别查询，面板会保留各自的时间，供你对照。公交地铁会根据坐标识别城市，可指定出发时间，或选择少换乘、少步行。

- **保存到地图** 会留下当前路线。以后移动地点，这条路线仍保持原样。
- **设为通勤** 会把路线和起终点关联起来。比如在比较两套房源时，可以拖动住处标记，看看通勤时间变化了多少。勾选「同时关联已查的通勤方式」，就能一起重算多种方式。每次重算都会发出新的查询。

用「框选」批量选择标注。支持 `Ctrl+C` / `Ctrl+V` 跨草稿复制、`Ctrl+D` 创建副本、`Ctrl+Z` 撤销、`Ctrl+Y` 重做及 `Delete` 删除。

## 草稿备份与恢复

打开 **我的草稿 → 备份与恢复**，点 **导出全部** 下载整本 JSON。文件以明文保存地点、路线和私人备注，请妥善保管。

1. 点 **选择备份**，在本机读取不超过 32 MiB 的可信备份。先核对草稿名称和标注数量，取消导入不会改动现有内容。
2. 点 **追加副本**，恢复稿会排在列表末尾，当前草稿保持打开。重复导入会再追加一组。打开有待重算通勤的恢复稿时，可能会触发路线查询。
3. 如果其他窗口改写了数据或存储空间不足，**先导出本页全部草稿，再考虑刷新**。空间问题解决后可重试保存。出现冲突时，刷新核对已保存的版本后再按需导入副本。
4. 如果读取失败且页面提供「下载原始数据」，请先保存文本，保留原站点数据。这个文本供排查和恢复使用，无法直接当作备份导入。

## 源码部署

准备 [Node.js 24](https://nodejs.org/)（含 npm）和 [uv](https://docs.astral.sh/uv/getting-started/installation/)。后端使用 Python 3.12，可由 uv 自动安装。无需数据库或 Docker。

### 1. 获取源码并安装依赖

```sh
git clone --branch v0.2.0-beta.1 https://github.com/zskm01/MapInk.git
cd MapInk
```

在含有 `package.json` 和 `.env.example` 的根目录打开终端。以下命令都从这里执行。

```sh
npm ci
uv sync --directory apps/api --locked
```

### 2. 填写自己的高德配置

在[高德开放平台控制台](https://console.amap.com/)注册开发者账号、创建应用，分别添加 **Web 端（JS API）** 和 **Web 服务** 两种 Key。

把根目录的 `.env.example` 复制为 `.env`。Windows PowerShell 可用 `Copy-Item .env.example .env`，macOS / Linux 可用 `cp .env.example .env`。已有文件时直接编辑，避免覆盖。

| 变量 | 填写内容 | 用途 |
| --- | --- | --- |
| `AMAP_WEB_JS_KEY` | Web 端（JS API）Key | 浏览器加载地图 |
| `AMAP_WEB_JS_SECURITY_CODE` | 与上面同一把 Key 配对的安全密钥 | 后端为地图代理请求附加安全密钥 |
| `AMAP_WEB_SERVICE_KEY` | Web 服务 Key | 搜索地点、搜周边、识别公交城市、查询路线 |

把值填在等号后。Web 端 Key 在浏览器中可见，后两项只由后端使用。请勿提交 `.env` 或把密钥贴进截图和问题反馈。按使用环境设置高德控制台的访问限制，并检查各接口权限和额度。

高德文档 · [JS API 安全密钥](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode) · [路径规划](https://lbs.amap.com/api/webservice/guide/api/direction) · [路径规划 2.0](https://lbs.amap.com/api/webservice/guide/api/newroute)

### 3. 启动服务

在第一个终端启动后端并保持运行。

```sh
npm run api
```

在第二个终端启动前端。

```sh
npm run dev
```

打开 [http://127.0.0.1:3100](http://127.0.0.1:3100)。开发时前端支持热更新。修改根目录 `.env` 后，重启后端并刷新页面。如需在本机使用生产构建，保留后端，关闭前端开发服务，依次运行 `npm run build` 和 `npm start`。

### 4. 验证和排查

打开[配置状态页](http://127.0.0.1:3100/api/health/ready)。`map` 和 `queries` 都显示 `configured` 代表配置已填。再实际搜索一个地点、查询一次步行路线来验证授权。

| 现象 | 先检查 |
| --- | --- |
| 没有底图 | 后端是否在 8100 端口运行，Web 端 Key 与安全密钥是否配对，访问地址是否符合高德控制台限制 |
| 有地图但搜索失败 | Web 服务 Key 类型是否正确，接口权限和额度是否可用 |
| 只有某种路线失败 | 检查对应方式的区域覆盖与接口权限，换一组起终点再试 |
| 草稿不见了 | 回到原来的浏览器、用户配置和网址。`localhost` 与 `127.0.0.1` 分开存储 |

## 数据与使用范围

- 草稿、标注、备注和已保存的路线保存在当前浏览器的 `localStorage` 中，没有云同步。清除网站数据会删除草稿，重要内容请另行留存。
- 底图依赖高德在线服务。搜索、算路和通勤重算会将相应关键词或坐标交给高德处理。路线时间是查询时的估计值。
- 默认仅供本机使用，没有内置账号和访问控制。直接对公网开放会让他人有机会消耗你的接口额度。

## 开发与测试

`apps/web` 是 Next.js 前端，处理白板交互和本地存储。`apps/api` 是 FastAPI 后端，负责地图代理和查询。前端将 `/api/*` 与 `/_AMapService/*` 转发到本机 8100 端口。

```sh
uv run --directory apps/api pytest -q
npx playwright install chromium
npm run verify:web
```

浏览器测试使用独立的 3217 端口。测试中的地图和查询结果均为模拟数据，无需真实 Key。

地图服务由[高德开放平台](https://lbs.amap.com/)提供。工具栏和面板的玻璃效果使用了 [Glisse](https://github.com/0kzh/glisse) 的部分代码，详见[修改说明](apps/web/app/board/_glisse/README.md)及[原始 MIT 许可](apps/web/app/board/_glisse/LICENSE)。

### 构建 Windows 安装程序

Windows x64 构建机需要 .NET Framework 4.x 的 C# 编译器、WPF、curl.exe、Python 3.12+ 和 Node.js 24。完成 `npm ci` 后运行 `python scripts/windows/build.py`。构建脚本校验运行环境和锁定的依赖，静态导出白板并执行隔离安装测试。结果在 `.runtime/b6-build/graphical/`。
