# 遮擋（前景挖洞）

角色、掉落物或裝置被前景（樹、房子、櫃子…）蓋住時，在前景上挖一個橢圓洞，讓角色露出來。2026-12-14 定案，取代舊的「前景框完全包住後面的框＝整個前景 alpha 0.5」。

程式：`src/core/occlusion.js`（`Occlusion`，`GameScene.update()` 每幀呼叫）＋ `src/components/view.js`（`setHoles()`／`occSprites()`／zone 的 `hitAreaCallback`）。數字在 `GM.HOLE`（都是暫定值）。測試：`node scripts/test/occlude.mjs`。

## 誰被蓋

- **玩家**：永遠算。
- **其他角色**：玩家周圍 `RANGE` 格內（快篩）＋ `map.los(玩家, 角色, {roles:false})` 通（牆擋、其他角色不擋）。
- **掉落物**（`Pickup`、`Remains`，`isDrop`）：規則跟其他角色一樣（`RANGE`＋los），洞的大小／門檻共用 `GM.HOLE`（框一格 ×`SCALE`）；洞裡點得到它、撿得到。2026-12-14 推翻原本「掉落物躲後面不挖」（看不到就撿不到）。
- **裝置**（`Fixture`，`isFixture`，連 `deco` 裝飾也算；要有顯示中的圖，沒圖的 point／port 不算）：規則跟其他角色一樣（`RANGE`＋los，靠近才開、走遠縮回，不快取），洞＝框 ×`SCALE`（大東西大洞、沒上限），裝置互疊也照像素挖（樹林醜就調地圖）。2026-12-14 推翻原本「裝置躲後面不挖」。
- **被裝進前景容器裡的不挖那個前景**：睡覺的人被 `putUnder()` 插進床的 `_shape`（被子正下方），被子蓋住也不挖床；被床以外的前景擋照常挖（`pos`／框本來就是世界座標，depth 看最外層容器）。
- 火牆這類 `HazardZone` 不挖（不是 Fixture）。

## 誰當前景

- `scene.gos` 裡有圖、depth（錨點 y）比被蓋者大的物件；角色（含佔多格的馬／狼）、掉落物不當前景（角色一直動洞會閃、部位多；掉落物只是地上一格的小圖）。
- 沒有「不准被挖」的開關，全交給像素（2026-12-14 決定）。
- **不看 `occlude`／`occludeType`**，交給像素：單張圖＝`_shape`（Image）；prefab＝顯示中的 png 零件（`look` 沒顯示、`off` 的不算；粒子、光源不算）。

## 怎麼算被蓋

1. 角色框（`getShapeRect()`）跟前景框沒相交＝跳過。
2. 角色框上均勻撒 `COLS×ROWS`（3×4）個點，每點問前景的每張圖：照圖的世界矩陣（位置／scale／角度／父容器）、`flipX/Y`、trim 換回像素，alpha ≥ `ALPHA` 算實心（`opaqueAt()`，每個 Frame 的 alpha 第一次用到烤一份快取）。
3. 實心比例 ≥ `ON`（0.5）開洞；已經開著的要掉到 < `OFF`（0.35）才關（遲滯，走路搖晃不閃）。

## 怎麼顯示

- 前景 `_shape` 掛**反向 GeometryMask**（`scene.make.graphics` 不進顯示清單，世界座標），每個洞＝以角色框中心、框 ×`SCALE` 的橢圓，**硬邊、中心全透明**。
- 一個前景蓋住多個角色＝同一張遮罩畫多個橢圓。
- 開／關時半徑在 `MS` 內從 0 長大／縮回 0，縮到 0 才清掉遮罩。
- 之後要**柔邊**：只換 `View._setHoles()` 的遮罩實作（BitmapMask＋漸層圖），`Occlusion` 給的洞（`{x,y,rx,ry}` 世界座標）不變。

## 點擊

- 前景 zone 的 `hitAreaCallback` 包一層：滑鼠在洞裡＝前景點不到，讓給後面的角色（Phaser `topOnly` 自然往下找）；洞外照深度。
- Phaser 只在滑鼠移動時重算 over/out，洞剛出現時要動一下滑鼠才換 hover。

## 沒做／待辦

- `occlude` 欄位（usage.json、prefab、`GM.OCCLUDE`）遮擋不再讀，只剩 `GameObject.getPts()` 分「站旁邊（≠ none）／踩上去（none）」；之後改看 grid 再整個刪掉。`OCCLUDE_TBL` 已刪。
- sandbox（場景分頁）不算洞（沒有玩家，`update()` 空的）。
- 柔邊。
