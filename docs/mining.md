# 挖礦

帶十字鎬去敲礦石，敲 3 下碎掉、礦石掉在地上，過一段時間長回來。玩法跟砍樹一樣。2026-12-15 完成（原提案 `mining-plan.md` 縮成這個最小版：敲三次、掉在地上，不做連敲／掉落表／熔爐）。

---

## 1. 玩法

1. 跟 musk 買**十字鎬** `pickaxe`（`CAT_EQUIP`、`cat_sub:["pickaxe"]`）。放包包就好，敲的時候自動暫拿（`root.hold()`），敲完收回。
2. 左鍵礦石＝**挖礦**（右鍵另有觀察）：走過去揮一下，訊息「敲了 n/3 下」。
3. 第 `hits` 下碎掉：`drop` 掉在旁邊地上（鐵礦脈＝鐵礦 `ore-iron`×1），礦石**整個不見、不佔格**（那格可以走）。
4. 沒十字鎬：訊息「需要 十字鎬 才能採集」。
5. `respawn` 分鐘後長回來（只在進地圖時判斷）。

## 2. 資料

- usage.json：`"mine": {"caps": ["mine"]}`；`caps.js` 的 `CAPS.mine`（參數同 `chop`：`tool`／`hits`／`drop`／`respawn`）
- **礦脈** prefab `vein-<礦>`（2026-12-16，取代 `ore-iron-01`：改名成 `vein-iron`、tile id 24 不變）：都是 `tool:"pickaxe"`、`weight:-1`、零件只有 full＝`natures/vein-<礦>`（32×32，圖底貼格子底、沒有 empty），grid／zone／thumb 都是 `{-16,-32,32,32}`；縮圖＝那張圖本身

  | prefab | hits | drop | respawn |
  |---|---|---|---|
  | `vein-stone` | 2 | `ore-stone`×2 | 1440 |
  | `vein-coal` | 3 | `ore-coal`×1 | 1440 |
  | `vein-iron`／`vein-copper`／`vein-tin` | 3 | `ore-<礦>`×1 | 1440 |
  | `vein-gold` | 5 | `ore-gold`×1 | 2880 |
  | `vein-crystal` | 5 | `ore-crystal`×1 | 2880 |

- **素材** item（`CAT_ITEM`＋`cat_sub:["material"]`，`wood`／`plank` 也是）：礦石 `ore-coal`／`ore-stone`／`ore-iron`（舊 `iron` 改名）／`ore-copper`／`ore-tin`／`ore-gold`／`ore-crystal`、加工品 `brick-stone`／`ingot-iron`／`ingot-copper`／`ingot-tin`／`ingot-gold`／`gem-crystal`；icon＝同名圖；加工品還沒有配方（沒有熔爐），只能除錯 `give`
- 村子 m_04x05 南邊圍牆外（左上格）：`vein-iron`×3（30,71／32,72／29,73）、`vein-stone`（26,71）、`vein-coal`（27,74）、`vein-copper`（34,70）、`vein-tin`（35,73）、稀有的放遠一點 `vein-gold`（24,77）／`vein-crystal`（33,77）
- local.json：`mine`（挖礦）、`_harvest_mine`、`axe`、`pickaxe`（工具名，「需要 X」訊息用）

## 3. 程式

`src/components/com_harvest.js` 的 `COM_Mine extends COM_Chop`：換 `act`（`GM.MINE`）跟每下的訊息 key（`_hitMsg`），敲到一半的進度存 `{harvest:{cur}}`；碎掉時把 prefab 的 `respawn` 寫進 `bb.respawn` 再 `root._remove()`＝`GameObject` 通用的 `{removed, respawnAt}`（`_isRemoved()` 進地圖時判斷，時間到了清掉紀錄重建），所以不佔格、不需要 empty 零件。`GM.MINE` 進 `ORDER`、游標 `mine` 先用斧頭圖。

## 4. 頂替圖

| 東西 | 現在用的 | 要換成 |
|---|---|---|
| 十字鎬 | 青銅斧的圖／icon | 十字鎬 |
| 游標 | 斧頭 | 十字鎬 |

## 5. 還沒做（提案裡有、這次沒做）

連敲（busy）、掉落表／寶石 bonus、熔爐煉錠／石磚／打磨水晶的配方、做十字鎬的配方。

## 6. 測試

`scripts/test/mine.mjs`。
