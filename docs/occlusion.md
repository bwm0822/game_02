# 遮擋（前景挖洞）

角色、掉落物或裝置被前景（樹、房子、櫃子…）蓋住時，在前景上挖一個照被蓋者剪影的洞（外擴＋柔邊），讓角色露出來。2026-12-14 定案，取代舊的「前景框完全包住後面的框＝整個前景 alpha 0.5」；同日洞從硬邊橢圓改成剪影。

程式：`src/core/occlusion.js`（`Occlusion`，`GameScene.update()` 每幀呼叫）＋ `src/components/view.js`（`setHoles()`／`occSprites()`／zone 的 `hitAreaCallback`）。數字在 `GM.HOLE`（都是暫定值）。測試：`node scripts/test/occlude.mjs`。

## 誰被蓋

- **玩家**：永遠算。
- **其他角色**：玩家周圍 `RANGE` 格內（快篩）＋ `map.los(玩家, 角色, {roles:false})` 通（牆擋、其他角色不擋）。擋 los 的物件要寫 `isBlock:true`（只算 grid 佔的格子，屋頂那幾排不算＝從側面繞得過去照樣挖）；房子（`house-01/02`、`inn-01`）跟 `tree-01`／`appletree` 擋，矮的家具、葡萄藤、蘑菇樹不擋（2026-12-14）。
- **掉落物**（`Pickup`、`Remains`，`isDrop`）：規則跟其他角色一樣（`RANGE`＋los），洞的形狀／門檻共用 `GM.HOLE`（照它的圖挖剪影）；點在它圖上點得到它、撿得到。2026-12-14 推翻原本「掉落物躲後面不挖」（看不到就撿不到）。
- **裝置**（`Fixture`，`isFixture`，連 `deco` 裝飾也算；要有顯示中的圖，沒圖的 point／port 不算）：規則跟其他角色一樣（`RANGE`＋los，靠近才開、走遠縮回，不快取），洞＝它顯示中 png 的剪影（大東西大洞、沒上限），裝置互疊也照像素挖（樹林醜就調地圖）。2026-12-14 推翻原本「裝置躲後面不挖」。
- **被裝進前景容器裡的不挖那個前景**：睡覺的人被 `putUnder()` 插進床的 `_shape`（被子正下方），被子蓋住也不挖床；被床以外的前景擋照常挖（`pos`／框本來就是世界座標，depth 看最外層容器）。
- 火牆這類 `HazardZone` 不挖（不是 Fixture）。

## 誰當前景

- `scene.gos` 裡有圖、depth（錨點 y）比被蓋者大的物件；角色（含佔多格的馬／狼）、掉落物不當前景（角色一直動洞會閃、部位多；掉落物只是地上一格的小圖）。
- 沒有「不准被挖」的開關，全交給像素（2026-12-14 決定）。
- 只看像素（舊的 `occlude`／`occludeType` 2026-12-14 已整個刪掉）：單張圖＝`_shape`（Image）；prefab＝顯示中的 png 零件（`look` 沒顯示、`off` 的不算；粒子、光源不算）。

## 怎麼算被蓋

1. 被蓋者框（`getShapeRect()`）跟前景框沒相交的前景＝跳過；一個都沒相交＝不算。
2. 被蓋者框上均勻撒 `COLS×ROWS`（6×8）個點，**只留落在被蓋者自己剪影上的**（剪影＝挖洞用的同一份：所有看得到的圖、不含粒子）；一個都沒有（極小的東西）＝退回全部的點（`samplePts()`）。
3. 每點問所有相交前景的每張圖：照圖的世界矩陣（位置／scale／角度／父容器）、`flipX/Y`、trim 換回像素，alpha ≥ `ALPHA` 算實心（`opaqueAt()`，每個 Frame 的 alpha 第一次用到烤一份快取）。被**任一個**前景蓋住就算被擋（所有前景合起來算：樹擋一半＋屋簷擋一半＝全擋）。
4. 被擋比例 ≥ `ON`（0.8）開洞；已經開著的要掉到 < `OFF`（0.65）才關（遲滯，走路搖晃不閃）。狀態是**每個被蓋者一個**（`_on`），開著時這幀有蓋到至少一個點的前景都挖（2026-12-14 從「每個前景各自 ≥ 0.5」改成「剪影 80% 被擋」）。

## 怎麼顯示

- **洞圖**（`occlusion.js` 的 `HoleTex`，每個被蓋者一份、這幀所有前景共用、每幀烤一次）：
  1. `sil`（DynamicTexture）：把被蓋者的 `view.shape` 照世界位置整個畫進去＝剪影。包含所有看得到的圖（身體部位、裝備、武器、手持道具、prefab png 零件）；粒子先藏起來不畫；Light2D 的圖畫進 DynamicTexture 會全透明，畫的當下換回預設 pipeline；postPipeline（被 hover 的角色身上的 rexOutline）會把剪影烤壞＝hover 洞裡的東西洞就不見，畫的當下 `hasPostPipeline=false` 暫停（`prepDraw()`）；被蓋者自己若也是別人的前景，遮罩先拿掉再畫。前景本身不能掛 postPipeline（會吃掉 BitmapMask），所以物品的 hover 外框一律疊複本只畫外圈（`_outline_ring()`，見 [prefab.md](prefab.md)「hover／瞄準外框」），框線穿過洞的那段照畫。
  2. `hole`：把 `sil` 往四周偏移蓋印——半徑 ≤ `PAD` 全不透明（外擴），再往外 `SOFT` 每 1.5px 一圈、alpha 遞減（柔邊）。
  3. 範圍＝角色框外擴「框長邊一半＋PAD＋SOFT」（武器揮出框外也畫得到）；框大小變了才重建 texture。這幀沒洞的被蓋者洞圖馬上銷毀，換地圖（scene `shutdown`）全清。
- 前景 `_shape` 掛**反向 BitmapMask**，遮罩物件＝不進顯示清單的 Container，每個洞一張 Image（`hole` 圖、世界左上 `ox,oy`、alpha＝濃度 `k`）。
- 一個前景蓋住多個被蓋者＝同一個 Container 放多張圖。
- 開／關時整個洞的濃度在 `MS` 內 0→1／1→0（淡入淡出，形狀不變），淡到 0 才清掉遮罩。2026-12-14 決定不做「外擴量跟著長」（外擴 0 時剪影還是整個露出，沒有過渡效果）。

## 點擊

- 前景 zone 的 `hitAreaCallback` 包一層：滑鼠點在**被蓋者剪影本身**上（被蓋者看得到的圖 `opaqueAt()`）＝前景點不到，讓給後面的角色（Phaser `topOnly` 自然往下找）；外擴、柔邊那圈露出的是背景，照樣點前景。洞濃度 < 0.5 當作沒洞。
- Phaser 只在滑鼠移動時重算 over/out，洞剛出現時要動一下滑鼠才換 hover。

## 沒做／待辦

- `occlude` 欄位（usage.json、prefab、`GM.OCCLUDE`、各 class 的 `occludeType`）2026-12-14 整個刪掉；原本兼管的「站旁邊／踩上去」改成 `GameObject.stepOn`（見 [prefab.md](prefab.md) 的 `pts`）。
- sandbox（場景分頁）不算洞（沒有玩家，`update()` 空的）。
