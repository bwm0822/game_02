# 挖礦

帶十字鎬去敲礦石，敲 3 下碎掉、礦石掉在地上，過一段時間長回來。玩法跟砍樹一樣。2026-12-15 完成（原提案 `mining-plan.md` 縮成這個最小版：敲三次、掉在地上，不做連敲／掉落表／熔爐）。

---

## 1. 玩法

1. 跟 musk 買**十字鎬** `pickaxe`（`CAT_EQUIP`、`cat_sub:["pickaxe"]`）。放包包就好，敲的時候自動暫拿（`root.hold()`），敲完收回。
2. 左鍵礦石＝**挖礦**（右鍵另有觀察）：走過去揮一下，訊息「敲了 n/3 下」。
3. 第 3 下碎掉：`drop` 掉在旁邊地上（鐵礦 `iron`×1），礦石**整個不見、不佔格**（那格可以走）。
4. 沒十字鎬：訊息「需要 十字鎬 才能採集」。
5. `respawn` 分鐘後長回來（只在進地圖時判斷）。

## 2. 資料

- usage.json：`"mine": {"caps": ["mine"]}`；`caps.js` 的 `CAPS.mine`（參數同 `chop`：`tool`／`hits`／`drop`／`respawn`）
- prefab `ore-iron-01`：`tool:"pickaxe"`、`hits:3`、`drop:{id:"iron",count:1}`、`respawn:1440`（1 天）、`weight:-1`；零件只有 full＝`tiles:378`（沒有 empty）；Tiled 三件組（縮圖、`prefabs.tsj` id 24、`templates/prefabs/ore-iron-01.tj`）
- 村子 m_04x05 南邊圍牆外放 3 個（tile 30,71／32,72／29,73）
- local.json：`mine`（挖礦）、`_harvest_mine`、`axe`、`pickaxe`（工具名，「需要 X」訊息用）

## 3. 程式

`src/components/com_harvest.js` 的 `COM_Mine extends COM_Chop`：換 `act`（`GM.MINE`）跟每下的訊息 key（`_hitMsg`），敲到一半的進度存 `{harvest:{cur}}`；碎掉時把 prefab 的 `respawn` 寫進 `bb.respawn` 再 `root._remove()`＝`GameObject` 通用的 `{removed, respawnAt}`（`_isRemoved()` 進地圖時判斷，時間到了清掉紀錄重建），所以不佔格、不需要 empty 零件。`GM.MINE` 進 `ORDER`、游標 `mine` 先用斧頭圖。

## 4. 頂替圖

| 東西 | 現在用的 | 要換成 |
|---|---|---|
| 礦石 | `tiles:378`（32rogues large rock 1） | 夾礦脈的石頭 |
| 十字鎬 | 青銅斧的圖／icon | 十字鎬 |
| 游標 | 斧頭 | 十字鎬 |

## 5. 還沒做（提案裡有、這次沒做）

連敲（busy）、掉落表／寶石 bonus、石塊／煤、熔爐煉鐵錠、做十字鎬的配方、其他礦種。

## 6. 測試

`scripts/test/mine.mjs`。
