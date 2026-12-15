# 製作提案

狀態：2026-12-15 定案（第 8 節全部照推薦），**第 1～4 步完成**。設計定案的來源是 2026-12-15 的遊戲設計拷問：一般配方直接看得到、現代發明靠靈感筆記本；簡單的東西隨手做、其他的到工作站做，之後加 NPC 代工；配方放在新檔 `recipe.json`。這次只做「配方＋隨手做＋工作站」，靈感筆記本跟 NPC 代工排在種菜之後（見第 7 節）。

## 1. 現況（要換掉的東西）

- `COM_Manu`（`src/components/com_manufacture.js`，能力 `manu`，usage `stove`／`pot` 有掛）：配方清單寫死在程式裡（`['cook','salt_baked_fish']`），材料要**拖進灶自己的格子**，按「製作」立刻變出來、不花時間。
- 配方散在 item.json：`salt_baked_fish.make`（`{items:{raw_fish:1, salt:2}}`）、`raw_meat.cook`（`{id:"cooked_meat"}`）。
- `UiManufacture`（ui.json `panels.manufacture`：配方 menu、材料格 mats、成品格 output、make 鈕）。
- 地圖上目前只有 `m_04x05` 擺了一個 `stove-01`。

## 2. 玩家看到的流程

1. **打開製作面板**：
   - **隨手做**：主畫面按鈕列多一個「製作」鈕（快捷鍵 `C`），列出不需要工作站的配方
   - **工作站**：左鍵點灶／工作台＝走過去打開同一個面板，列出**這個工作站的配方＋隨手做的配方**
2. **選配方**：左欄照分類列配方（料理／工具／材料…），**材料不夠的也列出來但變灰**（一般配方都看得到）；上方一個「☐ 只顯示能做的」。
3. **右邊看細節**：成品（icon、名字、說明，hover 照現有的 `UiInfo`）、每種材料「包包裡有幾個／要幾個」（不夠的紅字）、需要的工具（不消耗，例如鐵鎚）、要花多久（遊戲時間）、數量 `－ 1 ＋`（上限＝材料夠做幾個）。
4. **按「製作」**：關掉面板，玩家進入持續動作「製作中」（`root.busy()`，頭上 ⚒，回合自動跑、時間照常過）。
   - 每做好一個：從**包包**扣材料、成品進包包（包包滿了掉在腳邊），頭上跳「＋1 烤魚」
   - 做完 N 個自動結束；中途點畫面／受傷／敵人察覺＝中斷，**已經做好的留著，正在做的那個不扣材料**
5. **材料直接從包包拿**，不再拖進工作站的格子（工作站不存東西）。

## 3. 資料

### recipe.json（新，手寫來源檔）

```json
{
  "cooked_meat":     {"grp":"food",  "at":"stove", "in":{"raw_meat":1},            "out":"cooked_meat", "time":20},
  "salt_baked_fish": {"grp":"food",  "at":"stove", "in":{"raw_fish":1, "salt":2},  "out":"salt_baked_fish", "time":30},
  "torch":           {"grp":"tool",  "in":{"wood":1},                              "out":"torch", "time":10},
  "fishing_rod":     {"grp":"tool",  "at":"bench", "in":{"wood":2}, "tool":"axe",  "out":"fishing_rod", "time":60}
}
```

| 欄位 | 說明 |
|---|---|
| key | 配方 id（ASCII），通常＝成品 id；同一個成品有兩種做法時另取名（`torch_resin`） |
| `out` | 成品 item id，或 `{id, n}`（一次做出 n 個） |
| `in` | 材料 `{item id: 數量}`，做一個扣一次 |
| `at` | 工作站名（見下面）；沒寫＝隨手做 |
| `tool` | 選填，包包裡要有一樣 `cat_sub` 含這個字的道具（不消耗）；手上拿的也算 |
| `time` | 做一個要幾分鐘（遊戲時間），一回合＝1 分鐘 |
| `grp` | 分類，面板左欄分組用，文字走 `local.json` 的 `craft.<grp>` |
| `if` | 選填，條件式（`script.js` 的 `evalCond`，如 `"q.idea_soap>0"`）；不成立＝**看不到**。先留欄位，靈感筆記本之後就是寫 quality 讓它成立 |

名字／說明直接用成品的 item 文字，配方本身沒有要翻譯的字（只有 `craft.<grp>`）。

### 工作站

- 工作站名寫在 **usage.json** 那筆的 `station`（沒寫＝usage 本身），有 `manu` 能力的 usage 才算工作站，配方的 `at` 對它（`recipecheck.js` 的 `stationsOf()`）。不放 prefab 參數：鍋子是 item.json 放置的道具，沒有 prefab。
- 這次的工作站：
  - `stove`（灶：料理）＝現有 `stove-01`
  - `pot`（鍋子：可以放在地上的小灶）＝現有 item `pot`，usage.json 寫 `station:"stove"`，跟灶共用配方
  - `bench`（工作台：木工、工具）＝新 usage `bench`＋新 prefab `bench-01`，放在 brooklyn
- 鐵匠爐（現有 deco `forge`，馬斯克在打的那個）這次不變成工作站，見第 8 節 4。

### item.json

- 拿掉 `salt_baked_fish.make`、`raw_meat.cook`（搬進 recipe.json）。
- 新增幾樣成品讓料理跟工具有東西做（先用現有 icon 頂替，見第 5 節）：烤鯉魚 `grilled_carp`、烤鯰魚 `grilled_catfish`、烤蘋果 `baked_apple`、蘑菇湯 `mushroom_soup`（`mushroom`×2；`bottle` 是重複用的水壺，不當材料）、木板 `plank`（`wood`×1→2）。

## 4. 程式

| 檔案 | 內容 |
|---|---|
| `src/data/db.js` | 載入 recipe.json：`DB.recipe(id)`、`DB.recipes()` |
| `src/data/recipecheck.js`（新）＋`scripts/recipe.js`（新） | 靜態檢查：`out`／`in` 的 item 存在、數量是正整數、`at` 是某個 prefab 的工作站、`tool` 有道具的 `cat_sub` 對得上、`if` 能解析、`grp` 在 local.json；`run_all` 加一步 |
| `src/components/com_craft.js`（新，掛玩家） | `root.recipesAt(station)`（看得到的配方）、`root.craftable(rid)`（材料／工具夠做幾個）、`root.craft(rid, n)`（開 `root.busy()`：每 `time` 回合扣一次材料、`root.receive()` 成品、跳字；中斷照第 2 節） |
| `src/components/com_manufacture.js` | 改小：只剩「我是哪個工作站」＋ act `cook` 改名 `craft` 通知 scene 開面板，**拿掉自己的 storage／output／make** |
| `src/ui/uicraft.js`（新）＋ui.json `panels.craft` | 取代 `UiManufacture`：左配方清單（分組、變灰、只顯示能做的）、右細節（材料有／要、工具、時間、數量、製作鈕）；`uimanufacture.js` 跟 `panels.manufacture` 刪掉 |
| `UiButtons`／`GameScene.js` | 主畫面「製作」鈕＋`C` 鍵＝`Ui.on(CRAFT, null)`（隨手做）；點工作站＝`Ui.on(CRAFT, 工作站)` |
| `src/core/setting.js` | `UI.TAG.CRAFT`、`GM.CRAFT`（act 名） |
| `src/roles/player.js` | `addCom(new COM_Craft())` |

**舊存檔**：灶的存檔裡如果有 `manu.storage` 的東西（之前拖進去的材料），讀檔時**還給玩家**（倒進包包，滿了掉地上），之後就不存了。`pot` 被撿起來時的 `onpickup` 也一起拿掉。

## 5. 頂替的圖（之後要換）

| 用途 | 先用 | 之後 |
|---|---|---|
| 工作台 `bench-01` | 現有 `table-01` 的圖 | 工作台圖（上面有工具） |
| 製作中頭上 | emoji ⚒（`root.pop`） | 小鐵鎚動畫 |
| 主畫面「製作」鈕 | 現有 `GM.ICON.TOOL` | 製作 icon |
| 新料理／木板 icon | `icons` sheet 裡相近的格子 | 每樣一張 icon |
| 製作動作 | 沒有動畫（站著） | 敲打／攪拌（`anim.json`） |

## 6. 測試

新增 `scripts/test/craft.mjs`（用 `harness.mjs`）：

- 隨手做：`give()` 木頭 → `craft('torch', 1)` → BUSY、時間前進 `time` 分鐘 → 包包多一把火把、木頭少一個
- 材料不夠 → `craftable()`＝0、按不下去
- 工作站限定：沒站在灶旁邊看不到 `cooked_meat`；打開灶的面板看得到料理＋隨手做
- 做 3 個中途中斷 → 已做好的留著、剩下的材料沒扣
- `tool`：沒有斧頭看得到但做不了；有斧頭可以做、斧頭還在
- `if`：條件不成立看不到，`q()` 設好就出現
- 舊存檔：灶裡有東西 → 讀檔後回到包包

另外 `CLAUDE.md` 測試清單補 `craft.mjs`，完成後寫 `docs/crafting.md` 取代這份提案。

## 7. 這次不做

- **靈感筆記本**（現代發明）：只先留 `if` 欄位；筆記本 UI、怎麼得到靈感（看到東西／聊天觸發）排在種菜之後
- **NPC 代工**（把材料交給鐵匠做、隔天來拿）：同上
- NPC 自己用工作站做東西（作息 `do`）
- 品質／熟練度／失敗機率
- 製作分頁（recipe.json 的編輯工具歸主人；先手寫＋`scripts/recipe.js` 檢查）
- 鐵匠爐配方（要先有礦／鐵錠，挖礦延後）

## 8. 待主人決定

1. **材料從哪裡拿**：直接從包包扣（**推薦**，少拖一次、工作站不用存東西），還是保留「拖進工作站格子」？
2. **花時間**：每個配方 `time` 分鐘、走持續動作（**推薦**，跟釣魚一樣時間會過、村民照常走），還是按了就立刻好？
3. **工作站的面板**：列「這個工作站＋隨手做」的配方（**推薦**），還是只列這個工作站的？
4. **鐵匠爐**：這次先不當工作站（**推薦**，沒有礦跟鐵錠可以做），還是先把現有的 `iron` 當材料開幾個武器配方？
5. **工作台放哪**：我挑 brooklyn 一間有空位的室內（或主角的家）放一個 `bench-01`；主人有指定的位置嗎？（Tiled 只加一個 prefab 物件，不動其他東西）
6. **第一批配方**：第 3 節的料理 6 樣＋工具／材料 3 樣夠不夠當起手？還是主人有想先做的東西（例如魚餌，接回釣魚）？

## 9. 實作步驟（每步一個 commit，做完就停下來給主人玩）

1. ✅ **配方資料**：recipe.json（先抄 `make`／`cook`＋火把；item.json 的 `make`／`cook` 等第 4 步 `COM_Manu` 改掉再刪）、`DB.recipe`／`DB.recipes()`、`recipecheck.js`＋`scripts/recipe.js`（run_all 自動跑）、local `craft.food/tool/material`＋英文
2. ✅ **玩家會做**：`COM_Craft`（`recipesAt(station)`／`craftable(rid)`／`craft(rid, n, station)` 走 busy，每回合 `GM.CRAFT_SPEED` ms）、除錯面板指令 `craft <id> [n] [工作站]`、訊息 `_craft_get/lack/no_tool/stop`、`craft.mjs`（不含面板跟舊存檔）。fish.mjs 偶爾 3 項失敗（拿掉 COM_Craft 一樣），是原本就有的時間敏感問題
3. ✅ **製作面板**：`UiCraft`＋ui.json `panels.craft`（左：在哪＋☐ 只顯示能做的＋配方清單分組、材料不夠半透明；右：成品／材料 有／要／工具／時間、－ 數量 ＋、製作）、主畫面 ⚒️ 鈕＋`C` 鍵（閒著才開、打字中不算）、灶的 act 改開 `UiCraft`（舊的拖格子 storage 第 4 步拿掉）、刪 `UiManufacture`／`panels.manufacture`（`matgrid`／`output` 型別留著）；`craft.mjs` 加面板、`uibuild.mjs` 換成 craft
4. ✅ **工作站**：`COM_Manu` 改小（act `craft`＝`GM.CRAFT`、send `craft` 開面板、只有玩家；舊存檔 `manu.storage` 留在 `_legacy`、玩家用它時還回包包＋訊息 `_craft_return`，還完不存）、`GM.COOK`／`make`／`cook`／`UiInfo.addMake` 拿掉、`bench` usage＋`bench-01`（頂替圖＝桌子，Tiled 三件組照工具格式手寫：縮圖抄 `prefab-table-01.png`、prefabs.tsj id 21、`templates/prefabs/bench-01.tj`；主人用場景分頁「重產縮圖」會照實際零件重產）放進 `m_04x05/house-02`（128,160）、新料理 烤鯉魚／烤鯰魚／烤蘋果／蘑菇湯＋木板（工作台、要斧頭、一次 2 片）、魚竿改成工作台用木板做
5. **收尾**：`craft.mjs` 補齊、`docs/crafting.md`、CLAUDE.md、翻譯、頂替清單確認
