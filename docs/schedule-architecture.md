# NPC 作息（Schedule）架構筆記

修改作息資料、`ScheduleManager`（`src/manager/schedule.js`）、`COM_Schedule`（`src/components/com_schedule.js`）或路網（`scripts/navgraph.js`）之前先看這份筆記。

## 1. 資料：作息 = 「時間 → 目的地」

寫在 `role.json`（手寫來源檔）的 `schedule` 陣列：

```js
"schedule": [
  {"t":"@06:20", "go":"trump-p1", "map":"m_04x05/trump-inn-f1"},
  {"t":"@22:50", "go":"bed",      "map":"m_04x05/trump-inn-f2", "do":"idle"}
]
```

- `t`：`"HH:MM"` 是**出發**時間；`"@HH:MM"` 是**抵達**時間，載入時用「上一筆目的地 → 這筆目的地」的路網花費倒推成出發時間（排不下會 `console.warn`）
- `map` + `go`：目的地是哪張地圖的哪個具名物件（Tiled 物件名稱只在單張圖內唯一，所以一定要帶 `map`）
- `map` + `at:[tx, ty]`：目的地是那張圖的某一格（tile 座標），跟 `go` 二選一；沒有物件，抵達後沒有預設 act（＝站著，可另外寫 `do`）。路網節點 key＝`"地圖:@tx,ty"`（`schedplan.js` 的 `schKey()`／`destOf()`／`parseAt()`），`COM_Schedule._go()` 對這種 key 回一個只有 `getPts()` 的替身（同一格同一個物件）
- `do`（選填）：抵達後的活動。沒寫就觸發目的地物件預設的 act（床 → `rest`）；`idle` = 只站著；`patrol` = 巡邏（見下）；`forge` = 打鐵（見下）。`enter`（port）永遠不觸發，那是玩家切場景用的
- `type`（選填）：語意標籤（`sleep`／`work`／`lunch`…，清單＝`local.json` 的 `sch.<id>`），跟 `do` 分開；**遊戲現在不讀**，只給角色分頁的時序條顯示，之後可給劇情／台詞條件用
- 中途怎麼走（哪個門、哪座樓梯）**不寫**，由路網算
- 依陣列順序循環：第一筆的「上一筆」是最後一筆
- 換算成時刻表（`@` 倒推、走不到／排不下的警告）跟路網最短路是 `src/data/schedplan.js` 的純函式 `buildPlan()`／`route()`，`ScheduleManager._buildPlan()`、`NavGraph.route()` 跟角色分頁的作息地圖共用，改算法改這裡

### 用 prefab（`do:"forge"`／`do:"chair"`）

```js
{"t":"@08:00", "go":"musk-p1", "map":"m/m_04x05", "do":"forge"}
```

- `do` 的值＝要用的 prefab 的 **`kind`**（一對一，不做 do→kind 對照），怎麼用寫在 **`public/assets/json/work.json`（手寫來源檔，`DB.work(kind)`）**：`{<kind>: {range 格數, tool?, anim?, every? ms, face?}}`；`tool` 沒寫＝不拿、`anim` 沒寫＝不揮（`every` 沒寫 1000）、`face:false`＝不轉身（沒寫＝面向物件錨點，只看左右）。`do` 不在 work.json＝不是用 prefab（idle／patrol／發給目的地物件的 act）
- 對物件的操作一律 `use`／`unuse`（prefab 的命名慣例，寫在 `api`／`acts`），`ops()` 沒列（沒這個操作或已經是那個狀態）就不做
- 抵達 `go` 後 `_target()` 找它 `range` 格內最近、`kind` 相同、**還有空互動點**的物件（go 本身算在內），回傳那一點的替身（`_seat()`：`{obj, kind, pos, getPts:()=>[那一點], ops, op…}`，同物件同一格同一個），`bb.go`／`_work.target` 都是替身，尋路跟 `isAt` 只認那一點；互動點＝`getPts()`（prefab 的 `pts`／Tiled `json_pts`，沒有＝旁邊能站的格子），挑離自己最近的空點；`op('use')`、有 `tool` 就 `root.hold()`，有 `anim` 就用 `scene.time` 每 `every` ms 即時播一次（不綁回合，玩家不動也在敲）
- **先到先坐**（椅子）：不預約，空不空＝`map.isStandable(點)`（角色站著那格 weight≥`BLOCK`，屍體 weight 已歸零不算；自己站的那格算空），所以椅子 prefab 的 `weight` 要 < 1000。走過去途中被坐走＝走到旁邊才發現（`move` 下一格 >BLOCK 又是最後一格＝當作 reach、清路徑），`_update` 要重找路時看替身那點還空不空，不空就 `_target()` 換一個；都滿／都沒有＝回作息目的地站著（dlog 警告一次），每回合重找（到了目的地 `_doAct`、沒到＝重找路時），空出來就走過去。實體化（`_init`）直接放在空的那一點。測試 `scripts/test/chair.mjs`（測試裡塞假 prefab＋work.json）
- 玩家正在跟他對話／交易（`Story.busyWith()`）＝不揮、照樣拿著；被別的行為帶走（`bb.go` 換掉，如戰鬥）＝停手放下、不 unuse，回作息直接走回那個物件（不繞回 `go`）；要出發（`st.path` 有東西）或死掉＝放下＋`op('unuse')`
- 實體化時直接放在物件旁邊、開工；forge prefab 寫 `saveLook:false`（爐火不存檔），進地圖一律是預設的關，有人在上班才點起來
- 檢查：`node scripts/maps.js` 報 `do` 不在 work.json（錯誤）、work.json 的 key 沒有 prefab kind 對得到（警告）；角色分頁的「活動」下拉＝`''`／idle／patrol＋work.json 的 key
- 測試 `scripts/test/forge.mjs`

### 巡邏（`do:"patrol"`）

```js
{"t":"@08:00", "go":"guard-p1", "map":"m/m_04x05", "do":"patrol",
 "route":["guard-p1","guard-p2","guard-p3","guard-p2","guard-p4"], "wait":3}
```

- `go` 是巡邏入口，抵達後依 `route` 照 `mode` 走，每個路點停 `wait` 回合（沒寫 = 不停）
- `mode`（選填，沒寫＝`loop`）：`oneway` 單向／`back1` 一次原路來回／`back` 多次原路來回／`loop1` 一次循環／`loop` 多次循環。「多次」＝重複到這筆作息時間結束；原路來回折返點只經過一次（`p1 p2 p3 p2 p1 …`）；一次／單向走完停在終點（單向＝最後一點，`back1`／`loop1`＝`route[0]`），時間到了沒走完就直接中斷出發（不警告）
- 路點順序、終點都由 `schedplan.js` 的 `patrolTrip()`／`patrolEnd()`／`patrolLegs()` 算（遊戲、角色分頁共用）；有終點的模式結束後**從終點出發**去下一筆：`buildPlan()` 的 `from` 跟每筆的 `end` 用 `endKey()`，`ScheduleManager._depart()` 把 `st.node` 換成終點再找路（多次的模式停在哪說不準，照舊從入口算）
- `route` 只能是 `map` 這張圖裡的物件名稱（不跨圖）；`scripts/navgraph.js`、`ScheduleManager._buildPlan()` 都會檢查（patrol 沒寫 `route` 也會警告）
- 抽象狀態不追蹤走到第幾個路點，只記抵達入口的時間 `at`；實體化時 `COM_Schedule._initPatrol()` 用 `schedplan.js` 的 `patrolAt(s, e, cost)`（地圖分頁時間游標同一支）以路網花費＋`wait` 推算此刻位置（多次＝繞圈取餘數，一次／單向超過一趟就停在終點、`_pi＝路點數`；決定性，進出地圖不會亂跳）
- 實體在場時路點進度存在元件裡（`_pi`/`_wait`），被對話/戰鬥拖住就繼續走原本的下一點，不重新推算
- 範例：`guard-1`/`guard-2`兩人日夜輪班，守衛室是 `m_04x05/house-08`（一張床共用，換班時間保證床先空出來）

## 2. 路網：`navgraph.json`

`node scripts/navgraph.js` 產生（`run_all` 會跑），**改了 Tiled 地圖（物件位置、名稱、port 目標）要重跑**。

- 節點 key = `"地圖:物件名稱"`，例如 `"m_04x05/trump-inn-f1:door"`；作息用到的格子 `at` 也是節點 `"地圖:@tx,ty"`（從 role.json 收集，跟同圖其他節點算 walk 邊，同一格只一個），所以**改了作息的 `at` 也要重跑**
- 邊 `{to, cost, type}`：`walk` = 同圖兩節點間 A* 步數（1 步 = 1 分鐘）；`port` = 物件的 `map`/`entry` 屬性連到別張圖，花 1 分鐘。邊界出口（`main.world` 相鄰大地圖）目前**沒有**算進來，之後要加就是新的 `type`
- 格子權重跟 A* 在 `src/data/navgrid.js`（不碰 fs，讀檔由呼叫端傳 `readJson(相對 assets 的路徑)`；`loadMap()`／`buildGrid()`／`objectTiles()`／`findPath()`／`bestPath()`），腳本跟角色分頁的作息地圖共用；腳本匯出 `run()`，vite dev 的 `POST /__tools/navgraph` 直接呼叫它（回 `{ok, warns, count}`）
- 模擬地圖的格子權重：tile 的 `collide`/`weight` + 物件依 `View` 規則算出來的 footprint（預設 1000 = 擋住、`point`/`pickup` 0、門當可通行）。跟遊戲內實際 A* 會有 ±幾步誤差，不影響
- 地圖從 `main.world` 列的地圖出發，沿 port 找到所有室內地圖；`navgraph.js` 產生完會檢查 `role.json` 的作息目的地跟巡邏路點在不在路網裡
- 執行期查詢走 `src/core/navgraph.js`（`NavGraph.route()`/`cost()`/`mapOf()`）

## 3. 執行期：抽象狀態 + 實體

每個有作息的 NPC 永遠有一份抽象狀態 `Record.game.schedule[id]`（跟 `Record.game.roles[id]` 分開，因為 `Role._saveData()` 會整包覆蓋那邊）：

```js
{ i, node, path:[...], eta, due, t, at?, pos?, dead? }
```

| 欄位 | 意義 |
|---|---|
| `i` | 目前執行的是第幾筆作息 |
| `node` | 最後到達的節點 |
| `path` | 還要經過的節點，空陣列 = 已在目的地 |
| `eta` | 到達 `path[0]` 的時間（只有沒實體時才用） |
| `due` | 下一筆作息的出發時間 |
| `at` | 抵達目的地的時間（巡邏推算位置用） |
| `pos` | 玩家離開地圖時 NPC 正走到一半的位置 |
| `t` | 上次處理的時間（偵測時間倒退） |
| `dead` | 永久死亡 |

時間都是絕對分鐘（`TimeSystem.toTotalMinutes()`）。

**誰負責推進**：場景裡有這個 NPC 的實體 → `COM_Schedule` 走路、到節點就 `path.shift()` 回寫；沒有實體 → `ScheduleManager.update()` 依 `eta` 推進。出發（換下一筆作息）不管有沒有實體都由 `ScheduleManager` 依 `due` 觸發，所以被對話/戰鬥拖住會晚到，不會瞬移。

**交棒**
- 抽象 → 實體：NPC 的 `node` 在玩家目前的地圖（且不是正要穿過 port 離開）就 `new Npc().init_runtime(id)`；`COM_Schedule._init()` 依 `pos`/`eta` 算出走到哪一步
- 實體 → 抽象：實體走到 port 而下一個節點在別張圖 → 設 `eta` 後 `root.exit()`；玩家離開地圖 → `COM_Schedule.save()` 記 `pos` 跟剩餘步數

**時間跳躍**：往前跳 → `update()` 迴圈依序處理所有到期的 `eta`/`due`（追趕），**追到 now 才判斷要不要實體化**（中途經過這張圖不能先生，不然實體接手後就停在半路）；開局、存檔沒狀態、時間倒退、作息筆數變少 → `_rebuild()` 假設一切準時，推出此刻應該在哪。

**除錯快轉 `ff`**（`uidebuger.js` 的 `cmd_ff`，`ff 30|30m|3h|2d|HH:MM`，只往前、戰鬥中擋、BUSY／AIM 先取消）：實體只會一格一格走，所以跳之前 `ScheduleManager.detach()` 把畫面上有作息、活著的 NPC 照走出地圖的方式交回背景（`root.stopSchWork()` 收工＋unuse、`save()`、`_remove()`），再 `TimeSystem.inc(n)` 一次；`update()` 追完照新狀態重生、`_init()` 擺到該在的位置（停留＝目的地／座位、走路＝路線上那一步、巡邏照 `patrolAt()`）。只推時鐘：回合制的（飢餓口渴、buff／DOT、冷卻、好感回合、屍體消失）不動。`t` 只剩查詢。測試 `scripts/test/ff.mjs`。

**玩家睡覺**（[sleep.md](sleep.md)）也先 `detach()`，另外用 `ScheduleManager.hold` 讓快轉中不生實體、`restingAt(節點)` 查誰的作息停在那張床。

**死亡**：`COM_Schedule` 收到 `ONDEAD` 設 `dead:true`，之後不再推進也不實體化。舊存檔的 `Record.game.roles[id].removed` 在 rebuild 時會轉成 `dead`。
