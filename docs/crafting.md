# 製作

2026-12-15 完成（取代 `crafting-plan.md`）。配方寫在 **`recipe.json`（手寫來源檔）**；玩家身上的 `COM_Craft` 照配方做東西（走持續動作 `COM_Busy`，見 [fishing.md](fishing.md) §3）；工作站＝Fixture 的 `manu` 能力（`COM_Manu`）；面板 `UiCraft`。測試：`scripts/test/craft.mjs`；檢查：`node scripts/recipe.js`（run_all 會跑）。

## 1. 玩起來

1. **打開製作面板**：
   - **隨手做**：主畫面 ⚒️ 鈕或 `C` 鍵（閒著才開；焦點在輸入框時不算），列 `at` 有 `hand` 的配方
   - **工作站**：左鍵點灶／鍋子／工作台（act `craft`）＝走到互動點後打開，**只列 `at` 有這個工作站的**配方（2026-12-15 定案：灶＝只有料理，不混隨手做的）
2. **上半＝生產清單**（2026-12-23 改版，取代左欄清單＋右上說明）：標題列＝在哪（隨手做／工作站的 `lab`）。分頁照配方 `grp` 動態產生（只列這個工作站有的分類，順序照 recipe.json 出現先後，沒寫 `grp`＝最後的「其他」；ui.json 的 `tabs` 是空的、`_fillTabs()` 分類變了才重建分頁鈕，分頁字照 `TAB_TEXT` 換行），右邊「☐ 只顯示能做的」（記在面板上，同一次遊戲期間再打開還是一樣，不存檔）。下面可捲動的格子＝這一頁的配方，**跟物品欄一樣 80 格**（`RecipeSlot`，一列 5 格、外框固定 5 格寬，格子少也靠左），格子只有成品圖示、一次出 n 個標 `xN`（不畫耐久／容量／次數：`setChildAlpha` 關，格子的 alpha 同步時才不會被蓋回來）；**材料或工具不夠的也列、只有圖示變淡 0.7（`setAble()`，底色不變；整格半透明會透出深色清單底，火把這類深色圖示看不清楚）**；選中＝金框。**hover 格子＝道具資訊（`UiInfo`）＋配方 hint**：材料（`包包有/單個`，不夠紅字）、工具（沒有紅字）、時間、材料夠做幾個（`craft_can`）。左鍵點＝選中（數量歸 0、下半換預覽）；打開面板先選第一頁第一格（進行中的訂單＝那個配方那一頁）。**做的時候**點格子沒反應，hover／切分頁／篩選照常，進行中的配方一定列出來。
3. **下半＝控制**（面板 540×655、隨手做和工作站同樣大小；**寬度固定**，換配方／工作站／語言都不變，也不會疊到右邊的背包；配方清單＝深咖啡底沒有框線，材料格組外圍也沒有框線），格子都是 80：① 材料 3×2 格（2026-12-22）：**右上＝包包有幾個**（`CraftSlot.setHave()`，永遠顯示）、**右下＝`總數/單個`**（數量 0＝`0/2`、數量 1 也寫 `2/2`）；還沒做＝預覽，總數＝單個 × 數量，包包的 < `max(單個, 總數)`（數量 0 看單個）＝右上右下都紅字＋圖示半透明 0.5，底色跟夠的一樣（不蓋黑、不套 count 0 的 0.25）；夠的圖示實心；生產中＝工作站剩下的備料／`job.in`（每開始做一份就少一份，最後一份開始時格子變空） ② 材料右邊：燃料格｜成品格左右並排，材料｜燃料｜成品等距、成品貼右邊（`stationRow` 吃剩下的寬度，裡面 `spacer`｜燃料｜`spacer`｜成品；不用燃料的工作站只藏燃料格），燃料總共還能燒幾分（正在燒的剩餘＋燃料格數量×每個分鐘，純分鐘）＋沒燃料時紅字「等燃料」在燃料格底下 ③ 黃字提示（先領回剩餘材料／先領完其他成品，沒字不佔位）④ `－ 數量 ＋`（0～材料夠做的上限；**預設 0**，打開面板、換配方、做完、取消都歸 0）、進度條、製作鈕（2026-12-22）。**製作鈕＝製作／取消同一顆**：沒在做＝「製作」（數量 0＝灰）、做到一半＝「取消」（隨手做 `root.cancelCraft()`、工作站 `cancelManufacture()`）；**進度條看整批**＝（已完成＋這一個的進度）÷ 總數，文字拆兩段：左 `2/5`（`craft_bar_cnt`）、右 `⏳18`＝整批剩幾分（`craft_bar_time`，不寫單位），沒在做＝選中配方×數量的預估 `0/3`／`⏳30`（同兩個 key，數量 0＝兩段都空白）；條的文字 pin 著不參與排版（長字不撐開面板）、`layout()` 排完擺上去：數量貼左、時間貼右，離邊 `BAR_GAP`（10px）；工作站等燃料時條停住。做的時候點選跟數量鎖住；做完／中斷馬上回到可以下一單（鈕變回製作、數量歸 0、條清空、不另外提示）。**隨手做沒有 ②**；材料格只能看不能拿。hover 燃料格＝可用燃料＋各燒幾分鐘（空格也顯示，有燃料就接在物品資訊下面）。
4. **隨手做**：面板不關（2026-12-22），玩家進持續動作（頭上 ⚒，每回合 1 分鐘、停 `GM.CRAFT_SPEED` ms），進行中的訂單 `root.craftJob()`＝`{rid, total, done, left, time}`（面板每回合 `TimeSystem` 更新進度條，結束時 `send('refresh')`）。**關面板＝取消**（手做不能做別的事；自己關、被擠掉、換場景都算）。每 `time` 回合做好一個才從包包扣材料，成品進包包（滿了掉腳邊）、訊息 `_craft_get`。點畫面／右鍵／Esc／受傷／戰鬥／敵人察覺可中斷，已完成的成品留下，正在做的材料不扣。
5. **工作站**：按製作立即扣除整批材料，面板不關（2026-12-22），由工作站依遊戲時間獨立生產，玩家可離開（關面板不取消）；成品留在工作站輸出欄，同種產品可繼續累積，換產品前要領空成品。材料一份開始時才從工作站的備料扣除。取消訂單會把尚未開始的材料全部退回包包、裝不下的丟在工作站旁邊（`ctx.dropItem()`，2026-12-22），工作站材料格清空、可以馬上開新單；正在做的那份已經扣掉、不退。（舊存檔若還有沒工作單的備料：右下只寫數量，要先領回才能開新單。）生產中材料鎖定，成品可隨時領取。
6. **領取／燃料**：工作站面板會一併開包包，成品、可退回材料與未燃燒的燃料可個別拖曳到包包，或**右鍵格子＝選單「領取」**（2026-12-22 取代「全部領取」鈕；跟物品欄一樣開 `UiOption`，只有這一項，`CraftSlot.claim()`→`takeManufacture(i, player)` 整疊收進包包、裝不下的留在原格；變暗的格子（生產中的材料、預覽）、空格、`count:0` 的半透明圖示不跳選單）。燃料欄手動拖入燃料（usage 的 `fuel` 表裡有的），同種疊上去、不受 cps 限制，不同種＝互換（格子裡那疊換到游標上，`addManufactureFuel()` 回傳換出來的那疊）；點燃一個燃料後轉成燃燒分鐘，閒置保存剩餘燃燒時間，耗盡則暫停，補充後續做。正在燒的種類記在 `work.burnId`（點火時寫、`burn` 燒到 0 清掉）：燃料格空了但還有 `burn` 時，格子顯示 `burnId` 的半透明圖示（`count:0`，拿不走、可以放任何燃料）；還在燒時可以補別種，拿出來又變回燒的那種。可先備料再補燃料。成品格同理：沒成品但有在製作，顯示 `job.out` 的半透明圖示。**拖曳＝拿取，跟物品欄一樣**（2026-12-22）：製作面板的格子（`CraftSlot`）一拖起來就整疊從工作站拿出來（`empty()`→`pullManufacture(i)`，生產中材料鎖定拿不了），游標上那疊算玩家的（`dragOwner`）；只有燃料格收東西（`acceptDragged`），成品格／材料格什麼都不收；點格子以外＝丟在地上（玩家的 `drop`）；關面板（含 C 鍵）不清掉拖曳、東西留在游標上。工作站的格子不受 cps 限制，所以游標上那疊可能超過 cps，放進包包照 `InventoryService` 的規則：空格放 cps 個、剩下的留在游標；同種合併到 cps；不同種＝≤ cps 互換、> cps 不給放。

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
- 目前：`stove`（灶 `stove-01`，旅館一樓）、`pot`（鍋子，`station:"stove"` 共用灶的配方）、`bench`（工作台 `bench-01`，`m_00_00/house-02`）。
- 新增一種工作站：usage.json 加一筆 `{"caps":["manu"]}`（要共用別人的配方就寫 `station`）＋prefab 寫那個 `usage`、`zone`、`pts`；`node scripts/tiledtypes.js` 會補 Tiled 下拉。
- `usage.json` 的 `fuel` 是可接受的燃料 item id → 燃燒分鐘，鍋子沿用 `station:"stove"` 的設定；灶／鍛造爐目前支援木材 20、木炭 40、煤礦 60 分鐘，其他工作站不用燃料。木炭在灶以木材 1 個製作 10 分鐘。
- **起火**（2026-12-23）：有 `fuel` 的工作站（灶、鍛造爐）由 `COM_Manu` 決定 prefab 的 look：`(訂單在燒 job && burn>0) || 有人在用` ＝ `on`，其他 `off`（等燃料、做完、取消都熄，剩的燃燒時間照舊留著）。NPC 作息的 `op('use')`／`op('unuse')` 在這種工作站只切「有人在用」旗標 `_using`（不存檔，作息會重新 use），`ops()` 對這兩個看旗標不看 look，所以馬斯克收工不會關掉玩家的火、玩家的單燒完也不會關掉馬斯克的火。工作站在地圖上自己掛 `TimeSystem` 每回合補算＋重算火（不靠面板），開單／取消／加燃料／讀檔後也當下重算；prefab 寫 `saveLook:false`，進地圖照狀態算。不用燃料的工作站不碰 look。
- `COM_Manu`（`src/components/com_manufacture.js`）處理 act `craft`、工作站的備料／燃料／輸出與訂單。`src/systems/manufacture.js` 依遊戲總分鐘與上次結算時間 `at` 補算，包括跨地圖、存讀檔；每個實例的 `manu.work` 隨自身存檔，工作站有訂單或內有物品時禁止拾取。
- **舊存檔**：以前材料要拖進灶的格子（`manu.storage`）。讀到還有東西就留在 `_legacy`（存檔照存），玩家下次用它時倒回包包（滿了掉地上）＋訊息 `_craft_return`，還完就不存。

## 4. 程式

| 檔案 | 內容 |
|---|---|
| `src/components/com_craft.js`（玩家） | `root.recipesAt(station)`＝看得到的 `[[id, recipe]]`（`station` null＝`hand`，只列 `at` 有它的）、`root.craftable(rid)`＝材料／工具夠做幾個（不看工作站）、`root.craft(rid, n, station)`＝開始做（不在這個工作站／`if` 不成立／缺工具／材料不夠＝回 false＋訊息） |
| `src/ui/uicraft.js` | ui.json `panels.craft`（標題 `title`；上 `tabs`（空的，程式建分頁鈕）＋`only`＋`list`；下 `craftBottom`＝`mats`＋`stationRow`（`fuelBox`＝`fuel`＋`burn`、`output`）；`ctrl`＝`hint`＋數量列）；分頁跟配方格（`RecipeSlot`，在 `uiclass.js`，hover 的 `hint`＝`_recipeHint()`）自己組，同一頁配方沒變就只更新半透明／hint 不重建，`show(owner)`／`toggle(owner)`，owner null＝隨手做，`_setOwner()` 藏掉用不到的區塊，`_refreshSlots()` 填格子；格子是 `CraftSlot`（ui.json 型別 `matgrid`／`craftslot`），拖起來就從工作站拿出來（`pullManufacture`）、右鍵選單「領取」＝`claim()`（UiOption 的 `claim` 鈕），`hint`＝hover 多顯示的一段 |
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
