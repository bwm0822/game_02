# 道具編輯器（tools/item）

視覺化編輯 `public/assets/json/item.json`（手寫來源檔，沒有 xlsx）。純 HTML＋JS，`npm run dev` 後開 `/tools/` 的「道具」分頁（殼見 [tools-shell.md](tools-shell.md)）。

## 讀寫

- 專案資料夾由殼選、傳進來（`setAssets()` 自動找 `public/assets`，改名／刪除會多掃 `src/`；無頭測試直接給 `public/assets` 也行，只掃 json）。別的分頁存了 `item.json` 會自動重讀或提示，見 [tools-shell.md](tools-shell.md)。
- Ctrl+S 存檔，整份 `JSON.stringify(items, null, 2)`（沒有結尾換行，跟紙娃娃同格式）；沒改就存檔內容一字不差。
- key 順序保留：改值不動位置、新 key 接在物件最後、清空的欄位整個刪 key，刪完變空的子物件（`cook: {}`）也一起刪。
- 存檔前重新讀檔，跟上次讀／存時的原文比；被改過（例如紙娃娃「存到 item.json」）就問「合併後存檔／直接覆蓋／取消」。合併是**道具層級**三方合併：只有一邊改的取那邊，兩邊都改的以編輯器為準並列出來。
- 存檔前跑檢查，有問題列出來但**只警告、仍然可以存**（暫定值常是故意的）。
- undo／redo（Ctrl+Z／Y，焦點在輸入框時交給瀏覽器）是整份快照，跨道具、只在記憶體。清單上 ● 是未存檔、⚠ 是有警告；有未存檔修改時關分頁會擋。
- 輸入框在 `change`（離開或 Enter）才寫入，一次修改一步 undo。
- 「限定」（`sex`：`m`／`f`，沒寫＝男女都能穿；遊戲 `equip.js` 的 `sexOk()` 擋裝備格、資訊框顯示限男性／限女性）每個分類都預設不顯示，從「加欄位」叫出來。有值時：右欄預覽固定那個性別的人偶、另一顆鈕按不了（不改記住的 `S.sex`）；`equipFor(equip, sex, only)` 不套 `f`（基準數字就是那個性別的），所以 `equip` 框的「加欄位」不列女版（子欄位 `offer(it)`），已經有 `f` 就警告不會用到；`role.json` 裡有性別不符的角色穿著也警告（不擋）。防具總覽多「限定」欄。
- 數字欄（`form.js` 的 `int`／`num`／`nums`，道具／角色／能力／特效共用）是 `type="number"`：↑↓／上下三角形照設定分頁的步進跳（欄位名在 `STEP_OF`／`step` 裡的照 `ST.step()`，其他 int、num 跳 1），空格先從灰字起跳；每一下就寫入，**同一格連按併成一步 undo**（`tools/common/hist.js`：步進前 `arrow(k)`，`doc.js`／能力分頁的 `commit` 用 `take()` 決定蓋掉上一步；焦點／滑鼠到別格、undo／redo 就斷開，打字＋Enter 自己一步）。`createDoc` 的 `start()` 預設先 `ST.load()` 再讀資料。聚焦時滾輪會改值、打了不是數字的字會被當空的（＝刪掉那格），跟試穿一樣。

## 介面

- 左：依 cat 分組的清單（可搜尋 id／名稱，組可收合，見 [tools-shell.md](tools-shell.md) 的 `fold.js`）、＋新道具。
- 表單：依 `schema.js` 畫。顯示的欄位＝基本（lab/cat/icon/gold/des）＋該 cat 建議的＋已經有值的已知欄位；其他已知欄位從「加欄位」叫出來；叫出來還空著的列尾有「刪除」收回去（`form.js` 的 `F.withDrop()`，只動 `S.extra`、不寫檔不進 undo，obj 框內叫出來的子欄位也一樣；分類建議等強制顯示的空列沒有）。
  - `obj` 欄位（equip/drop/light/cook/make/device）是一個框，子欄位之外的 key（`ext`…）放框裡的「其他」JSON。`equip` 比 `drop` 多「後片」（`back`，頭盔後片的 sprite）、「藏頭髮」（`hideHair`：穿著時 `RoleView` 隱藏頭髮，任何裝備欄都有效），「藏手」（`hideHand`：只提供給手套，戴著時藏兩隻手；沒寫＝不藏），「女版」（`f`，scale／x／y，`sex:"f"` 的角色蓋掉基準，空格＝沿用基準、灰字顯示 equip 本身的值）跟「前手腕」「後手腕」（`wristF`／`wristB`，x／y／a；武器的手腕位移，見 [fit-tool.md](fit-tool.md)）。這三個是型別 `nums`＝`form.js` 一排數字（`keys` 決定哪幾格、`hint` 給灰字），只寫有填的 key、全清空或按「刪除」刪掉整個。另有「拿在」（`hand`，下拉 前手（預設）／後手 `"B"`：武器掛哪隻手腕、動畫動哪隻手，如弓；`offer` 只在武器分類的「加欄位」列出；弓的拉弦手不在道具上，是動畫的 `otherKeys`，見 [fit-tool.md](fit-tool.md)）。這六個（女版、後片、藏頭髮、拿在、前後手腕）是選填（子欄位 `opt: true`），每個分類都一樣：沒值就不畫（key 還是算認得，不進「其他」），列在框裡的「加欄位」下拉，選了先顯示空的（記在 `S.extra[id]` 的 `equip.f` 這種 key，不寫檔），有值時列尾有「刪除」（`withDrop` 的 `del`，`nums` 用自己那顆），清空／刪除／取消勾選就藏回去；檢查：不是物件、不是數字、`keys` 以外的 key 警告。
  - 武器的 `anim`（普攻動畫，遊戲見 [fit-tool.md](fit-tool.md)）：選項讀 `anim.json` 的 key（存 anim.json 會重讀），指到沒有的動畫只警告；沒寫＝近戰 `chop`／遠程 `aim`。
  - 可自由輸入又有建議的欄位（list／itemref／tags、材料）不用 `<input list>`（datalist 會拿現有的值篩選，有值時看不到其他選項），改用 `combo.js`：input 加 `data-combo="<datalist id>"`，datalist 只當選項來源；點框或 ↓ 列全部、打字才篩選，選了送 `change` 接原本的 onchange。
  - 框（obj 欄位、效果、其他欄位）點標題列收合，標題只顯示個數；道具第一次畫到時決定預設（array 或超過一個 key 收合），之後記在 `S.open`，改內容不會自己收起來，換道具才重算；按「建立」「＋ 新增效果」會自動展開。
  - effects 一條一張卡片：標題是 `effSummary()` 的一行人話（不是遊戲內說明文字），欄位依 `type` 決定（`EFF_BY_TYPE`），圖示可用選圖器選擇 texture key 或輸入 emoji，schema 沒有的 key 在「額外欄位（JSON）」。
  - 標題列「JSON」鈕切成整筆 JSON 模式（`form.js` 的 `modeBtn()`／`fullJson()`，角色編輯器也用）：表單換成一個 JSON 框，內容是這筆物件本身（不含 id，改名還是用「改名…」），失焦沒錯就整筆換掉（一步 undo、key 位置不動），不是物件也算錯；有錯的草稿 key 是 `#full`，切回表單時警告清單會列出來。模式記在 `S.json`（頁面，換一筆保持，重新整理回表單）。
  - 最下面「其他欄位」是道具層級不認識的 key（`bb` 等）的原始 JSON，JSON 格式錯就不套用。
  - 這三種 JSON 框都是 `jsonedit.js`（透明 textarea 疊在上色的 `<pre>` 上，不用套件）：打字即時解析，只把第一個出錯的 token 標紅；有錯時右上角出現 `[修正]`（`parse()` 的 `err.fix` 有修法：補 `,` `:` 右括號 `"`、裸值／數字 key 加引號、刪怪字元、修數字，一次修一個，走 `insertText` 可 Ctrl+Z，不自動套用）或 `[錯誤]`（修不了，不能按），原因都在按鈕的 title；裸 key 跟結尾逗號不算錯（打 `:` 時裸 key 自動補引號、字串外打 `'` 換成 `"`），失焦沒錯才套用並整理成標準 JSON；有錯就把原文留在 `S.drafts`（重繪不會不見、存檔時警告），換道具就丟掉。按鍵輔助一律走 `execCommand('insertText')`，Ctrl+Z 才退得回去。
  - **摺疊**（2026-12-12，所有 JSON 框）：框外左邊 18px 邊欄，跨行的 `{`／`[` 那行 ⌄（SVG 折線同 VS Code，滑鼠在框上才出現）、點了在 textarea 裡換成替身 `[ … 12 行 ]`（›，一直顯示，點了展開），Alt＝連子孫（Alt 點根＝整個摺成一行／全展開）；藏的原文記在元件裡（`ents`），檢查／套用／草稿一律用展開的原文、行號也是；摺／展開走 `insertText`＝可 Ctrl+Z，每次 input 比對前後文字重算替身位置，復原／重做把同一段放回原位就從 `bats` 救回。整段選取刪／貼＝藏的一起；只動到替身的一部分（游標在裡面打字、Backspace 刪到一半）＝這次不算、那段展開；游標經過不管。錯誤在摺疊裡＝替身標紅不展開，按修正先展開再修。狀態用 `k`＋JSON 路徑記在 localStorage `tools.json.fold`（預設全展開、沒解析錯時重算、不在了的忘掉）；摺／展開讓文字變了但原文沒變＝失焦不套用。
- 右：裝備預覽（表單模式、有選道具才有；總覽時藏起來，中間欄可拖寬，同角色分頁的 `splitter.js`）。用角色分頁的 `previewEl()`（[role-editor.md](role-editor.md)，規則同 `RoleView`：支點、手腕位移、`hiddenParts()`、女角套 `equip.f`），只看不能拖。人偶＝`role.json` 第一個 `kind:"player"` 且 `sex`（缺＝m）符合的角色，只拿長相、`inv.equips` 換成只有這件（現在男＝`wick`、女＝`mary`），找不到就光的 `body-man`／`body-woman`；下面 `男｜女` 切換記在 localStorage `tools.item.sex`，上方標「套在 <角色>」＋女版有沒有 `f`；沒有 `equip` 的道具照畫人偶、標「沒有 equip，不能裝備」。「顯示 ▾」勾「噴發點」畫武器／手持道具的 `equip.tip`（青點；沒寫＝預設上緣中間的虛線空心點），只看。
- **噴發點 `equip.tip`**（2026-12-17）：`equip` 框的選填欄位（只有武器／`CAT_EQUIP` 的「加欄位」列），兩格 u／v＝道具圖上的比例（0,0＝左上，灰字＝預設 0.5／0），存成陣列 `[u,v]`（`form.js` 的 nums 加 `arr:true`：只填一格另一格補預設、`step`＝↑↓ 0.05），不是長度 2 的數字陣列警告；拖點在試穿分頁（[fit-tool.md](fit-tool.md)）。顯示用的是記憶體裡還沒存的道具；`role.json`／`part.json` 唯讀，收到存檔廣播重讀。
- 總覽：依 `TABS` 分頁籤，欄位跟著頁籤變；點標題排序（升→降→取消），雙擊格子直接改，點 icon 開選圖器，點 id 跳回表單。
- icon／sprite 選圖器：`icons.js` 讀遊戲開機載的 `/assets/json/textures.json`（`scripts/textures.js` 產生，見 CLAUDE.md「圖片載入」）＋各 atlas 的 `_atlas.json`，收到 `saved: textures.json` 廣播就重讀並清圖快取（圖網址帶 `?v=` 版本，覆蓋同名 PNG 也會換新）。四種寫法：`sheet:格子`、`atlas:frame`（frame 名稱是字串，`001` 保留前導零）、單張圖 key（檔名）、emoji（不是 ASCII 識別字就當文字）；不再接受路徑。格子數照 Phaser spritesheet 算（margin 只扣一次）。圖走 dev server 的 `/assets/…`，不經資料夾 handle。
- **生成 icon**：表單的 `icon` 欄位（schema 寫 `gen: true`；道具分頁把它換成函式傳給 `fieldInput()`，`form.js` 看到函式才畫「生成…」；總覽表格子沒有）開 `icongen.js` 的對話框：
  - 來源預設 `equip.sprite` → `drop.sprite` → 目前的 `icon`（`pickSrc()`，只收單張圖／sheet 格子／atlas frame，emoji／空的跳過）；目前的 icon 是 `<X>-icon` 而 `X` 是單張圖就拿 `X`（`baseOf()`，免得重做時轉已經轉過的圖）；都沒有＝預覽空的、提示按「換來源…」（`pickIcon()`）。sheet／atlas 用 `frameOf()` 切那一格。
  - 角度／尺寸／佔比%（預設 `ICON_DEF`＝45／100／90，灰字），只記改過的在 localStorage `tools.icongen`，清空＝回預設；即時預覽（棋盤底）；裁透明邊門檻固定 16。
  - 存到來源同資料夾（`pathOf()` 的目錄），檔名預設 `<key>-icon`（sheet／atlas＝`<key>-<格>-icon`）可改；跟別的資料夾的 texture key 撞名擋，同資料夾已有檔問覆蓋。
  - 按「存」：PNG 立刻寫、`POST /__tools/textures`＋廣播＋重讀清單後才關，icon 欄位走 `set()` 進草稿（要按存檔才寫 item.json，undo 只退欄位、PNG 留著）。
- 選圖器版面像檔案總管：分頁是 `textures/` 第一層資料夾（從 url 路徑推，`TREE`），裡面子資料夾在前（點進去，分頁列右邊的麵包屑點回上層）、圖依檔名排；sheet／atlas（標 ▦）點了進格子畫面，攤原圖、用矩形清單（sheet 算格子、atlas 讀 json）做 hover 框選。hover 時底部 info 列（資料夾畫面另有 tooltip）顯示寬高：單張圖 `key　W×H`、sheet 多 `格 w×h，N 格`、atlas 多 `N 個 frame`，格子畫面是 `key:frame　w×h`（那一格的大小）。點單張圖／格子只是選中（反白＋填進輸入框），按「確定」才套用。開啟時直接跳到目前值：sheet／atlas 進格子畫面框住、單張圖進所在資料夾反白、其他開 `icons` 分頁。

## 新增／複製／改名／刪除

- 新道具：輸入 id（英數字、底線、減號）和 cat，套 `template(cat)`，排在**同 cat 最後一個的後面**。
- 複製：`<id>_copy`（重複就加數字），排在原道具後面。
- 改名、刪除前掃 `public/assets` 底下所有 `.json/.world/.tmj/.tsj`（`json/item.json` 除外），id 以獨立單字出現（前後不是 `\w`）在字串值或 key 裡都列出來，所以 `item.raw_meat`、`has:raw_meat:2` 會中、`raw_meat_2` 不會；`icons_atlas.json` 這種同名 frame 也會列，自己判斷。選的是專案根目錄的話再掃 `src/**/*.js` 的行（`src/old` 不掃）；譯文 `public/assets/lang/*.json` 會在掃 `public/assets` 時列出。
- 改名時 item.json 裡的引用（`ITEM_REFS`：種子的 `grow.out.id`；配方在 recipe.json，不歸這裡）一起改，其他檔案只列不改（地圖、其他資料檔的引用自己判斷要不要改）。改名也會讓翻譯的情境 `item.<id>` 變 orphan，到翻譯分頁處理（[lang-tool.md](lang-tool.md)）。
- 刪除不改任何引用，只列出來。

## 檢查（validate）

數字欄位不是數字／該整數不是整數、enum 不認識的值、`ITEM_REFS`（`grow.out.id`）指到不存在的道具、icon／sprite 的 key 沒在 textures.json、sheet 格子超出範圍（圖載完才判斷）、有 cat 卻沒 lab／icon。

## 程式結構

| 檔案 | 內容 |
|---|---|
| `schema.js` | 欄位定義（`FIELDS`、`CAT_FIELDS`、`EFF_FIELDS`、`EFF_BY_TYPE`、`TABS`、`ITEM_REFS`、`template`）、`effSummary()`；遊戲加了新欄位改這裡 |
| `main.js` | item 專屬：檢查、表單（effects 卡片、材料表）、總覽表格子、清單分組、新增 |
| `../common/doc.js` | `createDoc(opt)`：編輯一份 `{id: 資料}` json 的核心（接殼給的資料夾、讀寫、undo、存前三方合併、複製／改名／刪除、掃 assets 引用、快捷鍵），角色編輯器共用 |
| `../common/form.js` | `fieldInput()` 依欄位定義畫輸入框；`createForm()` 的原始 JSON 框、可收合的框 |
| `../common/views.js` | `createViews()` 左邊清單、總覽表、雙擊編輯；`renderDatalists()` |
| `../common/icons.js` | 讀 textures.json、`resolve()`／`check()`／`iconEl()`／`pathOf()`、選圖器 `pickIcon()` |
| `../common/icongen.js` | icon 欄位的「生成…」對話框 `genIcon()`、`pickSrc()`／`baseOf()`／`nameOf()` |
| `../common/iconof.js` | `iconOf()`＋`ICON_DEF`（轉角度、裁透明邊、縮進框），紙娃娃共用 |
| `../common/jsonedit.js`、`combo.js`、`dom.js`、`obj.js`、`style.css` | JSON 框、下拉選單、`h()`／`ask()`、`setAt()`／`merge3()` 等小工具、共用樣式 |
| `../common/fs.js` | 跟紙娃娃、殼共用的 File System Access 工具（`dirStore(app)` 只剩殼在用） |
| `../common/shell.js` | 跟殼的接線：收專案資料夾、存檔廣播、回報未存狀態 |

測試：`node scripts/test/item.mjs`（透過 `window.__ie`，OPFS 當假的 `public/assets`：原樣往返、key 順序、清空刪 key、undo/redo、effects 增刪、未知欄位保留、改名連動與引用掃描、刪除、新增位置、複製、檢查只警告、外部修改合併、textures.json 解析、總覽表、右欄預覽（男女人偶、記住、f 提示、沒 equip、總覽藏起來）、生成 icon（來源順序、`-icon` 拿原圖、檔名、記住／清空數字、PNG 尺寸、undo））；中間欄太窄 JSON 框按鈕會被裁，測試開 1600 寬。

不做的：翻譯（`lab`/`des` 的譯文在翻譯分頁編，見 [lang-tool.md](lang-tool.md)）、裝備疊圖預覽（紙娃娃的事）、改其他 json、自動改外部引用。
