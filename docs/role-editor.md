# 角色編輯器（tools/role）

視覺化編輯 `public/assets/json/role.json`（手寫來源檔，沒有 xlsx）。`npm run dev` 後開 `/tools/` 的「角色」分頁（殼見 [tools-shell.md](tools-shell.md)）。核心跟道具編輯器共用 `tools/common/`，讀寫／undo／合併／收合框／JSON 框／combo 的行為都一樣，見 [item-editor.md](item-editor.md)，這裡只寫角色專屬的。

## 讀寫

- 專案資料夾由殼給（專案根目錄，自動找 `public/assets`），改名／刪除會一起掃 `src/`。
- 參考資料走 dev server（不經資料夾 handle）：`item.json`（道具名、裝備圖）、`part.json`（部位）、`ability.json`（技能）、`navgraph.json`（作息的地圖／目的地）、`com_ai.js?raw`（性格）。殼裡別的分頁存了 `item.json`／`part.json` 會自動重抓、`textures.json` 會重畫；其他的改了要重新整理頁面。`part.json` 只有部位選圖器的改名／刪除會寫（經資料夾 handle）。
- 也讀 `tools/settings.json`（`portrait`，由頭+髮產生頭像的尺寸／%）。
- 存檔前三方合併（別的分頁像試穿也會改 role.json），合併是角色層級。

## 介面

- 左：清單是兩層樹，外層是固定的 `kind`（玩家、NPC、盜賊、怪物、動物、頭目、無分類，`schema.js` 的 `KINDS`，帶範本／欄位／分頁等行為，不能在介面增刪），裡層是子分類 `grp`（自由文字、可以中文，只給工具分組，遊戲不讀、不翻譯；舊的 NPC `loc` 已經搬成 `grp`，表單看到殘留的 `loc` 會警告）。沒有 `grp` 的角色直接列在 kind 底下、排在子分類前面；兩層都可收合（見 [tools-shell.md](tools-shell.md) 的 `fold.js`，子分類的 key 是 `<kind>:<grp>`），選到的角色會連上層一起展開。巢狀是 `views.js` 的 `treeEls()` 的 `opt.sub`（`renderList()` 也走它，道具等分頁不傳就照舊一層），角色的兩層分組由 `schema.js` 的 `roleTree()` 產生，試穿分頁也用同一份（只看不改）。`kind` 遊戲只讀 `player`（新遊戲選角面板列出的可選角色，`DB.playerIds()`，順序照 role.json）。
- 子分類清單**不另外存**，從角色的 `grp` 收集（照第一次出現的順序，`grpsOf(kind)`）：
  - kind 標題右鍵「新增子分類…」（`newGrp()`）：先開一個空群組，只在記憶體（`S.grpNew`），放進角色才寫進 role.json，重新整理就沒了；同 kind 撞名擋、空白擋。
  - 子分類標題右鍵「改名…」（`renameGrp()`）：裡面的角色一起改（一步 undo）；改成同 kind 已有的名字先問「合併」。「刪除…」（`removeGrp()`）：角色留著、`grp` 清掉退回 kind 底下（先問、一步 undo），空的直接拿掉。
  - 把角色列拖到同 kind 的子分類標題＝改 `grp`、拖到 kind 標題＝清掉（`dragRole()`／`dropRole()`，同能力分頁：拖超過 4px 才算、吃掉接著的 click）；拖到別的 kind 標紅擋住（改 kind 要到表單）。
  - 表單「基本」段的「子分類」欄（combo 列同 kind 的），寫入時 `grp` 沒有的話插在 `kind` 後面（`putGrp()`）；在表單／總覽表改 `kind` 會一起清掉 `grp`（`setKind()`，一步 undo；整筆 JSON 模式不連動）。
- 表單（`schema.js`）分「基本／戰鬥／外觀／物品／作息」幾段，點段標題收合：**預設全部收合**，開關記在頁面的 `S.secOpen`（換角色保持，不存 localStorage）；標題寫有值的欄位數，段裡有檢查警告標紅 ⚠（`validate(id, keys)` 的 `keys` 跟警告一一對應欄位 key）；「加欄位」會展開那段；標題列有「全部展開／全部收合」。段裡的小框照原規則收合，「其他欄位」框一律預設收合。
- 「JSON」鈕切成整筆 JSON 模式（跟道具編輯器共用，見 [item-editor.md](item-editor.md)），右邊預覽照樣更新。
- 預覽在第三欄 `#right`（只有畫布那層捲、選項列固定在下面，最少 300px；總覽表／沒選角色時清空藏起來），中間欄跟它之間的把手可拖寬（`splitter.js` 的 `data-resize`，見 [tools-shell.md](tools-shell.md)）。
- 段內欄位：顯示的欄位＝基本＋該 kind 建議的（`KIND_FIELDS`）＋已經有值的，其他從「加欄位」叫出來；叫出來還空著的列尾有「刪除」收回去（`F.withDrop()`，只動 `S.extra`、不寫檔不進 undo）。遊戲沒在讀的 `stats`/`states`/`weapon`/`type` 不在 schema 裡，放最下面「其他欄位」原樣保留。
  - 性格 `style` 的選項從 `com_ai.js` 的 `wTBL` 解析（註解掉的不算，行尾註解當說明），不在表上的會警告「遊戲會當成 passive_fighter」。走位 `tactic`、同夥 `clan` 見 [ai-architecture.md §6b](ai-architecture.md)；角色自己的 `effects`（普攻附加）目前在「其他欄位」編 JSON。
  - 物品欄：`inv.storage.capacity`（-1 = 無限）、`inv.storage.items`（道具格子，有數量）、`inv.equips`（裝備格子）。**保留原寫法**：字串留字串，數量改成不是 1 才變 `{id, count}`；物件留物件。格子打 id 有道具清單可選，不存在的道具格子標紅。裝備格子的建議是 `dl-equips`（只列有 `equip`、`sex` 符合角色的，`sexOk()`），穿著性別不符的標紅＋檢查警告。
  - 加道具：每排最後的「＋」開 `tools/common/itempick.js` 的 `pickItem()` 對話框（道具／裝備兩排共用，裝備排同 `dl-equips` 只列有 `equip`、性別符合的）：頁籤＝全部＋12 個 `CAT`（`CAT_NAMES`，帶數量、0 個反灰）＋無分類（有沒寫 `cat` 的道具才出現），每次開都停在全部；格子＝48px icon＋`lab`（滑鼠停著 id／分類／價格），順序照 item.json，已在這排的標數量；搜尋框比對 id／`lab`、只篩目前頁籤、頁籤數字跟著變，Enter 只剩一個就選它。點一下＝加進去並關窗，Ctrl＋點＝加進去不關（連續加）；道具排點到已有的那格數量 +1（字串變 `{id, count}`），裝備排照樣多一格；每點一次一步 undo。點格子的 icon＝同一個對話框換成別的道具（保留數量、不能連續加）；格子的 id 輸入框跟建議照舊。部位的 combo 跟選圖器也只列 sex 符合的，目前用著不符的保留、選圖器標 ⚠、欄位旁 ⚠＋檢查警告。
  - 部位（「外觀」段的身體／鞋子／衣服／頭／頭髮／手，`type: 'part'`）：寫 `part.json` 的 id（部位的圖跟擺放都在 part.json，見 [paperdoll-tool.md](paperdoll-tool.md) 的「部位 pool」）。欄位是縮圖＋id 輸入框（combo 只列同 kind）＋「選…」：pool 選圖器（`pickPart()`，`#dlgPart`）照 kind 列條目，第一格「無」（清掉），hover 看幾個角色在用，點一下就選。選圖器裡右鍵條目：
    - 改名（`renamePart()`）：新 id 只能英數字／底線／減號、不能撞名；`part.json` 立刻寫（位置不變、sprite 不變），role.json 裡用到的角色一起改（一步 undo）並馬上存檔，兩邊才不會對不上。確認框另列 `src/`、`tools/`、`scripts/` 裡寫死的 id（只列不改）。
    - 刪除（`deletePart()`）：還有角色在用就擋（列出是誰）；PNG 不刪，到「圖片」分頁搬到 .tbd。
    - 這兩個的邏輯在 `tools/common/part.js`，部位分頁也用同一份（見 [part-tool.md](part-tool.md)）。部位分頁改名會直接寫 role.json：這裡有未存修改時收到 `partRenamed` 廣播先在記憶體改引用，存檔合併才不會被舊 id 蓋回去。
  - 頭像 `icon` 旁邊的「由頭+髮產生」（`genPortrait()`，角色沒有頭／頭髮就停用）：`tools/common/portrait.js` 的 `portraitOf()` 把頭、頭髮（`partFor()` 查條目，女角套 `f`）照遊戲擺放疊起來——PNG 原尺寸畫，scale 最小的那張 1:1、其他照比例放大，可以轉角度——裁到不透明範圍（alpha ≥ 16），等比塞進 `portrait.size`×`size` 的 `fill`%（設定分頁「角色頭像」，可以超過 100、超出的裁掉）置中，寫 `textures/roles/portraits/portrait-<id>.png` 並把 `icon` 改成它（一步 undo，要自己存 role.json）。icon 原本不是它而檔案已經在 → 先問覆蓋；`portrait-<id>` 是別的資料夾的 texture key → 擋。dev server 監看 `textures/` 會自動更新圖片清單。
  - 作息：上面是 24 小時時序條（右鍵插入／改目的地／類型／刪除、拖邊緣改時間，見 [schedule-tool.md](schedule-tool.md)），下面**只顯示選中那筆**的卡片（沒選＝灰字），標題是一行摘要（有類型就加在前面）、`×` 刪除（前後同目的地合併）；標題下一行 `走：出發（N 分）　待：抵達 ~ 訖（停多久）`，三個時間都能點來改；欄位是 類型、目的地（按鈕＝分層選單，沒有地圖欄）、活動。以下時間選擇器的說明照舊（卡片的時間欄改成那一行的三個時間）。時間分「出發 HH:MM／抵達 @HH:MM」，時間欄是 `tools/common/timepick.js` 的 `timePick(k, value, pick)`（不能打字：點「時」或「分」彈出 5 格選單＝目前值在中間、上下各兩格，時 00–23、分 00–59 一格 1、都循環；滾輪一格 ±1 **滾就寫**、連續滾併成一步 undo（`hist.js`，選單格子的 `data-k` 跟 `H.arrow(k)` 同一個，打開時拿掉焦點免得重畫還原焦點斷開；點時／分要 `preventDefault` 免得同 `<label>` 的出發／抵達下拉搶焦點）；點格子寫入並關閉、點外面／Esc 關（不還原）；空的顯示 `--:--`、壞值紅字，都從 08:00 起算、選了就寫成合法 HH:MM；在 `<dialog>` 裡選單掛進 dialog 才不會被 modal 擋）；地圖、目的地的選項來自 `navgraph.json`（節點 key `地圖:物件`），目的地只列該地圖的物件；活動選巡邏才出現路線（逗號分隔、可重複）跟停留。路網沒有的地圖／物件、時間格式錯、巡邏沒 route 都會警告（新地圖要先跑 `node scripts/navgraph.js`）。
- 右側上方「外觀｜作息」切換：作息＝地圖上看／改行程，見 [schedule-tool.md](schedule-tool.md)。
- 右側「外觀」是靜態合成預覽（`preview.js`）：照 `RoleView` 的規則畫——部件放在錨點 +(x, y)（畫布原點＝大概範圍 `FIG` 的中心，錨點在它下面 16）、origin `(ox ?? 0.5, oy ?? 1)`、`scale`、角度 `a`，依 depth 疊（body 0、shoes 0.2、靴 0.5、cloth 0.7、胸甲 1、後片 1.5、head 2、hair 2.5、頭盔 3、武器 4、handF 5、手套 6，handB 跟後手套在 body 後面，同遊戲 `flatDepth()`：支點節點裡的攤成「節點 depth＋節點裡 depth/100」）；部位照 id 查 `part.json`、裝備從 `inv.equips` 查 `item.json` 的 `equip`（照角色的 `sex` 用 `partFor()`／`equipFor()` 套 `f`，同遊戲），被裝備藏掉的部位不畫（`hiddenParts()`：`hideHair` 藏頭髮、任何護甲藏衣服、任何靴子藏鞋子）。`sex`（`m`／`f`，空＝男）在「外觀」段，玩家／NPC／盜賊預設列出；在表單改性別時標準身體 `body-man`↔`body-woman` 跟著換（`setSex()`，一步 undo），專屬身體跟其他部位不動（不符的沿用 ⚠／標紅／檢查警告），整筆 JSON 模式不連動。黃十字是錨點，綠／藍框是佔格 grid／互動區 zone（相對錨點的 `{x,y,w,h}`，見 [anchor.md](anchor.md)），這些跟支點十字收在「顯示（N）▾」下拉多選（`tools/common/showmenu.js`，預設全不勾，記在 `localStorage` 的 `tools.preview.show`，跟試穿共用；沒有 `opt.pivots` 的預覽三個支點反灰、沒勾的支點不畫也拖不動）。可切換裝備、翻面、藏頭／頭髮（`tools/common/headhide.js`，勾＝顯示，只藏 `head`／`hair`（含後片），帽子頭盔不藏，只影響預覽，記在 `localStorage` 的 `tools.preview.hide`，道具／角色／試穿共用；部位分頁的人偶只有身體＋那一筆，傳 `noHide` 不放勾選、全部照畫）、縮放平移（`tools/common/panzoom.js`，同紙娃娃：畫布鋪滿 `.cvbox`、照 `devicePixelRatio` 開，滾輪以游標為中心 ×1.2、按住中鍵拖曳平移（擋掉 Chrome 自動捲動），倍率欄 0.1～20、「置中」＝原點回中央、倍率剛好裝下 `frameOf()`（FIG 加一圈）；view `{zoom, ox, oy}`＝原點在畫布中心＋偏移，每頁預設一組 `V`、同頁預覽共用、換條目不動，記在 `localStorage` 的 `tools.preview.view.<工具>`，沒記過第一次畫時置中；要另外一組用 `createView(key)`，`panzoom()`／`zoomField()`／`centerBtn()`／`setZoom()`／`center()` 帶 view（作息地圖每張圖一組）；棋盤格是螢幕座標、不跟著縮放）、底色（顏色選擇器＋「棋盤格」恢復，記在 `localStorage` 的 `tools.preview.bg`，同頁的預覽一起換；部位分頁的合成也是這支）。不播動畫、不打光。
- 總覽：全部＋6 個 kind 共 7 頁，欄位可以是 `ratio.str` 這種路徑（盜賊／怪物／動物／頭目列 `level`＋五圍比例）；kind 分頁都有「子分類」欄（雙擊改）跟子分類下拉篩選（全部／無子分類／各子分類，`S.grp`，換分頁重置；「全部」頁沒有）。

## 新增／複製／改名／刪除

- 新角色：輸入 id 跟 kind，人形範本（玩家／NPC／盜賊，`HUMAN_KINDS`）多選性別（預設男，男不寫 `sex`），套 `template(kind, sex)`（人形放標準身體＋`handF`／`handB`，獸形照舊＋該 kind 常用欄位）；子分類預設帶目前選的角色的（同 kind 才帶），有子分類排在同子分類最後、沒有排在同 kind 最後；要照現有角色改就用「複製」。
- role.json 裡沒有角色互相引用的欄位，改名只動 key；其他地方（`story.json` 的 who、`dialog.json` 的 NPC key、Tiled 地圖、`src/` 寫死的 id…）只列不改。改名會讓翻譯情境 `role.<id>` 變 orphan，到翻譯分頁處理（[lang-tool.md](lang-tool.md)）。

## Tiled 三件組（2026-12-09，`roletiled.js`）

比照 prefab（[prefab.md](prefab.md) 第 5 步），每個**非玩家**角色自動產生，讓角色能像 prefab 一樣在 Tiled 拖進地圖：

- 縮圖 `textures/roles/thumbs/role-<id>.png`：照遊戲第一眼的樣子合成（`partsOf(r, items, parts, true)`＝部位＋身上裝備＋手上的，面向預設方向），1:1 遊戲單位。
- `tilesets/roles.tsj` 一個分頁，一人一格（tile id 一旦給了不換，地圖裡的 gid 才不會跑掉）；`templates/roles/<id>.tj`（`type:"npc"`、屬性 `id`＝`RoleId`、寬高＝縮圖）。三件組的讀寫跟 prefab 共用 `tools/common/tiledset.js` 的 `tiledSet()`。
- role.json 的 `thumb:{x,y,w,h}`＝縮圖框相對錨點，遊戲／地圖分頁用它從 Tiled 物件左下角反推錨點（規則見 [anchor.md](anchor.md)「Tiled 的角色物件」，`frameOf()`／`cellsFor()`）。表單不顯示（「其他欄位」也不列），標題列「⟳ Tiled」的 hover 看得到。
- **什麼時候產生**：存檔時（`opt.beforeSave`／`afterSave`）改過的角色自動重產；標題列「⟳ Tiled」＝這個、工具列「⟳ Tiled 全部」＝全部非玩家（都會一起存檔）。部位／試穿／紙娃娃改了長相不會自動重產，要按 ⟳。畫不出來（圖讀不到／全透明）的列在警告裡。
- **框的左／下變了**：地圖上用這個 template 的物件反向挪同樣的格數（`shiftMaps()`，錨點不動、照 Tiled 排版寫回），狀態列列出改了哪些地圖、提醒 Tiled 開著的要重新載入。地圖寫了就寫了，不在角色分頁的 undo 裡。
- **改名**：除了地圖／template 的 `id`，template 檔名、地圖裡的 template 路徑、縮圖 png、tsj 那格的圖一起改（`TS.rename()`）。**刪除**：地圖在用擋（自己的 template 沒地圖在用不算），沒在用就存檔時三件組一起刪。**改成玩家**：地圖在用擋存檔；沒在用拿掉三件組＋`thumb`，改回來重產。
- 一次性遷移（`migrate()`，2026-12-09 已跑）：地圖上舊 template／點物件的角色換成新 template、錨點不動；舊的 `npcs.tsj`／`animals.tsj`／`monsters.tsj`、手做的 role template 刪了（png 還有部位在用，留著）。

## 檢查

`lab`、數字／布林型別、kind、style、sprite／icon 在 textures.json、部位 id 在 part.json 而且 kind 對、`meat`/`skin`/`loot`/物品欄／裝備的道具存在（裝備還要有 `equip`）、物品數超過容量、技能存在、作息（上面）。只警告不擋存檔。

## 程式結構

| 檔案 | 內容 |
|---|---|
| `schema.js` | 欄位定義（`FIELDS`、`SECTIONS`、`KIND_FIELDS`、`STYLES`、`TABS`、`DEPTH`）、`template()`、`schSummary()` |
| `preview.js` | 靜態合成預覽 `previewEl(role, items, parts, {pivots, alpha, noHide})`、`partsOf()`（特效工具也用）、`fillBg()`／`frameOf()`（試穿也用）；縮放平移交給 `panzoom.js`，支點 hit-test 的 `geo.vc`＝原點在畫布上的位置換成世界單位 |
| `main.js` | 檢查、表單（物品欄格子、作息卡片、部位選圖器、由頭+髮產生）、子分類（新增／改名／刪除／拖曳／右鍵選單）、清單分組、總覽表、新增 |
| `schedmap.js` | 右欄「作息」地圖（[schedule-tool.md](schedule-tool.md)） |
| `roletiled.js` | Tiled 三件組：`renderRole()`（合成＋框）、`syncRole()`、`shiftMaps()`、`migrate()`、`TS`（`tiledSet()`） |
| `role.css` | 預覽、右欄分頁、分段標題、道具格子、部位選圖器、拖曳 ghost／右鍵選單 |
| `../common/portrait.js` | 頭＋頭髮合成頭像 `portraitOf()` |

測試：`node scripts/test/role.mjs`（OPFS 當假的專案根目錄，含 `src/`：原樣往返、段落收合、整筆 JSON 模式、根目錄模式、物品欄寫法保留、加道具對話框（頁籤／搜尋／Ctrl＋點／+1／裝備篩選／點 icon 換道具）、作息增刪與檢查、預覽有畫出部件與裝備、女角套 equip.f、改名掃 assets/src、新增範本、分組、總覽與子分類篩選、子分類右鍵／新增／撞名／拖曳／改名合併／刪除／改 kind 清掉／新角色帶子分類、合併）、`node scripts/test/role-tiled.mjs`（Tiled 三件組：框規則、全部重產、遷移錨點不動、框變了挪物件、改名、刪除、改成玩家）、`node scripts/test/role-part.mjs`（部位欄、選圖器只列同 kind／無／取消、改名連帶存 role.json、撞名擋、刪除有人用擋、由頭+髮產生的尺寸與覆蓋確認、沒頭的角色停用）。

不做的：翻譯（`lab`/`des` 的譯文在翻譯分頁編，見 [lang-tool.md](lang-tool.md)）、改其他檔案的引用、預覽動畫／打光、調零件擺放（用試穿分頁調數字，見 [fit-tool.md](fit-tool.md)）、新增部位條目（紙娃娃「存到 pool…」或部位分頁）。
