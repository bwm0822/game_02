# 製作

2026-12-15 完成（取代 `crafting-plan.md`）。配方寫在 **`recipe.json`（手寫來源檔）**；玩家身上的 `COM_Craft` 照配方做東西（走持續動作 `COM_Busy`，見 [fishing.md](fishing.md) §3）；工作站＝Fixture 的 `manu` 能力（`COM_Manu`）；面板 `UiCraft`。測試：`scripts/test/craft.mjs`；檢查：`node scripts/recipe.js`（run_all 會跑）。

## 1. 玩起來

1. **打開製作面板**：
   - **隨手做**：主畫面 ⚒️ 鈕或 `C` 鍵（閒著才開；焦點在輸入框時不算），列 `at` 有 `hand` 的配方
   - **工作站**：左鍵點灶／鍋子／工作台（act `craft`）＝走到互動點後打開，**只列 `at` 有這個工作站的**配方（2026-12-15 定案：灶＝只有料理，不混隨手做的）
2. **左欄**：最上面是在哪（隨手做／工作站的 `lab`），「☐ 只顯示能做的」（記在面板上，同一次遊戲期間再打開還是一樣，不存檔），下面照 `grp` 分組列配方（順序照 recipe.json），**材料或工具不夠的也列、半透明**（一般配方都看得到）。
3. **右欄**（2026-12-21 改版，面板 540×670、隨手做和工作站同樣大小；**寬度固定**＝清單 200、說明框 310，換配方／工作站／語言都不變，也不會疊到右邊的背包：清單名字、說明、工具、提示、進度文字都照固定寬度換行（`uicraft.js` 的 `ROW_TEXT`／`DETAIL_W`／`BTN_TEXT`、ui.json 的 `wrapWidth`，改面板寬度要一起改），清單名字換行時圖示靠上；配方清單和說明＝深咖啡底沒有框線，材料格組外圍也沒有框線）：**上半可捲動**＝成品圖示／名字／說明、工具（沒有紅字）、製作時間，最底下是提示（先領回剩餘材料／先領完其他成品）；**下半固定**，格子都是 80：① 材料 3×2 格，還沒做時預覽「包包有幾個／要幾個」（× 數量，不夠紅字變暗），生產中是剩餘備料 ② 燃料格（左，不用燃料的工作站沒有）、進度／本件剩幾分／燃燒剩幾分（中）、成品格（右）③ 取消／全部領取 ④ `－ 數量 ＋`（1～材料夠做的上限）、「製作」（做不了＝灰）。**隨手做沒有 ②③**，高度讓給說明；材料格只能看不能拿。hover 燃料格＝可用燃料＋各燒幾分鐘（空格也顯示，有燃料就接在物品資訊下面）。
4. **隨手做**：面板關掉，玩家進持續動作（頭上 ⚒，每回合 1 分鐘、停 `GM.CRAFT_SPEED` ms）。每 `time` 回合做好一個才從包包扣材料，成品進包包（滿了掉腳邊）、訊息 `_craft_get`。點畫面／右鍵／Esc／受傷／戰鬥／敵人察覺可中斷，已完成的成品留下，正在做的材料不扣。
5. **工作站**：按製作立即扣除整批材料，關閉面板，由工作站依遊戲時間獨立生產，玩家可離開；成品留在工作站輸出欄，同種產品可繼續累積，換產品前要領空成品。材料一份開始時才從工作站的備料扣除。取消訂單會退回尚未開始的材料，包包滿了就留在材料格，領空後才能開始新訂單。生產中材料鎖定，成品可隨時領取。
6. **領取／燃料**：工作站面板會一併開包包，成品、可退回材料與未燃燒的燃料可個別拖曳到包包；「全部領取」收取成品與未鎖定材料，裝不下的留在原格。燃料欄手動拖入一種燃料，同種可堆疊；點燃一個燃料後轉成燃燒分鐘，閒置保存剩餘燃燒時間，耗盡則暫停，補充後續做。可先備料再補燃料。

## 2. recipe.json

```json
{
  "plank": {"grp": "material", "at": "bench", "in": {"wood": 1}, "tool": "axe", "out": {"id": "plank", "n": 2}, "time": 20},
  "torch": {"grp": "tool", "at": "hand", "in": {"wood": 1}, "out": "torch", "time": 10}
}
```

| 欄位 | 說明 |
|---|---|
| key | 配方 id（ASCII），通常＝成品 id；同一個成品兩種做法另取名 |
| `out` | 成品 item id，或 `{id, n}`＝一次做出 n 個（`recipecheck.js` 的 `outOf()`） |
| `in` | 材料 `{item id: 數量}`，最多六種，做一個扣一次 |
| `at` | **必填**，在哪做：`hand`＝隨手做，或工作站名；可以寫陣列＝好幾個地方都能做（如 `["hand","stove"]`，`recipecheck.js` 的 `placesOf()`） |
| `tool` | 選填，裝備或包包裡要有一樣 `cat_sub` 含它的道具（不消耗、不用拿出來） |
| `time` | 做一個幾分鐘（遊戲時間） |
| `grp` | 分類，面板分組，文字＝`local.json` 的 `craft.<grp>`（`food` 料理／`tool` 工具／`material` 加工＝做別的東西用的半成品，如木板） |
| `if` | 選填，條件式（`script.js` 的 `evalCond`，可用 `item:<id>`、quality）；不成立＝**看不到也做不了**（例如劇情寫 quality 解鎖配方） |

名字／說明用成品 item 的文字，配方本身沒有要翻的字。

`scripts/recipe.js`（邏輯在 `src/data/recipecheck.js`）：成品／材料不在 item.json、數量不是正整數、沒寫 `at`、`at` 不是 `hand` 也不是工作站、`tool` 沒有道具的 `cat_sub` 對得到、`if` 用到沒宣告的 quality、`grp` 沒有 local → 錯誤；沒寫 grp、不認識的欄位 → 警告。

## 3. 工作站

- **工作站名**寫在 **usage.json** 那筆的 `station`，沒寫＝usage 本身；只有有 `manu` 能力的 usage 才算（`stationsOf()`）。不放 prefab 參數：鍋子是 item.json 放置的道具，沒有 prefab。
- 目前：`stove`（灶 `stove-01`，旅館一樓）、`pot`（鍋子，`station:"stove"` 共用灶的配方）、`bench`（工作台 `bench-01`，`m_04x05/house-02`）。
- 新增一種工作站：usage.json 加一筆 `{"caps":["manu"]}`（要共用別人的配方就寫 `station`）＋prefab 寫那個 `usage`、`zone`、`pts`；`node scripts/tiledtypes.js` 會補 Tiled 下拉。
- `usage.json` 的 `fuel` 是可接受的燃料 item id → 燃燒分鐘，鍋子沿用 `station:"stove"` 的設定；灶／鍛造爐目前支援木材 20、木炭 40、煤礦 60 分鐘，其他工作站不用燃料。木炭在灶以木材 1 個製作 10 分鐘。
- `COM_Manu`（`src/components/com_manufacture.js`）處理 act `craft`、工作站的備料／燃料／輸出與訂單。`src/systems/manufacture.js` 依遊戲總分鐘與上次結算時間 `at` 補算，包括跨地圖、存讀檔；每個實例的 `manu.work` 隨自身存檔，工作站有訂單或內有物品時禁止拾取。
- **舊存檔**：以前材料要拖進灶的格子（`manu.storage`）。讀到還有東西就留在 `_legacy`（存檔照存），玩家下次用它時倒回包包（滿了掉地上）＋訊息 `_craft_return`，還完就不存。

## 4. 程式

| 檔案 | 內容 |
|---|---|
| `src/components/com_craft.js`（玩家） | `root.recipesAt(station)`＝看得到的 `[[id, recipe]]`（`station` null＝`hand`，只列 `at` 有它的）、`root.craftable(rid)`＝材料／工具夠做幾個（不看工作站）、`root.craft(rid, n, station)`＝開始做（不在這個工作站／`if` 不成立／缺工具／材料不夠＝回 false＋訊息） |
| `src/ui/uicraft.js` | ui.json `panels.craft`（右上 `detail`；右下固定區 `mats`／`stationRow`（`fuelBox`＋`fuel`、`progress`、`output`）／`stationActions`／數量列）；配方列跟說明卡自己組，`show(owner)`／`toggle(owner)`，owner null＝隨手做，`_setOwner()` 藏掉用不到的區塊，`_refreshSlots()` 填格子；格子是 `CraftSlot`（ui.json 型別 `matgrid`／`craftslot`），拖曳領取等到放進包包時才扣工作站物品，`hint`＝hover 多顯示的一段 |
| `src/data/db.js` | `DB.recipe(id)`／`DB.recipes()` |
| `src/core/setting.js` | `GM.CRAFT`（act）、`GM.CRAFT_SPEED`（30 ms）、`UI.TAG.CRAFT` |
| `src/ui/uidebuger.js` | 除錯指令 `craft <配方> [數量] [工作站]`（不用站在工作站旁，工作站沒給＝配方 `at` 的第一個） |

拿掉的：`UiManufacture`／`panels.manufacture`、item.json 的 `make`／`cook`、`GM.COOK`、`UiInfo.addMake`。`MatSlot`／`OutputSlot` 跟 ui.json 的 `output` 型別（2026-12-21，改用 `CraftSlot`／`craftslot`）。

## 5. 頂替的圖（之後要換）

| 用途 | 先用 | 之後 |
|---|---|---|
| 工作台 `bench-01` | 桌子 `Table` 的圖；Tiled 縮圖 `prefab-bench-01.png` 抄 `prefab-table-01.png`（場景分頁「重產縮圖」會照實際零件重產） | 工作台圖（上面有工具） |
| 製作中頭上 | emoji ⚒（`root.pop`） | 小鐵鎚動畫 |
| 主畫面鈕 | emoji ⚒️ | 製作 icon |
| 烤鯉魚／烤鯰魚 | `icons:260`（鹽烤魚） | 各自的 icon |
| 烤蘋果 | `icons:224`（蘋果） | 烤蘋果 icon |
| 蘑菇湯 | `icons:236`（蘑菇） | 湯碗 icon |
| 木板 | `free_028`（木材） | 木板 icon |
| 種菜的配方（烤馬鈴薯、番茄蔬菜湯、種植箱） | 見 [farming.md](farming.md)「頂替圖」 | |
| 製作動作 | 沒有動畫（站著） | 敲打／攪拌（`anim.json`） |

## 6. 還沒做

- **NPC 代工**（材料交給鐵匠、隔天來拿）
- NPC 自己用工作站做東西（作息 `do`）
- 品質／熟練度／失敗機率
- 鐵匠爐（`forge`）當工作站：要先有礦／鐵錠（挖礦延後）
- 製作分頁（recipe.json 的編輯工具，歸主人；現在手寫＋`scripts/recipe.js`）
- 鍋子的 prefab（主人說先不做，等鍋子有自己的圖）
