# 場景分頁（tools/scene）

模擬場景的整合驗收台：在遊戲本身裡擺角色、播動作、掛特效、放擺設、調日夜，看到的＝玩家會看到的。

> 狀態：2026-11-15 定案，同日 6 步全部完成（計畫見最後），剩實用調整。2026-11-25 左欄攤平＋中欄右鍵放置面板（見「左欄與放置面板」）。

## 左欄與放置面板（2026-11-25）

- **左欄**＝場景清單＋目前場景的東西＋↶↷＋狀態列，沒有 prefab 庫／道具庫、沒有分段、沒有＋：
  - 場景清單**只能切換**（沒有新增／複製／改名／刪除，要改手改 `scenes.json`；`addScene`／`dupScene`／`renameScene`／`deleteScene` 只留給無頭測試 `window.__sc`）；**永遠選著一個**（記 `tools.scene.sel`，沒有／被刪了＝第一個，再點一次不會取消）；`scenes.json` 一個場景都沒有時開專案自動建「場景」（底圖 sandbox，不進 undo）。
  - 物件清單一層：角色 → prefab 實例 → 道具實例 → 擺設 → 粒子 → 光源（同類照陣列順序，靠圖示分辨），每列 👁＋圖示＋名字＋座標；點列＝選取＋鏡頭對準閃一下（再點＝取消）、右鍵＝物件動作（刪除、編輯圖片、組成 prefab、加到 prefab／道具…）。
- **放置面板**（`tools/scene/panel.js`）：中欄**空地**右鍵跳出（點到物件＝照舊的物件動作選單，沒有「放…」），約 320×360、放不下翻邊；上排分頁 `prefab｜角色｜道具｜粒子｜光源｜擺設`（記 `tools.scene.panelTab`）、搜尋框（打開就有焦點，Esc 關）、列表。
  - 點一筆＝放在右鍵那個位置（角色＝那一格、其他＝錨點）然後關；**Shift＋點**＝放了不關（連放，都在同一點）；也能**拖**到畫面任意位置（`application/x-prefab`＝prefab id 或 `role:`／`item:`／`particle:`／`light:`／`prop:` 開頭，sandbox 回 `dropPrefab {id, wx, wy, tx, ty}`，分頁 `dropAt()`），拖的時候面板不關。
  - prefab 分頁：縮圖＋id＋草稿 ●＋場景用了幾個；標題 ＋（新增空白 prefab，實例放在右鍵位置）／⟳（全部重產縮圖）；每筆右鍵 改名…／複製…／重產縮圖／刪除。
  - 角色分頁照 kind／grp 小標題分組（不能摺）；道具＝拿在手上的（標 🔥n 💡n）；粒子＝particle.json（上次放的標橘）；光源只有一筆「💡 放光源」；擺設＝textures 資料夾瀏覽（麵包屑、📁 點進去、單張圖點了放、sheet／atlas 開選圖器挑格子）＋「📂 外部 png…」，有搜尋＝整個 textures 攤平找（最多 200 筆）；圖片列右鍵 改名…／刪除（搬到 .tbd）（同選圖器的 `texMenu()`，sheet／atlas 整張，見 [prefab.md](prefab.md)「圖改名／刪除」）。
  - 面板開著時分頁送 `modal {on:true}`：sandbox 裡**左鍵只回 `dismiss`、這一下不作用**（不選、不拖），分頁收面板；右鍵照常（空地＝面板換位置）。分頁那邊點面板外（對話框／右鍵選單除外）也會關。
- **Esc 一層一層退**（2026-12-06）：右鍵動作選單（`.ctxmenu`：物件、左欄列、面板列、選圖器 dialog 裡）開著時 Esc **只關選單**、到此為止（window capture 的 keydown＋dialog 的 `cancel` 都攔，焦點在哪都一樣，dialog 不關、面板不關、選取不動）；再按才照 `onKey` 往下退：收面板 → 取消指定 → 關 ✥ 錨點編輯 → 收零件 → 清選取 → 取消選取實例。

## 架構

- 業界 gym／sandbox level 做法：分頁的 iframe 載**遊戲本身**（開發版 `/?sandbox=1`），Boot → Preloader → 開發版專用 `Sandbox` 場景（`src/scenes/Sandbox.js`，繼承 `GameScene`），`findPath`、`Light2D`、`roles`／`gos` 都是真的。
  - `src/main.js`：`SANDBOX`＝`import.meta.env.DEV` 且網址有 `sandbox`，才把 `Sandbox` 加進場景清單、畫布改 `Scale.RESIZE` 填滿 iframe；Preloader 看到有 `Sandbox` 場景就直接進它（不經主選單）。正式版 `SANDBOX` 是 false，`Sandbox` 類別被 tree-shake 掉。
  - `Sandbox.create()` 自己跑主選單那份 `loadData()`（`MainMenu.js` export，`DB.load` 等）、`Record.game` 換成全新的 `game_def`、`TimeSystem.load()`；不建玩家、不 launch UI／Top、不跑回合／作息／劇情、不建地圖邊界出口；`update()` 空的（GameScene 的遮擋／游標都靠玩家）。
  - `GameScene` 的 constructor 收 key（預設 `'GameScene'`），`Sandbox` 用 `'Sandbox'`。
  - `map.js`：`scene.sandbox` 時不建 `type:npc` 物件、跳過 `@群組` 圖層（不碰存檔）。
- 分頁的 HTML 面板用 postMessage 操作 iframe 裡的 sandbox（同無頭測試走 `window.__dbg` 的精神）。訊息都帶 `sb` 欄位：
  - sandbox → 分頁另有 `zone {key, k, z}`（拖完發射點的 emitZone／deathZone）、`moveInst {key, x, y}`／`dropPrefab {id, wx, wy, tx, ty}`（放置面板拖進來）／`dismiss`（面板開著時的左鍵）／`part {key, i}`／`movePart {key, i, x, y}`（prefab 實例，見 prefab.md）。
  - 分頁 → sandbox 另有 `inspect {inspect:{key, boxes, part}｜null}`（選中的 prefab 實例畫錨點／方塊／展開零件的外框）、`focus {key, at?}`（左欄點列選到時：鏡頭 250ms 滑到物件中央、倍率不變，到了閃 3 下黃框（0.6 秒；角色／擺設＝圖範圍、prefab／道具實例＝點選框、粒子／光源＝錨點擴散圓圈），位置照 sandbox 現在的樣子（走掉的角色、跟著跑的粒子／光源），藏起來沒建的實例用分頁送的場景檔座標 `at`；`_focus()`／`_drawFlash()`）。左欄物件清單點了選到才送（`pickRole(key, true)`），再點一次＝取消選取不動鏡頭；畫面上點選不送；藏起來（◌）的照樣對準＋閃。
- 分頁 → sandbox：`load {scene}`（底圖不同就 `scene.restart` 帶著 scene 重開，同一張直接套用）、`grid {on}`、`anchor {on}`、`icons {light, particle}`（記號開關）、`home`（整張地圖放進畫面）、`select {key}`（選取框）、`hide {keys}`（👁）、`arm {act}`（指定目標，null＝取消）、`do {act}`、`replay`、`reset`、`hit`／`die`／`revive {key}`、`fxTick {key, id}`、`time {t}`（預覽時間）、`ambient {color}`（預覽環境色）、`play {speed}`（0＝停）、`textures`（圖片清單更新，見下）、`modal {on}`（放置面板開著）。
  - `act`＝`{key（誰做）, kind:'attack'|'ability'|'walk', id（技能）, tx, ty（目標格子）, tkey（點到的角色）}`。
  - sandbox → 分頁：`ready`（剛開好、還沒有場景，分頁收到就送 `load`）、`loaded {map, w, h}`（套用完；w/h＝地圖格數，「＋」放在中間用）、`error {msg}`（地圖載入失敗、角色 id 不存在，顯示在狀態列）、`select {key}`（左鍵點到的角色，空白處＝null）、`move {key, tx, ty}`（角色拖曳放開）、`moveProp {key, x, y}`（擺設拖曳放開）、`moveEmitter {key, x, y}`（粒子發射點拖曳放開，跟著角色／擺設時是相對位置）、`resizeProp {key, patch}`（擺設大小把手放開）、`moveLight {key, x, y}`／`radiusLight {key, r, dir?}`／`arcLight {key, arc}`（光源拖曳／半徑把手（聚光燈連方向）／弧端把手放開）、`ctx {tx, ty, wx, wy, key, cx, cy}`（右鍵，wx/wy 世界座標，cx/cy 是 iframe 裡的 client 座標）、`key {key, ctrl, shift, alt}`（iframe 有焦點時的鍵盤，分頁照自己的快捷鍵處理）、`disarm`（指定中按右鍵）、`time {t}`（▶ 播放中的時鐘）。
- 角色、物品、部位等遊戲資料（`role.json`、`item.json`、`part.json`、`anim.json`、`fx.json`、`ability.json`、`local.json`）在別的分頁存檔時，sandbox 的 DB 就舊了：分頁收到廣播就整個重開 iframe（工具列「重開」同）。`particle.json` 例外（2026-11-22）：load 訊息帶整份（加上 prefab 草稿的粒子副本）、sandbox 直接換 `DB._particleDB` 不重開，發射點／prefab 實例的簽名含用到的粒子內容，變了才重建。
- `textures.json` 例外，不重開（擺設「存檔…」存進 `textures/` 也會觸發：vite watcher → 殼廣播；分頁自己發的廣播收不到）：分頁送 `textures`，sandbox 重抓 `json/textures.json`、用 `src/core/texlist.js` 的 `queueTextures()`（Preloader 同一支）只補載還沒有的 key；載到東西才把「之前缺圖」的木偶（身上有 `__MISSING` 貼圖）跟 prefab 實例（零件 `img` 的 key 不存在）拿掉，再跑一次非 force 的 `_apply()` 重建（缺圖的擺設本來就會重試），其他東西、鏡頭、時間、表演狀態都不動；連續來幾次排隊處理。新清單裡**不見的 key**（一般區＋maps 區都沒有，例如刪掉／搬 .tbd）：先拆掉用它的擺設、prefab 實例、木偶，再 `textures.remove()` 丟掉 Phaser 的舊 texture（之後照缺圖處理），所以「刪掉 → 再放同名的新圖」會載到新內容。同一個 key 直接覆蓋內容（清單沒變過）不會換新，要按「重開」。
- **sandbox 絕不寫遊戲存檔**：`Record.noSave = true`（`saveGame()` 直接 return），`Record.game` 是 sandbox 自己的一份。
- 鏡頭：滾輪以游標為中心縮放（0.25～8）、中鍵拖曳平移；每張底圖的鏡頭記在 sandbox 的記憶體，換場景回同一張圖接著看；第一次看＝整張放進畫面（工具列「置中」同）。拉左／右欄、縮放視窗（iframe 變大小或移位）時場景裡的東西在螢幕上不動、zoom 不變（`_onResize` 讀 `frameElement` 位置扣回去；舊寬高自己記，因為 CameraManager 會先改好鏡頭大小）。開發版掛 `window.__sb`（Sandbox 場景）給測試。

## 測試互動（2026-12-02）

遊戲裡 prefab 能不能互動看能力（`bb.interactive`，有需要互動的能力才設，見 prefab.md「能力 caps」），sandbox 建的實例是 `Fixture` 但不掛能力（`init_prefab({noCaps:true})`），所以平常 hover 不到；測試互動照舊只看有沒有 zone、不看能力。工具列「☐ 測試互動」＝**只測 hover**，只動 sandbox、遊戲不變（同日先做過左鍵 defAct／右鍵遊戲選單，使用者說不用、拿掉了）：

- 不記 localStorage（每次開分頁都沒勾）、不動選取。分頁送 `test {on}`（`syncGame()` 也送，在 `load` 前面）。
- sandbox `_setTest()`：只管場景分頁放的 prefab 實例（`_applyInsts`；底圖 Tiled 擺的照遊戲），有 `zone` 的建成 `bb.interactive = true`；簽名含 `test && zone`，開關模式／草稿改 zone 都會重建。可互動的照遊戲畫 hover（Phaser zone 的 pointerover → `_setOutline`），不畫 sandbox 自己的淡虛線點選框。
- 點擊照常編輯（選取、拖曳、工具右鍵選單），游標照編輯規則。zone 自己的右鍵會發 `option` 場景事件，sandbox 沒跑 `setEvent()`、沒人收。
- 屬性區的「👁 預覽」按住（`hoverPreview`）跟 hover 列的「沒名字沒動作」⚠ 一起拿掉（`noZone` 的 ⚠ 留著）。
- 測試：`scripts/test/prefab-tool.mjs`「測試互動」那段。

## 資料：`tools/scenes.json`

手寫來源檔（工具寫），進 git，`{<場景名>: {...}}` 可多組；遊戲不讀。存：底圖、時間（＋自訂環境色）、角色實例、擺設、粒子發射點、角色身上的狀態特效。

- 一筆＝`{map, time?, ambient?, roles?, props?, particles?, lights?, prefabs?, items?}`（`time`／`ambient` 見「日夜」）；角色 key 是 `r<n>`、擺設是 `p<n>`、粒子發射點是 `e<n>`、光源是 `l<n>`、prefab 實例是 `f<n>`、道具實例是 `i<n>`，選取／👁／Del 共用同一套 key：
  - `prefabs`：`[{key, prefab, x, y, look?}]`（x/y＝錨點），見 [prefab.md](prefab.md)；prefab.json 本身也由這個分頁寫（選中實例時右欄改、先存草稿，按儲存才寫），跟 scenes.json 同一個 undo。
  - `items`：`[{key, item, x, y}]`（x/y＝握點），見下面「道具實例」。
  - `particles`：見「特效」；角色另有 `fx: [fx.json id]`。
  - `props`：`[{key, img, x, y, sx?, sy?, pct?, flip?, angle?, ox?, oy?, depth?}]`，見「擺設」。
  - `lights`：`[{key, x, y, r, color, i?, follow?, dir?, arc?, soft?}]`，見「光源」。
  - `map`：相對 `maps/`、不含 `.json`，新增預設 `sandbox`。
  - `roles`：`[{key, id, tx, ty, face?, equip?}]`；`key`＝場景裡的編號（`r1`、`r2`…取最小空號），`id`＝role.json，`tx/ty`＝格子，`face`＝`l`/`r`（沒寫＝角色預設面向），`equip`＝裝備覆寫 `{CAT_WEAPON: 'sword-1', CAT_HELMET: ''}`（有寫的格子換掉、`''`＝空著，沒寫的照 role.json 的 `inv.equips`）；沒有角色時整個欄位拿掉。
- 讀寫在 `tools/scene/store.js`：每次改都現讀硬碟 → 改 → 寫回（2 格縮排＋換行），回傳前後全文給 undo；undo／redo 要硬碟現在等於預期的全文才寫（別處改過就擋、提示、步驟留著），同地圖分頁。寫完廣播 `scenes.json`，別的分頁收到重讀。
- 沒有檔＝空的、不建檔，第一次新增才建 `tools/scenes.json`。

## 底圖

- 預設 `public/assets/maps/sandbox.json`（24×16 格草地，`terrain_tiles_v2` 的 52 號、一個空的 `objects` 物件層；不進 `main.world`、不進總覽地圖；地圖分頁的「其他」組看得到它）。
- 工具列「底圖」下拉（`maps/` 底下所有 .json，含子資料夾，`sandbox` 排第一；寫場景的 `map`，sandbox 帶著場景 `scene.restart`）可切任一現有地圖；角色、擺設、粒子照場景檔的座標建（不會因為換圖搬位置）；sandbox 只建地形＋靜態物件（門、床、燈、井…，燈照常、門點了不切換），不建 NPC／怪物／動物／作息角色、不跑 `@群組`。
- 沒有預設玩家；鏡頭自由（滾輪以游標為中心縮放、中鍵拖曳平移）。

## 角色

- 從 role.json 挑 id（照 kind／grp 分組），同 id 可多隻。
- 實例可覆寫：裝備六格（武器／頭盔／護甲／手套／靴子／道具（CAT_EQUIP，如火把：equip.parts 的火焰／光跟著手，見 prefab.md），空＝用 role.json 的）、面向、位置；不寫回 role.json。
- 位置永遠在格子中心（遊戲的走路／擊退靠它）。
- 木偶：`src/roles/puppet.js`（`Puppet`，照 `Dummy` 木樁的組法）掛 `RoleView`＋`COM_Inventory`＋`COM_Anim`＋`COM_Action`＋`COM_Nav`＋`COM_Stats`＋`COM_Disp`＋`COM_Ability`，不掛 AI／作息／感知、不進回合、不讀寫存檔、`bb.interactive=false`（點選是 sandbox 自己判斷：身體方塊包住游標的最上面那個，沒有就看站在那格的）；`bb.meta` 是 role.json 那筆的淺拷貝、`inv.equips` 換成套完覆寫的（`Puppet.equipsOf()`）。只在 Sandbox 用到，正式版一起被 tree-shake 掉。
- sandbox 套場景時照 `key` 比對：那筆資料（JSON）沒變的角色留著，變了（換角色、格子、面向、裝備）或不見的就 `dismiss()` 重建（重新登記路網權重）。
- 操作：畫面上左鍵點選（白框）＋拖曳（跟著格子跳、放開才寫檔）、空地右鍵＝放置面板的「角色」分頁、角色上右鍵「刪除」；左欄物件清單的角色列（👁 暫藏只在這次開著時、不寫檔、藏著點不到；右鍵刪除）；右欄 角色（換 id）、格子、面向、裝備六格（下拉＝（原本：…）／（空）／那一類有 `equip` 的道具，限定性別不符的不列）、刪除；Del 刪選中的（分頁或 sandbox 有焦點都行）。

## 道具實例（2026-11-24：直接編道具手上的粒子／光源 `equip.parts`）

- 放置面板的「道具」分頁：拿在手上的道具（有 `equip` 的 `CAT_WEAPON`／`CAT_EQUIP`），標手上零件數（`🔥n 💡n`，停用的不算）；點／拖＝放道具實例；左欄物件清單的道具列（👁、右鍵刪除）。道具分頁的「↗ 場景」跳過來（`item:<道具>`）：選第一個放了它的場景的實例，都沒有就放在目前場景（沒選＝第一個）中間。
- sandbox 畫**直立的 `equip.sprite`**（`scale`／`ox`／`oy`）＋手上的零件，錨點＝握點、零件座標 1:1（遊戲裡零件不乘 `equip.scale`）。做法：分頁的 `instOf()` 把道具實例當 prefab 實例（`prefab`＝`@<道具>`＝`equip.parts` 合成的 prefab，`synPf()`），sandbox 收到 `@item:<道具>`＝那筆的零件＋**最後**墊道具圖（depth −1e4，零件 index 不變，`itemSandboxPf()`；`under` 的粒子補 depth −2e4＝排在道具圖後面，不 local 的 `ItemView` 看零件的 `under` 排到目標底下），所以選取、拖零件、zone、光源把手都沿用 prefab 實例那套；沒有占地方塊、沒有屬性區。
- 右欄：「道具 `i<n>`」（換道具、位置，立刻寫 scenes.json）＋「手上零件」＝prefab 的零件清單（標題列只有 ＋粒子／＋光源；勾選＝`off`、左鍵選取、右鍵選單可展開表單或複製、↑↓✕、Del／方向鍵）：
  - 粒子表單：粒子下拉（含 `[新增]`）／x／y／☐ 後面（`under`）／粒子內容（共用 n 處、另存新 id，同 prefab），沒有深度、狀態。
  - 光源表單：同 prefab 光源零件，沒有狀態。
  - **草稿**＝`@<道具>` 的草稿；`itemEquip()` 照草稿算道具的 equip（沒零件＝拿掉 `parts`）。儲存（`saveDraft()`）一筆寫 item.json（只換 `equip.parts`，其他欄位不動）＋particle.json；寫了 item.json 重開 sandbox。別的分頁改了那個道具的 `equip.parts` 一起問保留／用新的。
  - sandbox 的木偶也跟著草稿：load 訊息帶 `items`（`{道具: equip}`，蓋 DB、上次蓋的先還原），木偶手上的零件（equip.parts、粒子內容）變了就重穿（`Sandbox._syncHands()`）。
- **加到道具 ▸**（發射點、光源右鍵，左欄或畫面；prefab 實例沒有）：子選單列場景裡的道具實例；`equip.parts` **加一筆**（不問取代），從場景搬走、位置相對握點、`follow` 丟掉，✎ 發射點自己那份另存 `<道具>-<原 id>`；立刻寫 item.json＋scenes.json（＋particle.json）一筆 undo，有草稿先問。
- **移到場景**：道具零件（表單鈕、畫面上選取的零件右鍵）搬成場景的發射點／光源（絕對位置＝道具實例錨點＋零件 x/y，`under`／`off` 丟掉提示），立刻寫 item.json＋scenes.json 一筆 undo（`partsToScene()` 跟 prefab 共用）。
- 測試：`scripts/test/item-scene.mjs`。

## 動作（表演，不進 undo、不改場景檔）

- 選施放者 → 右欄「動作」下拉：普攻（照武器近戰／遠程）、走路、ability.json 任一技能（不管學沒學）→ 按「🎯 指定目標」→ 點畫面上的角色或格子（橘框跟著游標）；指定中每點一下做一次，右鍵／Esc 取消，換選別的角色也取消；指定中左鍵不選取、不拖曳。
- 普攻：點到別的角色＝`root.attack([目標])`（真的命中），點空格／自己＝`anim_melee` 只揮不打。遠的照樣原地揮、照樣命中，不自動走過去。
- 技能：`useAb(目標, id, 點的格子, {...技能, range: 地圖長邊})`（`com_ability._use()` 的第 4 個參數＝用這份資料代替 `DB.ability(id)`，sandbox 拿來忽略射程；遮擋照算），治療沒點到角色＝自己；冷卻會記但不擋、MP 不檢查；要特定武器（`reqClass`）的沒拿就提示；放不出來（單體沒點到角色等）提示在狀態列。
- 動畫（2026-12-18）：下拉「動畫」列 `anim.json` 全部（「id　中文名」，中文名＝`anim.json` 的 `name`，沒寫的只顯示 id），**純表演**：sandbox `_playAnim()` 走遊戲的 `COM_Anim`（`anim_play`／`anim_done`），粒子 `fx`、音效 `sfx` 跟遊戲同一條路，田／作物不變、不扣道具。「▶ 播放」（只有動畫有）＝朝目前面向馬上播；🎯 點一格＝轉過去播；還沒播完再按不理。「拿著」下拉＝播的時候暫拿（`root.hold()`，做完放下）：預設照 `ANIM_TOOL` 的 cat_sub 找第一個不是武器的道具（澆水器／種子／肥料／伐木斧／鐵匠鎚／耙子，收成空手），不在表裡＝item 的 `anim` 是它的武器（匕首、弓），再沒有＝身上的；換過的每個動畫各記各的，只在記憶體。`hold` 動畫（拉弓）停 0.5 秒自己放開。音量＝遊戲設定的音效音量；在分頁按 ▶ 時 iframe 的音效還鎖著，播之前先 `sound.context.resume()`。
- 走路：`findPath` → 一直 `move()` 到抵達（真的佔格子、走路晃動）；走不到提示。
- 同一個角色動作還沒做完再叫它做＝提示「還在動」。
- 走真的 com_action 編排與**真的傷害路徑**（數字、MISS／閃避、擊退換格子）：`Puppet` 包住 `takeDamage`，扣血前把 HP 墊到「滿血＋這次傷害」，打完剛好滿血、不會死（致命一擊照樣不死）；`bb.noCombat` 不切戰鬥模式。
- 被打（`anim_hit`，只閃白）、倒地（HP 歸 0、`ONDEAD`）／復活（補滿、`ONREVIVE`，有 `corpse` 的角色不支援）。
- 空白鍵重播上一個動作（sandbox 記著，分頁或 sandbox 有焦點都行）；工具列「重置」＝`reset`：所有角色照場景檔重建（回原位、站起來）、表演生出來的 `uid===-1` 物件（火牆區域、屍體…）清掉。
- 工具列「⏭ 下一回合」＝`turn`（sandbox `_turn()`）：sandbox 沒有回合迴圈，打出來的狀態要按這顆才會倒數。順序同 `GameScene.process()`：先所有活著的木偶 `turn()`＝`TURNSTART`→`TURNEND`（DOT 跳傷害、狀態剩餘回合 −1、到期 `fxOff`、技能冷卻 −1），再 `TimeSystem.aEmit(1)`（火牆等區域結算、倒數；時鐘不動）。給自己的增益跟遊戲一樣回合結束才掛上，所以按一次才看得到；控制效果（冰凍、昏迷）跳過 `dur` 回合後的下一回合開始才消失。DOT 也殺不死木偶（墊高血量包在 `COM_Stats._takeDamage`，`Puppet._immortalStats()`）。有人還在動＝提示不跑；右欄手動加的狀態特效沒有回合數，不會到期。

## 特效

- 目前狀態（2026-12-29）：點角色（例如被打的那個），右欄「目前狀態」列技能／武器打出來的狀態（icon、名稱、層數、最久的剩餘回合），被打到、「下一回合」、「重置」馬上更新；只看、不存檔。sandbox 每幀 `_sendEffs()` 比對木偶的 `actives`，有變才送 `effs`（`{角色 key: [{id, icon, n, remaining}]}`），分頁記在 `S.effs`、只重畫 `#effs`。跟下面手動加的「狀態特效」是兩回事。
- 狀態特效：角色右欄「狀態特效」下拉加 fx.json 的 id（存在角色的 `fx` 陣列），常駐到「解除」（從陣列拿掉）；「tick」播一次 tick（表演，`fxTick`）。sandbox 走 `com_disp` 的 `fxOn`／`fxOff`／`fxTick`（同遊戲）；角色資料比對不含 `fx`（`Sandbox._sig()`），加減狀態不重建角色，新的 `fxOn`、拿掉的 `fxOff`（播 end）。倒著的角色不動它的狀態。
- 粒子發射點：`particles: [{key:'e<n>', id, x, y, follow?, every?, def?}]`（particle.json 的 id；stream 持續噴、burst 每 `every` ms（預設 1000）重噴一次）；`follow`＝角色或擺設 key（見「跟隨」），x/y 變成相對它（`playParticle` 的 `target`＋`ox/oy`）；角色／擺設重建（換裝、移格子、改擺設）後發射點跟著重建。
- 發射點自己那份粒子 `def`（整筆 particle.json 條目）：沒有＝照 particle.json 的 `id` 播（sandbox `e.def ?? DB.particle(e.id)`）；**不寫 particle.json**。右欄「粒子內容」是粒子分頁同一份表單（`tools/particle/pform.js` 的 `createPForm()`，假 doc `PS`：`data` 只放選中那個發射點，`pCommit()` 改完 `setEmitter(key, {def})` 立刻寫 scenes.json＋場景 undo；樣式 `tools/particle/pform.css` 的 `.pform`），含四框、其他 Phaser 欄位、整筆 JSON、檢查警告。表單第一次改、拖 zone、或按「複製」才把那筆整筆拷成 `def`，之後跟 particle.json 脫鉤（右欄標「自訂（從 X 複製）」、物件樹 id 後面 ✎）；「丟掉自訂」拿掉 `def`；「粒子」下拉換別筆＝丟掉 `def`，`def` 跟來源不一樣時先問（取消不換）。數值欄連按 ↑↓ 併成一步 undo（`commit()` 看 `hist.js` 的 `take()`、而且上一步的 after＝這次的 before 才併），右欄重畫後焦點還給同一個 `data-k`。
- zone：選中的發射點（👁 藏著不畫）在 sandbox 畫 emitZone（綠）／deathZone（紅虛線），原點＝發射位置＋粒子自己的 x/y（`_zoneOrigin()`）。左鍵點選優先順序：選中 zone 的把手 → 發射點／光源記號 → **zone 框線**（螢幕上框線內外各 6px，`pzone.js` 的 `edgeZone()`，蓋過角色／擺設，zone 跟擺設重疊時點框就選得到）→ 角色／擺設（`_pickAt()`）→ 都沒點到才算 zone 內部（大片 zone 不擋底下的東西）；疊在一起都挑面積小的；右鍵不受框線影響，照舊給底下的東西；游標照同樣順序（框線上＝`move`）；拖本體移動、拖白色把手改大小／半徑／端點（把手挑最近的），Shift 吸 4px，放開送 `zone {key, k, z}`，分頁寫進 `def`（沒有就先整筆複製）。幾何純函式在 `src/core/pzone.js`（粒子分頁 schema.js 轉出口）。

## 光源

- `lights: [{key:'l<n>', x, y, r, color, i?, follow?, dir?, arc?, soft?, flicker?}]`：Light2D 光源（擺設、角色、地形都是 Light2D）。`arc`（光錐全寬，度）有填且 <360＝聚光燈，`dir`＝方向（度，0 右、順時針）、`soft`＝錐邊淡出比例（0～1，預設 0.2），沒填＝點光源；`Light2D` 已換成 `src/core/spotlight.js` 的 pipeline（`light.spot`，sandbox `_lightSpot()` 寫）。跟著角色時資料＝角色朝右的樣子，角色 `faceDir()` 是 −1 就鏡像（x 偏移取負、方向 `180−dir`，`_mirror()`；拖曳／把手寫回的是鏡像前的數字），跟著擺設不翻。`i` 沒寫＝`GM.LIGHT`（1，同 `com_lamp`／`com_light`），寫了用它；強度不跟日夜變，天越亮燈越加不上去是 shader 的柔性壓縮做的（見下面）。新的預設 `{r:120, color:'#ffcc88'}`。擺設原本的 `light`（黏在圖上的發光）拿掉了，燈＝擺設＋跟著它的光源。
- 畫面：每個光源一個太陽記號（2026-11-23，`Sandbox._drawSun()`：光色實心圓半徑 6 螢幕 px＋圈外 8 條光線 8～12 px，黑框、選中白框；prefab 選取的光源零件也是太陽，藍色空心）；選中時畫虛線圈＝半徑、圈右邊一個白色把手拖 `r`（游標到圓心的距離，整數、最少 1，Shift 吸 16 的倍數，放開送 `radiusLight`）；聚光燈改畫扇形虛線（兩條邊＋弧，中線淡淡的），半徑把手在中線末端、拖它連 `dir` 一起改（Shift 吸 15°），弧兩端各一個把手拖 `arc`（＝兩倍的游標跟中線夾角，1～359，Shift 吸 15°，放開送 `arcLight`）。把手位置、範圍畫法、拖曳數學是靜態函式（`_lightHandles()`／`_drawLightRange()`／`_radiusFrom()`／`_arcFrom()`），prefab 選取的光源零件也用（藍色，見 [prefab.md](prefab.md)）。點選優先於角色／擺設（排在發射點後面）、拖曳（Shift 吸 16px）、方向鍵、Del、👁（藏＝強度 0、點不到）。放置面板「光源」分頁只有一筆「💡 放光源」，不問東西直接放。
- 右欄：位置（跟著時是相對）、半徑、光錐／方向／柔和（光錐空白＝點光源，方向跟柔和反灰）、顏色、強度（空白＝自動）、擾動、跟著。

### 光源擾動（2026-11-25，取代同日的「呼吸」）

- 欄位 `flicker: {i, r, xy, hz}`（選填，沒寫＝不擾動；工具勾起來寫預設 `{i:0.3, r:0.1, xy:2, hz:8}`）：`i`＝亮度最多掉幾成（0～1）、`r`＝半徑最多縮幾成（0～1）、`xy`＝中心最多偏幾 px、`hz`＝每秒大約幾個雜訊點（0.1～60）；某項 0＝那項不動；缺的欄位用預設、亂填用預設。
- 亮度跟半徑用同一條平滑雜訊（暗＝光圈小，像同一團火），位置 x、y 各一條；雜訊＝整數點隨機值之間 smoothstep 內插（`noise()`），不是每幀亂跳；每盞燈自己的隨機種子（不同步）；用 `game.loop.time`（遊戲暫停照樣抖）。
- 四個地方同一個欄位：場景 `lights`、prefab 光源零件 `light`、道具手上 `equip.parts` 的 `light`（火把預設值）、Tiled 燈（`com_lamp`，攤平成 `flicker_i`／`flicker_r`／`flicker_xy`／`flicker_hz`，寫了任一個就開，`flickerOf()`）。
- 實作在 `src/core/spotlight.js`：`setFlicker(light, f)` 掛 `light.flicker`（同 `light.spot`，再叫一次種子不變、null＝清掉）；聚光燈 pipeline 的 `onRender` 先把有擾動的燈換成這一幀的亮度／半徑／位置（`flickerAt()`），上傳（含聚光燈錐那段）完**換回原值**——所以跟隨、拖曳、把手、sandbox 的半徑虛線圈都看資料原本的值，不會越抖越偏；`addLight` 會從池子拿舊燈，所以每個 `addLight` 都跟著 `setFlicker`（沒有＝清掉）。sandbox 👁 藏＝亮度 0、擾動照留。
- 工具：場景光源右欄跟 prefab／道具光源零件表單都有兩列 `擾動 ☐ 速度 [hz] 次／秒`／`亮度 [i] 半徑 [r] 位置 [xy] px`（勾＝寫預設、取消＝拿掉、沒勾時數字反灰），sandbox 一直照著抖；`LIGHT_KEYS` 含 `flicker`，組成／加到／移到場景都帶著；道具分頁唯讀零件列標「擾動」。

- 遊戲裡 Tiled 的燈（`com_lamp`）照讀自訂屬性 `dir`／`arc`／`soft`（不能叫 `angle`：Phaser 會直接設到 Container 本身的 angle）；道具手上的光源是 `equip.parts` 的光源零件（同欄位，見 prefab.md），舊的 `com_light` 已刪。shader 另外把「環境光＋燈光」每通道超過起壓點（0.8 跟環境光取大的）的部分柔性壓縮、不超過 1（疊燈不爆白、環境光本身不被壓暗、白天燈自然加不上去）；燈的強度因此固定 `GM.LIGHT`，不再照環境光算（舊的 `GM.LIGHT − 環境光.r`、`regTS`／`UPDATETIME` 重算都拿掉了）。

## 記號開關（光源、粒子）

- 場景的粒子發射點／光源可在物件清單或畫面右鍵「複製」，完整保留設定與位置（包含 follow、自訂粒子內容、光源擾動），取得新 key 並選取副本，立即寫檔、一筆 undo。Prefab／道具的粒子及光源零件可在零件列右鍵「複製」，或在畫面選取的零件上右鍵「複製零件」，副本加在清單末尾、展開表單並選取（停用的零件只展開表單），沿用草稿、儲存與 undo。

- 工具列「☑ 光源記號」「☑ 粒子記號」（預設勾、記 `tools.scene.lightIcon`／`tools.scene.particleIcon`、送 `icons {light, particle}`，`syncGame()` 一開就送）：沒勾時光色圓點／橘色菱形不畫、畫面上點不到（點擊落到底下的角色／擺設），**選中的那一個例外**（從左欄選）：照樣畫記號（光源連虛線圈＋半徑把手）、能拖、方向鍵、Del，取消選取又藏。只管記號，光照跟粒子照常；👁 藏的照舊什麼都不畫。不寫 scenes.json、不進 undo（`Sandbox._markOn(kind, key)`）。

## 跟隨（粒子、光源）

- `follow` 可以是角色 key（相對 root＝站的格子中心，分頁換算用 `tx*32+16`）或擺設 key（相對擺設的錨點 x/y）。sandbox 用 `_target(key)`（木偶或擺設的 sprite）；擺設是非同步建的（外部圖要載），所以 `_apply()` 等擺設套完才套粒子跟光源，對象換了（重建）就跟著重建。跟著的光每幀在 `update()` 跟上（`_syncLights()`），粒子用 `playParticle` 的 `target`。
- 右欄「跟著」下拉（`followSelect()`）：（不跟）／角色／擺設，換對象時位置換算（`refollow()`），畫面上不動。
- 刪掉被跟的角色／擺設：跟著它的粒子、光源改成不跟、位置加回去變絕對（`deleteObj()`，同一筆 undo）。
- 畫面上每個發射點畫一個橘色菱形（選中變白，只在 sandbox 裡）：點選優先於角色／擺設、拖曳（同擺設，Shift 吸 16px）、方向鍵、Del、👁（藏粒子＋記號、點不到）。放置面板「粒子」分頁放（上次放的記 `tools.scene.lastParticle`、標橘）。
- 區域（火牆等）走技能施放。

## 擺設

- 改圖名：擺設右鍵（畫面／左欄）「改圖名…」、選圖器單張圖右鍵「改名…」，共用圖片分頁的改名（所有引用一起改、src 只列、沒有 undo），放置面板擺設分頁的圖片列右鍵也有；刪除（所有圖、有引用擋、搬到 .tbd、可 undo）見 [prefab.md](prefab.md)「圖改名／刪除」。
- 圖：「textures 圖…」（icon 選圖器 `IC.pickIcon`，支援 sheet／atlas frame）或「外部 png…」（`showOpenFilePicker`；在專案裡的直接記 `file:<相對專案路徑>`，專案外的先複製到 `images/scene/`，重名加 `-2`），不必先放進 textures/。拖檔進畫面沒做（iframe 會吃掉 drag 事件）。
- sandbox 載外部圖：texture key 就是 `file:…` 字串，第一次用到才 `load.image`（完整網址 `location.origin/…`，不然 loader 會接在 Preloader 設的 `assets/` 後面；`public/` 底下的檔 vite 放在網址根目錄，要去掉 `public/`）；載不到提示「載不到圖」、不建。
- 屬性：位置（錨點的世界座標 x／y，整數 px）、大小（見下）、左右翻轉、角度、錨點 ox／oy（預設 0.5／1）、深度偏移（depth＝y＋它）、一律 Light2D；要發光另外放光源跟著它（見「光源」）。
- 大小（同紙娃娃兩段）：`sx`／`sy`＝擺放（預設 1、等於 1 不存），`pct`＝只有 `file:` 圖有、「存檔…」烤成原圖的幾 %（100 不存；換圖成 textures 圖時拿掉）；畫面＝原圖像素 × pct% × sx／sy（sandbox `setScale(k·sx, k·sy)`，不真的縮圖），`%` 跟 scale 不互相換算。面板三列：`%`（一格，說明在 title，右邊灰字「原圖 W×H」）、`scale`（☐ 等比：勾著＝sx＝sy 只有一格，狀態從資料推，sx＝sy 時取消勾選記在記憶體 `freeRatio`；勾回去 sy＝sx；右邊灰字 file 圖＝「縮放後 W×H」＝原圖×%（烤完那張的大小，還沒乘 scale）、textures 圖＝「原圖 W×H」）、`寬高`（畫面 px＝四捨五入；file 圖多「鎖 [%｜scale ▾]」下拉記 `tools.scene.sizeLock`：鎖 %＝改寬→sx、改高→sy（等比勾著兩個一起），鎖 scale＝改寬或高→反算 pct、另一邊等比跟著變；textures 圖永遠是鎖 %）。原圖尺寸：file 圖載 `<img>`、textures 圖 `IC.frameOf()`（sheet／atlas 是格子大小），快取在 `sizes`。
- 「存檔…」（只有 file: 圖）：把原圖縮成 pct%（Canvas `imageSmoothingQuality:'high'`，只等比、sx/sy 不烤）**另存一份 PNG，場景完全不動**（img／pct／sx／sy 不換、不寫 scenes.json、不進 undo），pct 100 也能存（＝原尺寸收編）。對話框切「存到 textures」（資料夾樹只列 `textures/`，不列 `.tbd`／`minimap`，預設上次選的 `tools.scene.exportDir`）／「存到原始路徑」（整個專案的資料夾樹，預設原圖的資料夾），模式記 `tools.scene.exportMode`；樹裡每個資料夾在子資料夾後面列出 `.png`（純文字、照名字排），點檔案＝選它的資料夾＋把檔名（去 `.png`）填進檔名欄（還能改），擺設正在用的原圖標灰；檔名預設存到 textures＝`<原檔名>`、存到原始路徑＝`<原檔名>-copy`，切模式時檔名還是上個模式的預設才跟著換（改過、點檔案填過就不動）。同資料夾有同名檔先 `confirm` 問要不要覆蓋；擺設自己的原圖一律擋（覆蓋會讓 pct 縮兩次）；存進 textures/ 裡的還要檢查整個 textures/ texture key 撞名（大小寫不分，覆蓋的那張自己不算）、寫完打 `POST /__tools/textures` 更新圖片清單＋廣播 `textures.json`。核心是 `bakeProp(key, 資料夾, 檔名, overwrite)`（無頭測試直接呼叫，樹是 `folderTree(root, cur, onPick, self)`）。場景分頁的 `#dlgAsk` 外框不捲（`index.html` 覆寫共用 `style.css` 的 `.body` 60vh 捲動）：視窗矮時只有 body 裡的 `.treebox` 縮（最少 80px、自己捲），沒有 treebox 才讓 body 捲，按鈕一定看得到。
- 深度照錨點 y 自動排，跟角色互相遮擋；不擋路。
- 編輯圖片：擺設右鍵（左欄／畫面）或面板「編輯圖片…」，見下面「編輯圖片」。
- 錨點：工具列「☑ 錨點」（預設勾、記 `tools.scene.anchor`、送 `anchor {on}`）勾著時選中的擺設（sprite x/y）或角色（root x/y＝站的點）畫黃點黑框＋十字（半徑 4 螢幕 px；原本的綠點跟選取框同色、壓在框線下邊上看不出來），沒勾不畫；只畫選中的那個（`_anchorPt()`）。prefab 實例例外：勾著時每個都畫、畫成準星不是黃點（沒選中的半透明），而且**點錨點才選得到**（沒有白框、縮圖矩形不參與），沒勾＝不畫也點不到，見 [prefab.md](prefab.md)。
- 操作：放置面板「擺設」分頁（錨點＝右鍵的位置／拖放的位置）；左鍵點選（白框＋錨點黃點；選中的記號一律白色 `SEL_COLOR`，不跟 prefab 占地方塊的紅／藍／綠撞色；角色跟擺設重疊時點到深度高的）、自由拖（整數 px，按住 Shift 錨點吸 16px＝格子交點＋格子中心，圖跟光一起動，放開才寫檔）；方向鍵 1px、Shift＋方向鍵 32px（每按一下一筆 undo）；Del 刪。
- 畫面上拉大小：選中的擺設白框上 8 個白底黑框把手（4 角＋4 邊中點，固定 6 螢幕 px，游標換 resize；`angle≠0` 不出把手，用面板調），把手優先於點選。拉邊改一軸、拉角兩軸，**對邊（對角）固定**、錨點 x/y 重算（取到 0.01）；改什麼照面板：鎖 %＝`sx`/`sy`（等比勾著兩軸等比：角照拖得多的那軸、邊的另一軸繞錨點長），鎖 scale（file 圖）＝`pct`（一定等比）。Shift＝被拉的邊吸 16px（½ 格），等比時另一軸照比例。最小 1px、拉過對邊不翻面；拖曳中 sandbox 直接改 sprite 預覽，放開送 `resizeProp {key, patch}`、分頁 `setProp` 一筆 undo（sx/sy＝1、pct＝100 拿掉）。鎖跟等比狀態由分頁在 `select {key, lock, ratio}` 帶給 sandbox（`selMsg()`），切換鎖／等比時重送。sandbox：`_handles()`／`_handleAt()`／`_startResize()`／`_resizeTo()`。

## 編輯圖片

目的：改圖框（補透明邊／裁掉）、把圖切成兩片（如組成 prefab 時夾東西在中間：圈內 → 火焰粒子 → 圈外）。2026-11-23 最小版「切前後片」（只有手繪、1px 對齊），2026-12-01 改名「編輯圖片」：不一定要切、圖框可改、兩片叫圈內／圈外檔名自由取、格線、存檔資料夾可選。切完／編完是**獨立**的擺設或零件，遊戲跟 sandbox 都不改。

- 入口：擺設右鍵（左欄、畫面）＋面板按鈕「編輯圖片…」；prefab 的 png 零件在展開的零件表單「換圖…」旁邊（零件列右鍵已經是展開／收起）。只限單張圖（`canCut()`：textures 單張圖或 `file:`；sheet／atlas 格子不行）。
- 對話框 `tools/scene/cut.js` 的 `cutDialog({src, title, base, dir, dirPicker, world, check})`（`#dlgCut`，JS 建、92vw×88vh；左畫布用 `panzoom.js` 自己一組 view `tools.scene.cutView`、每次開都置中（裝滿原圖＋圖框的聯集）；右邊預覽切換、倍率、格線、圖框、說明、存檔位置與檔名）。座標一律是原圖像素，對話框內一份 undo（多邊形＋圖框）：
  - **圖框** `fr={l,t,r,b}`＝四邊各往外幾 px（負＝裁掉）：拖圖框外 10 螢幕 px 的 8 個黃色把手（吸整數像素、最少 1×1、不翻面；多邊形畫到一半時把手不畫也不作用，點擊都是加頂點）、右欄上／下／左／右數字欄、「裁到內容」（縮到不透明像素的外框）；顯示新的 `W×H`，圖框外的部分蓋暗，圖框畫黃虛線、原圖邊界白虛線。
  - **切割**（可選）只有手繪（自己一份，不跟紙娃娃共用；互動在 `tools/scene/poly.js` 的 `polyTool()`，prefab 的 hover 外框對話框也用，見 [prefab.md](prefab.md) `hoverPoly`）：點一下加頂點（**吸整數像素**＝像素角落）、點第一點（8 螢幕 px 內）或雙擊閉合、Ctrl＝從上一點出發鎖 45° 的倍數（游標投影到那條線上再吸整數）；閉合後拖頂點、點邊插點；指著頂點按 Del 刪點（閉合時最少 3 點）、沒指著按 Backspace（沒閉合時 Del 也一樣）退一點／解開閉合；Ctrl+Z／Y；滾輪縮放、中鍵平移；Esc／取消＝什麼都不做；畫了沒閉合不能確定；右欄「清掉」＝拿掉整個切割（一步 undo、沒點時反灰、✥／✋ 模式也能按、不換模式），回到只存一張（hover 外框對話框的「清掉」同規則）。
  - **圈起來的＝圈內**，其餘＝圈外；**1px 對齊**：`cutMask()` 掃描線算像素中心 (x+0.5, y+0.5) 在不在多邊形裡（奇偶規則），每個像素只屬於一張、不反鋸齒，`cutPiece()` 把另一邊的 alpha 設 0，兩張疊回去＝原圖。多邊形跟圖框各自獨立，輸出一律是圖框的尺寸（`editPieces()`：先 `framed()` 再切，超出圖框的部分本來就不輸出）。
  - 預覽 `原圖＋圈內｜圈內｜圈外`（記 `tools.scene.cutPreview`）：原圖模式把圈內的不透明像素染藍；倍率 ×8 以上畫像素格線（只畫看得到的那段）。
  - **格線**：「☑ 格線」＋間距（預設 32，記 `tools.scene.cutGrid`），灰線 `rgba(160,160,160,.5)`、鋪滿整個畫布（像素格線只在原圖＋圖框範圍）。`world`＝擺放（`{ax, ay, sx, sy, flip, ox, oy}`）時對齊世界格子（線＝遊戲地圖格子落在圖上的位置，翻面／sx/sy 算進去）：擺設用自己的 x/y、零件用選中的那個實例的錨點＋零件 x/y；角度≠0 或沒有選中這個 prefab 的實例＝從圖片左上角 (0,0) 開始。
  - **Shift 吸格線**（兩種入口都有）：圖框把手＝被拖的邊（角兩軸）吸到最近的格線、切割頂點（新增、拖曳、跟著游標的預覽點）＝吸到最近的格線交點，沒有距離門檻，吸完再四捨五入到整數像素（格線在半像素上時差 0.5px 內）；沒勾格線也吸，按住 Shift 時格線暫時畫出來（`shiftOn`，keydown／keyup／pointermove 更新）。Shift 跟 Ctrl 一起按＝Shift 優先。
  - **模式列**（2026-12-02，**只有 prefab png 零件**，擺設沒有；`cutDialog` 的 `anchor:{place: 零件擺放, base: 實例畫面位置｜null}`）：右欄 `✎ 切割｜✥ 錨點｜✋ 移 png` 三選一（預設切割，`S.mode`）＋「錨點搬了 (dx, dy)」「png 移了 (dx, dy)」各一個「歸零」。錨點／移 png 模式不加頂點、圖框把手不畫不作用，方向鍵 1px（Shift 32，連按一步 undo），Esc 先回切割再按才取消。畫布座標＝原圖在**原本擺放**時的像素，跟世界綁在一起：錨點準星、世界格線不動；png 移了 `M`（世界 px）＝圖、圖框、多邊形、像素格線整層畫在 `off()`（`M` 換成畫布像素，含 sx/sy／翻面／角度），多邊形跟圖框存的還是圖自己的像素（滑鼠用 `img(e)`＝`raw(e)`−off）。
  - **✋ 移 png**：改**這片零件的 x/y**（錨點、其他零件、方塊、pts 不動；同 sandbox 拖選取的零件）。畫布任一處拖＝照拖的距離移（不是跳到點），位移吸整數世界 px（零件原本的小數保留）；Shift＝圖框最近的邊吸世界格線（x 挑左／右、y 挑上／下，各自離最近格線的那條，間距＝對話框的格線間距），沒有世界格線（沒選中實例或角度≠0）＝位移吸 16 的倍數。確定後回傳 `pd`。
  - **✥ 錨點**：搬的是 **prefab 錨點**（同場景分頁的「✥ 編輯錨點」，不是 png 的 ox/oy），內容不動。關著（別的模式）＝橘色準星半透明、只看；錨點模式＝拖準星／點圖任一點＝搬錨點。錨點吸**整數世界 px**（準星換算回原圖，sx≠1 可以落在像素中間；`anchorMap()` 含翻面／sx/sy／角度），Shift＝有世界格線吸半格（兩軸各自吸格線間距 /2 的倍數＝交點、邊中點、格子中心，不另外畫半格線）、沒有（沒選中實例或角度≠0）吸 16px；跟多邊形、圖框、png 位移同一疊對話框 undo；置中範圍把錨點跟移過的圖都算進去；初始位置＝草稿現在的錨點。確定後回傳 `ad`。
  - **寫入**（`cutPart()`，同一步草稿）：`applyEdit()`（圖框補位移、切割）→ 這片（切了＝圈內圈外兩片）x/y 加 `pd` → `shiftPf()`（所有零件／方塊／pts／hoverPoly 減 `ad`），`ad` 累加（儲存時所有實例 +ad，同 prefab.md「編輯錨點」）；**只搬錨點／只移位置**（沒切割、圖框沒動）＝不寫 PNG、不檢查檔名（`names:null`，檔名欄換成「只移了位置：不存圖」）。不畫 prefab 的其他零件。
  - **檔名**：沒切割＝一欄，預設 `<原名>-edit`；有切割＝圈內／圈外兩欄，預設 `<原名>-in`／`<原名>-out`，都是完整檔名可以整個改。有切割時另有「圈內排在 後面｜前面」（預設後面，記 `tools.scene.cutInFront`）。
  - **存檔位置**：預設 textures 圖＝原圖所在資料夾（`texDirOf()` 從圖片清單網址推）、`file:` 圖＝呼叫端給的資料夾；「選資料夾…」在右欄展開 textures/ 的資料夾樹（同擺設「存檔…」的 `folderTree()`），選過的（跟預設不一樣）記 `tools.scene.editDir`，之後一律用它。
- 共用流程 `runCut(o, 標題, file 圖的資料夾, world)`（開對話框、檢查、寫 PNG、更新圖片清單，回傳 `{names, fr, inFront, dir, over}`），擺設 `cutProp(key)`、零件 `cutPart(id, i)` 再各自改資料（`applyEdit()`）；`cutSync()`：蓋掉既有檔就重開 sandbox，不然送 `textures` 補載。
  - 要編的圖（`cutSrc()`）：`file:` 圖先照 `pct` 縮好（同「存檔…」，`imageSmoothingQuality:'high'`），座標對齊縮好後的像素，存的時候不再縮放；textures 圖原尺寸。
  - 檢查（`cutCheck()`，錯誤顯示在對話框、不關）：空白／非法字元、圈內圈外同名、texture key 撞到別的資料夾擋；同資料夾已有＝`confirm` 覆蓋（名字改回原圖＝覆蓋原圖，提示「用到它的地方一起變」）。
  - **內容留原地**（`frameShift()`）：`ox`/`oy` 不動，錨點 x/y 補回圖框造成的位移（取到 0.01）：本地位移 `dx＝(ox×(l+r) − (flip ? r : l))×sx`、`dy＝(oy×(t+b) − t)×sy`，再照 `angle` 轉。圖框沒變＝不動 x/y。
  - 資料：原本那筆＝單張／圈外（`img` 換新、拿掉 `pct`、錨點補位移）；有切割時圈內＝照抄（`depth`／`look`／`off`／`fx`… 全部）的新一筆，「後面」＝插在原本那筆前面（同深度清單前面的在下）、「前面」＝插在後面。兩個沒有任何關聯欄位、各拖各的。
- `cutProp(key)`：場景一筆 undo（PNG 不退），圈內是新 key 的擺設。同深度在 sandbox 誰在上面不保證（不加 container、不處理）。
- `cutPart(id, i)`（prefab png 零件）：
  - `file:` 圖的 PNG 預設存 `textures/prefabs/<prefab id>/`（跟 prefab 儲存時烤 file: 圖同一個地方）。
  - PNG 按確定就寫，零件的變化進**草稿**（按儲存才寫 prefab.json；放棄＝回到沒編的樣子，PNG 留著沒人用、圖片分頁標未使用）。
  - 展開中的表單（`S.part`）跟左鍵選取跟著原本那筆走（圈內插在前面時往後移一格）。
  - 編的途中零件被改了（img 不一樣）＝不改零件，只提示（PNG 已寫）。
  - 格線／✥ 用的實例位置＝畫面位置（存檔位置＋草稿 `ad`）。

## 格線與吸附

- 32×32 格線（`GM.TILE_W/H`），可開關（localStorage）。
- 角色一律吸格子中心。
- 擺設／粒子自由拖，按住 Shift 錨點吸 16px（格子交點＋中心）。
- 游標（`Sandbox._cursor()`，pointermove／down／up、`arm` 時重算）：🎯 指定中＝`crosshair`；拉大小／半徑中照把手；拖曳（角色／擺設／粒子／光源）或中鍵平移中＝`grabbing`；hover 擺設大小把手＝對應雙箭頭、光源半徑把手＝`ew-resize`；hover `_pickAt()` 點得到的（記號藏著、👁 藏著的不算）＝`grab`；其他預設。
- 方向鍵 1px（固定，沒接設定分頁的步進），Shift＋方向鍵一格。

## 日夜

- 工具列第二排：🕒 時間滑桿 00:00～23:59（1 分）、▶／⏸、倍速（每秒走 10／60／240 分鐘遊戲時間）、「自訂環境色」勾選＋色票。
- 時間是 sandbox 的真 `TimeSystem` 時鐘：設 `TimeSystem.time` 再 `emit(0)`；sandbox 在 `TimeSystem.load()` 後第一個註冊自己的環境光（`GameScene.getAmbientColor()`＝`lutAmbient[小時]`，整點換，同遊戲）。木偶不註冊時間（不會扣裝備耐久）。
- 拖滑桿＝即時預覽（`time {t}`，不寫檔），放開才寫場景的 `time`（`'HH:MM'`，等於 `08:00`＝`Record.game_def` 的開局時間就拿掉欄位）。
- ▶ 播放：sandbox 每 100ms 推時鐘、回報 `time {t}` 給分頁（滑桿跟著動），不寫檔；⏸ 把停下來的時間寫進場景。播放中編輯別的東西不會把時間拉回去（sandbox 只在場景檔的 `time` 變了才跳）。sandbox 重開（換底圖、重開鈕）後分頁會再送一次播放狀態。
- 自訂環境色：場景的 `ambient`（`'#rrggbb'`）蓋掉 LUT，時間照走（燈照樣算）；調色票時即時預覽（`ambient {color}`），放開寫檔；取消勾選拿掉欄位。

## 編輯

- 立刻寫檔＋undo（Ctrl+Z／Ctrl+Y），拖曳放開才寫，存檔廣播。

## 版面（三欄，排在「粒子」後面）

- 左：場景清單（只能切換、永遠選一個，選取記 `tools.scene.sel`）＋目前場景物件一層清單（👁 暫藏、Del 刪）；下方 ↶／↷（Ctrl+Z／Ctrl+Y）。見最上面「左欄與放置面板」（2026-11-25 前是 prefab 庫＋可摺的分段樹＋場景新增／改名／刪除）。
- 中：iframe＋工具列（底圖、格線、置中、重置、重開）＋第二排（時間／▶／倍速／自訂環境色）；左鍵選取拖曳、右鍵選單放東西。
- 右：選中物件的屬性；角色下方是動作區。左邊框可拖拉改寬（`data-resize-right`，記 `tools.right.scene`，雙擊回預設 320px），遊戲畫面吃剩下的。

## 實作順序（每步 commit＋`scripts/test/scene-tool.mjs`＋更新本文件）

1. ✅ 骨架：`?sandbox=1` 路由＋`Sandbox` 場景（不存檔）＋`sandbox.json`；分頁殼、iframe、postMessage 協定、場景清單、scenes.json 讀寫＋undo、鏡頭、格線
2. ✅ 角色：放置／拖曳／刪除、裝備覆寫、面向、木偶化
3. ✅ 動作：普攻／技能／走路／被打／倒地／重播／重置、自動補血
4. ✅ 擺設：選圖、全部屬性、吸附、方向鍵（發光後來拆成獨立光源）
5. ✅ 特效：狀態特效、粒子發射點
6. ✅ 日夜＋底圖：時鐘滑桿／播放／自訂色、切現有地圖（濾掉角色）
