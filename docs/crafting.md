# 製作

2026-12-15 完成（取代 `crafting-plan.md`）。配方寫在 **`recipe.json`（手寫來源檔）**；玩家身上的 `COM_Craft` 照配方做東西（走持續動作 `COM_Busy`，見 [fishing.md](fishing.md) §3）；工作站＝Fixture 的 `manu` 能力（`COM_Manu`）；面板 `UiCraft`。測試：`scripts/test/craft.mjs`；檢查：`node scripts/recipe.js`（run_all 會跑）。

## 1. 玩起來

1. **打開製作面板**：
   - **隨手做**：主畫面 ⚒️ 鈕或 `C` 鍵（閒著才開；焦點在輸入框時不算），列 `at` 有 `hand` 的配方
   - **工作站**：左鍵點灶／鍋子／工作台（act `craft`）＝走到互動點後打開，**只列 `at` 有這個工作站的**配方（2026-12-15 定案：灶＝只有料理，不混隨手做的）
2. **左欄**：最上面是在哪（隨手做／工作站的 `lab`），「☐ 只顯示能做的」（記在面板上，同一次遊戲期間再打開還是一樣，不存檔），下面照 `grp` 分組列配方（順序照 recipe.json），**材料或工具不夠的也列、半透明**（一般配方都看得到）。
3. **右欄**：成品圖示／名字／說明、每種材料「包包有幾個／要幾個」（不夠紅字）、工具（沒有紅字）、每個幾分鐘；底下 `－ 數量 ＋`（1～材料夠做的上限）、「製作」（做不了＝灰）。
4. **按製作**：面板關掉，玩家進持續動作（頭上 ⚒，每回合 1 分鐘、停 `GM.CRAFT_SPEED` ms）。每 `time` 回合做好一個：**這時才從包包扣材料**、成品進包包（滿了掉腳邊）、訊息 `_craft_get`。做完 N 個自動結束。
5. **中斷**：點畫面／右鍵／Esc／受傷／戰鬥／敵人察覺（`COM_Busy` 那套）＝停，**已做好的留著、正在做的那個不扣材料**，訊息 `_craft_stop`。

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
| `in` | 材料 `{item id: 數量}`，做一個扣一次 |
| `at` | **必填**，在哪做：`hand`＝隨手做，或工作站名；可以寫陣列＝好幾個地方都能做（如 `["hand","stove"]`，`recipecheck.js` 的 `placesOf()`） |
| `tool` | 選填，裝備或包包裡要有一樣 `cat_sub` 含它的道具（不消耗、不用拿出來） |
| `time` | 做一個幾分鐘（遊戲時間） |
| `grp` | 分類，面板分組，文字＝`local.json` 的 `craft.<grp>`（`food` 料理／`tool` 工具／`material` 加工＝做別的東西用的半成品，如木板） |
| `if` | 選填，條件式（`script.js` 的 `evalCond`，可用 `item:<id>`、quality）；不成立＝**看不到也做不了**。之後靈感筆記本＝寫 quality 讓它成立 |

名字／說明用成品 item 的文字，配方本身沒有要翻的字。

`scripts/recipe.js`（邏輯在 `src/data/recipecheck.js`）：成品／材料不在 item.json、數量不是正整數、沒寫 `at`、`at` 不是 `hand` 也不是工作站、`tool` 沒有道具的 `cat_sub` 對得到、`if` 用到沒宣告的 quality、`grp` 沒有 local → 錯誤；沒寫 grp、不認識的欄位 → 警告。

## 3. 工作站

- **工作站名**寫在 **usage.json** 那筆的 `station`，沒寫＝usage 本身；只有有 `manu` 能力的 usage 才算（`stationsOf()`）。不放 prefab 參數：鍋子是 item.json 放置的道具，沒有 prefab。
- 目前：`stove`（灶 `stove-01`，旅館一樓）、`pot`（鍋子，`station:"stove"` 共用灶的配方）、`bench`（工作台 `bench-01`，`m_04x05/house-02`）。
- 新增一種工作站：usage.json 加一筆 `{"caps":["manu"]}`（要共用別人的配方就寫 `station`）＋prefab 寫那個 `usage`、`zone`、`pts`；`node scripts/tiledtypes.js` 會補 Tiled 下拉。
- `COM_Manu`（`src/components/com_manufacture.js`）只做一件事：act `craft`（`GM.CRAFT`，只有玩家）→ `send('craft', root)` → `GameScene` 開 `UiCraft`。面板用 `owner.usage` 查 station。**工作站不存東西**。
- **舊存檔**：以前材料要拖進灶的格子（`manu.storage`）。讀到還有東西就留在 `_legacy`（存檔照存），玩家下次用它時倒回包包（滿了掉地上）＋訊息 `_craft_return`，還完就不存。

## 4. 程式

| 檔案 | 內容 |
|---|---|
| `src/components/com_craft.js`（玩家） | `root.recipesAt(station)`＝看得到的 `[[id, recipe]]`（`station` null＝`hand`，只列 `at` 有它的）、`root.craftable(rid)`＝材料／工具夠做幾個（不看工作站）、`root.craft(rid, n, station)`＝開始做（不在這個工作站／`if` 不成立／缺工具／材料不夠＝回 false＋訊息） |
| `src/ui/uicraft.js` | ui.json `panels.craft`（`where`／`only`／`list`／`detail`／`dec`／`num`／`inc`／`make`）；配方列自己組（`uButton` 的 ITEM 樣式把圖片 icon 當文字會壞），`show(owner)`／`toggle(owner)`，owner null＝隨手做 |
| `src/data/db.js` | `DB.recipe(id)`／`DB.recipes()` |
| `src/core/setting.js` | `GM.CRAFT`（act）、`GM.CRAFT_SPEED`（30 ms）、`UI.TAG.CRAFT` |
| `src/ui/uidebuger.js` | 除錯指令 `craft <配方> [數量] [工作站]`（不用站在工作站旁，工作站沒給＝配方 `at` 的第一個） |

拿掉的：`UiManufacture`／`panels.manufacture`、item.json 的 `make`／`cook`、`GM.COOK`、`UiInfo.addMake`。ui.json 的 `matgrid`／`output` 型別（`MatSlot`／`OutputSlot`）留著，目前沒人用。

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

- **靈感筆記本**（現代發明）：只留了 `if`；筆記本 UI、怎麼得到靈感排在種菜之後
- **NPC 代工**（材料交給鐵匠、隔天來拿）：同上
- NPC 自己用工作站做東西（作息 `do`）
- 品質／熟練度／失敗機率
- 鐵匠爐（`forge`）當工作站：要先有礦／鐵錠（挖礦延後）
- 製作分頁（recipe.json 的編輯工具，歸主人；現在手寫＋`scripts/recipe.js`）
- 鍋子的 prefab（主人說先不做，等鍋子有自己的圖）
