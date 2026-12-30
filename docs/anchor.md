# 座標：全部相對錨點

2026-11-20 定案並完成。以前 View 有一個看不見的「框」（`wid`×`hei`，錨點是框中心的位移 `anchorX/Y`），物理／佔格／可點方塊（`bl/br…`、`gl…`、`zl…`）量框的邊、角色部位相對框中心；錨點一動方塊就跑掉，工具也一直要寫換算。現在把框拿掉：

- **錨點＝GameObject 的位置**（`root.x/y`），view 放在錨點（`view.x/y` 永遠 0）。
- 圖片、方塊、角色部位、prefab 零件、粒子、光源**全部相對錨點**。
- 方塊只剩兩種：`grid`（佔格：weight／block、尋路體型 `bb.tile`）、`zone`（可點）。body 物理方塊整個拿掉（`_addPhysics()` 本來就沒在用，`bb` 欄位又跟黑板撞名）。
- 方塊內部一律是相對錨點的 `{x, y, w, h}`，**x,y＝左上角**（同 prefab）。

## 三種資料來源

| | 錨點怎麼來 | 方塊怎麼寫 | 沒寫方塊 |
|---|---|---|---|
| 角色（role.json） | GameObject 位置就是錨點 | `grid`／`zone: {x,y,w,h}` | 沒有（沒 grid＝不佔格、`bb.tile` 1×1；沒 zone＝點不到） |
| prefab（prefab.json） | prefab 的 (0,0) | `grid`／`zone: {x,y,w,h}` | 沒有；Tiled 物件寫了量邊欄位（`gl/zt…`，量縮圖外框）就整組蓋掉 |
| 單張圖道具（Tiled tile 物件、item.json `bb`、程式建的 port／pickup／remains／hazardzone） | `al/ar/at/ab`＝錨點到**圖片矩形**左／右／上／下邊的距離（`al` 優先 `ar`、`at` 優先 `ab`），沒寫的軸＝圖片中心 | `gl/gr/gw/gt/gb/gh`、`zl/zr/zw/zt/zb/zh` 量圖片的邊，三選二（`View._resolveAxis()`） | 整張圖 |

單張圖道具的 `wid`/`hei`＝圖片大小（Tiled 透過 `displayWidth` setter 寫進 `bb.wid`）。`View._setAnchor()` 算出圖片矩形相對錨點的位置 `_img`，Tiled 物件（`modify`，Phaser 把它放在圖片中心）把 root 挪到錨點；`_box(k)` 量 `_img` 的邊換成相對錨點的方塊。

`setShape({sprite, x, y, scl, origin})` 的 `x,y`＝origin 點相對錨點，沒寫＝圖片矩形的中心（tree 的 `harvest_tex.y` 因此從 40 改成 8）。單張圖預設 origin 是中心、零件類（prefab png、角色部位）是底邊中點，沒有統一。

會換圖的單張圖道具（door、lamp、採集）之後適合改成 prefab（狀態＝`look`），另開題目。

## Tiled 的角色物件

Tiled 的 tile 物件 `x,y` 是左下角（Tiled 規定），錨點＝左下角＋`roleFoot(role)`（`mapcheck.js`；`RoleView._setAnchor()`、`placeOf()`、地圖分頁 `edit.js` 的 `makeRole()` 共用同一規則）：

- 有大小的物件（tile／矩形）：role.json 有 `thumb`（Tiled 縮圖框，相對錨點）＝錨點在左下角往右 `−thumb.x`、往上 `thumb.y+thumb.h`；沒有 `thumb`＝**左下角那一格的中心**（舊規則）。
- 點物件：點本身就是錨點。

`thumb` 由角色分頁產生（`tools/role/roletiled.js`，2026-12-09）：框的左下角一定對齊格線、錨點＝框裡某一格的中心，所以 Tiled 開格線吸附擺角色，錨點一定落在格子中心。左／下：合成圖超出錨點那格時每滿一格擴一格，最後的零頭超過 1/4 格（8px）也擴、沒超過就裁掉；右／上有多少畫多少（至少到錨點那格）。框的左／下變了，角色分頁會把地圖上用這個 template 的物件反向挪（錨點不動）；只有右／上變不用挪。

人形 32×64、野獸 64×64 的位置跟以前一樣；轉檔時只有 3 個點物件盜賊（m_-01_00）往下挪 16。2026-12-09 地圖上的角色全部換成自動產生的 `templates/roles/<id>.tj`（錨點不動）。

## 佔多格（大型角色，2026-12-09）

狼／馬是 `grid:{x:-16,y:-16,w:64,h:32}`（錨點在左格、往右多佔一格）。規則：

- **佔哪幾格**只有一個來源：`navgrid.js` 的 `footprint(posG, grid)`（grid 比一格大＝四邊往內縮 2px 量壓到的格子，不然＝中心那格），遊戲 `Map.footprint()`／`gridTiles()`、登記 weight／block、工具 `buildGrid()`、`mapcheck` 都用它；GameObject 有 `root.footprint()`（範圍）、`root.tiles()`（每一格）。
- **體型** `bb.tile = {tw, th, ax, ay}`（`bodyOf(grid)`）：錨點在身體第幾欄（從左數）、第幾列（從下數）。**錨點可以在身體任一格的格心**（不能壓在格線上），1×1＝`{1,1,0,0}`。
- **體型圖**（`Map._graphOf(tile)`）：用到才建（lazy，從當下的 1x1 算），只照尺寸分（`2x1`、`2x2`…），每格＝身體左下格放這裡時整個身體的最大 weight（有牆／出界＝0）；1x1 變了 `_setGridExt()` 重算會蓋到它的左下格。錨點↔左下格的換算（`_base()`）全包在 `Map` 裡：`calcPath`、`getWeightByTile(tx,ty,tile)`、`isStandable(p,tile)`、`getValidPoint(p,{tile})` 吃錨點、回錨點。
- **走路／站位**：`gw(pt)`（ctx）＝先拿掉自己的 weight 再查體型圖（往右走不被自己擋），`move` 跟 `checkPath` 都用它；擊退先拿掉被推那隻的 weight、逐格 `isStandable(p, 它的 tile)`；`getEmptyPt` 帶自己的 tile。
- **點當目的地**：`findPath`／`showPath` 只給 `ep`（沒有 `ent`）時，用 `Map.coverEps(ep, tile)` 展開成「身體會蓋到 ep 那格的所有錨點位置」（錨點剛好在 ep 的排第一個＝平手優先），交給 `getPath()` 挑 cost 最低的＝**身體蓋到就算到**（2×1 狼要去 (x,y) 但 (x+1,y) 有人 → 站 (x-1..x, y)）；1×1 展開後只有 ep，行為不變。
- **靠近**：`Map.ringEps(rect, tile, {diag})`＝身體貼著目標格子範圍時錨點可放的位置，`getApproachEps(rect, moverTile)` 是它的四方向版、衝刺落點（`_dashLandingAt(rect, range)`）用含斜角版，距離＝兩個身體之間隔幾格。
- **命中／視線**：`_roleAt`、範圍／扇形技能、火牆、`los` 的角色擋都看 `tiles()` 任一格（一隻只算一次；身體蓋到起點或終點的角色不擋）。
- **單體技能射程**：`_bodyInRange(target)`＝身體任一格在施法範圍框內（沒被擋）就能放；群體技能的點擊確認看游標 `pt`（沒有才用 `target.pos`）。
- **瞄準**：`root.aimAt(from)`＝身體上離 from 最近那一格的格心（近戰前撲、轉向、遠程、衝刺、擊退方向）；先挑 from 看得到的格子（`los` 只有地形擋），全被擋才退回最近那格（投射物不穿牆）。不做「點哪格打哪格」（2026-12-10 否決）。
- Tiled 的 `thumb`／`roleFoot` 跟 grid 無關，不用改。測試 `scripts/test/big.mjs`。

## 斜走（2026-12-19）

從 A 斜走到 B，兩個側格**有一個是阻擋就不准**，改成直走再轉彎（`0`＝擋、`1`＝能走，走 A→1→B）：

```
A 0
1 B
```

- **算阻擋**：走不進去的——牆、水、固定物件（桌子、樹、關著的門…，weight ≥ `GM.W.BLOCK`）、地圖外。**不算**：走得進去的（橋、椅子、開著的門）跟**角色**（會動，算進去路線一直跳、兩隻怪就能封死退路）。
- **判斷只有一個**：`astar.js` 的 `Graph.cutsCorner()`，阻擋由建圖時給的 `solid(side, from)` 決定，`neighbors()` 直接濾掉，所以尋路、`Map.nearest()` 都照它。1×1＝`Map._solid()`（`_staticWeight()`＝weight 減掉角色佔的；`updateGrid(…, {role})` 另外記在 `node.role`）、體型圖＝身體任一格、水面圖＝岸／橋／停著的船（`_moored`，不含有人坐的船）。
- **不經過尋路的位移**用 `Map.canStep(from, to, tile)`：逃跑（`flee()` 換方向）、擊退（停在牆角前）、衝刺落點（`los({walk, corner:true})`）。
- **不受影響**：視線、射箭、法術、近戰（`los()` 剛好穿過角點時兩側都擋才算擋）。隔著牆角斜角貼身的敵人照樣打得到。
- 作息路網跟工具畫的路線（`navgrid.js` 的 `findPath()`）同規則，改了要重跑 `navgraph.js`。測試 `scripts/test/corner.mjs`。

## view.rect／pivot

- `view.rect`：圖的範圍（相對錨點）。單張圖＝圖片矩形、prefab＝縮圖外框、角色＝部位合成的範圍（不含武器、手上的工具），`_measure()` 在建立跟換裝（`_updateEquips()`）時量一次（量的時候 shape 暫時回靜止姿勢、不翻面），轉身時繞支點鏡射。給 `getShapeRect()`（遮擋、sandbox 點選）、fx 的 `cell.align`（`cellPos()`）、`bodyTween()` 的底部支點、debug 畫面用。
- `view.pivot`：shape 靜止時的位置。角色的 `_shape` 放在支點（x＝身體圖的中心、y＝合成範圍的中心，人形約錨點上方 17、狼在右邊 16），rig 反向挪回來所以部位數字照樣相對錨點；翻面、走路搖晃、倒地（`_fall()` 把支點移到 grid 中心）都繞它轉，跟以前繞 view 中心差不多。
- `view.zoneBox`：可點方塊（相對錨點），com_port 的名牌貼在它的上緣。

## 角色部位

part.json 的 body 條目 `x/y`（rig 位置）從相對框中心改成相對錨點：人形 `y:32→16`、野獸（`animals-*`、`monsters-0`）`x:0→16, y:32→16`。其他部位相對 rig／支點，不受影響；紙娃娃的 `flatPart()`／`unflatPart()` 照 body 換算，前後一致。

## 工具

- 角色預覽（角色、部位、試穿、道具分頁共用 `tools/role/preview.js`）：畫布的世界原點＝角色大概範圍 `FIG`（`mapcheck.js`，32×64、中心在錨點上方 16）的中心，錨點在 `ANCHOR`（原點下方 16），人形畫面跟以前一樣；「顯示 ▾」剩 錨點／grid／zone／三個支點（`drawBoxes()`、`drawAnchor()`）。
- 地圖分頁／作息地圖：角色小圖的中心＝FIG 的中心，點選框照 FIG。
- 特效／粒子分頁的 Phaser 預覽（`pvstage.js` 的 `addRole()`）：假 view 帶 `rect`（FIG）跟 `pivot`。
- 角色編輯器：`w/h/anchor/b/g/z` 欄位拿掉，改 `grid`／`zone`；新角色範本人形 `{x:-16,y:-16,w:32,h:32}`、野獸寬 64。
- 場景分頁：prefab 方塊剩 grid／zone，沒勾＝沒有，有右鍵動作沒 zone 標 ⚠。

## 轉檔

一次性腳本（沒進 repo）轉了：role.json（刪 `w/h/anchor/b`，`g/z`→`grid/zone`）、part.json 的 body、item.json 的 tree（刪 `bl/bw/bh`、`harvest_tex.y`）、prefab.json（刪 `body`，沒寫方塊的補 thumb 矩形保持行為）、Tiled 的 `anchorY`→`ab`／`at`（exit_door、door、chair、trump-inn-f1 兩個）、`bt` 刪掉（door、house）、點物件角色挪位置。
