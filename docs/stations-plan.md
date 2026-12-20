# 工作站與製作內容（提案，尚未實作）

2026-12-20 跟主人逐題討論定案。這份文件是給接手實作的人看的，看完就能動手。

- 製作系統本身**已經做好**（`recipe.json`＋`COM_Craft`＋`UiCraft`），先讀 [crafting.md](crafting.md)。這次主要是加工作站、道具、配方，程式只補四小塊（§7）。
- 全部做完後：把內容併進 `crafting.md`，刪掉這份，並更新 `CLAUDE.md`。
- 標「**定案**」的是主人決定的，不要自己改。標「**暫定**」的是提案者填的數字或 id，可以調，但要在 commit 說明裡講。
- [item-plan.md](item-plan.md) 是 2026-10 的舊規劃。裝備的 DEF／ATK／加成仍然有效；**id 命名、設施、配方、素材、價格以這份為準**。

## 1. 定案一覽

| # | 決定 |
|---|---|
| 1 | 6 種工作站：灶、料理台、工作台、裁縫台、鍛造爐、製藥台。熔爐跟鐵砧不分開，都是鍛造爐 |
| 2 | 食物獨立：不用火的在料理台，用火的在灶。工作台不碰食物 |
| 3 | 裝備改成「材質＋種類」命名（`sword-iron`），舊編號裝備（`helmet_01` 那批）全刪。**舊存檔不用相容** |
| 4 | 4、5 階裝備不能製作，也不在商店賣 |
| 5 | 補青銅錠、鋼錠；1 階用青銅、2 階用鐵、3 階用鋼 |
| 6 | 皮的來源是毛皮（狼，這次讓馬也掉）；布的來源是種亞麻、棉花，蠶繭在野外採 |
| 7 | 弓跟釣竿要用**線**。線只有一種，亞麻或棉花都能紡，**隨手做**，商店也賣 |
| 8 | 木頭只有一種，弓和法杖靠配料分階；水晶、金錠給法杖用 |
| 9 | 草藥野外採集（紅草、綠草，加上現有的蘑菇），採完會長回來 |
| 10 | 藥水第一批 3 種：治療、解毒、再生，不分大中小 |
| 11 | 配方可以要「水」：從水壺扣 1 格 |
| 12 | 新料理 13 道。4 道費工料理有能力加成，同時只能有一個，後吃的蓋掉先吃的 |
| 13 | 工作站固定在村子裡，大家都能用。不能自己做、不能搬（鍋子照舊可以帶著走） |
| 14 | 商店只賣入門貨：1 階裝備、基本工具、基本材料。2、3 階、費工料理、解毒和再生藥水都不賣 |
| 15 | 手套欄和守衛手套保留，這批不做手套道具和配方。`gloves_01`、`gloves_02` 刪掉 |
| 16 | 配方一開始全部看得到，不用解鎖（照現況，不寫 `if`） |

這次**不做**：強化／鑲嵌、隨機品質、怪物掉落材料、玩家自己擁有工作站、NPC 代工、藥水分大小、抗火抗冰狂暴藥水、整套手套、好感度限制使用工作站、套裝加成。

## 2. 工作站

| 工作站 | usage（＝配方的 `at`） | prefab | 位置 | 狀態 |
|---|---|---|---|---|
| 灶 | `stove`（鍋子 `pot` 共用） | `stove-01` | `m_04x05/trump-inn-f1` | 已有 |
| 料理台 | `kitchen` | `kitchen-01` | `m_04x05/trump-inn-f1`，灶旁邊 | 新 |
| 工作台 | `bench` | `bench-01` | `m_04x05/house-02` | 已有 |
| 裁縫台 | `tailor` | `tailor-01` | `m_04x05/house-02` | 新 |
| 鍛造爐 | `forge` | `forge` | `m/m_04x05`，馬斯克的鋪子 | 擺設改成可用 |
| 製藥台 | `alchemy` | `alchemy-01` | `m_04x05/house-02` | 新 |

- usage.json 各加一筆 `{"caps": ["manu"]}`（`kitchen`、`tailor`、`forge`、`alchemy`）。做法見 crafting.md §3。
- 三座新的先抄 `bench-01`（`grid`／`zone`／`pts`），圖用現有的桌子頂替，名字和說明要寫。
- `house-02` 是 10×10 格，工作台放在 (128,160)、門在 (128,320)。放完跑 `node scripts/maps.js` 看有沒有擋路。

**鍛造爐要注意**

- prefab `forge` 現在沒寫 `usage`（＝deco），加 `"usage": "forge"`。`kind:"forge"`、`api`、`look`、`saveLook` 都要留著，馬斯克的作息靠它們（`work.json`）。
- `templates/prefabs/forge.tj` 的 `type` 現在是 `deco`，要跟著改成 `forge`，不然地圖檢查會警告。
- `pts` 只有左邊一個，馬斯克打鐵時就站那裡。加一個玩家站的點（暫定右邊），確認馬斯克在打鐵時玩家也能走過去開面板，而且玩家站著時馬斯克照常上工。

## 3. 裝備改名（材質系統）

### 3.1 新 id

格式 `<種類>-<材質>`。道具的 `equip`／`icon`／`drop`／數值照搬，只有表裡列的名字要改。

| 舊 | 新 |
|---|---|
| `helmet/armor/boots-clo-1～5` | `…-linen`、`…-cotton`、`…-silk`、`…-arcane`、`…-astral` |
| `helmet/armor/boots-lea-1～5` | `…-rawhide`、`…-hardhide`、`…-studded`、`…-werewolf`、`…-dragonhide` |
| `helmet/armor/boots-hvy-1～5` | `…-bronze`、`…-iron`、`…-steel`、`…-finesteel`、`…-mithril` |
| `sword/axe/hammer-1～5` | `…-bronze`、`…-iron`、`…-steel`、`…-finesteel`、`…-mithril` |
| `dagger-1～5` | `dagger-bronze`、`-iron`、`-steel`、`-shadow`、`-venom` |
| `bow-1～5` | `bow-short`、`-long`、`-composite`、`-elven`、`-dragon` |
| `staff-1～5` | `staff-oak`、`-crystal`、`-rune`、`-arcane`、`-astral` |

改名字的只有 6 件：

| 新 id | 舊名字 → 新名字 |
|---|---|
| `helmet-iron`／`armor-iron`／`boots-iron` | 鎖子盔／甲／靴 → **鐵鎖盔／鐵鎖甲／鐵鎖靴** |
| `helmet-steel`／`armor-steel`／`boots-steel` | 鐵板盔／甲／靴 → **鋼板盔／鋼板甲／鋼板靴** |

> ⚠ **圖檔名跟新 id 對不起來，不要照字面換圖。** `steel-helmet.png` 是**精鋼**（4 階，新 id `helmet-finesteel`）的圖；新的 `helmet-steel`（3 階）用的是 `plate-helmet`，`helmet-iron` 用的是 `chain-helmet`。照搬舊條目的 `equip`／`icon` 就不會錯，圖檔不用改名。

道具上的 `set` 欄位（`clo-3` 這類）目前沒有程式在讀，改成材質名（`silk`、`studded`、`steel`…），留給以後的套裝加成。

### 3.2 刪掉

`helmet_01～05`、`chest_01～05`、`gloves_01～02`、`boots_01～05`。`debug-sword`、`gloves-guard-chain` 和其他 `*-guard-chain` 留著。

### 3.3 要一起改的地方

| 檔案 | 內容 |
|---|---|
| `role.json` | 商人的 `inv.storage.items`（§8）、守衛／土匪的 `inv.equips`（`sword-1`、`dagger-1`、`bow-1`、`hammer-1`、`staff-1`） |
| `story.json` | 約 132 行 `item:dagger-1:1` → `dagger-bronze`；約 410 行 `give axe-1 1` → `axe-bronze` |
| `lang/en.json` | 情境 `item.<舊 id>` 改成新 id；刪掉的道具連情境一起刪；改名的 6 件原文變了，要重翻 |
| `local.json` | `helmet_01` 等殘留的 key。先確認沒人用再刪 |
| `game_02.tiled-project` | 跑 `node scripts/tiledtypes.js` 重產，不要手改 |
| `scripts/test/*.mjs` | 很多測試寫死舊 id：`anim`、`boat`、`craft`、`debuger`、`farm`、`fit`、`item`、`lang-tool`、`lang`、`occlude`、`paperdoll`、`plant`、`rogue`、`role`、`scene-tool`。`fit.mjs` 用最多（`helmet_01`、`helmet_02`、`boots_01`、`gloves_01`） |
| `docs/` | `i18n-architecture`、`prefab`、`scene-tool`、`story-architecture`、`paperdoll-tool` 的範例 id |

> ⚠ `textures.json`、`tilesets/buildings.tsj`、地圖裡的 `chest_01` 是**寶箱圖片的 key**，不是道具，不要動。`particle.json` 的 `sword-1-sword-fire` 是粒子 id（`debug-sword` 在用），也不用改。

改完用這行找漏網的（剩下的應該只有上面那兩種）：

```
git grep -nE "(sword|axe|hammer|dagger|bow|staff)-[1-5]|(helmet|armor|boots)-(clo|lea|hvy)-[1-5]|(helmet|chest|gloves|boots)_0[1-5]"
```

## 4. 新道具

素材＝`CAT_ITEM`＋`cat_sub:["material"]`＋`cps:20`。id、價格都是暫定。

| id | 名字 | 分類 | 價格 | 怎麼來 |
|---|---|---|---|---|
| `ingot-bronze` | 青銅錠 | 素材 | 9 | 鍛造爐 |
| `ingot-steel` | 鋼錠 | 素材 | 20 | 鍛造爐 |
| `hide-raw` | 粗皮 | 素材 | 5 | 裁縫台 |
| `hide-hard` | 硬皮 | 素材 | 14 | 裁縫台 |
| `hide-studded` | 鑲釘皮 | 素材 | 32 | 裁縫台 |
| `flax` | 亞麻 | 素材 | 2 | 種田 |
| `cotton` | 棉花 | 素材 | 3 | 種田 |
| `cocoon` | 蠶繭 | 素材 | 10 | 野外採 |
| `thread` | 線 | 素材 | 2 | 隨手做、商店 |
| `cloth-linen` | 麻布 | 素材 | 5 | 裁縫台 |
| `cloth-cotton` | 棉布 | 素材 | 10 | 裁縫台 |
| `cloth-silk` | 絲綢 | 素材 | 24 | 裁縫台 |
| `herb-red` | 紅草 | 素材 | 3 | 野外採 |
| `herb-green` | 綠草 | 素材 | 3 | 野外採 |
| `seed_flax` | 亞麻種子 | 種子 | 4 | 商店 |
| `seed_cotton` | 棉花種子 | 種子 | 8 | 商店 |
| `flour` | 麵粉 | 素材 | 18 | 料理台 |
| `dough` | 麵團 | 素材 | 20 | 料理台 |
| 料理 11 道 | 見 §6 | `CAT_FOOD` | §6 | |
| `potion-heal`／`potion-antidote`／`potion-regen` | 治療／解毒／再生藥水 | `CAT_ITEM` | 10／15／15 | 製藥台 |

- **種子**：照 [farming.md](farming.md) 和 `seed_wheat` 的格式。亞麻 4 天收 3 個、棉花 6 天收 3 個，施肥都 +1。
- **採集物**：新 prefab `herbred-01`、`herbgreen-01`、`cocoon-01`，usage `harvest`，照 `mushtree` 寫（`yield`、`times:1`、`look:"full"`）。`respawn` 暫定 4320（3 天），不寫的話預設 60 分鐘，太快。採集物只能從左右兩側採，擺的時候兩邊不能都堵住。
- 治療、再生藥水需要 `useable:true`，跟食物一樣。

### 4.1 現有道具改價格

現在的價格會「自己做比買還貴」：青銅劍賣 30，光兩個錠就要 50。所以材料要降價（暫定）：

| 道具 | 舊 → 新 | | 道具 | 舊 → 新 |
|---|---|---|---|---|
| `ore-coal` | 3 → 1 | | `ingot-copper` | 25 → 8 |
| `ore-copper`、`ore-tin` | 8 → 3 | | `ingot-tin` | 25 → 8 |
| `ore-iron` | 10 → 5 | | `ingot-iron` | 30 → 14 |
| `ore-crystal` | 30 → 15 | | `gem-crystal` | 90 → 40 |
| `plet` | 10 → 4 | | `salt` | 10 → 2 |

規則是**成品定價高於材料總價**，§5 的每個配方都照這些價格算過。買賣目前同價（`數量 × gold`），所以做來賣也會賺一點，這是預期的。

### 4.2 原料要真的拿得到

查過地圖，這幾樣現在**玩家拿不到**，不補的話配方等於做不了：

| 東西 | 現況 | 處理 |
|---|---|---|
| 蘑菇、葡萄 | 有 `mushtree`、`grapetree` prefab，但沒有任何地圖擺它 | 擺到地圖上 |
| 伐木斧 | 沒有商店賣，木板又一定要斧頭 | 馬斯克賣 |
| 鹽 | 沒有商店賣，也沒有產地 | 凱倫賣 |
| 水壺 | 沒有商店賣 | 馬克宏賣 |
| 毛皮 | 只有狼掉（狼在 `m_03x05`） | `role.json` 的 `horse` 加 `"skin":"plet"` |

草藥、蘑菇、葡萄、蠶繭的位置（暫定）：紅草、綠草、蘑菇放村子 `m_04x05` 圍牆外圍和 `m_03x05`，各 3～4 個；蠶繭只放 `m_03x05`，2～3 個（高階布料，要跑遠一點）；葡萄 2 棵放村子。

## 5. 配方

可以直接貼進 `recipe.json`（數量、時間暫定）。`water` 是新欄位，見 §7.1。現有 13 筆除了 `fishing_rod` 加線以外都不動，合起來共 96 筆：灶 16、料理台 5、工作台 12、裁縫台 24、鍛造爐 33、製藥台 3、隨手做 3。

```json
{
  "thread_flax": {"grp": "material", "at": "hand", "in": {"flax": 1}, "out": {"id": "thread", "n": 2}, "time": 5},
  "thread_cotton": {"grp": "material", "at": "hand", "in": {"cotton": 1}, "out": {"id": "thread", "n": 2}, "time": 5},

  "flour": {"grp": "material", "at": "kitchen", "in": {"wheat": 2}, "out": "flour", "time": 10},
  "dough": {"grp": "material", "at": "kitchen", "in": {"flour": 1}, "water": 1, "out": "dough", "time": 10},
  "salad": {"grp": "food", "at": "kitchen", "in": {"cabbage": 1, "tomato": 1}, "out": "salad", "time": 10},
  "grape_juice": {"grp": "food", "at": "kitchen", "in": {"grapes": 3}, "out": "grape_juice", "time": 10},
  "rice_ball": {"grp": "food", "at": "kitchen", "in": {"cooked_rice": 1, "salt": 1}, "out": "rice_ball", "time": 10},

  "cooked_rice": {"grp": "food", "at": "stove", "in": {"rice": 2}, "water": 1, "out": "cooked_rice", "time": 30},
  "bread": {"grp": "food", "at": "stove", "in": {"dough": 1}, "out": "bread", "time": 30},
  "grilled_corn": {"grp": "food", "at": "stove", "in": {"corn": 1}, "out": "grilled_corn", "time": 15},
  "onion_soup": {"grp": "food", "at": "stove", "in": {"onion": 2}, "water": 1, "out": "onion_soup", "time": 30},
  "pumpkin_soup": {"grp": "food", "at": "stove", "in": {"pumpkin": 1, "onion": 1}, "water": 1, "out": "pumpkin_soup", "time": 45},
  "stew": {"grp": "food", "at": "stove", "in": {"raw_meat": 2, "potato": 1, "carrot": 1}, "water": 1, "out": "stew", "time": 60},
  "apple_pie": {"grp": "food", "at": "stove", "in": {"dough": 1, "apple": 2}, "out": "apple_pie", "time": 45},
  "pizza": {"grp": "food", "at": "stove", "in": {"dough": 1, "tomato": 1, "cooked_meat": 1}, "out": "pizza", "time": 45},

  "brick-stone": {"grp": "material", "at": "bench", "in": {"ore-stone": 2}, "out": "brick-stone", "time": 15},
  "gem-crystal": {"grp": "material", "at": "bench", "in": {"ore-crystal": 2}, "out": "gem-crystal", "time": 40},
  "fishing_rod": {"grp": "tool", "at": "bench", "in": {"plank": 2, "thread": 2}, "tool": "axe", "out": "fishing_rod", "time": 60},
  "bow-short": {"grp": "weapon", "at": "bench", "in": {"wood": 2, "thread": 2}, "out": "bow-short", "time": 60},
  "bow-long": {"grp": "weapon", "at": "bench", "in": {"plank": 2, "thread": 3, "ingot-iron": 1}, "out": "bow-long", "time": 90},
  "bow-composite": {"grp": "weapon", "at": "bench", "in": {"plank": 3, "thread": 4, "hide-hard": 1, "ingot-steel": 1}, "out": "bow-composite", "time": 120},
  "staff-oak": {"grp": "weapon", "at": "bench", "in": {"wood": 3}, "out": "staff-oak", "time": 60},
  "staff-crystal": {"grp": "weapon", "at": "bench", "in": {"plank": 2, "gem-crystal": 1}, "out": "staff-crystal", "time": 90},
  "staff-rune": {"grp": "weapon", "at": "bench", "in": {"plank": 2, "gem-crystal": 2, "ingot-gold": 1}, "out": "staff-rune", "time": 120},

  "hide-raw": {"grp": "material", "at": "tailor", "in": {"plet": 1}, "out": "hide-raw", "time": 15},
  "hide-hard": {"grp": "material", "at": "tailor", "in": {"hide-raw": 2, "salt": 1}, "out": "hide-hard", "time": 20},
  "hide-studded": {"grp": "material", "at": "tailor", "in": {"hide-hard": 1, "ingot-iron": 1}, "out": "hide-studded", "time": 30},
  "cloth-linen": {"grp": "material", "at": "tailor", "in": {"flax": 2}, "out": "cloth-linen", "time": 15},
  "cloth-cotton": {"grp": "material", "at": "tailor", "in": {"cotton": 2}, "out": "cloth-cotton", "time": 20},
  "cloth-silk": {"grp": "material", "at": "tailor", "in": {"cocoon": 2}, "out": "cloth-silk", "time": 30},
  "helmet-rawhide": {"grp": "leather", "at": "tailor", "in": {"hide-raw": 1, "thread": 1}, "out": "helmet-rawhide", "time": 30},
  "armor-rawhide": {"grp": "leather", "at": "tailor", "in": {"hide-raw": 2, "thread": 2}, "out": "armor-rawhide", "time": 60},
  "boots-rawhide": {"grp": "leather", "at": "tailor", "in": {"hide-raw": 1, "thread": 1}, "out": "boots-rawhide", "time": 30},
  "helmet-hardhide": {"grp": "leather", "at": "tailor", "in": {"hide-hard": 1, "thread": 1}, "out": "helmet-hardhide", "time": 45},
  "armor-hardhide": {"grp": "leather", "at": "tailor", "in": {"hide-hard": 3, "thread": 2}, "out": "armor-hardhide", "time": 90},
  "boots-hardhide": {"grp": "leather", "at": "tailor", "in": {"hide-hard": 1, "thread": 1}, "out": "boots-hardhide", "time": 45},
  "helmet-studded": {"grp": "leather", "at": "tailor", "in": {"hide-studded": 2, "thread": 1}, "out": "helmet-studded", "time": 60},
  "armor-studded": {"grp": "leather", "at": "tailor", "in": {"hide-studded": 4, "thread": 2}, "out": "armor-studded", "time": 120},
  "boots-studded": {"grp": "leather", "at": "tailor", "in": {"hide-studded": 2, "thread": 1}, "out": "boots-studded", "time": 60},
  "helmet-linen": {"grp": "cloth", "at": "tailor", "in": {"cloth-linen": 1, "thread": 1}, "out": "helmet-linen", "time": 30},
  "armor-linen": {"grp": "cloth", "at": "tailor", "in": {"cloth-linen": 2, "thread": 2}, "out": "armor-linen", "time": 60},
  "boots-linen": {"grp": "cloth", "at": "tailor", "in": {"cloth-linen": 1, "thread": 1}, "out": "boots-linen", "time": 30},
  "helmet-cotton": {"grp": "cloth", "at": "tailor", "in": {"cloth-cotton": 2, "thread": 1}, "out": "helmet-cotton", "time": 45},
  "armor-cotton": {"grp": "cloth", "at": "tailor", "in": {"cloth-cotton": 4, "thread": 2}, "out": "armor-cotton", "time": 90},
  "boots-cotton": {"grp": "cloth", "at": "tailor", "in": {"cloth-cotton": 2, "thread": 1}, "out": "boots-cotton", "time": 45},
  "helmet-silk": {"grp": "cloth", "at": "tailor", "in": {"cloth-silk": 2, "thread": 1}, "out": "helmet-silk", "time": 60},
  "armor-silk": {"grp": "cloth", "at": "tailor", "in": {"cloth-silk": 5, "thread": 2}, "out": "armor-silk", "time": 120},
  "boots-silk": {"grp": "cloth", "at": "tailor", "in": {"cloth-silk": 2, "thread": 1}, "out": "boots-silk", "time": 60},

  "ingot-copper": {"grp": "material", "at": "forge", "in": {"ore-copper": 2, "ore-coal": 1}, "out": "ingot-copper", "time": 20},
  "ingot-tin": {"grp": "material", "at": "forge", "in": {"ore-tin": 2, "ore-coal": 1}, "out": "ingot-tin", "time": 20},
  "ingot-bronze": {"grp": "material", "at": "forge", "in": {"ingot-copper": 1, "ingot-tin": 1}, "out": {"id": "ingot-bronze", "n": 2}, "time": 20},
  "ingot-iron": {"grp": "material", "at": "forge", "in": {"ore-iron": 2, "ore-coal": 1}, "out": "ingot-iron", "time": 30},
  "ingot-steel": {"grp": "material", "at": "forge", "in": {"ingot-iron": 1, "ore-coal": 2}, "out": "ingot-steel", "time": 40},
  "ingot-gold": {"grp": "material", "at": "forge", "in": {"ore-gold": 2, "ore-coal": 1}, "out": "ingot-gold", "time": 30},
  "sword-bronze": {"grp": "weapon", "at": "forge", "in": {"ingot-bronze": 2, "wood": 1}, "out": "sword-bronze", "time": 60},
  "sword-iron": {"grp": "weapon", "at": "forge", "in": {"ingot-iron": 3, "wood": 1}, "out": "sword-iron", "time": 90},
  "sword-steel": {"grp": "weapon", "at": "forge", "in": {"ingot-steel": 4, "wood": 1}, "out": "sword-steel", "time": 120},
  "axe-bronze": {"grp": "weapon", "at": "forge", "in": {"ingot-bronze": 2, "wood": 2}, "out": "axe-bronze", "time": 60},
  "axe-iron": {"grp": "weapon", "at": "forge", "in": {"ingot-iron": 3, "wood": 2}, "out": "axe-iron", "time": 90},
  "axe-steel": {"grp": "weapon", "at": "forge", "in": {"ingot-steel": 4, "wood": 2}, "out": "axe-steel", "time": 120},
  "hammer-bronze": {"grp": "weapon", "at": "forge", "in": {"ingot-bronze": 3, "wood": 2}, "out": "hammer-bronze", "time": 60},
  "hammer-iron": {"grp": "weapon", "at": "forge", "in": {"ingot-iron": 4, "wood": 2}, "out": "hammer-iron", "time": 90},
  "hammer-steel": {"grp": "weapon", "at": "forge", "in": {"ingot-steel": 5, "wood": 2}, "out": "hammer-steel", "time": 120},
  "dagger-bronze": {"grp": "weapon", "at": "forge", "in": {"ingot-bronze": 1, "wood": 1}, "out": "dagger-bronze", "time": 45},
  "dagger-iron": {"grp": "weapon", "at": "forge", "in": {"ingot-iron": 2, "wood": 1}, "out": "dagger-iron", "time": 60},
  "dagger-steel": {"grp": "weapon", "at": "forge", "in": {"ingot-steel": 3, "wood": 1}, "out": "dagger-steel", "time": 90},
  "helmet-bronze": {"grp": "heavy", "at": "forge", "in": {"ingot-bronze": 1}, "out": "helmet-bronze", "time": 45},
  "armor-bronze": {"grp": "heavy", "at": "forge", "in": {"ingot-bronze": 2}, "out": "armor-bronze", "time": 90},
  "boots-bronze": {"grp": "heavy", "at": "forge", "in": {"ingot-bronze": 1}, "out": "boots-bronze", "time": 45},
  "helmet-iron": {"grp": "heavy", "at": "forge", "in": {"ingot-iron": 2}, "out": "helmet-iron", "time": 60},
  "armor-iron": {"grp": "heavy", "at": "forge", "in": {"ingot-iron": 4}, "out": "armor-iron", "time": 120},
  "boots-iron": {"grp": "heavy", "at": "forge", "in": {"ingot-iron": 2}, "out": "boots-iron", "time": 60},
  "helmet-steel": {"grp": "heavy", "at": "forge", "in": {"ingot-steel": 3}, "out": "helmet-steel", "time": 90},
  "armor-steel": {"grp": "heavy", "at": "forge", "in": {"ingot-steel": 6}, "out": "armor-steel", "time": 180},
  "boots-steel": {"grp": "heavy", "at": "forge", "in": {"ingot-steel": 3}, "out": "boots-steel", "time": 90},
  "pickaxe": {"grp": "tool", "at": "forge", "in": {"ingot-iron": 1, "wood": 2}, "out": "pickaxe", "time": 45},
  "hoe": {"grp": "tool", "at": "forge", "in": {"ingot-iron": 1, "wood": 2}, "out": "hoe", "time": 45},
  "shovel": {"grp": "tool", "at": "forge", "in": {"ingot-iron": 1, "wood": 2}, "out": "shovel", "time": 45},
  "woodcutter-axe": {"grp": "tool", "at": "forge", "in": {"ingot-iron": 1, "wood": 2}, "out": "woodcutter-axe", "time": 45},
  "watering-can": {"grp": "tool", "at": "forge", "in": {"ingot-copper": 1}, "out": "watering-can", "time": 30},
  "lockpick": {"grp": "tool", "at": "forge", "in": {"ingot-iron": 1}, "out": "lockpick", "time": 30},

  "potion-heal": {"grp": "potion", "at": "alchemy", "in": {"herb-red": 2}, "water": 1, "out": "potion-heal", "time": 20},
  "potion-antidote": {"grp": "potion", "at": "alchemy", "in": {"herb-green": 2}, "water": 1, "out": "potion-antidote", "time": 20},
  "potion-regen": {"grp": "potion", "at": "alchemy", "in": {"herb-red": 1, "herb-green": 1, "mushroom": 1}, "water": 1, "out": "potion-regen", "time": 30}
}
```

`local.json` 要加分類文字：`craft.weapon` 武器、`craft.heavy` 重甲、`craft.leather` 皮甲、`craft.cloth` 布甲、`craft.potion` 藥水。缺了 `scripts/recipe.js` 會報錯。

`thread_flax` 和 `thread_cotton` 在清單上都顯示「線 x2」，靠右欄的材料分辨，先這樣。

## 6. 料理和藥水的效果

`hunger`／`thirst` 負數＝解除，跟現有食物同格式（`{"scope":"self","key":"hunger","m":-0.2}`）。參考：熟肉 −20%、番茄蔬菜湯 −35% 加解渴 −15%。數字暫定。

| id | 名字 | 價格 | 飢餓 | 口渴 | 能力加成（720 回合＝半天） |
|---|---|---|---|---|---|
| `salad` | 蔬菜沙拉 | 36 | −25% | −10% | |
| `grape_juice` | 葡萄汁 | 35 | −10% | −40% | |
| `rice_ball` | 飯糰 | 24 | −35% | | |
| `cooked_rice` | 白飯 | 18 | −30% | | |
| `bread` | 麵包 | 24 | −35% | | |
| `grilled_corn` | 烤玉米 | 18 | −20% | | |
| `onion_soup` | 洋蔥湯 | 25 | −25% | −20% | |
| `pumpkin_soup` | 南瓜濃湯 | 72 | −45% | −20% | 智慧 `int` +2 |
| `stew` | 燉肉 | 48 | −60% | −10% | 力量 `str` +2 |
| `apple_pie` | 蘋果派 | 50 | −50% | | 敏捷 `dex` +2 |
| `pizza` | 披薩 | 60 | −60% | | 體質 `con` +2 |

| 藥水 | 效果 |
|---|---|
| 治療藥水 | 立刻回 20 HP：`{"scope":"self","key":"hp","a":20}`，現有程式就支援 |
| 解毒藥水 | 清掉所有中毒層數：`{"scope":"self","type":"cure","id":"poison"}`（新） |
| 再生藥水 | 每回合回 3 HP，共 10 回合：`{"scope":"self","type":"hot","id":"regen","a":3,"dur":10}`（新） |

料理加成寫成 `{"scope":"self","type":"buff","id":"meal","key":"str","a":2,"dur":720}`，四道都用同一個 `id:"meal"`。

## 7. 要寫的程式

### 7.1 配方扣水

- `recipe.json` 新欄位 `water: n`（正整數）。`src/data/recipecheck.js` 的 `KEYS` 加它並檢查。
- 水＝包包裡的**水壺**（`bottle`）格數。目前水壺沒有 `cat_sub`，加 `["bottle"]` 來認。**澆水器不算**。
- 剩幾格的算法跟 `com_farm.js` 的 `_can()` 一樣：`itm.capacity ?? dat.dft ?? dat.capacity`。元件之間禁止互相 import，所以把算法抽成共用的純函式。
- `src/components/com_craft.js`：`_craftable()` 把總格數除以 n 一起取最小值，`_consume()` 扣水。水可能分散在好幾個水壺，要能跨壺扣。水壺扣到 0 也不能消失。
- `src/ui/uicraft.js`：材料列多一行「水 有／要」，不夠紅字。

### 7.2 使用道具支援持續效果

`src/roles/role.js` 的 `use()` 現在只看 `eff.key` 處理 hp／hunger／thirst。改成先看 `eff.type`：

- `buff`／`hot` → 加到作用中的效果。在 `com_stats.js` 加一個 API（例如 `root.applyEff(eff)`），**同 id 先移除再加**，這樣料理加成互相蓋掉，再喝一瓶再生＝重新計時。
- `cure` → 移除所有同 id 的作用中效果（例如 `root.cureEff(id)`）。每一層都要呼叫一次 `fxOff`，特效是用引用計數的。
- 原本的 hp／hunger／thirst 不動。

注意：

- **不要走 `root.addEffs(…, 'self')`**：它會先放進 `_tmp` 等回合結束，而且每次呼叫都會清空 `_tmp`，同一回合連吃兩樣會掉一個。
- 加進去的效果要**拿掉 `scope`**，不然 `_getMods()` 會跳過它，能力不會變。
- 1 回合＝1 分鐘。睡覺快轉走 `passTime(分鐘)`，已經會扣作用中效果的剩餘時間。
- 作用中的效果已經會存檔（`save()` 的 `actives`）。

### 7.3 資訊框

`src/ui/uiinfo.js` 的 `addMods()` 對沒有 `stage` 的效果直接呼叫 `eff.key.lab()`。`cure` 和 `hot` 沒有 `key`，**會當掉**。要讓 `buff`／`hot`／`cure` 顯示成一行文字，例如「力量 +2，半天」「每回合回復 3，10 回合」「解除中毒」。`Utility.fmt_Eff()` 已經會處理 `buff` 和 `hot`，加 `cure` 就好。作用中效果的顯示（`fmt_Active`、狀態列圖示）也確認一下，`meal`、`regen` 要有名字和圖示。

### 7.4 道具編輯器

`tools/item/schema.js` 的效果型別加 `cure`，`cat_sub` 如果有固定選項就補上 `bottle`。

## 8. 商店

寫在 `role.json` 的 `inv.storage.items`。沒看到補貨機制，賣完就沒了，所以消耗品要給足數量。數量暫定。

| 商人 | 賣 |
|---|---|
| `musk` 馬斯克 | `sword/axe/hammer/dagger-bronze`、`helmet/armor/boots-bronze`、`pickaxe`、`hoe`、`shovel`、`woodcutter-axe`、`ore-coal` ×20 |
| `karen` 凱倫 | 現有的全部，加 `seed_flax` ×10、`seed_cotton` ×10、`salt` ×20 |
| `xi` 習近平 | `thread` ×20、`helmet/armor/boots-rawhide`、`helmet/armor/boots-linen` |
| `macron` 馬克宏 | `fishing_rod`、`torch` ×5、`bottle`、`bow-short`、`staff-oak`、`potion-heal` ×5 |
| `trump` 川普 | `bread` ×5、`cooked_meat` ×5、原有的 `dummy` ×3 |
| `melanie` 梅蘭妮 | `bread` ×5、`cooked_meat` ×5 |

## 9. 圖

沒有新圖之前先頂替，完成時在 `crafting.md` §5 的頂替清單補齊，交給主人畫。

| 用途 | 先用 |
|---|---|
| 料理台、裁縫台、製藥台 | 工作台的桌子圖 |
| 青銅錠、鋼錠 | `ingot-copper`、`ingot-iron` |
| 3 種皮 | 毛皮 `icons:280` |
| 3 種布、線、亞麻、棉花、蠶繭 | 現有 icon 挑相近的 |
| 亞麻、棉花的種子袋和生長圖 | 小麥的（`grow.img` 不能用 maps 的圖） |
| 紅草、綠草 | 現有 icon；`maps/buildings/` 的花叢只能用在 prefab，不能當道具 icon |
| 13 道料理、3 瓶藥水 | 現有食物、瓶子 icon |
| 沒有 `icon` 的武器 | `hammer/dagger-iron`、`hammer/dagger-steel`、`bow-long`、`bow-composite`、`staff-crystal`、`staff-rune` 這 8 把會出現在製作面板，要補 icon。道具編輯器的「生成…」可以從 `equip.sprite` 產生 |

## 10. 實作步驟

每步自己測試、自己 commit。

1. **材質系統**：§3 全部、§4.1 改價格、§8 中已經有的道具先上架。
   - 完成標準：§3.3 的 grep 只剩例外；受影響的測試都過。
2. **鍛造爐**：usage、prefab、`forge.tj`、2 種錠、`forge` 的配方、`craft.weapon`／`craft.heavy`。
   - 完成標準：玩家能從鐵礦一路做到鐵劍；馬斯克照常打鐵（`forge.mjs`）。
3. **裁縫台和工作台**：皮、布、線、兩種作物、蠶繭、馬掉毛皮、`tailor`／`bench`／`hand` 的配方、商店的線和種子。
4. **料理**：§7.1 扣水、料理台、13 道料理（先只有飢餓口渴）、鹽、擺蘑菇和葡萄。
5. **藥效**：§7.2～7.4、料理加成、草藥、製藥台、3 種藥水。
6. **收尾**：英文翻譯、頂替圖清單、併進 `crafting.md`、更新 `CLAUDE.md`、刪掉這份。

### 每步都要跑

```
node scripts/textures.js
node scripts/tiledtypes.js
node scripts/recipe.js
node scripts/farm.js
node scripts/story.js
node scripts/request.js
node scripts/maps.js
node scripts/lang.js
node scripts/test/craft.mjs      # 這次的新功能也加在這支
```

改到的系統另外跑對應測試（`farm`、`plant`、`forge`、`fit`、`item`、`role`、`anim`、`rogue`、`lang`）。動手前先跑一次記下原本就失敗的，才分得出是不是自己弄壞的。`forge.mjs` 的揮槌項目、`anim.mjs`、`fish.mjs` 以前就有時好時壞的紀錄。

### 測試要涵蓋

- 每座工作站打開只列自己的配方。
- 有水壺沒水、水分散在兩個水壺、只有澆水器，三種情況能做幾個。
- 水壺扣到 0 還在包包裡。
- 吃燉肉力量 +2，再吃披薩變成體質 +2、力量恢復；存讀檔後還在；時間到會消失。
- 中毒疊 3 層喝一瓶解毒藥水全清，特效也消失。
- 同一回合連用兩個道具，兩個效果都在。
- 4、5 階裝備沒有配方，也沒有商人賣。

## 11. 專案的坑

- 改 json 和文字檔**不要用 PowerShell 的 `Set-Content`／`Out-File`**，中文會亂碼或多出 BOM。用編輯器或 node。
- 程式改 Tiled 地圖要用 `tools/common/tiledjson.js` 的 `stringify(data, eolOf(原文))`，不要用 `JSON.stringify`，否則排版往返測試會壞。
- 新 prefab 除了 `prefab.json`，還要有縮圖 `textures/prefabs/prefab-<id>.png`、`tilesets/prefabs.tsj` 一格、`templates/prefabs/<id>.tj`，平常由場景分頁產生。要手動補的話，照 commit `191c18b`（礦脈）那次的改法。
- 搬過或改過的地圖，如果主人的 Tiled 開著，存檔會蓋回舊的。commit 前再確認一次。
- `game_02.tiled-session` 和 `tools/scenes.json` 是主人自己的未提交改動，不要一起 commit。
- 顯示文字一律走 `tr()` 或 `.lab()`；不加多餘註解；其他規範看 `CLAUDE.md`。
