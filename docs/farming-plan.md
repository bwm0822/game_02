# 種菜系統提案

**狀態**：定案（2026-12-15：G 改成照種植時間算、其他照推薦、加觀察狀態），實作中。做完由 `docs/farming.md` 取代這份。

設計基礎（2026-12-15 拷問定案）：地圖上的田＋可放的種植箱（同一種種植格）；每天澆水、沒澆不長、不會死；肥料加分。

---

## 1. 玩家流程

1. 跟商人 karen 買種子（蘿蔔／馬鈴薯／番茄）跟肥料。
2. 走到村子裡的田（Tiled 擺好的一格一格），或在任何空地放「種植箱」（包包裡的裝置，同鍋子的放置模式）。
3. 空的種植格左鍵＝**播種**：開包包、只亮種子，點一包種子＝種下去（扣 1 個）。
4. 每一格有自己的鐘，從**種下那一刻**起每 24 小時一輪。每一輪對它左鍵＝**澆水**：用包包裡的水壺，扣 1 格水；土變深色＝這一輪澆過了。水壺沒水＝訊息「水壺是空的」，去井邊裝。
5. 一輪結束：這輪有澆的長一天、土變回乾的；沒澆的停著（不會枯）。作物圖照進度換（芽→小苗→成熟）。
6. 長大前可以右鍵＝**施肥**（扣 1 個肥料，一格只能施一次）：收成多幾個。
7. 成熟後左鍵＝**收成**：作物進包包，格子變回空的，可以再種。成熟的放著不會爛。
8. 右鍵＝**觀察**：顯示這格的狀態（見下）。
9. 種植箱空的時候右鍵＝撿起來（同鍋子的 pickable）；有作物撿不起來。

玩家不在那張地圖也照算（進地圖時補算過了幾輪），不需要背景管理員。

### 觀察顯示什麼

名字＋說明下面多一段狀態（`root.farmStatus()` 給字，`UiObserve` 照畫）：

| 狀態 | 顯示 |
|---|---|
| 空的 | 「空的，可以播種」 |
| 長大中 | 作物名、「生長 2／3 天」 |
| 這輪還沒澆 | 「需要澆水」 |
| 這輪澆過了 | 「已澆水（還有 N 小時長大）」 |
| 還沒施肥 | 「可以施肥」 |
| 施過肥 | 「已施肥」 |
| 成熟 | 「成熟了，可以收成」（不顯示澆水／施肥） |

## 2. 資料

### item.json

**種子**：`cat:"CAT_ITEM"`、`cat_sub:["seed"]`，多一個 `grow` 欄位：

```json
"seed_carrot": {
  "cat": "CAT_ITEM", "cat_sub": ["seed"], "icon": "icons:…", "gold": 5,
  "lab": "蘿蔔種子", "des": "每天澆水，三天收成",
  "grow": {
    "days": 3,
    "out": {"id": "carrot", "n": 2},
    "fert": 1,
    "img": ["crop-sprout", "crop-young", "crop-carrot"]
  }
}
```

| 欄位 | 意思 |
|---|---|
| `days` | 要澆幾輪水才成熟 |
| `out` | 收成（`{id, n}`，同配方的 `out`） |
| `fert` | 施過肥多收幾個（沒寫＝1） |
| `img` | 生長階段的圖（texture key），最後一張＝成熟；中間平均分配天數 |

**新道具**：

| id | 名字 | 說明 |
|---|---|---|
| `seed_carrot` | 蘿蔔種子 | 3 天、收 2 |
| `seed_potato` | 馬鈴薯種子 | 4 天、收 3 |
| `seed_tomato` | 番茄種子 | 5 天、收 3 |
| `carrot`／`potato`／`tomato` | 作物 | `CAT_FOOD`，生吃少量 hunger |
| `fertilizer` | 肥料 | `CAT_ITEM`、`cat_sub:["fertilizer"]` |
| `planter` | 種植箱 | `CAT_DEVICE`、`device:{type:"plot"}`、`bb.prefab:"planter-01"` |

種子只有 karen 賣，收成不給種子。

**配方**（recipe.json）：烤馬鈴薯、番茄蔬菜湯（蘿蔔＋馬鈴薯＋番茄）在灶；種植箱在工作台（木板 4）。

### usage.json

```json
"plot": {"caps": ["farm", "pickable"]}
```

田跟種植箱都是 `plot`。地圖上的田不該被撿走：`COM_Pickable` 只在 runtime 放的（`uid===-1`）且格子是空的才給撿。

### prefab.json

- `field-01`：一格田（一格一個 prefab，Tiled 擺很多個；土的 png，look `dry`／`wet`；`grid`＋`zone` 一格；`pts` 站旁邊；`lab`＝田）。
- `planter-01`：種植箱（木框＋土，look 同上）。

作物圖不放 prefab 零件（每種作物、每個階段都不一樣），由 `COM_Farm` 在 prefab 上另外疊一張 sprite（照種子的 `grow.img`），位置＝錨點；有遮擋／hover 描邊要一起算（`root.occSprites()` 加它）。

## 3. 程式

| 檔案 | 內容 |
|---|---|
| `src/components/com_farm.js`（新） | `COM_Farm`：狀態 `{seed, at, grow, water, fert, round}`；act `sow`／`water`／`fert`／`reap` 照狀態換（`_setAct`／`_delAct`，`defAct`＝目前那個主要動作）；`TimeSystem.register` 每分鐘看有沒有跨輪、`_catchUp()` 補算；疊作物 sprite；`root.farmStatus()`；存讀 |
| `src/ui/uiobserve.js` | 物件有 `farmStatus` 就在說明下面畫狀態 |
| `src/data/caps.js` | `CAPS.farm`（`act:true`） |
| `src/items/fixture.js` | `COMS.farm = COM_Farm` |
| `src/scenes/GameScene.js` | `sow(plot)`：同 `fill()`，開包包＋`UI.MODE.SOW`、只亮 `grow` 的道具 |
| `src/ui/uiclass.js`／`dragService.js` | SOW 模式點格子＝`plot.sow(slot)` |
| `src/data/farmcheck.js`（新）＋`scripts/farm.js` | 檢查種子：`out.id` 存在、`days`／`n` 正整數、`img` 張數 ≥2、圖存在；run_all 加一步 |
| `src/core/setting.js` | `GM.SOW/WATER/FERT/REAP`、`UI.MODE.SOW` |
| `local.json`＋`lang/en.json` | 動作名、訊息、觀察狀態字（`_farm_sow`、`_farm_water`、`_farm_no_water`、`_farm_fert`、`_farm_reap`、`_farm_no_seed`、`farm_empty`、`farm_grow`、`farm_need_water`…） |
| 除錯指令 | `grow <輪數>`：附近種植格快轉（測試＋主人實玩用） |

**生長怎麼算**（照種植時間，不靠背景管理員）：

```
at    ＝種下的時間（總分鐘）
輪    ＝floor((現在 − at) / 1440)，種下那一刻＝第 0 輪
round ＝最後補算到哪一輪
water ＝最後澆水那一輪
_catchUp(): while(round < 目前輪){ if(water===round && grow<days) grow++; round++; }
土濕（look wet）＝water===目前輪
```

進地圖（讀存檔）跟每次時間前進都跑一次。離開好幾天只會補到「最後澆水那一輪」，符合「沒澆不長」。

**存檔**：`{farm:{seed, at, grow, water, fert, round}}`，空的格子不存。Tiled 的田跟 prefab 一樣照 uid 存，放的種植箱走 runtime（`init_runtime` 帶回）。種子 id 不見了（mod 拿掉）＝當空格，不炸。

## 4. 頂替圖

| 用在 | 先用 | 之後要畫 |
|---|---|---|
| 田（乾／濕） | maps 裡的泥土 tile（乾＝原色、濕＝同張調暗 tint） | 乾土、濕土各一張 |
| 種植箱 | `table-01` 縮小 | 木框種植箱 |
| 芽／小苗 | `bush_green_01` 縮 0.3／0.5 | 共用芽、各作物小苗 |
| 成熟作物 | `bush_berry_01`／`flower_bush_white`／`potted_plant_0x` | 蘿蔔、馬鈴薯、番茄 |
| 種子／作物／肥料 icon | `icons:` 裡挑接近的 | 各一張 |

## 5. 測試（`scripts/test/farm.mjs`）

- 播種扣種子、狀態變 `grow:0`、`at`＝現在；沒種子＝訊息。
- 澆水扣水壺 1 格、look `wet`；同一輪再澆＝不扣；水壺空＝訊息。
- 跨輪：種下後 24 小時才算一輪（23:59 種、隔天 0:01 不算）；有澆長 1、土變乾；沒澆不長；連三輪沒去地圖、回來只補有澆的那輪。
- 成熟換圖、收成給 `out.n`（施肥再＋`fert`）、格子回空。
- 觀察：空／長大中／需要澆水／已澆水／可以施肥／已施肥／成熟 各狀態的字。
- 存讀（田＝uid、種植箱＝runtime）、種子 id 不存在不炸。
- 種植箱放置／空的撿回、有作物撿不起來；Tiled 的田撿不起來。
- `farmcheck` 抓錯的種子資料。

## 6. 這次不做

- 澆水壺、一次澆一排、灑水器。
- 季節、天氣（下雨自動澆）、枯萎、爛掉、蟲害。
- 多次收成的作物（番茄摘完再長）。
- NPC 幫忙種、村子田地的劇情。
- 收成給種子／種子製作。
- 工具分頁（種子的 `grow` 先手寫）。

## 7. 已定案（2026-12-15）

- A. 一格一個 prefab，Tiled 擺很多個。
- B. 用現有水壺澆水，一格扣 1 格水。
- C. 肥料＝收成多 `fert` 個。
- D. 成熟後一直留著等收。
- E. 播種＝開包包只亮種子、點一包。
- F. 種植箱空的才能撿。
- G. **照種植時間算**：每格自己的鐘，種下起每 24 小時一輪。
- H. 種子只有 karen 賣，收成不給種子。
- 加：右鍵觀察顯示目前狀態、要不要澆水、能不能施肥。

## 8. 實作步驟（每步一個 commit）

1. **資料＋檢查**：item.json 種子／作物／肥料／種植箱、`farmcheck.js`＋`scripts/farm.js`（run_all）、翻譯。
2. **COM_Farm 邏輯**：usage `plot`、caps、照種植時間補算、存讀、`farmStatus()`、除錯 `grow`；`farm.mjs` 用除錯函式直接測（還沒圖）。
3. **互動**：播種 SOW 模式、澆水、施肥、收成、觀察狀態、作物 sprite、look 乾濕、訊息；`farm.mjs` 補互動項目。
4. **擺進遊戲**：`field-01`／`planter-01` prefab＋Tiled 三件組、村子擺一塊田（主人可挪）、種植箱放置／撿回、karen 賣種子跟肥料、新配方。
5. **收尾**：`docs/farming.md` 取代這份、CLAUDE.md 加種菜段、頂替圖清單。
