# 船

自己划的小船（2026-12-18 定案＋完成）。改船、水面尋路、邊界水路之前先看這份。水本身（湖泊／河流、挖的水池、橋）見 [fishing.md](fishing.md) §5、§6。

## 1. 玩起來

- 船佔 1 格，只載玩家，NPC 不搭船。兩種來源：
  - **公用船**：Tiled 用 template `templates/prefabs/boat-01.tj` 擺在水上，不能收進包包。
  - **自己的船**：道具 `boat`（工作台、手上或包包有斧頭、木板 ×10、3 小時；商人不賣），放在靠岸的空水格（自己挖的水池也行），「拾取」收回包包。
- 左鍵船（或右鍵「上船」）＝走過去坐上去。船上點水面＝划過去，一格一回合，速度同走路；點岸上＝划到最近的岸邊、下船、走過去；右鍵自己「下船」＝上下左右有能站的地才能按。上岸只能上下左右，不能斜的；水面上斜著划時，側格是岸、橋或停著的船就不行（[anchor.md](anchor.md)「斜走」）。
- 船停在哪就留在哪，公用船也一樣，換地圖、讀檔都不歸位。
- **船頭**（2026-12-19）：四個方向，往哪划就朝哪，斜著划看左右。只有自己划動才轉；釣魚、攻擊、說話、被打退、衝刺都不轉。下船後保持最後的方向（存檔），新放的、Tiled 擺的朝右。
- 橋擋船，但可以當碼頭（從橋上直接上下船）。水上的裝飾圖塊不擋船。
- 有船的水格不能蓋橋、不能填平。
- 船上釣魚、裝水、說話、打鬥都照常；**坐著船不會被打退**（2026-12-19），衝刺只能落在水面上，船跟著人走。不能從船上直接睡床。
- 船上可以存檔，讀檔後還坐著。原本那格不能停了（地圖改過）：往外找 5 格，找不到＝自己的船回包包。
- **跨地圖**：邊界的水格也有出口，坐在船上才看得到。對面落腳的那格不是水（或蓋了橋）＝不讓過，提示「前面沒有水路」。
- 隔著水打得到怪、怪打不到你：怪會退到看不見你的地方，見 [ai-architecture.md](ai-architecture.md)「RETREAT」。

## 2. 程式

| 檔案 | 做什麼 |
| --- | --- |
| `src/components/com_boat.js` | 船（usage `boat`，能力 `boat`＋`pickable`）：動作 `sail`、載人 `root.board(人)`／`root.unboard()`、對齊格子、沒有道具 id 的不能收 |
| `src/components/com_sail.js` | 玩家：`root.sail(船)` 上船、`root.disembark()` 下船、`root.sailing`、船頭、漣漪、存讀 |
| `src/manager/map.js`「水面」 | 水面圖、哪裡是水、水上的佔格 |
| `src/data/edge.js` | 邊界出口的鄰圖、落腳點換算（遊戲、地圖檢查共用） |
| `src/scenes/GameScene.js` | 水格的出口（`_waterExits`）、對面是不是水（`_waterAt()`）、船的放置 |

### 人在船的 container 裡（2026-12-19）

船一直是同一個 GameObject，不會拆掉重建。坐上去＝`root.board(人)` 把人放進船的 container，夾在後片跟前片（零件 `depth` 大於 0）之間，床跟被子同款（`putUnder()`）。這樣一艘船可以有好幾片互相遮、也可以載不只一個人。

- `人.carrier`＝載著自己的船，`船.rider`＝坐著的人。
- **人的 `x`／`y` 是相對船的**。要世界座標一律讀 `root.pos`，不要讀 `x`／`y`；鏡頭、粒子這種每幀讀 `.x`／`.y` 的跟一個轉成 `pos` 的代理。
- 走路、衝刺動的是船（`COM_Action._step()`），人跟著動。
- 佔格只算船的：人的 `addWeight()`／`removeWeight()` 轉給船，人本身不佔。
- 排前後用 `root.outerDepth`（有 carrier＝船的 depth），`updateDepth()` 也轉給船。
- 有人坐著時船的 zone 關掉，點到的是人或水面。
- `COM_Action._knock()`：目標有 carrier 就不退。
- Tiled 擺的公用船第一次被坐＝`root.toRuntime()`：原本的 uid 記成 `removed`，之後當 runtime 物件存。

### 船上＝換一種體型

玩家上船時 `bb.tile` 換成 `{tw:1, th:1, ax:0, ay:0, water:true}`。尋路、站位、衝刺、靠近目標本來就都帶 `bb.tile`，`Map._graphOf()` 看到 `water` 就改用**水面圖**，不用一處一處改：

- 水面圖 `_ferry`（第一次用到才建）：水格＝1＋水上的佔格，陸地＝一般的 weight。`neighbors` 另外限制：水→陸只有上下左右，陸→水不通。格子變動時 `_updateFerry()` 同步。
- `map.isWater()`＝現在划得過去（水格登記、蓋橋／填平時拿掉），`wasWater()`＝曾經是水（含蓋了橋的）。
- **水上的東西佔的格子記在 `_afloat`、不進一般的圖**（`root.onWater` → `map.occupy()`）：水格在一般的圖是 0，直接加 1000 會剛好變成「有東西擋著但走得進去」，怪就會走進水裡。
- `isStandable(p, tile)` 的 `tile.water`＝沒有船的水面；`los({walk, tile})` 同。

### 船底露一點水

船底離水格下緣 4px（2026-12-19）：四個方向的零件都寫 `y:-4`（圖貼齊底邊）。左右跟上緣可以凸出格子。坐船時人抬高 8px（`com_sail.js` 的 `LIFT`，`root.view.y`），不然腳會從船底露出來；只有畫面，格子都不變。頭上的字、泡泡、狀態特效看 `view.y` 跟著抬高；上船前就掛著的狀態特效留在原來的高度。

### 上下船

上船：走到船旁邊 → 走一步到船的位置 → `root.board()`。

船頭方向＝prefab 的 `look`：`r`／`l`／`u`／`d`。`_moveTo()` 每走一步叫 `root.steer(下一格)`；往岸上那一步已經先下船，所以不會轉。轉向＝`船.setLook()`，用一般 prefab 的 `look` 存檔。

下船：`COM_Action._moveTo()` 下一步不是水就先 `root.disembark()`＝`船.unboard()`，人回到地圖、船留在原本那格水上。不是走路離開的（`gotoScene()` 沒帶 `water`）也會先下船；不在岸邊就把船移到最近的岸邊，不然再也拿不到。

存檔：坐著的船跟著**玩家**存 `{sail:{prefab, id?, look?}}`（跨地圖要帶走；船自己的 `save()` 有人坐著就不存），讀檔時在腳下建回一艘再坐上去。格式沒變，舊存檔照樣能用。沒有 `look`（舊存檔）＝prefab 預設的方向。

### 點水面

水格的 `root.walkOver` 在船上時是 true：`root.act` 回傳 undefined，左鍵當成點地面。右鍵選單照舊。

## 3. 資料

- `usage.json` 的 `boat`；`caps.js` 的 `on:'water'`＝只能放在水上。
- `prefab.json` 的 `boat-01`、`item.json`／`recipe.json` 的 `boat`。要加別種船：新 prefab（usage `boat`，前片寫 `depth:1`，四個方向的零件各寫 `look` `r`／`l`／`u`／`d`、預設 `look:"r"`，船底 `y:-4`；零件都沒寫 `look`＝不會轉向）＋道具＋配方，不用改程式。
- 船的錨點在格子底邊中間。

## 4. 地圖檢查

`scripts/maps.js`、地圖分頁的 ⚠（都是警告）：

- 船不在水上（`waterIssues()`）。
- 邊界上的水格，對面落腳的那格不是水（`edgeIssues()`）。地圖分頁只查有放水域設定或船的圖。

## 5. 還沒做

- 圖是程式畫的頂替圖：`textures/prefabs/boat-01/` 的 `boat-back`／`boat-front`（朝右 48×24，朝左用 `flip` 翻面）、`boat-up-*`、`boat-down-*`（30×42）、縮圖 `prefab-boat-01.png`、道具圖 `textures/items/boat.png`。同一個方向的前後片一樣大；換了圖要在場景分頁重產縮圖。
- 划船動畫、轉向的過場、槳、水花、音效；人沒有背面圖，往上划時還是側面。
- 石塊之類會擋船的水上裝飾。

測試：`node scripts/test/boat.mjs`。
