# Prefab（png＋粒子＋光源＋fx 組成的物件）

2026-11-17 定案，同日 6 步全部完成。在場景分頁把 png／粒子／光源（png 可掛 fx）組成可重複使用的物件，存成資料，遊戲（Tiled 地圖、放置道具）跟場景分頁共用。

## 資料：`public/assets/json/prefab.json`（手寫來源檔，`DB.prefab(id)`）

```json
"forge": {
  "look": "off",
  "acts": {"fan": "on", "douse": "off"},
  "defAct": "fan",
  "body": {}, "grid": {}, "zone": {},
  "thumb": {"x": -40, "y": 8, "w": 80, "h": 96},
  "parts": [
    {"img": "forge", "x": 0, "y": 0, "sx": 1, "sy": 1, "depth": 0},
    {"img": "forge-fire", "x": 0, "y": -20, "look": "on", "fx": "flicker"},
    {"particle": "smoke", "x": 30, "y": -44, "look": "on"},
    {"light": {"r": 120, "color": "#ffcc88", "dir": 0, "arc": 360, "soft": 0.2}, "x": 0, "y": -16, "look": "on"}
  ]
}
```

- id 一律 ASCII。座標全部相對**錨點**（＝GameObject 位置、ItemView 原點、y 排序基準）。
- **狀態**：自由命名的單一狀態，存 `bb.look`（不用 `bb.sta`，那是現有的物件狀態）。零件沒寫 `look`＝永遠出現；寫了＝只在那個狀態出現。`look` 只能一個名稱，三狀態以上真的需要時再擴充成陣列。狀態名稱沒有任何零件用到 → `dlog` 警告、只顯示沒寫 `look` 的零件，不當掉。零件寫 `off: true`＝停用（2026-11-22，場景分頁零件列的勾選框）：資料留著，遊戲跟 sandbox 都不建、縮圖跟 ghost（`defaultImgs()`）、縮圖範圍（`thumbBoxImgs()`）都不算。
- `acts`：右鍵選單動作 id → 切到的狀態。按鈕文字＝`'<id>'.lab()`（local.json）；目標狀態＝目前狀態的那個 act 藏起來。也可以用現有的 key（`turn_on`/`turn_off`）。
- `defAct`：選填，滑鼠移上去的游標＋左鍵預設動作（2026-12-18）：能力的動作（`drink`／`open`…）、自己的 `acts`，或 `"none"`＝左鍵只走過去；蓋掉 usage.json 的 `defAct`，見「能力 caps」的「左鍵預設動作」。
- `api`：同 `acts` 格式（id → 狀態），**只有功能、沒有 UI**（不進選單、不讓物件變可互動），給程式／NPC 呼叫，如 forge 的 `use`／`unuse`（2026-11-28）。**命名慣例**：「開始用／不用了」一律叫 `use`／`unuse`（NPC 作息用 prefab 一律呼叫這兩個、沒有就跳過，見 [schedule-architecture.md](schedule-architecture.md)「用 prefab」），prefab 要自己寫進 `api`／`acts` 才有。
- `kind`：選填，類別（ASCII 自由文字，如 `forge`／`chair`／`lamp`，一個 prefab 一個，不用宣告）。ItemView 掛到 `root.kind`；作息 `do` 的值＝要找的 kind（work.json 寫怎麼用），玩家互動、kind 決定遮擋另開題目。
- `saveLook`：選填，`false`＝狀態不存也不讀（進地圖一律預設 `look`），沒寫＝存。物件 class 有寫 `saveLook` 就照 class、沒寫才看 prefab（`Fixture` 沒寫，所以就是 prefab）。
- `usage`（用途）：選填，`usage.json` 的 key（2026-12-07 取代 `caps`；2026-12-09 從 `class` 改名，見下面「能力 caps」）：**決定能力**（`Fixture` 照它掛元件，`bed`＝床、`port`＝門口…）跟下面那些 **prefab 參數**；有 prefab 的物件一律照 prefab 的 usage（Tiled `type` 不算，template 的 type 自動跟著），沒寫＝`deco`（純裝飾）；有要互動的能力＝可互動。跟 `kind` 不一樣：`kind`＝給 NPC 作息找物件的類別（椅子 `kind:"chair"`、usage 是 deco）。
- **prefab 參數**（2026-12-07）：usage 的能力在 `caps.js` 的 `CAPS[].pf` 宣告的欄位，直接寫在 prefab 最上層、**只能寫在 prefab**（Tiled 不列、不讀），如植物的 `tool`／`hits`／`drop`／`yield`／`times`／`respawn`（見下面「植物」）；場景分頁屬性區照 usage 列，換 usage 清掉不屬於的；每個參數在 `CAPS[].pfDes` 寫說明（`pfDes(usage, usages)`，場景分頁欄名 hover 顯示，同名參數各能力各寫各的，`fixture.mjs` 檢查都有寫）。屬性區固定欄位的說明寫在 `tools/scene/main.js`（`kd()`，欄名問號游標）。相對錨點的座標參數（田的 `cropY`、床的 `sleepX`／`sleepY`）在 `CAPS[].pfAxis` 標 `{名字:'x'|'y'}`，「✥ 編輯錨點」搬錨點時 `shiftPfCoords()` 跟零件一起反向挪（沒寫的照預設值算、挪完寫進 prefab；2026-12-17），加座標參數要一起標。舊能力（bed、lamp…）的參數還在 Tiled（`props`），等那些物件轉成 prefab 再改。
- `lab`／`des`：選填，名字＋說明（原文，情境 `prefab.<id>`，`DB.load` 只翻有寫 `lab` 的）。有 `lab` 就有右鍵「觀察」（`GM.OBSERVE`，不搶左鍵；`root.label`／`root.des`），觀察面板 `UiObserve` 對沒有 `total` 的物件只顯示名字＋說明。**2026-12-02 起 prefab 不會因為 `lab`／`acts` 自動可互動**（`ItemView._setData()` 那行拿掉），要有需要互動的能力（usage 決定）才設 `bb.interactive`、hover／點得到（還要有 `zone`）；沒有能力的純裝飾 `deco`＝不可互動。
- **可閱讀（路標…，2026-12-06）**：usage 有 `read` 能力（`sign`，2026-12-07 起寫了 `text` 不會自動能讀）的物件，Tiled 寫自訂屬性 `text`（原文、可多行／BBCode）＋選填 `title`，`Fixture` 在 `ItemView` **之前**掛 `COM_Read`（`CAPS.read.pre`）（`src/components/com_read.js`）：設 `bb.interactive`、加 `read` 動作（`GM.READ`，`'read'.lab()`＝閱讀）當左鍵（照 `ORDER`，`defAct` 會蓋掉）、游標 👁 `GM.ICON.READ`（`cursors:78`）、`root.readable`＝`{title, text}`（已翻譯：情境 `map.<地圖名>`；標題 Tiled `title`＞prefab `lab`（`root.label`）＞空＝不畫標題跟分隔線）。玩家走到旁邊（`COM_Cmd._interact`）→ `send('read')` → `GameScene` 開 `UiObserve`（看到 `owner.readable` 就只畫標題＋內文）。**閱讀取代觀察**：`ItemView._bindActs()` 看到 `read` 就不加 `observe`（`lab` 只當標題）。只有 usage 有 `read` 的讀得到（門上掛牌子＝另開一個 usage 含 `door`＋`read`，或旁邊放路標；劇情觸發還沒做）。地圖檢查 `mapcheck.js` 的 `isReadObj`／`readIssue(o, prefabs, usages)`：寫了 text 但 usage 沒有 read＝讀不到、prefab 沒 zone＝點不到（警告）。翻譯抽取見 [i18n-architecture.md](i18n-architecture.md)「情境命名規則」。測試 `scripts/test/sign.mjs`。
- `grid`／`zone`：占地方塊（相對錨點的 `{x,y,w,h}`，見 [anchor.md](anchor.md)），**沒寫＝沒有**（沒 grid＝不佔格、沒 zone＝點不到）；Tiled 物件寫了量邊的 `gl…`／`zl…`（量縮圖外框）就整組蓋掉。body 已拿掉。
- `weight`：選填，有 grid 時佔格的尋路成本（`GM.W`，沒寫＝1000＝`BLOCK`）；Tiled 物件屬性 `weight` 優先。椅子寫 10：大家會繞開，但當終點走得上去，`isStandable()` 也還是 true（<1000），所以座位點能放在 grid 格上。下限 −1（2026-12-02）：weight 是**加**在格子上的（tile 的 weight＋佔格物件的 weight，`map.updateGrid()`），−1 蓋在一般地面（1）上＝0＝牆（A* 完全不走，例如柵欄）；照字面相加，所以 tile 本身比較貴的（泥巴 5）不會變牆、同格又疊了別的物件會加回去、兩個 −1 疊會變負的（自己注意）；只管走路、不擋視線（視線照舊看 `isBlock`）；作息路網（`navgrid.js`）本來就不讀 prefab weight、一律當 1000＝牆，結果一致。
- `isBlock`：選填（2026-12-06），`true`＝grid 佔的格子擋視線／攻擊（`map.updateBlock()`，沒 grid 不擋）；Tiled 物件屬性 `isBlock` 優先；場景分頁屬性區「擋視線」勾選。
- `pts`：選填，互動點 `[{x,y}]`（相對錨點）＝`root._pts`（同 Tiled 的 `json_pts`，Tiled 有寫優先），`getPts()`／`isAt()`／尋路照用；椅子的座位、長凳寫幾個就幾個位子。**沒寫 pts 時**（`GameObject.getPts()`，2026-12-14 取代 `occlude`）：`root.stepOn`＝踩上去（自己那格），其他＝站佔格（`footprint()`）旁邊；`stepOn` 由 class／能力宣告、不在資料裡：`Point`／`HazardZone` 的 class 寫 true、`COM_Port`／`COM_Node`（能力 port／node，含邊界出口）在 `bind()` 設 `root.stepOn = true`，其他（角色、掉落物、井、樹、砍倒的樹…）都站旁邊。NPC 作息怎麼挑點見 [schedule-architecture.md](schedule-architecture.md)「用 prefab」。
- `thumb`：縮圖範圍＝**所有狀態**的 png 零件（停用 `off` 的不算）旋轉後外接框的聯集，相對錨點的 `{x,y,w,h}`；Tiled tile 物件座標換算回錨點、`view.rect`（遮擋、點選、fx 對齊）都用它，所以要包住任何狀態會出現的 png。沒有 png＝不寫（`thumbOf()` 預設 32×32、錨點在底部中間）。工具算（`thumbFor()`），不要手改。
- **縮圖圖**（`textures/prefabs/prefab-<id>.png`＝Tiled 圖示＝場景分頁放置面板／物件清單的 prefab 圖示）：畫**預設狀態**的 png（沒寫 `look`＋`look` 等於 prefab 的 `look`，沒 `off`）照 depth 合成（`src/core/prefab.js` 的 `defaultImgs()`，跟放置 ghost 同一支；2026-12-07 從「只畫沒寫 look 的」改來，因為植物零件全都有 look 會變空框），別的狀態的零件佔範圍但不畫（留透明邊）；一張都畫不出來＝半透明底＋1px 外框。不人工挑選、沒有欄位（2026-11-24 定案）。
- 零件：
  - `img`：texture key，`sx`/`sy`/`angle`/`flip`/`ox`/`oy`/`depth`（只排 prefab 內部前後），選填 `fx`（fx.json id，跑 `fxcell.js` 的 idle，切狀態時 spawn／end）；選填 `outline:true`（見下面「hover／瞄準外框」）。
  - 粒子（2026-11-22 改）**只能是 `{particle: id}`**＝參照 particle.json，內容一律集中在 particle.json（粒子分頁的引用／未使用／缺粒子才算得準、方便 mod 蓋）。零件自己的 `{def}`（11-21～11-22 有過）已拿掉：遊戲只播 `DB.particle(particle)`、查不到不噴＋dlog，`{def}` 零件不建；場景分頁零件列標「⚠ 零件自己的粒子（已不支援）」、表單只能換成一個 id。原本 forge 的兩個 `{def}` 搬成 `forge-smoke`／`forge-fire`。粒子零件也能寫 `depth`（2026-11-21）：粒子勾 `local` 時跟 png 一起照零件 `depth`（同值照清單順序）排，**不管粒子自己的 `depth:'under'`**；沒勾 local 的粒子不能插在 png 中間，整個在 prefab 前面（root depth +0.5）、粒子 `depth:'under'`＝整個在後面（−0.5），零件 `depth` 無效（右欄反灰）。光源不是畫面物件、沒有前後，只照亮 Light2D 的 png（粒子不吃燈）。
  - `light`：寫在 prefab 裡（`r`/`color`/`i?`/`dir`/`arc`/`soft`/`flicker?`）。`flicker:{i, r, xy, hz}`＝擾動（亮度／半徑／位置不規則抖，2026-11-25，見 [scene-tool.md](scene-tool.md)「光源擾動」）。
- **hover／瞄準外框**（2026-12-01，`ItemView._drawOutline()`）：白框（hover）跟紅框（技能瞄準）同一套規則——prefab **沒有 png 零件**（停用、缺圖的不算）＝畫 zone 方框（`_outline_rect`）；有 png 但**都沒標** `outline`＝所有 png 一起描（2026-12-14 起也走 `_outline_ring()`；以前是 `_shape` 整個掛 rexOutline，postPipeline 會吃掉遮擋挖洞的 BitmapMask＝hover 前景時洞不見，見 [occlusion.md](occlusion.md)；單張圖道具同理疊一張複本，文字圖照舊 rexOutline）；**有任何 png 標 `outline:true`**＝只描標了的那幾片（例如房子只描門）：hover 時在 view 裡 `_shape` 上面疊一層標了的 png 複本（`_outline_ring()`），套 `src/core/outlineonly.js` 的 `OutlineOnly` post pipeline（只畫圖外面那圈、圖本身透明），所以**框線永遠在最上層、不被 depth 高的 png 蓋掉**，原圖前後不變；標了的幾片在同一層一起描＝相鄰的合成一整圈。複本每幀（scene `postupdate`）照 holder 同步位置／大小／角度／透明度／顯示（fx tween、切 look 跟著），hover 結束整層拿掉。觸發範圍還是 prefab 的單一 `zone`（想滑到門才亮就把 zone 框在門上），而且物件要可互動（有需要互動的能力，見「能力 caps」；沒有＝zone 不作用、hover 不到）。場景分頁 png 零件表單「外框 ☐」；零件移到場景時丟掉。注意 shader 分不出外面跟內部的洞：切過的 png（例如「編輯圖片」切出的圈外）中間有透明洞時洞的內緣也會描，把補洞的那片也標 `outline` 合成剪影就好。
  - **`hover:"fill"`**（2026-12-01，prefab 最上層欄位，沒寫＝只有外框）：外框＋剪影半透明填色，一律走 `_outline_ring()`（有標 outline＝那幾片、都沒標＝所有 png；沒 png 照舊 zone 方框，方框本來就有 0.5 白底）；`OutlineOnly` 的 `fill` uniform＝`GM.HOVER_FILL`（`setting.js`，0.3），先把複本合成再塗外框色（白／瞄準紅）× fill，重疊的片不會疊深；填色跟框線一樣在最上層，蓋到前面沒標的 png 也會染到。場景分頁屬性區「hover」下拉（外框｜外框＋填色，進草稿）；要看實際效果勾工具列「☐ 測試互動」（2026-12-02 取代「👁 預覽」按住，見 [scene-tool.md](scene-tool.md)「測試互動」）。
  - **`hoverPoly`**（2026-12-02，prefab 最上層，`[[x,y],…]` 相對錨點、整數、一個多邊形、≥3 點）：有就**優先**——不描 png（零件的 `outline:true` 留著不看，拿掉多邊形就恢復）、不畫 zone 方框，改在 scene 最上層畫一個 Graphics（`ItemView._outline_poly()`，depth 無限大、位置＝錨點、hover 開的時候對位一次），2px 框線（hover 白、瞄準紅），`hover:"fill"` 時同色 × `GM.HOVER_FILL` 填色；觸發範圍還是 zone。同 port 沒 png 時的方框做法，用在 png 剪影描起來不好看（洞的內緣、只想框一部分）的時候。場景分頁屬性區「外框」列「編輯外框…」開對話框（`tools/scene/hoverpoly.js`）：底圖＝勾選的 png 零件照 depth 合成（預設勾預設狀態看得到的＝`defaultImgs()`，只影響對話框）、錨點橘色準星、zone 淡藍虛線，多邊形操作跟「編輯圖片」的切割同一支（`tools/scene/poly.js`），頂點吸整數、Shift 吸世界格線交點（選中實例的錨點＋草稿 ad，沒選中＝錨點在格子交點，格線開關／間距跟編輯圖片共用 `tools.scene.cutGrid`），「清掉」＋確定＝拿掉欄位；結果進草稿，右欄顯示「多邊形 n 點」＋ ✕；✥ 編輯錨點時跟零件／pts 一起反向挪。sandbox 平常不畫，「👁 預覽」看。
- png 零件可以在場景分頁編輯圖片（展開的零件表單「編輯圖片…」，見 [scene-tool.md](scene-tool.md)「編輯圖片」）：改圖框（錨點自動補位移、內容不動）、可選切成兩個獨立的 png 零件（圈內／圈外，圈內插在前或後、其他欄位照抄），遊戲照一般零件畫；對話框的「✥ 錨點」照著圖片像素搬 prefab 錨點（同下面「編輯錨點」的語意）、「✋ 移 png」移這片零件的 x/y（Shift 圖框的邊吸格線），都進同一步草稿。
- 實例不能覆寫零件；要不一樣就另做一個 prefab。

## 遊戲

- `ItemView`（`src/components/view.js`）看到 `bb.prefab` 就整個接手（不另開 com，所有掛 ItemView 的物件自動支援）：`_setData()` 套縮圖大小、錨點、沒被 Tiled 覆寫的占地方塊；`_addShape()` 不建單張圖，`_shape`＝放在錨點的 container，png 零件各包一個 holder（fx tween 動 holder）照 `depth` 排；粒子 `playParticle({target:root, parent:_shape, followDepth:true})`：local 的 emitter 進 `_shape`，`_sortParts()` 照零件順序 `bringToTop` 排回去（一開始就有的跟切 look 才出現的同一個位置；以前加進 root 時 view 還沒加進 root，所以被 png 蓋住、切 look 出現的又跑到上面），world 的 depth 每幀跟著 root；光源 `scene.lights.addLight`＋`setSpot`＋`setFlicker`（`i` 沒寫＝`GM.LIGHT`）。outline／遮擋半透明照舊作用在 `_shape`。`root.setTexture`／`setShape` 對 prefab 無效。
- `root.setLook(x)`／`root.getLook()` 切狀態（遊戲中切換播 fx 的 spawn／end，讀檔直接建不播）；ItemView 的 `save()`／`load()` 存讀 `look`（`Fixture` 也補了 `this.load()`）。
- 純裝飾的 prefab 用 `type:"deco"`（沒有能力：不可互動；2026-11-29 從 `type:"item"` 改成 `fixture`，2026-12-09 再改成 `deco`）。
- `acts`：ItemView `_bindActs()` 用 `_setAct` 註冊、`root.on(<act>)` → `setLook`；acts 不會讓 prefab 自動 `interactive`（2026-12-02 拿掉），物件不可互動時右鍵選單出不來。`defAct` 存 `root._defAct`，見「能力 caps」的「左鍵預設動作」（acts 不在 `ORDER`，沒寫 `defAct` 就不搶左鍵）。
- 操作表：`acts`＋`api` 合成一張，`root.ops()`＝目前能做的操作 id（兩組都列、目標狀態＝目前狀態的不列）、`root.op(id)`＝執行（切狀態，查不到回 false＋dlog）；玩家選單只拿 `acts`。NPC 用 `op()`（`com_schedule.js` 的 `_target`／`_op`）。
- 有 prefab 的 lamp：光源跟開關都由 prefab 管，`com_lamp` 看到 `bb.prefab` 整個不動作（`lit` 也忽略，初始狀態看 prefab 的 `look`／Tiled 的 `look`），prefab 要自己寫 `acts:{turn_on, turn_off}`。
- `UiOption.checkItem()`：沒見過的 act key 第一次要顯示時才建按鈕（建一次重用），文字 `key.lab()`（local.json 沒有＝紅字 key）；游標沒對應圖示＝預設游標。
- 存檔：`bb.look` 跟著 prefab／runtime 存檔（`Record.game.scenes[地圖].prefab[uid].look`／runtime 那筆的 `look`）；`saveLook` 是 `false`（物件 class 先、沒寫才看 prefab）就不存也不讀（進圖一律預設），如 forge 的 prefab。
- `kind`：`_bindActs()` 掛 `root.kind`。
- 來源：
  - Tiled：物件屬性 `prefab`（自動產生的 template 帶，type＝prefab 的 usage），可覆寫 `look`；改 `type` 沒用（遊戲照 prefab 的 usage，地圖檢查警告）。
  - 放置道具：`item.json` 的 `bb.prefab`（`init_runtime` 本來就 `Object.assign(bb, dat.bb)`），runtime 存檔帶 `look`，放置 ghost 用縮圖。
- 不做（以後再談）：story 指令／條件控制狀態、使用中自動切換、runtime 用程式任意 spawn、`look` 陣列、`drop.prefab`。

### 拿在手上：`equip.parts`（2026-11-24）

道具手上**不掛 prefab**（`equip.prefab`／`equip.particle` 都拿掉了），改成直接寫多個粒子跟光源：

- 手持道具（武器、`CAT_EQUIP` 如火把）的 `item.json` `equip.parts: [...]`，**疊在** `equip.sprite` 上（本體照舊是紙娃娃拆的 png）。每一筆：
  - 粒子 `{particle: "<particle.json id>", x?, y?, under?, off?}`
  - 光源 `{light: {r, color, i, dir?, arc?, soft?}, x?, y?, off?}`
  - 位置相對握點（道具直立時、遊戲單位、**不乘 `equip.scale`**）；不能放 png，沒有 look／depth／整組偏移。
  - `under: true`（只有粒子）：local 的粒子排在**道具圖後面**；不 local 的 emitter 排在**手腕節點正下方**（被道具跟手擋住）。沒寫＝道具前面／節點正上方。
  - `off: true`＝不建（資料留著，場景分頁沒勾）。
  - 火把＝火焰粒子＋光源（`y:-25`）；`sword-1`＝一個粒子。原本火把用的 `torch-fire` prefab 已刪。
- `equip.js` 的 `equipParts(equip)`＝濾掉 `off` 跟不是粒子／光源的。
- `RoleView._addEquipParts()`：holder＝握點（equip 的 x/y/a，掛在同一個手腕節點），**跟著道具轉、翻面、播動畫**。
  - 粒子：local 的進 holder（`under` 的進另一個排在道具圖後面的 holder）；其他的 emitter 進角色的 `rig`、緊接在那隻手的節點上面（depth＝節點＋0.01，`moveAbove`；`under`＝節點－0.01、`moveBelow`），播動畫節點搬前後時跟著；發射點每幀（`scene` 的 `update`，`_trackEquipParts()`）把零件點從 holder 換到 rig 座標，粒子設定不跟著道具轉（火焰往上冒，翻面由 shape 鏡像）。代價：已噴出的粒子在角色容器裡，走路時跟著角色、沒有拖尾。
  - 光源每幀挪到零件的世界位置。
  - 卸下／換裝（`_removeEquips()`）、`_remove()` 清掉粒子、光源、update 監聽；跟武器撞手不畫的道具不建。部位範圍 `_measure()` 不算手持道具跟它的零件。
- 舊的 `com_light`（道具 `light` 欄位、角色中心一盞燈）已刪；道具發光一律走 `equip.parts` 的光源。
- 工具：
  - 場景分頁木偶有第六格「道具」（sandbox 跑真的 `RoleView`，看得到火焰／光跟著手）。
  - **道具實例**：放置面板「道具」分頁點／拖＝`scenes.json` 的 `items:[{key:'i<n>', item, x, y}]`，錨點＝握點；右欄＝零件清單（＋粒子／＋光源、勾選＝off、粒子表單多「後面」＝under），草稿儲存寫 item.json（＋particle.json）；發射點／光源右鍵「加到道具 ▸」、零件「移到場景」，見 [scene-tool.md](scene-tool.md)「道具實例」。
  - 道具分頁 equip 裡「手上零件」只唯讀列出（🔥 粒子／💡 光源、x,y、後面／停用；粒子不存在、不是粒子也不是光源標 ⚠），「↗ 場景」去編；還寫著舊的 `equip.prefab`／`equip.particle` 標 ⚠。
  - 粒子分頁刪粒子時有道具的 `equip.parts` 在用就擋（改名只列）。
  - 試穿只畫記號（粒子橘菱形、光源黃圓，跟著道具轉，`off` 不畫），跑不了粒子。

## Tiled

存 prefab 時自動產生：
1. 縮圖 `textures/prefabs/prefab-<id>.png`（預設狀態的 png 零件合成，不畫粒子／光源）
2. 圖片集合型 tileset `tilesets/prefabs.tsj`
3. template `templates/prefabs/<id>.tj`（`gid`＝縮圖、屬性 `prefab`、寬高＝縮圖、`type`＝prefab 的 usage，每次產生都照 prefab 改）

遊戲裡 ItemView 有 `prefab` 就不畫 gid 那張縮圖，錨點用 `thumb` 從 tile 物件左下角換算。

在 Tiled 放：template 面板把 `templates/prefabs/<id>.tj` 拖進物件層存檔就好。Tiled 只把 tileset 記在 template 裡、**不會**加進地圖的 tilesets，讀取端自己補：遊戲 `TileMap._preload_TemplateTileset()`、工具／腳本 `navgrid.js` 的 `loadMap()`（地圖沒列的 template tileset 在記憶體接到最後，firstgid＝現有最大＋佔用數，集合型＝最大 tile id＋1；不寫回地圖），gid 換算＝地圖那份的 firstgid＋template gid−template 自己的 firstgid。

路網／mapcheck（`navgrid.js` 的 `placeObject()`）照 ItemView 同規則算 prefab：`loadMap()` 讀 `json/prefab.json` 掛到物件的 `pf`，錨點＝縮圖中心往回挪 thumb 中心、grid 相對錨點、沒 grid＝不佔格，Tiled 寫了 `gl…` 才照縮圖量；站位點＝Tiled 的 `json_pts`，沒寫用 prefab 的 `pts`，都沒有＝grid 中心。改了 prefab 的 grid／thumb／pts 要重跑路網。驗證：`scripts/test/prefab.mjs` 最後一段（`m/m_04x05` 的 forge）。

外觀＋行為：prefab 的 `usage`（＝template 的 `type`）決定能力，prefab 的 `acts` 只切外觀、跟能力元件的動作並列在右鍵選單，左鍵照 `ORDER`；`look` 跟能力元件（如 `COM_Manu`）的存檔並存不互蓋。`forge.tj` 原本是 `stove`（烹飪），2026-11-28 改成 `type:"forge"`（`Forge` class），同日再拿掉 class 改回 `type:"item"`（現在叫 `type:"deco"`）：類別／不存檔都寫在 prefab.json（`kind:"forge"`、`saveLook:false`），開關在 `api` 的 `use`／`unuse`，給馬斯克的作息 `do:"forge"` 用（見 [schedule-architecture.md](schedule-architecture.md)「工作台」）。

## item.json／能力（usage.json＋caps）／prefab 分工（2026-11-28 定案，2026-12-06 class 併進 Fixture）

三個分開，各回答一個問題：

| | 回答 | 誰決定 |
|---|---|---|
| **item.json**（道具資料） | 能不能**帶在身上**：icon、cat、equip、價格、`lab/des` | 物品欄、掉落、交易 |
| **能力**（`src/data/caps.js`＋`usage.json`） | **會做什麼**：掛哪些元件、被系統怎麼認 | usage＝有 prefab 看 prefab 的 `usage`（沒寫＝deco），沒有看 Tiled 物件的 `type` |
| **prefab.json** | **長什麼樣、有哪些狀態、是什麼**：零件、`look`、`acts/api`、grid/zone、`lab/des`、`kind`、`saveLook`、`usage`＋prefab 參數 | 物件屬性 `prefab`（或 item.json 的 `bb.prefab`），交給 `ItemView` |

- 外觀都走同一個 `ItemView`：沒 `prefab`＝單張圖，有＝照零件。所以「用不用 prefab」跟「有哪些能力」互不相干。
- item.json → prefab 只有 `bb.prefab` 單向引用（放置道具放下去長這樣），不反過來。
- **名字／說明**：地圖物件的跟著 prefab（`lab/des`），沒用 prefab 的物件（單張圖的 bed、door…）不能觀察，要觀察就先轉成 prefab。
- **什麼時候加能力**：要寫程式（元件，如 `COM_Bed`）＝在 `caps.js` 的 `CAPS` 加一筆＋`fixture.js` 的 `COMS` 對到元件；只是要被系統辨識（類別 `kind`、不存狀態 `saveLook`）寫在 prefab.json 就好。例：forge 沒有邏輯，2026-11-28 拿掉 `Forge` class，旗標全搬進 prefab。
- 場景分頁右欄「屬性」區有 類別（可打字的下拉，列 prefab.json 已有的 kind）／用途（usage）下拉＋那個 usage 的 prefab 參數／☐ 存狀態，進草稿、儲存才寫。

## 能力 caps（2026-12-06；2026-12-07 改成 class 決定；2026-12-09 class 改名 usage）

`src/items/` 原本的 `Bed`／`Case`／`Door`／`Lamp`／`Well`／`Node`／`Stove`／`Pot`／`Port` 樣板都一樣（interactive＋`ItemView`＋幾個元件），差別只有掛哪些元件，整個併進 `Fixture`（`src/items/fixture.js`）；2026-12-07 `Plant` 也併進來（usage `chop`／`harvest`，見「植物」）。`Pickup`／`Remains`／`HazardZone`／`Point`／`Npc` 行為特別，不併。

- **能力清單**：`src/data/caps.js` 的 `CAPS`（`chop` 砍伐、`harvest` 採集、`read` 閱讀、`bed` 床、`storage` 收納、`lock` 鎖、`door` 門、`lamp` 燈、`well` 水井、`scoop` 舀水（池塘、水池裝水）、`pool` 養魚池（見 [fishing.md](fishing.md) §6）、`boat` 船（見 [boat.md](boat.md)）、`manu` 製作、`pickable` 可拿取、`port` 傳送、`node` 出口節點），每個標 `act`（需要互動）／`pre`（要在 `ItemView` 之前掛，`read`、`boat`）／`lab`（工具顯示）／`props`（Tiled 參數）／`pf`（prefab 參數）／`needLooks`（prefab 要有零件寫這些 look，場景分頁 ⚠）。門＝prefab 的 look `open`／`close`（`COM_Door` 呼叫 `setLook`，`door_open`／`door_close` 換整張圖 2026-12-13 拿掉）；床的睡姿＝prefab 參數 `sleepX`／`sleepY`；被子（2026-12-14）＝png 零件標 `blanket:true`（一個 prefab 只能一片，多片遊戲只認第一片＋`dlog`），先後照一般零件（depth，再來陣列順序）：睡下時 `COM_Bed` 呼叫 `root.putUnder(user, 被子 holder)`＝人插進 `_shape` 被子正下方（排在被子後面的零件蓋得到人），沒被子＝`_shape` 最上面，起來 `root.unputUnder(user)`；ItemView 記著這些夾層，local 粒子開起來 `_sortParts()` 重排後補回去；床跟被子跟人同一個 `_shape`，變淡／look 一致，睡的人自己的 zone 照樣 hover 得到；場景分頁 png 零件表單「被子」勾（usage 有 bed 才出、勾新的取消舊的同一步、零件列 🛏、被子底下沒有作用中的 png＝⚠、換成沒 bed 的 usage 清掉）。不 import 元件，工具也讀；`fixture.js` 的 `COMS` 對到 `COM_*`。**能力是內部的一層，作者只挑 usage**（prefab 的 `caps` 欄位 2026-12-07 拿掉，當時沒有 prefab 在用）。
- **usage**：**`public/assets/json/usage.json`（手寫來源檔）** `{<usage>: {caps, defAct?, station?}}`，`DB.usage(usage)`／`DB.usages()`。prefab 的 `usage` 是它的 key；要新的組合（如會發光的蘑菇＝`harvest`＋`lamp`）就加一筆，mod 也可以加。
- **type 跟 usage**（2026-12-09）：`type`＝要建成什麼物件（`Map.classOf(type)` 的輸入：usage.json 的 key＋pickup／npc／point／remains／dummy），寫在 Tiled 物件的 `type`（Tiled 介面上叫 **Class**）、item.json 的 `device.type`、存檔 runtime 的 `type`；`usage`＝Fixture 掛哪些能力，只有 prefab 寫；沒 prefab 的 Fixture usage＝type。舊名（prefab `class`、`device.class`、存檔 `class`、`fixture`）不做相容，舊存檔的放置物會壞、開新遊戲。
- **算法**：`usageOf(type, pf)`＝有 prefab 看 `pf.usage`（沒寫＝`deco`），沒有看 type；`capsOf(usage, usages)`＝那筆的 caps 照 `CAPS` 順序、去重、不認識的丟掉；`pfParams(usage, usages)`＝能力的 `pf` 合併。遊戲 `Fixture` 跟工具（`navgrid.js` 的 `attachCaps()` 掛 `o.usage`／`o.caps`）呼叫同一支。寫了 `text` 不會自動加 `read`（2026-12-07 拿掉）。
- **`interactive`**：有任何 `act` 能力就設 `bb.interactive`（不會因為 `lab`／`acts` 打開）。
- **左鍵預設動作 `defAct`**（2026-12-18）：`GameObject.act`（游標圖示跟左鍵共用）的先後＝prefab 的 `defAct` ＞ usage.json 的 `defAct` ＞ `setting.js` 的 `ORDER`（由前往後第一個可用的）。值＝動作 id，或 `"none"`（`caps.js` 的 `ACT_NONE`）＝左鍵只走過去；寫的動作當下不能用＝退回 `ORDER`（門寫 `open_door`，開著時左鍵＝關門）。元件不寫死 `_defAct`；usage 的由 `Fixture._build()` 設，NPC／地上道具等不是 Fixture 的只看 `ORDER`。目前寫 `none` 的：`well`、`plot`、`planter`、`tilled`。沒 prefab 的物件（鍋子）改 usage.json。
  - 每個能力的動作列在 `CAPS[].acts`（改元件的 `_setAct` 要一起改，`fixture.mjs` 比對）；`pfActs`＝有 prefab 時元件不登記（燈）；`defActsOf(pf, usages)`＝prefab 能寫的。場景分頁屬性區「左鍵動作」下拉列 沒設定（標出 usage 的預設）／none／能力動作／`acts`，換 usage、拿掉 act 時清掉不屬於的，不認識的標 ⚠；usage.json 打錯由 `fixture.mjs` 檢查。
- **`stepOn`**：能力 port／node 的元件設 `root.stepOn = true`（沒 pts 時踩上去），其他站旁邊（見上面 `pts`）。
- **建立**：`Fixture.of(type)` 每個 type 一個子類別（`objType` getter＝type，Phaser `createFromObjects` 跟存檔重建只給 class；不能叫 `type`，Phaser 自己有）；`_build()` 算出實際的 usage 放 `usage`（有 prefab 照 prefab）；`map.js` 的 `Map.classOf(type)`＝不是 Fixture 的那幾個（`OTHER_CLASS`）或 `Fixture.of(type)`，`createFromObjects` 的 type 清單＝`caps.js` 的 `objTypes(usages)`（usage.json 的 key＋pickup/npc/point）。
  - `init_prefab({noCaps})`：Tiled 物件；`noCaps`＝只建外觀（場景分頁 sandbox 的 prefab 實例）。
  - `init_runtime(obj)`：放置道具／存檔重建，外觀照 item.json 那筆的 `bb`，存檔寫 `{...pos, type:objType, id}`；`Fixture.ghost()` 畫放置 ghost。
  - `init_exit({icon, map, entry, dest})`：地圖邊界出口（`GameScene._createEdgeExits()`，`Fixture.of('port')`），不登記 `scene.gos`、不存讀檔。
- **門**：AI／走路撞到障礙物看 `obs.hasCap('door')`（以前是 `tag===GM.TP.DOOR`，`GM.TP` 已拿掉）；路網 `objectWeight()` 看 `caps` 有 `door`。
- **工具**：`navgrid.js` 的 `loadMap()` 讀 `usage.json`、每個物件 `attachCaps()`（`pf`＋`usage`＋`caps`）並回傳 `usages`；`mapcheck.js` 的 `isPortObj`＝有 `port` 能力＋`map`、`typeIssue(o, usages)`（type 不認識；有 prefab 而 type 跟 prefab 的 usage 不一樣＝警告）、`readIssue(o, prefabs, usages)`；地圖分頁讀 `usage.json`。
- 測試 `scripts/test/fixture.mjs`。

### 植物（usage `chop`／`harvest`，2026-12-07）

原本的 `Plant` class（Tiled `type:"plant"`＋item.json 的 `bb`）拿掉，tree／appletree／grapetree／mushtree 改成 prefab（item.json 那四筆、`templates/plants/` 刪掉）。兩個 usage 共用 `src/components/com_harvest.js`（`COM_Harvest`／`COM_Chop`，存檔 tag 都是 `harvest`），參數全寫在 prefab：

| usage | 參數（預設） | 行為 |
|---|---|---|
| `chop`（砍） | `tool`（item.json 的 `cat_sub`，沒寫＝不用工具）、`hits`（1）、`drop:{id,count}`、`respawn`（60 分） | 沒工具＝訊息；有在背包沒裝備＝暫時拿著砍；砍 `hits` 下倒，`drop` 掉在旁邊地上；倒下 grid 還在（還是站旁邊） |
| `harvest`（摘） | `yield:{id,count}`（必填）、`times`（1）、`respawn`（60 分） | 每摘一次播空手拔的動作（`anim.json` 的 `reap`，跟種田收成同一個，`root.anim_use()`），拔起來那一刻 `yield` 進背包（滿了掉地上），摘 `times` 次採完；手往側面伸＝只站左右（`CAPS.harvest.side:'lr'`，左右都擋住＝採不到，`node scripts/maps.js` 會警告） |
| `mine`（挖礦，2026-12-15） | 同 `chop` | 同 `chop`（`COM_Mine extends COM_Chop`，換動作 `mine`／訊息「敲了」；碎掉整個移除、不佔格，`removed`＋`respawnAt` 進地圖時重生），見 [mining.md](mining.md) |

- **外觀**：look 固定 `full`（長滿）／`empty`（採完），元件 `root.setLook()` 切；零件沒寫 look＝兩種都在。沒有 `empty` 的零件（蘑菇）採完就整個看不到。採完拿掉動作、zone 不能點（`setZone(false)`）。
- **存檔**：採集進度元件自己存（`{harvest:{cur}}`／`{harvest:{harvested, respawnAt}}`），`root.saveLook=false` 不存 look；只在進地圖讀檔時判斷重生時間到了沒（在地圖上不會當場長回來，同舊 Plant）。
- **四筆**：`tree`（chop：`tool:axe`、`hits:3`、`drop:wood`、`weight:-1`、`isBlock`，樹＝`full`、樹樁＝`empty`，錨點／grid／zone 照原本的 Tiled 位置換算）、`appletree`／`grapetree`（harvest `times:3`，有果子＝`full`、光禿＝`empty`）、`mushtree`（`times:1`，只有 `full`）。預設 `look:"full"`，縮圖畫長滿的樣子。
- 測試 `scripts/test/plant.mjs`。

### Tiled 下拉（自訂型別，2026-12-06）

`game_02.tiled-project` 的 `propertyTypes` 由 **`node scripts/tiledtypes.js`** 產生（只換這一段、內容一樣不寫；`predev*`、run_all 會跑，`npm run dev` 時 vite 監看 prefab／role／item／particle／usage.json 跟 `maps/` 增刪自動重產；改了 `caps.js` 的成員要重跑腳本或重開 dev server）。**Tiled 開著不會重讀專案檔**，要重開專案（或 Tiled）才看得到新選項。

- **class**：每個 type 一個（`objTypes()`＝usage.json 的 key＋pickup/npc/point，`useAs: object`）＝物件 Class 欄下拉，選了成員自動列在屬性面板（灰字＝沒填、不寫進地圖檔）。成員＝`caps.js` 的 `classMembers()`：預設組合的能力各自的 `props`（照 `CAPS` 順序）＋**那個 type 在地圖／template 裡用過的** `FIXTURE_PROPS`（prefab、look、particle、px/py、respawn；text／title 是 `read` 能力的 props＝usage `sign`（caps read）才列；能力的 `pf`（prefab 參數）不列；量邊 al…zh、json_pts、weight、isBlock 不列＝錨點／grid／zone／pts／weight／isBlock 在 prefab 設，單張圖舊物件要用就手動加；`tiledtypes.js` 的 `usedProps()` 掃，text／title、particle／px／py 用到一個整組列；沒列的在 Tiled 手動加，遊戲照讀，用過一次下次重產就會列），不是 Fixture 的照 `OTHER_PROPS`（全列）。dev 監看地圖／template 改了就重產。型別 `string`/`int`/`float`/`bool` 或 enum 名，預設值照遊戲（`[型別, 值]`，如 weight 1000）。template 的 type＝prefab 的 usage，所以拖進來的 prefab 物件列的是它那個 usage 的成員。
- **enum（下拉）**：`caps.js` 的 `ENUM`＝`PrefabId`（prefab.json）、`RoleId`（role.json 不含玩家）、`ItemId`（item.json，pickup／pickable 的 `id`）、`MapName`（`maps/` 底下，`port`／`node` 的 `map`）、`ParticleId`（particle.json）；第一個選項＝空字串（沒填顯示空白，不是第一個 id）。`entry`（看 `map` 選哪張）、`look`（看 prefab）不做。
- **舊檔**：地圖／template 裡名字對得上 enum 成員的字串屬性要有 `"propertytype":"<enum>"` 才會顯示下拉（沒有＝Tiled 當成覆寫的純字串）。`node scripts/tiledtypes.js --migrate` 補上（值不變，`tools/common/tiledjson.js` 照 Tiled 排版寫回，排版對不上的檔跳過；2026-12-06 已跑過，`tree-1.tj` 換行混用手補）。`tiledjson.js` 的 `stringify()` 最外層物件值（template 的 `object`／`tileset`）照 Tiled 換行縮排 4。
- **工具寫 Tiled 檔**：場景分頁產 template（`tiled.js`）的 `prefab` 帶 `PrefabId`、地圖分頁新角色（點物件）的 `id` 帶 `RoleId`、`edit.js` 的 `setProp()` 改值保留原本的 `propertytype`。
- 遊戲（Phaser）不看 `propertytype`，只讀值。
- 測試 `scripts/test/tiledtypes.mjs`（純 node：專案檔是最新的、enum／class／成員、舊檔都補了、工具寫入帶型別）。

## 場景分頁

- prefab 本身（2026-11-25 起沒有左欄 prefab 庫）：中欄空地右鍵的放置面板「prefab」分頁（見 [scene-tool.md](scene-tool.md)「左欄與放置面板」）列出 prefab.json 全部（縮圖＋草稿 ●＋場景用了幾個），點一下＝放實例在右鍵位置、拖到畫面＝放在那裡；右鍵 改名…／複製…／重產縮圖／刪除；標題 ＋＝新增空白 prefab（取 id → 立刻寫空的一筆 → 右鍵位置放實例並選中）、⟳＝全部重產縮圖。
  - 左欄物件清單（一層）列場景裡的實例（縮圖＋prefab id＋狀態），點列＝選取＋鏡頭對準閃一下（sandbox `focus {key, at}`）。
- 實例（scenes.json）：`{key, prefab, x, y, look?}`；是真正的遊戲物件（同遊戲程式）。
- 組成：多選擺設／粒子／光源 → 右鍵「組成 prefab…」：錨點預設第一個擺設的錨點；`file:` 圖照 pct 烤成 `textures/prefabs/<id>/<檔名>.png`（撞名加 `-2`）、改寫 texture key、自動更新圖片清單；有自己那份 `def`（✎）的發射點在對話框每個一列（2026-11-22）：「另存新 id」（預設 `<prefab>-<原 id>`、跟著 prefab id 欄改預設，手改過就不動；撞名／彼此重複擋）或「覆寫 <原 id>」（標共用幾處），內容寫進 particle.json、零件寫 `{particle: id}`，跟 scenes.json＋prefab.json 同一筆 undo（測試用 `composePrefab(start, {keys, id, particles: {發射點 key: {mode: 'new'|'over', id?}}})`，沒給＝另存預設 id）；沒自己那份的直接 `{particle: id}`。原本那幾個東西換成一個實例。
- **加到 prefab**（2026-11-24）：擺設／粒子／光源右鍵（左欄或畫面）「加到 prefab ▸」→ 子選單列目前場景的實例（沒有實例＝反灰），**不開對話框**：加點的那個，點的是擺設就連跟著它的粒子／光源一起；位置換成相對那個實例的錨點（畫面不動）、新零件沒有 `look`、`depth` 原樣；`file:` 圖照 pct 烤、✎ 的發射點自動另存 `<prefab>-<原 id>`（撞名加 `-2`…）進 particle.json；**立刻寫** prefab.json＋scenes.json，收尾（`finishEdit()`）併成一筆 undo；有草稿先問 儲存／放棄／取消；完成後選中實例、新零件設成選取、零件區打開（`addToPrefab(key, 實例 key)`；`toParts()`／`dropFromScene()` 跟組成共用）。
- **移到場景**（2026-11-24，**沒有複製**）：零件搬成場景的擺設／發射點／光源（絕對位置＝實例錨點＋零件 x/y、不跟著東西；粒子零件變 `{id}`），prefab 拿掉它們；場景沒有的 `look`／`off`／`fx` 丟掉、狀態列列出；`depth` 原樣；舊的 `{def}` 零件不能移；**立刻寫**一筆 undo、有草稿先問（放棄後零件跟按的時候不一樣就不移）；最後一個零件也能移（prefab 變空）；完成後選中新的第一個。入口：展開的零件表單最上面「移到場景」、畫面上對選取的零件右鍵（多選＝全部，sandbox 的 `ctx` 訊息多帶 `part`）（`partsToScene(實例 key, [i…])`；左欄 prefab 庫展開零件 2026-11-25 拿掉）。
- **沒有編輯模式**（2026-11-18 拿掉）：選中實例時右欄三區，見下面「右欄編輯＋草稿」。
- scenes.json 的改動（含實例自己的欄位）立刻寫檔＋廣播；prefab.json＋scenes.json＋產生的檔案共用一個 undo 堆疊，一次動作＝一筆。

### 右欄編輯＋草稿

- 選中實例＝右欄三區，**每區可摺疊**（2026-11-18，標題 ▸/▾，跟左欄共用 `secHead()`／`foldSec()`，摺起來的記在 localStorage `tools.scene.fold` 的 `right.inst`／`right.props`／`right.parts`，全域一份、預設全展開；屬性裡的小段不再分層摺；不放操作說明字，操作看本文件）：
  1. **實例 `f<n>`**（scenes.json，立刻寫、不算草稿）：換 prefab（草稿中先問）、**位置**（錨點在場景的座標）、狀態（這個實例的初始狀態，兼當下面零件清單的篩選）。
  - 有草稿時「實例 `f<n>`」標題列右邊「● 未存［儲存］［放棄］」（`secHead()` 的 btn，摺著也在，按了不摺／不開）；沒草稿時什麼都沒有（2026-11-19 從實例跟屬性中間的草稿列搬上來、拿掉「Ctrl+Z 退草稿裡的步驟」提示字）。
  - 標題列最右邊「JSON」鈕（2026-11-30）：屬性＋零件清單換成整筆 prefab JSON 框（`pfJsonPanel()`，照草稿、不含自動算的 `thumb`），失焦沒錯＝整筆換掉進草稿（`editPf`，保留 thumb、清零件展開／選取），有錯留原文標 ⚠ 不套用（`S.pfJsonBad`，換 prefab 丟掉）；再按「表單」切回，模式 `S.pfJson` 換實例保持、不記 localStorage。
  2. **屬性**（草稿；摺起來時 acts 有 local.json 沒有的 id 標 ⚠）：名字 `lab`／說明 `des`、預設狀態、左鍵動作、右鍵動作 acts（標題列右邊「＋ 動作」，列表在下面；local.json 沒有標 ⚠＋↗ 文字分頁）、api（標題列右邊「＋ api」，同 acts 的列、不檢查 local.json）、占地方塊勾選＋x/y/w/h、縮圖外框（唯讀）、**錨點「✥ 編輯錨點」**（2026-12-01，見下面「編輯錨點」）。
  3. **零件（n）**（草稿；零件摺著時 `openPart()` 開一個零件（sandbox 點到）會自動打開並記住，收起零件不摺回）：一列一個（縮圖／🔥／💡（光源，滑鼠移上去看光色）＋名稱＋狀態），不屬於實例目前狀態的標灰；點一列在下面展開表單（一次一個，`S.part`＝index），↑↓ 排序、✕ 刪除，「零件」標題列右邊「＋png／＋粒子／＋光源」（摺著也在，按了自動打開；新零件放錨點、沒有 look）。png 表單同擺設（換圖可選 textures 或 `file:`、%／scale／寬高、翻轉、角度、錨點、深度＝prefab 內部前後、狀態、特效 fx.json）；粒子（2026-11-22 改）＝「粒子」下拉（最上面 `[新增]`，下面是 particle.json 的 id＋草稿裡新建、還有零件在用的 id；換 id 不問）＋↗ 粒子分頁（particle.json 有的才出）＋位置＋狀態＋「粒子內容：<id>」（這行是摺疊標題 `right.partParticle`，記在 `tools.scene.fold`、預設展開、所有粒子零件共用；標題後面：還沒進 particle.json 的標「新的」、草稿改過的 ●、別處也在用的「共用 n 處」（`particleUsers()`：prefab（照草稿）／能力／道具／特效，滑鼠移上去列出來，不掃地圖）；右邊「另存新 id…」＋JSON 鈕，摺著也在）＋嵌粒子分頁同一份表單（`pform.js`，狀態 `PQ`／`ppCommit()`，**改的是那個 id 的草稿副本 `S.draft.ps[id]`**，儲存時寫進 particle.json、共用的地方一起變）。`[新增]`（下拉或「＋粒子」，`NEW_PARTICLE`）先問新 id（預設 `<prefab>-<n>` 最小空號，英數字＿－、跟 particle.json／草稿撞名擋），範本 `SC.template()` 放進草稿副本；「另存新 id…」問 id（預設 `<prefab>-<原 id>`），把目前內容（含草稿改的）複製成新 id、這個零件改用它（測試用 `addPart(id, 'particle', '[新增]', 新 id)`、`changePartParticle(id, i, v, 新 id)`、`forkPartParticle(id, i, 新 id)`）；光源＝位置、半徑、光錐、方向、柔和、顏色、強度、狀態（`setPart()` 把 r/color/i/dir/arc/soft 寫進 `light`）。位置都相對錨點。
- **草稿**（`S.draft＝{id, key, base, pf, ps, pbase, thumb, ad, undo, redo}`）：第一次改 prefab 內容才開始（`editPf(id, (pf, ps) => …)`），改的是記憶體副本，`pfOf(id)` 有草稿回傳草稿；`ps`＝粒子副本 `{粒子 id: def}`（`pDef(id)` 有副本用副本），`pbase`＝各粒子第一次碰時 particle.json 那筆的 JSON。送 sandbox 的 prefab.json 換成草稿（`prefabsMsg()`，同場景同 prefab 的其他實例也照草稿畫），particle.json 蓋上粒子副本（`particlesMsg()`，load 訊息的 `particles`，sandbox 直接換 `DB._particleDB`、不重開；實例／發射點的簽名含用到的粒子內容，變了就重建）。右欄「● 未存［儲存］［放棄］」。
  - 儲存（按鈕或 Ctrl+S，輸入框有焦點也行）：`saveDraft()` 寫 prefab.json＋粒子副本裡**還有零件在用的**（`livePs()`；`[新增]` 後換掉／刪掉零件的不寫）寫進 particle.json（同一次 commit），接著 `finishEdit()` 收尾（算 `thumb`、Tiled 縮圖／tsj／template、`file:` 圖照 pct 烤成 `textures/prefabs/<id>/<id>-<檔名>.png` 改寫 key），`mergeUndo()` 併成全域一筆。
  - 草稿自己一疊 undo（快照 `{pf, ps, part, ad}`）：草稿中 Ctrl+Z／Y 只退草稿的步驟，退不到草稿之前的全域步驟。
  - 離開草稿：取消選取（`pickRole`）、換場景、會選到別的東西的編輯（`commit()` 的 sel／pick 換了）、換 prefab、刪掉／改名這筆、↗ 跳過來 → `leaveDraft()` 問「儲存／放棄／取消」。
  - 別的分頁改了 prefab.json 或 particle.json：重讀後比對 `base`／`pbase`（只看還有零件在用的粒子），那筆 prefab 或碰過的粒子變了就一起問（列出哪些）「保留我的草稿／放棄草稿用新的」（`draftConflict()`）；保留＝更新 base，儲存時蓋過去。
  - 草稿中拖實例／改實例位置：照樣立刻寫 scenes.json（實例位置不算草稿）；草稿搬過錨點時寫的是「畫面位置 − ad」（見下）。
  - **編輯錨點**（2026-12-01；11-22 拿掉的舊版是右欄填 dx/dy＋錨點模式下拉，這版改成開關＋拖準星）：屬性區「錨點」列的「✥ 編輯錨點」切換鈕（`S.anchorEdit`＝開著的實例 key，`anchorEditing()`；換選取自動失效，再按一次／Esc（在收零件之前）關；道具實例沒有）。開著時 `inspectMsg()` 帶 `anchorEdit:true`，sandbox 對選中實例**一定畫橘色準星**（`ANCHOR_EDIT_COLOR`，不管工具列「☑ 錨點」）、按準星 8 螢幕 px 內＝**搬錨點**（`_anchorEditAt()`，優先於方塊把手等所有實例上的東西；hover 游標 `move`），拖曳中準星跟著、內容不動，整數 px、Shift 吸 16px（世界座標），放開送 `moveAnchor {key, dx, dy}`；方向鍵也搬錨點（1px、Shift 32，連按一步 undo），其他點選／拖零件／拖點選框搬實例照舊。
    - 語意＝**內容不動、只換錨點**：`shiftAnchor(id, dx, dy)` 進草稿，零件 x/y、`grid`／`zone`、`pts` 各減 (dx, dy)（零件 0 拿掉欄位），thumb 照草稿重算（`liveThumb()`）；草稿記累積位移 `ad`（跟著草稿 undo），`sceneMsg()` 把這個 prefab 的實例畫在「存檔位置＋ad」（畫面不動），實例面板的位置欄、`focusOn()` 也照畫面位置，sandbox 回報 `moveInst` 時減掉 ad。屬性區顯示「草稿搬了 (x, y)」。
    - 儲存：`saveDraft()` 同一次 commit 把**所有場景**這個 prefab 的實例 x/y 加 ad；Tiled 地圖不用改（物件位置是縮圖左下角，錨點照 thumb 換算＝內容在世界上不動、grid 也不動，路網不用重跑），所以 `finishEdit(id, ad)` 比縮圖範圍前先把舊 thumb 減 ad，只搬錨點不會誤報「錨點會偏」（沒 png 的 prefab 縮圖固定 32×32，這時 Tiled 物件真的會偏，照樣提示）；地圖物件／template 自己寫了 `json_pts`（相對錨點）的列在狀態列（`TL.ptsUsers()`＝`maproles.js` 的 `refsWith()`），不自動改；玩家放置的 runtime 存檔（位置＝錨點）不處理。放棄＝ad 歸零。
  - sandbox 收到的草稿可能有還沒烤的 `file:` 零件：`Sandbox._pfFiles()` 把 img 換成 `file|<路徑>`（ItemView 用 `:` 切 frame）、pct 乘進 sx/sy，`_loadPartFiles()` 先載圖。
- **勾選＋選取**（2026-11-22，取代 2026-11-19 起的 ◌ hide／👁 show／✎ edit 模式下拉；`tools.scene.boxMode`、`setHiddenParts`／`_syncPartHide()` 都拿掉了）：
  - **勾選＝作用（寫草稿）**：占地方塊的勾選框照舊＝資料有沒有那個方塊；零件列最前面的勾選框＝零件作用，沒勾寫 `off: true`（遊戲 ItemView 不建、sandbox 也不建，`defaultImgs()`／縮圖外框／點選框都不算，資料留著；停用的列標灰、不能選取，停用時順便取消選取）。
  - **左鍵＝選取**（2026-11-22 從右鍵換過來；`togglePartSel(i)`／`toggleBoxSel(k)`，點一下切換、不用 Ctrl 就能多選，選取的列藍底 `picked`；點勾選框、數字欄、↑↓✕ 不算）：選取的方塊才在 sandbox 畫（不透明框＋4 邊把手），沒選的不畫；選取的零件才有外框、點得到、拖得動，沒選的照常顯示、沒外框、點不到。沒勾的方塊點了沒反應。選取只在記憶體（`S.psel {key, boxes, parts}`，`pselOf()` 只認目前選中的實例），取消選取／換實例／換場景清掉，↑↓／✕ 時跟著零件搬（`remapSel()`）。
  - **互動點**（2026-11-29）：屬性區「weight」數字欄（空＝沒寫＝1000）＋「互動點」清單（`#n x y ✕`、標題列「＋ 點」＝加 `{0,0}` 並自動選取），點列＝選取（`togglePtSel(i)`，`S.psel.pts`），選取的點在 sandbox 畫橘圈十字、按住拖（Shift 吸格子中心，放開送 `pt {key, i, pt}` → `setPt()` 寫草稿；按下順序在方塊把手後、光源零件把手前）；互動點落在 grid 裡、weight ≥ 1000 或 −1（`ptsBlocked()`）＝weight 欄＋互動點標題標 ⚠（那格永遠算有人，NPC 坐不上去）。
  - **右鍵**：png 零件列直接展開／收起表單；粒子與光源零件列開選單，可展開／收起表單或複製零件。展開表單一次一個，**不會選取**；展開的列沒有標記，靠下面的表單；展開的零件換了（收起→展開、換一個、↑↓ 搬、換實例，來源不限）才自動捲右欄一次（2026-11-23，`scrollOpened()`，直接跳不平滑）：列＋表單都看得到就不動、底部超出捲到剛好看到底、表單比右欄高就讓那一列貼頂；改數字等重畫不捲。方塊列右鍵沒作用（數字欄一直在）。sandbox 裡點一下選取的零件（沒拖動）＝展開它。
- **畫面**（`inspect {key, boxes, boxSel:[k…], partSel:[i…], part}`，`inspectMsg()`；`partSel` 不含停用的）：選中的實例畫選取的占地方塊（grid 藍／zone 綠）、選取的零件外框（藍；png 照圖框不算角度、粒子／光源畫點，光源加範圍；只畫目前狀態看得到的）；`_drawSel()` 最後才 `_drawInspect()`。
  - **光源零件的半徑／方向／光錐把手**（2026-11-23）：每個選取的光源零件（目前狀態看得到＝有建燈的）都畫範圍＋把手，跟場景光源同一套（`Sandbox._lightHandles()`／`_drawLightRange()`／`_radiusFrom()`／`_arcFrom()` 共用），只是線跟把手都是藍色：點光源＝虛線圈＋圈右邊一個半徑把手；聚光燈＝扇形（淡中線），中線末端的把手連 `dir` 一起改、弧兩端的把手改 `arc`（1～359）；Shift 吸 16px／15°，游標 `pointer`。點光源／聚光燈只能在右欄切（光錐欄），把手不切。多選時只改被拖的那一盞。拖的時候直接改燈（`_partLightTo()`），每次移動送 `dragLive {key, part, light:{r, dir?}|{arc}}`（右欄 r／dir／arc 即時跟著＋黃框，零件沒展開就展開），放開有變才送 `partLight {key, i, patch}` → `setPart()` 寫草稿的 `light`，一次拖曳一筆 undo。
- **prefab 實例沒有白色選取框，點錨點或點選框**：工具列「☑ 錨點」勾著時**每個**實例都畫錨點**準星**（2026-11-22，`_drawInstAnchor()`：空心圓半徑 5＋十字伸到 9 螢幕 px、穿出圓，黃線 1.5px 外描黑邊；選中的不透明、其他 0.5；跟擺設／角色的黃點分開＝看到準星就是抓得起來），點錨點 8 螢幕 px 內選取（`_instAt()`，重疊取 depth 高的，優先於角色／擺設，在發射點／光源記號之後）；沒勾＝準星全部不畫、錨點點不到。擺設／角色不受影響（只畫選中的黃點、照舊點圖）。
  - **點選框**（2026-11-21，`_instBox()`／`_instBoxAt()`，只在 sandbox 算、不寫檔、跟 `zone` 無關、不管「☑ 錨點」）：目前看得見的 png 零件（照現在的 look、停用 off 的不算）外接框（含 angle）；沒有＝看得見的粒子／光源點外擴 16px、最少 32×32；連點都沒有＝錨點正中 32×32。排在最後：發射點／光源記號＞錨點＞角色／擺設的圖＞**點選框**＞角色站的格子（`_pickAt()`），重疊取 depth 高的；按下去一下選取＋拖（同錨點拖曳）。滑鼠 hover 到的實例（`_pickAt` 得到 inst，拖曳中＝拖的那個）畫白色淡虛線點選框、游標 `move`（`_drawInstHover()`）。已選中實例的選取零件照下面順序先吃到。
  - 選取的方塊：4 邊中點各一個把手（方塊顏色、壓在框線上，沒有角落把手、不能整塊拖），拖哪邊只改那邊、對邊固定（左＝x＋w、上＝y＋h），不能拉過對邊（最少 1px），整數 px、Shift 吸 16px（世界座標），游標 ew／ns-resize；放開回報 `box {key, k, box}` → `setPf` 寫草稿（一次拖曳一筆 undo）。把手疊在一起照 body → grid → zone 搶（`_boxHandles()`／`_boxHandleAt()`／`_boxTo()`）。
  - **粒子零件的 zone**（2026-11-21）：選取的粒子零件（`{particle}` 也算）畫 emitZone 綠框／deathZone 紅虛線（`_partZoneOwners()`，原點＝錨點＋零件 x/y＋粒子自己的 x/y，畫法共用 `_drawZoneList()`），點框線選起那個 zone（`_pzsel {key, i, k}`，同時展開那個零件）出白色把手，拖本體／把手同發射點（`pzone.js`），放開送 `partZone {key, i, k, z}` → 分頁寫進那個粒子 id 的草稿副本（`ps[id]`），拖的時候右欄數字不即時跟。粒子零件一律跟著物件（follow），用 deathZone 要勾 `local`，不然粒子一出生就被殺掉（表單會出 ⚠，見 particle-tool.md 的陷阱）。
  - 按下的順序：選取的方塊把手 → **選取的光源零件把手** → **選中 zone 的白色把手** → **選取的粒子／光源的點**（8 螢幕 px）→ **錨點**（8 螢幕 px，拖實例）→ **zone 框線**（6 螢幕 px，選起 zone、可拖）→ **選取的 png 圖框**（照 depth 取最上面）→ **選中 zone 的框內**（拖本體）→ 其他照一般點選（`_partAt()` 只認選取的）。點到選取的零件＝拖零件，**所有選取的一起動**（`_drag.sel`；png holder／光源照同一個位移跟著動，放開回報 `moveParts {key, moves:[{i, x, y}]}` 相對錨點、一筆 undo，Shift 照被拖的那個吸 16px；沒拖動＝回報 `part {key, i}` 展開它）。所以 png 蓋住錨點時照樣能從錨點拖實例；光源壓在錨點上又要拖實例，把光源取消選取。縮得很小時選取的方塊把手可能蓋到錨點（把手優先）。
  - 展開零件（`S.part`）只管右欄表單，不決定畫框、拖曳、鍵盤。
  - 拖曳中右欄數字跟著變：sandbox 每次移動送 `dragLive {key, k, side, box}`（方塊）／`{key, part, x, y}`（被拖的那個零件），第一則帶 `start`，放開送 `{end}`；分頁 `dragLive()` 直接改欄位值（不重畫、不寫草稿、不進 undo），正在變的欄位加黃框（`input.live`，方塊照拉的邊：左＝x、w，上＝y、h，右＝w，下＝h）；`start` 時屬性區摺著自動打開、零件沒展開就 `openPart()`、那格 `scrollIntoView({block:'nearest'})`；放開照舊 `box`／`moveParts` 寫草稿。
- 鍵盤：有選取的零件時 Del 刪掉所有選取的（`delParts()`，一筆 undo）、方向鍵一起移（`nudgeParts()`，1px、Shift 一格，連按併一步 undo）；沒選零件時作用在實例。Esc 一層一層退：收起展開的零件 → 清掉所有選取（零件＋方塊）→ 取消選取實例（有草稿先問）。
- 改名：連帶改 template／縮圖／tsj／所有地圖跟 template 的 `prefab`、scenes.json、item.json 的 `bb.prefab`（有道具用才讀寫 item.json），json 一筆 undo。刪除（放置面板 prefab 分頁右鍵）：地圖或道具（item.json `bb.prefab`）有用到就擋（列出來）；只有 scenes.json 用到就連實例一起拿掉；`textures/prefabs/<id>/` 的圖搬到 `.tbd/prefabs/<id>/`（別處還在用的留著，確認框寫搬幾張／留幾張），跟 json 同一筆 undo（`fops`）。
- `textures/prefabs/` 不再被用到的圖不自動刪，交給圖片分頁的「未使用」。
- **png 零件可以用 `textures/maps/` 的圖**（2026-12-01）：場景分頁的選圖器（`IC.pickIcon(cur, {menu: texMenu, maps: true})`）多一個 maps 分頁（buildings 單張圖、tiles 的 tileset 點進去挑格子＝`key:frame`），擺設也能用。遊戲平常進地圖才照 tsj 載 maps 圖，所以 Preloader 另外預載 prefab.json png 零件用到的（`textures.json` 的 `maps` 區＋`src/core/texlist.js` 的 `queueMaps()`／`prefabKeys()`），哪張地圖都畫得出來；sandbox 用到才載（`Sandbox._loadMaps()`）。其他分頁的選圖器沒有 maps 分頁，`IC.check()` 對 maps 圖警告（只有 prefab 會預載）。
- **圖改名／刪除**（2026-11-24；12-01 改名、刪除都開放給所有圖）：場景分頁的選圖器（「換圖…」／＋png／放擺設 →「textures 圖…」，`IC.pickIcon(cur, {menu: texMenu})`，別的分頁的選圖器沒有）單張圖右鍵，跟放置面板「擺設」分頁的圖片列右鍵（單張＋sheet／atlas 列，同一支 `texMenu()`，做完重畫面板）：「改名…」「刪除（搬到 .tbd）」＝所有圖（`canRenameTex()`：`prefabs/` 底下直接放的 Tiled 縮圖 `prefab-<id>.png` 除外，maps 分頁也有；sheet／atlas 標「（整張 sheet｜atlas）」）。sheet／atlas 在選圖器裡是資料夾，沒有右鍵；改它們走放置面板、擺設右鍵（只有改名）或圖片分頁。
  - 擺設的右鍵動作選單（sandbox 畫面、左欄物件列）「改圖名…」（`propRenameItems()`）：`img` 是 texture key 才有（`file:` 圖沒有），用 sheet／atlas 格子的寫「改圖名…（整張 sheet：<key>）」，改冒號前的 key、格子編號不動。
  - 改名（2026-12-01 起共用圖片分頁的 `tools/texture/rename.js`，見 [texture-tool.md](texture-tool.md)「改名」，對話框 `askName()` 也共用：列出會一起改的、src 要手動改的）：所有引用（資料 json、scenes.json、地圖／template／tsj）一起改、src 只列，**沒有 undo**（改回原名）；場景分頁另外把草稿的 `pf`／`base`／undo 快照／粒子副本 `ps` 裡的舊 key 換掉（`swapDraft()`）、草稿留著，重讀 scenes／prefab／refs、更新圖片清單、sandbox 重開。
  - 刪除（`texRefs()`：圖片分頁的 `scan.js`＋scenes.json＋草稿，`key:frame` 也算）：任何引用都擋（不能硬刪，要硬搬走圖片分頁）；搬到 `textures/.tbd/<原相對路徑>/`（圖片分頁能搬回原位），sheet／atlas 的 `<key>_sheet|atlas.json` 一起搬；sandbox 不重開（沒人用）、只更新圖片清單。
  - 刪除的 undo：記在全域 undo、多一個 `fops: [{from, to}]`（檔案路徑相對專案）；undo／redo 先確定搬得動（`checkMove()`）、退／進 json、再搬檔（`moveTex()`）。
  - 測試：`scripts/test/prefab-tex.mjs`。

> 下面「實作順序」第 4 步的編輯模式（`S.edit`／`editView()`／`locked`／拖錨點十字與方塊）2026-11-18 已整個換成上面的右欄編輯＋草稿，留著當紀錄。

## 其他工具連動

- `src/data/mapcheck.js`：`prefab` 指到不存在＝錯誤（地圖分頁、`node scripts/maps.js`）。
- 粒子／特效分頁的使用者與未使用、圖片分頁的引用掃描（`scan.js` 的 `FIELDS`）算進 prefab.json。
- 道具分頁 `bb` 多一個 prefab 選擇器。

## 實作順序（每步 commit＋無頭測試＋更新本文件）

1. ✅ 資料＋遊戲核心：prefab.json、`DB.prefab`、ItemView 多圖＋狀態／粒子／光源／fx、存檔；測試 `scripts/test/prefab.mjs`（測試裡臨時塞一筆進 `DB._prefabDB`，prefab.json 目前是空的）。
2. ✅ 互動：acts＋動態 UiOption＋`defAct`、lamp 交接（測試同 prefab.mjs）。
3. ✅ 場景分頁：prefab 庫＋實例（放置／拖曳／狀態預覽）＋左欄摺疊（測試 `scripts/test/prefab-tool.mjs`）。
   - `tools/scene/store.js` 改成多檔：`edit(fn, [scenes.json, prefab.json])`＝一筆 undo（undo 項目 `{files:{檔名:{before, after}}}`）；prefab.json 不在專案就當 `{}`、寫的時候才建資料夾。
   - prefab.json 跟著 `load` 訊息送進 sandbox（`m.prefabs` 蓋掉 `DB._prefabDB`），自己改 prefab.json 不重開 iframe；別的分頁存 prefab.json（廣播）＝重讀＋重送。
   - sandbox `_applyInsts()`：實例建成 `Fixture`（位置＝錨點換回縮圖中心，同 Tiled），簽名含那筆 prefab 跟 👁，變了就重建；點選用 `getShapeRect()`（縮圖框）、拖曳搬 root＋`view._syncLights()`、放開送 `moveInst`；左欄 prefab 庫 HTML5 拖放，sandbox canvas 收 `drop`（`application/x-prefab`）回 `dropPrefab {id, wx, wy}`。
   - 實例 key `f<n>`；右欄：換 prefab、錨點 x/y、狀態下拉（預設＋零件 look＋acts 的狀態）。
   - 左欄每段標題點一下摺疊（`tools.scene.fold`＝摺起來的段名陣列：`lib`／`scenes`／`roles`／`props`／`particles`／`lights`／`prefabs`）。
   - 這一步 prefab 庫的右鍵只有刪除（只檢查 scenes.json；地圖／道具的引用在第 5、6 步補），改名／複製在第 4 步。
4. ✅ 場景分頁：組成 prefab（烤圖、粒子另存）＋編輯模式（零件、錨點、方塊、acts）＋改名／複製／刪除。拆成：
   - ✅ 4a 編輯模式（測試同 prefab-tool.mjs）：`S.edit＝{id, key（實例）, look（篩選）}`；`scene()` 在編輯時回傳 `editView()`＝那筆 prefab 攤成的假場景（png→擺設 `p<n>`、粒子→發射點 `e<n>`、光源 `l<n>`，座標＝實例錨點＋零件 x/y，篩掉的標 `_off`），所以原本的擺設／粒子／光源面板、拖曳、把手、Del 全部照用；`editScene()` 在編輯時走 `editParts()`：在假場景上跑同一個 fn 再 `fromSyn()` 寫回 prefab.json（新零件標成篩選中的狀態）。場景本身的欄位（底圖、時間）用 `editRealScene()`。
     送 sandbox 的是 `gameScene()`：場景本身的東西 key 前面加 `x`、列在 `locked`（sandbox `_dimLocked()` 變暗、`_pickAt`／記號跳過），不含正在編的實例，再加上沒篩掉的零件。
     右欄沒選＝prefab 面板（預設狀態、左鍵動作、右鍵動作 acts 表（local.json 沒有標 ⚠＋↗ 文字分頁）、占地方塊勾選＋x/y/w/h、縮圖外框唯讀）；擺設面板多「狀態」「特效（fx.json）」、深度改成 prefab 內部前後；發射點面板只剩粒子 id／位置／狀態（內容 ↗ 粒子分頁，沒有自己那份、不跟）；光源面板「跟著」換成「狀態」。
     進入：實例右欄「✎ 編輯 prefab」、實例右鍵、新增空白 prefab 後自動進；離開：上方「離開」或 Esc → `finishEdit()`：照預設狀態看得到的 png 算 `thumb`（不算角度），`file:` 圖照 pct 烤成 `textures/prefabs/<id>/<id>-<檔名>.png`（撞 key 加 `-2`）、改寫 key、去 pct、更新圖片清單、重開 sandbox。編輯中不能放角色／prefab、換場景＝離開。
   - ✅ 4b 組成 prefab＋改名／複製：擺設／粒子／光源右鍵（左欄或畫面）「組成 prefab…」→ 對話框填 id、勾要組的東西（預設勾點的那個＋跟著它的）、有自己那份（✎）的發射點選「另存成新 id（預設 `<prefab>-<原id>`）／覆寫原 id」（2026-11-21 改成帶進零件 `{def}`，2026-11-22 又改回寫 particle.json，見上面「組成」）；錨點＝第一個勾的擺設；跟著別人的先換成絕對位置；沒勾卻跟著被組走的改絕對位置；scenes.json＋prefab.json＋particle.json（store 的 `PARTICLE`）一起寫，接著 `finishEdit()` 收尾，兩步用 `mergeUndo()` 併成一筆 undo；particle.json 變了 sandbox 整個重開。prefab 庫右鍵 改名…（prefab.json key 保留順序＋所有場景實例；地圖／template／道具在第 5、6 步補）／複製…（整筆複製、不放實例）。
   - ✅ 4c 錨點十字、占地方塊畫在畫面上可拖：`gameScene()` 多送 `edit:{anchor, boxes}`，sandbox `_drawEdit()` 畫橘色十字＋body 紅／grid 藍／zone 綠框，`_editHandleAt()` 優先於其他把手；拖的時候改副本 `_editLive`，放開送 `moveAnchor {x,y}`（分頁 `moveAnchor()`：零件、方塊、thumb 反向挪，實例搬到新錨點，畫面不動）或 `editBox {k, box}`（`setPf`）；Shift 吸 16px。方塊要先在 prefab 面板勾起來才畫。
5. ✅ Tiled：縮圖＋tsj＋template 自動產生、mapcheck（`tools/scene/tiled.js`，測試同 prefab-tool.mjs）。
   - 縮圖檔名是 `textures/prefabs/prefab-<id>.png`（texture key `prefab-<id>`，避免跟別的圖撞名），`renderThumb()` 把預設狀態的 png 零件照 depth（含 flip／angle／scale／pct）合成進 thumb 框（規則見上面「縮圖圖」）；`finishEdit()`（儲存草稿、組成、加到 prefab、零件移到場景）在烤圖前呼叫 `syncPrefab()`，所以 file: 圖直接讀原圖。
   - 只有這四個動作會自動重產；零件的 png 在別處改了、手改 prefab.json 之後要手動：放置面板 prefab 分頁右鍵「重產縮圖」或分頁標題的 ⟳（全部，`regenThumbs()`，一筆 undo）。不做自動檢查（2026-11-24 定案）。
   - `finishEdit()` 算出來的 thumb 跟舊的不一樣、而且有地圖在用（`prefabRefs()`）：狀態列提示「錨點會偏 (dx, dy)」＋列出地圖（Tiled 物件左下角不動算），只提示、不改地圖。
   - prefab 的圖示（放置面板、左欄物件清單）＝縮圖（`IC.iconEl('prefab-<id>')`，更新圖片清單後 `IC.onReload` 重畫）；有草稿那筆照草稿即時 `renderThumb()` 成 canvas。
   - `tilesets/prefabs.tsj`：圖片集合型，tile id 給了就不換（地圖裡的 gid＝firstgid＋id 才不會跑），改名只換 `image`、刪除只拿掉那格（id 空著）。
   - `templates/prefabs/<id>.tj`：`gid`、寬高＝thumb、屬性 `prefab`；已有的保留 `type` 跟其他屬性（預設 `item`）。
   - 改名（`renamePrefab()`）：`maproles.js` 的 `roleRefs`／`renameRoleRefs` 多了 `prop` 參數（`'prefab'`）改地圖物件跟 template 的屬性；自己的 template 改檔名、地圖裡 `template` 路徑指到舊檔的跟著改（廣播 `maps/...`）；縮圖 png 改名、tsj 圖路徑改。刪除：地圖物件或用它 template 的地圖還在就擋（列出來），沒人用才刪 template／縮圖／tsj 那格。複製：產生新的一套。這些檔**不進 undo**，但 undo／redo 只要動到 prefab.json 就比對前後的 id（`syncTiled()`，2026-12-01）：多出來的照 prefab.json 重產（`TL.syncPrefab`，tsj tile id 換新、template 上 Tiled 手加的屬性不保留）、少了的清掉（還有地圖在用就不清）——刪除／組成／新增被 undo、redo 都跟得上；改名的地圖引用照舊不退。
   - `src/data/mapcheck.js` 的 `isPrefabObj`／`prefabIssue`：`prefab` 指到 prefab.json 沒有的＝錯誤，地圖分頁的 ⚠（`summarize()`）跟 `node scripts/maps.js` 都會報。
   - 注意：Tiled 物件的位置是縮圖左下角，prefab 的縮圖外框變了（例如零件往左加、加了別的狀態的 png）已經擺好的物件錨點會跟著偏（會提示，見上）；不要在 Tiled 裡拉 prefab 物件的大小（寬高要等於 thumb）。
   - `tools/common/icons.js` 多 `reloadList()`：自己更新圖片清單時重讀（廣播不會傳回自己）。
6. ✅ 放置道具 `item.json bb.prefab`＋ghost、其他工具的引用掃描、道具分頁選擇器（測試 prefab.mjs、prefab-tool.mjs）。
   - **位置的兩種意思**：Tiled 物件（uid ≠ -1）的位置＝縮圖中心，ItemView `modify` 把 root 挪到錨點；runtime 生的（uid -1：放置道具、存檔重建、場景分頁 sandbox）位置**就是錨點**（`ItemView._setAnchor()` 對 prefab＋uid -1 不挪），存檔記的也是錨點，重建不會漂移。sandbox 的實例因此直接 `new Fixture(x, y)`。
   - 放置：`GameScene._placeAt()`：有 `bb.prefab` 的放在格子底邊中間（錨點），ghost 是 `src/core/prefab.js` 的 `prefabGhost()`（預設狀態的 png，不含粒子／光源）；`thumbOf`／`defaultImgs` 也搬到這裡（場景跟工具都 import，場景不 import components）。
   - 道具分頁：`bb` 變成已知欄位（`CAT_DEVICE` 建議），子欄位 `prefab`＝下拉 prefab.json 的 id，其他 bb key 在「其他」JSON 框。
   - 引用掃描：粒子分頁（prefab 零件的 `particle`，↗ 場景分頁）、特效分頁（png 零件的 `fx`）、圖片分頁（`img` 本來就是 FIELDS，prefab.json 加 ↗）；場景分頁收 ↗：選第一個放了那個 prefab 的場景、選起實例。
