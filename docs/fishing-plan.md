# 釣魚提案

狀態：2026-12-15 定案（第 8 節全部照推薦），**第 1～4 步完成**。設計定案的來源是 2026-12-15 的遊戲設計拷問：看得到魚影、瞄準拋竿、咬鉤時真實時間反應、水來自水域 prefab、通用的持續動作（回合自動跑、每種動作自己的速度）。

## 1. 玩家看到的流程

1. **點池塘**：包包裡有魚竿（`cat_sub` 有 `rod`）時，左鍵點池塘＝走到岸邊的互動點（prefab `pts`），沒有魚竿就跳出訊息「需要魚竿」。
2. **拿出魚竿＋瞄準**：到了就自動拿出魚竿（同砍樹的 `hold()`，收竿時放回去），進入**拋竿瞄準**：以玩家為中心畫出拋竿範圍（魚竿的 `range` 格）。游標在範圍內而且落在水面上＝準星，否則顯示禁止；右鍵或 Esc 取消。
3. **拋竿**：點水面就播揮竿動作，浮標落在點的位置，進入持續動作「釣魚中」：回合照魚竿的速度自動跑（村民照常走、時間照常過）。
4. **魚影**：池塘裡一直有幾條魚影在水域範圍內慢慢游（純外觀、照真實時間游，跟回合無關）。每條魚影出生時就決定是哪種魚，魚越大影子越大。
   - 釣魚中的每一回合，浮標附近（`notice` 半徑內）的魚影會擲骰看有沒有注意到浮標，**離浮標越近，機率越高**＝拋得越準越容易釣到
   - 注意到的魚影會游過來，碰浮標 1～2 下（浮標晃），然後咬鉤
5. **咬鉤**：回合停住，浮標往下沉＋頭上冒「！」，在**真實時間**的反應窗內（魚種決定，大魚比較短）左鍵點任何地方＝拉竿。
   - 成功：魚進包包，那條魚影消失，過一段時間（池塘的 `respawn`）再生一條
   - 失敗：魚影快速游走，釣魚結束（要重新拋竿）
6. **中斷**：釣魚中左鍵／右鍵／Esc＝收竿；受傷或有敵人進入視線也會自動收竿。存檔或換地圖時一定先收竿，釣魚狀態不存檔。

## 2. 資料

**usage.json**：新增 `"pond": {"caps": ["fish"]}`。

**caps.js 的 `CAPS`**：新增 `fish` 能力（`act:true`），prefab 參數：

| 參數 | 型別 | 說明 |
|---|---|---|
| `fish` | 魚種表 `[{id, w, time?}]` | 會出現的魚（item.json 的 id）、權重 `w`、`time` 選填 `day`／`night`（沒寫＝都會出現） |
| `shadows` | int，預設 3 | 同時有幾條魚影 |
| `respawn` | int，預設 120 | 釣走一條後過幾分鐘（遊戲時間）補回來 |

水域範圍先**共用 `hoverPoly`**（池塘的外框剛好就是水邊，場景分頁已經能畫），見第 8 節待決定事項 1。

**prefab.json**：新增 `pond-01`（`usage:"pond"`、水面 png、`zone`、`pts` 岸邊幾個點、`hoverPoly`、上面的參數），`isBlock:true`（水不能走）。

**item.json**：
- 魚竿 `fishing_rod`：`cat:"CAT_EQUIP"`、`cat_sub:["rod"]`、`equip`（拿在手上的圖），另加 `rod:{range:4, speed:150}`（拋竿範圍幾格、釣魚中每回合幾 ms）
- 魚：每種魚是一筆 CAT_FOOD，另加 `fish:{size, bite, window}`
  - `size`：1～3，魚影大小
  - `bite`：注意到浮標之後咬鉤的機率
  - `window`：反應窗 ms
  - 現有的 `raw_fish` 改成其中一種，另外再加 2 種（一種只在晚上出現）

**local.json**：動作名 `fish`，訊息 `_fish_need_rod`／`_fish_bite`／`_fish_get`／`_fish_escape`／`_fish_stop`；新文字照規則順手翻進 `lang/*.json`。

## 3. 程式

照 CLAUDE.md 的元件規則：元件之間不互相 import，透過 root 上的方法溝通；scene 也不 import 元件。

| 檔案 | 內容 |
|---|---|
| `src/components/com_busy.js`（新） | **持續動作**（見第 4 節），掛在玩家身上 |
| `src/components/com_fish.js`（新） | 池塘那一側：魚影（Graphics 橢圓，在水面零件上面）、魚種抽籤、注意／咬鉤判定、魚影重生跟存讀；`act` 檢查魚竿 → `taker.hold()` → `taker.aimCast(root, range)` |
| `src/items/fixture.js` | `COMS` 加 `fish: COM_Fish` |
| `src/data/caps.js` | `CAPS.fish` |
| `src/core/setting.js` | `GM.ST.CAST`（瞄準中）、`GM.ST.BUSY`（持續動作中）、`GM.FISH` |
| `src/scenes/GameScene.js` | `onPointerMove`／`onPointerDown` 多兩個分支：`CAST` 照技能瞄準那套換游標、點下去 `GM.player.cast(pt)`；`BUSY` 點下去轉給 `GM.player.busyClick(pt)`；Esc 收竿 |
| `src/roles/player.js` | `addCom(new COM_Busy())`；`process()` 在 `BUSY` 時不 `_pause()`，改呼叫 `busyStep()` |
| `src/core/equip.js`／`com_inventory.js` | 不用改：找魚竿用現有的 `findItem()`，拿在手上用現有的 `hold()` |

瞄準時的「落點是不是在水上」由池塘的 `root.inWater(pt)` 回答（點在 `hoverPoly` 多邊形內），範圍判斷由玩家這邊算（照技能 `_isInRange` 的做法，只是不看格子能不能站）。

## 4. 持續動作（最小版）

`COM_Busy` 在玩家 root 上掛：

- `root.busy(action)`：開始一個持續動作，`bb.sta = GM.ST.BUSY`
- `action` 是一般物件，由發起的元件（這次是 `COM_Fish`）提供：
  - `speed`：每回合停多少 ms（真實時間）
  - `step()`：每回合呼叫一次，回傳 `'go'`（繼續）或 `'done'`（結束）；可以是 async（咬鉤時在裡面等反應窗）
  - `click(pt)`：BUSY 中玩家點畫面時呼叫，回傳 `true`＝它處理掉了（例如拉竿），`false`＝當成取消
  - `stop(reason)`：結束時收尾（收浮標、放回魚竿）
- 中斷：`DAMAGE` 事件、`COM_Sense` 看到敵人、玩家取消 → `stop('cancel')`
- `player.process()` 在 BUSY 時：`await busyStep()`（裡面跑 `step()` 再等 `speed` ms），不等輸入，回合照常往下走

之後的「原地等待」「睡覺快轉」「在工作站做東西」都用同一個 `root.busy()`，這次不做它們。

## 5. 頂替的圖（之後要換）

| 用途 | 先用 | 之後 |
|---|---|---|
| 池塘水面 | `terrain_tiles_v2` 裡那塊水的圖塊（maps 圖可以給 prefab 用）拼成一片 | 畫一張池塘圖 |
| 魚影 | Graphics 畫半透明深色橢圓（不用圖） | 魚剪影圖 |
| 浮標 | Graphics 小紅白圓點 | 浮標圖 |
| 魚竿 | 現有的法杖（`staff`）圖 | 魚竿圖＋icon |
| 新的魚 icon | `icons` sheet 裡現有的魚（`icons:259`）換色或換格 | 每種魚一張 icon |
| 揮竿動作 | 現有武器動畫裡揮的那一段 | `anim.json` 新增 `cast` |

## 6. 測試

新增 `scripts/test/fish.mjs`（用 `harness.mjs`）：

- `give()` 魚竿 → 跟池塘互動 → 進入 `CAST`；沒有魚竿 → 出現訊息、狀態不變
- 拋到水外／範圍外 → 拋不出去
- 拋竿 → `BUSY`、回合會自動前進（時間有在跑）
- 測試用固定亂數種子，讓魚一定咬鉤 → 模擬點擊 → 包包多一條魚、魚影少一條；不點 → 魚跑掉、回到 `IDLE`
- 釣魚中受傷 → 自動收竿
- 釣走後存檔、讀檔 → 魚影數量跟重生時間正確

另外把 `CLAUDE.md` 的測試清單補上 `fish.mjs`，並寫一份 `docs/fishing.md`（完成後的說明，取代這份提案）。

## 7. 這次不做

- 魚餌（要等製作系統）
- NPC 釣魚（作息 `do:"fish"`）
- 在 Tiled 畫的河（之後讓水格子也能回答 `inWater()`，釣魚程式不用改）
- 井裡釣怪東西（跟井水事件一起做）
- 場景分頁的「魚種表」表單（工具歸主人，見第 8 節待決定事項 5）

## 8. 待主人決定

1. **水域範圍**：先共用 `hoverPoly`（**推薦**，場景分頁已經能畫），還是另開一個 `water` 欄位（形狀可以跟 hover 外框不一樣，但場景分頁要加編輯功能）？
2. **拉竿失敗之後**：結束釣魚、要重新拋竿（**推薦**，比較有緊張感），還是浮標留著繼續等下一條？
3. **池塘放在哪張地圖**：我會挑 brooklyn 附近一張野外地圖的空地放一個；主人有指定的位置嗎？（Tiled 地圖我只會加一個 prefab 物件，不動其他東西）
4. **魚竿**：做成手持道具 `CAT_EQUIP`（可以一直拿在手上，也會擋住另一把同手的武器）＋釣魚時自動拿出來（**推薦**），還是只放在包包、只在釣魚時才拿出來？
5. **場景分頁**：prefab 參數裡的魚種表是新的型別，場景分頁現在不會畫它的表單。先直接手寫 `prefab.json`（**推薦**），等主人有空再加表單？

## 9. 實作步驟（每步一個 commit，做完就停下來給主人玩）

1. ✅ **持續動作**：`COM_Busy`、`GM.ST.BUSY`、`player.process()` 的分支、中斷；除錯面板指令 `wait <分鐘>`（`root.idleFor()`）；`scripts/test/busy.mjs`
2. ✅ **池塘＋魚影**：`pond` usage、`COM_Fish` 的魚影（只會游，照真實時間；白天 6～18 點）、`pond-01` prefab（4×3 格水、錨點在水面上緣中間、`hoverPoly` 切角八邊形、岸邊 14 個 `pts`、Tiled 三件組照場景分頁格式產生）、放進 `m_04x06`（村子南邊，錨點在格子 (54, 6)）；魚 `raw_fish`／`fish_carp`／`fish_catfish`（晚上）＋`fish.size`；`scripts/test/fish.mjs`
3. ✅ **拋竿瞄準**：做成通用的「點一個位置」`com_aim.js`（狀態叫 `GM.ST.AIM`，不叫 CAST）：範圍圓＋落點準星（白＝可以、紅＝不行），右鍵／Esc 取消、等輸入時回合不走；池塘 `act`＝`fish`（左鍵預設、走到岸邊 `pts`）、找魚竿（手上的優先，包包的暫拿 `hold()`）、揮竿（先借 `anim_melee`）、浮標＋釣線、`busy()` 等著（還不會咬鉤）、收竿；魚竿 `fishing_rod`（借法杖的圖）`rod:{range:4, speed:150}`
4. ✅ **等咬鉤＋拉竿**：每回合最近的魚影在 `NOTICE`（56px）內照距離擲骰注意（貼著 25%、越遠越低）→ 游過去 → 試探 1～2 下 → 照魚的 `fish.bite` 擲骰咬鉤 → 回合停住、浮標沉、頭上 ❗、真實時間 `fish.window` ms 內點畫面＝釣到（進包包、魚影消失、`respawn` 分鐘後補回），沒點＝魚快速游開、釣魚結束；收竿時游過來的魚影回去照常游；魚影重生每分鐘（遊戲時間）檢查；存檔只在有魚還沒補回來時存 `{n, respawns}`（種類下次重抽）；擲骰走 `com._roll()`（測試換掉）
5. **收尾**：`fish.mjs`、`docs/fishing.md`、CLAUDE.md、翻譯、頂替清單確認
