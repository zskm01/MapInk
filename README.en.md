# MapInk · Map Whiteboard

[简体中文](README.md) · **English** · [v0.2.0-beta.1](https://github.com/zskm01/MapInk/releases/tag/v0.2.0-beta.1) · [Run from source](#run-from-source)

**Windows x64 · Graphical installer beta** · [Changelog](CHANGELOG.md)

**Use a map as a whiteboard.** Pin a place, sketch a neighborhood, leave a note, and compare routes without losing track of the places you looked up.

MapInk started with a familiar problem. You’re meeting friends at an exhibition. You look up the station, the gallery, and a café, then scroll through old messages to remember which exit you agreed on. With MapInk, the meeting time, directions, and plan for the afternoon stay together on one map. Come back to the same browser to pick up where you left off.

## Install on Windows

**[Download the full Windows x64 package](https://github.com/zskm01/MapInk/releases/download/v0.2.0-beta.1/MapInk-Windows-x64.zip)** · [Online installer](https://github.com/zskm01/MapInk/releases/download/v0.2.0-beta.1/MapInk-Setup.exe) · [SHA-256 checksums](https://github.com/zskm01/MapInk/releases/download/v0.2.0-beta.1/SHA256SUMS.txt)

1. Extract the outer ZIP, leave the Python ZIP intact and run `MapInk-Setup.exe`. The EXE alone can also download and verify the runtime from python.org. Neither option requires a separate Node.js, Python or Docker installation.
2. Choose a local folder, desktop shortcut and launch preference. If MapInk is installed, open the existing version or confirm a separate installation. Earlier versions stay in place.
3. Follow the Chinese onboarding screens to create an app in the [AMap console](https://console.amap.com/). Add a Web JS API key and its security code. Confirm the preview once streets are visible. A separate Web Service key enables search and directions. You can skip it. Testing search makes one request for a public place.
4. Try the guided practice map. Open Settings and Help to revisit the tour, manage keys or export drafts. Keep the console open. Press Enter to reopen the page. After saving, type `Q` then Enter, followed by `Y` then Enter to stop the service.

This beta is unsigned. The full package installs offline. Maps and directions require internet access. The installed app protects credentials with Windows DPAPI for the current user. The program directory can change without moving credentials.

**Upgrading** · Export a backup first. Stop the previous server and reopen [127.0.0.1:3100](http://127.0.0.1:3100/) in the same browser profile. Public releases retain `mapink.board.v1`. Older local builds can transfer drafts via v1 JSON. Keys from the source edition's `.env` stay separate. If you see error 10048, check for another service on port 3100 and keep your browser data intact.

## Demo

Watch MapInk sketch a walk around West Lake, mark the area around two apartments, and compare travel times across five modes of transport. The 36-second video has Chinese captions and music.

https://github.com/user-attachments/assets/91fd3565-8d68-4716-b86d-4b73d97f7cb2


*Screenshots show the MapInk interface with a simulated basemap, places, and routes. The app uses AMap (Gaode) for live data. The interface is currently in Simplified Chinese. Chinese button labels are included below to help you find each control.*

## Plan an afternoon

1. **Pick a meeting point.** Open Search (搜索地点) and enter a station name. Click a result to preview it, then click **＋** to keep it. You can also select Pin (标记) and click the map.
2. **Write down the plan.** In Move mode (移动), double-click an empty spot and type “Meet here at 2 pm.” Select Circle (画圈) and click once for the center and again for the edge. Use Pen (画笔) to highlight streets to explore.
3. **Find the next stop.** Select a pin, open Details (详细编辑), and choose Nearby (搜周边) to find cafés within 1 or 3 km. Measure (测距) shows the straight-line distance. Use Route (路线) to check travel distance.
4. **Keep a backup plan.** Open My drafts (我的草稿) and duplicate your map to make a rainy-day version. Hide tools (隐藏工具) for a clean screenshot and press `Esc` to restore them.

## Compare routes and commutes

![The route panel compares walking and cycling times and links both modes to the same endpoints](docs/routes.png)

Select Route (路线), then click a start and a destination. Existing pins work too. Select walking, cycling, electric bike, public transit, or driving, and click Query route (查询高德路线). Query each mode you want to compare. Its travel time stays visible as you switch modes. Transit detects the cities from the endpoints and lets you set a departure time or prefer fewer transfers or less walking.

- **Save to map (保存到地图)** keeps a snapshot. Moving a pin later leaves that route unchanged.
- **Link as commute (设为通勤)** connects the route to its endpoints. When comparing two apartments, drag the home pin to see how your commute changes. Check the box beginning with 同时关联 to recalculate multiple modes together. Each recalculation makes new API requests.

Use Box select (框选) to edit several items together. Press `Ctrl+C` and `Ctrl+V` to copy between drafts, `Ctrl+D` to duplicate, `Ctrl+Z` to undo, `Ctrl+Y` to redo, or `Delete` to remove a selection.

## Back up and restore drafts

Open **My drafts (我的草稿) → Backup and restore (备份与恢复)**. Choose **Export all (导出全部)** to download one JSON file containing every draft. It stores locations, routes and notes in plain text. Keep it private.

1. **Choose backup (选择备份)** reads a trusted file up to 32 MiB locally. Check the names and item counts. Cancel to leave everything unchanged.
2. **Append copies (追加副本)** adds independent drafts at the end of the list. Your active draft stays open. Repeating the import adds another set. Opening a restored draft with pending commute changes may trigger route queries.
3. If another tab changes the data or storage fills up, **export this tab’s drafts before refreshing**. Retry after resolving storage issues. For a conflict, reload and compare the saved version before importing your copy.
4. If reading fails, save the raw text when offered. Keep the original site data. This text is for recovery and cannot be imported directly as a backup.

## Run from source

Install [Node.js 24](https://nodejs.org/) with npm and [uv](https://docs.astral.sh/uv/getting-started/installation/). The backend uses Python 3.12, which uv can install automatically. No database or Docker installation is required.

### 1. Get the source and install dependencies

```sh
git clone --branch v0.2.0-beta.1 https://github.com/zskm01/MapInk.git
cd MapInk
```

Run all remaining commands from the directory containing `package.json` and `.env.example`.

```sh
npm ci
uv sync --directory apps/api --locked
```

### 2. Configure AMap

Register for a developer account in the [AMap console](https://console.amap.com/), create an application, and add two keys. Select **Web JS API (Web 端)** for one and **Web Service (Web 服务)** for the other.

Copy `.env.example` to `.env` in the repository root. Use `Copy-Item .env.example .env` in Windows PowerShell or `cp .env.example .env` on macOS and Linux. If the file already exists, edit it in place.

| Variable | Value from the console | Purpose |
| --- | --- | --- |
| `AMAP_WEB_JS_KEY` | Web JS API key | Loads the map in the browser |
| `AMAP_WEB_JS_SECURITY_CODE` | Security code paired with the JS key | Added to map requests by the backend proxy |
| `AMAP_WEB_SERVICE_KEY` | Web Service key | Place search, nearby search, transit city detection, and routing |

Enter each value after the equals sign. The browser receives the JS key. The security code and Web Service key stay on the backend. Keep credentials out of Git, screenshots, and issue reports. Configure access restrictions in the AMap console and check permissions and quotas for the services you need.

AMap documentation in Chinese · [JS API security](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode) · [Directions](https://lbs.amap.com/api/webservice/guide/api/direction) · [Directions 2.0](https://lbs.amap.com/api/webservice/guide/api/newroute)

### 3. Start the app

Start the backend in one terminal and leave it running.

```sh
npm run api
```

Start the frontend in a second terminal.

```sh
npm run dev
```

Open [http://127.0.0.1:3100](http://127.0.0.1:3100). Frontend changes reload automatically in development. After editing the root `.env`, restart the backend and refresh the page. For a local production build, keep the backend running, stop the frontend dev server, then run `npm run build` followed by `npm start`.

### 4. Verify the setup

Open the [configuration check](http://127.0.0.1:3100/api/health/ready). If both `map` and `queries` show `configured`, the values are present. Search for a place and request a walking route to verify that AMap accepts them.

| Symptom | What to check |
| --- | --- |
| Blank map | Check the backend on port 8100, the JS key and security code pairing, and restrictions on the site address. |
| Map loads but searches fail | Check the Web Service key type, permissions, and quota. |
| One travel mode fails | Check service coverage and permissions for that mode, then try a different pair of endpoints. |
| Drafts appear to be missing | Use the original browser profile and address. Storage is separate for `localhost` and `127.0.0.1`. |

## Privacy and limits

- Drafts, notes, pins, and saved routes live in the current browser’s `localStorage`. There is no cloud sync. Clearing site data deletes drafts, so keep a separate copy of important information.
- The basemap requires an internet connection. Search, directions, and commute recalculations send the relevant search terms or coordinates to AMap. Travel times are estimates at the time of the query.
- MapInk listens on localhost by default and has no built-in user authentication. Exposing it directly to the internet could let others use your API quota.

## Development and tests

The Next.js frontend in `apps/web` handles whiteboard interactions and local storage. The FastAPI backend in `apps/api` proxies map requests and runs queries. The frontend forwards `/api/*` and `/_AMapService/*` to port 8100 on localhost.

```sh
uv run --directory apps/api pytest -q
npx playwright install chromium
npm run verify:web
```

Browser tests run on port 3217. Tests use simulated map and query data and require no live credentials.

Mapping services are provided by [AMap](https://lbs.amap.com/). The glass effects in the toolbar and panels use parts of [Glisse](https://github.com/0kzh/glisse). See the [adaptation notes](apps/web/app/board/_glisse/README.md) and the [original MIT license](apps/web/app/board/_glisse/LICENSE).

### Build the Windows installer

Use Windows x64 with the .NET Framework 4.x C# compiler, WPF, curl.exe, Python 3.12+ and Node.js 24. After `npm ci`, run `python scripts/windows/build.py`. The build verifies runtime and dependency hashes, exports the static UI and runs isolated installer checks. Output is in `.runtime/b6-build/graphical/`.
