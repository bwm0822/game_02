# 工具殼（tools/）

`npm run dev` 後開 `/tools/`（只支援 Chrome／Edge，File System Access API）。一個網址、上方分頁切換 道具／部位／角色／地圖／試穿／紙娃娃／提示詞／美術清單／能力／特效／粒子／場景／介面／UI 設計／任務／對話／文字／翻譯／圖片／設定，各工具的細節見 [item-editor.md](item-editor.md)、[ui-editor.md](ui-editor.md)、[ui-design-tool.md](ui-design-tool.md)、[role-editor.md](role-editor.md)、[map-tool.md](map-tool.md)、[part-tool.md](part-tool.md)、[ability-tool.md](ability-tool.md)、[fx-tool.md](fx-tool.md)、[particle-tool.md](particle-tool.md)、[scene-tool.md](scene-tool.md)、[story-tool.md](story-tool.md)、[local-tool.md](local-tool.md)、[lang-tool.md](lang-tool.md)、[fit-tool.md](fit-tool.md)、[prompt-tool.md](prompt-tool.md)、[art-tool.md](art-tool.md)、[paperdoll-tool.md](paperdoll-tool.md)、[texture-tool.md](texture-tool.md)。

## 結構

- `tools/index.html`＋`tools/main.js`：殼。分頁列、選專案資料夾、每個工具一個 iframe（`./item/` 等原本的頁面），**第一次點分頁才建 iframe**，之後切分頁只是 `hidden`，工具狀態（未存修改、紙娃娃圖層）都留著。網址 hash 記目前分頁（`/tools/#role`）。
- `tools/common/shell.js`：工具端的接線，`onProject(fn)`／`notifySaved(file)`／`onSaved(fn)`／`setDirty(bool)`／`gotoTab(tab, path)`／`onGoto(fn)`（跳到別的分頁的某個地方：工具 postMessage `{type:'goto', tab, path}` 給殼，殼切分頁再把 `{type:'goto', path}` 轉給那個 iframe，還沒 ready 的先排隊；任務↔對話分頁互跳、翻譯分頁的 ↗ 跳到道具／角色／能力／對話／任務用，道具／角色收 `[id]` 走 `doc.js` 的 `listenGoto()`；部位分頁收 `[部位 id]`、試穿收 `[角色 id, 部位 kind]`）、`notifyPartRenamed(from, to)`／`onPartRenamed(fn)`（部位改名前先廣播，角色／試穿分頁有未存修改時在記憶體跟著改，見 [part-tool.md](part-tool.md)）。
- `tools/common/scrollbar.css`：所有工具共用的深色捲軸（`::-webkit-scrollbar`），`common/style.css` 用 `@import` 引入；紙娃娃不載 `common/style.css`，自己 `<link>` 它。
- `tools/common/fold.js`：左欄分組收合（`createFold()`），**預設全部摺起來**，道具／角色／特效／任務／對話（經 `views.js` 的 `renderList`，分組是 `[標題, ids, key]`）、試穿、部位、圖片（資料夾樹）用；點組標題切換 `▾/▸`、**Alt＋點全部一起**，展開的組 key 記在 `localStorage` 的 `tools.<工具資料夾>.open`；搜尋中全部展開（不改存著的狀態）。摺起來的組裡不留選取：摺的時候取消選擇（道具／角色回總覽表），從別處選到（新增、改名、undo、表格點 id、↗ 跳過來）就展開那組（也記下來）。清單上再點一次選到的那列也是取消選擇。提示詞有自己的摺疊（同樣預設摺起來、記在 `tools.prompt.open`），不用它。`doc.js` 讀檔時原本選的那筆不在了（含第一次打開）就不選、顯示總覽表，不會自動選第一筆把它那組打開；任務／對話的 `pendingGoto()` 在總覽表分支也要呼叫，不然從別的分頁 ↗ 跳過來會沒反應。左欄箭頭 `1.2em`（提示詞、圖片、翻譯各自的 CSS 同大小）。
- `tools/common/splitter.js`：左欄寬度可調，main.js `import '../common/splitter.js'` 就會在 `#left` 後面插一個把手（兄弟元素，`#left` 自己捲動也不會被捲走）；拖拉改寬（80px～60vw）、雙擊回 CSS 預設，寬度記在 `localStorage` 的 `tools.left.<工具資料夾>`，各工具分開記。中間欄加 `data-resize`（試穿／角色／部位的 `#view`）會在它後面再插一個 `.mid-grip`：中間固定寬度、右欄（下一個兄弟）`flex:1` 吃剩下，夾在中間最少 200px、右欄至少留它 CSS 的 `min-width`（試穿 340、角色／部位 300），視窗縮放時重夾（記住的值不變），雙擊回自動，記在 `tools.mid.<工具資料夾>`；右欄沒有子元素（沒選東西）時中間照舊吃滿、把手藏起來（`MutationObserver` 看右欄）。反過來要右欄固定、中間吃剩下（如場景分頁的遊戲畫面），右欄加 `data-resize-right`：把手 `.right-grip` 插在它前面、往左拉變寬（200px～60vw），雙擊回 CSS 預設，記 `tools.right.<工具資料夾>`（右欄要 `box-sizing: border-box`，不然第一次拉會跳掉 padding）。動態建的右欄（特效／粒子的預覽 `.split > .pv`，表單重畫時會被搬走）改呼叫 `export resizeRight(panel, defW, onWidth)`：把手放進欄位裡、絕對定位貼左邊（`left:-11px`，落在 `.split` 的 gap 上），寬度一律寫死（雙擊／沒記過＝`defW`），每次變寬呼叫 `onWidth(w)` 讓呼叫端調畫布（`pvstage.js` 的 `stageSize()`／`resizeStage()`），範圍跟記法同 `data-resize-right`。道具／角色／部位／試穿／提示詞用它；紙娃娃有自己的左右分隔線（見 [paperdoll-tool.md](paperdoll-tool.md)），不載。
- 工具頁不在 iframe 裡（直接開 `/tools/item/`）時沒有資料夾來源，頂端顯示「要從 /tools/ 開」；頁面照常初始化，`window.__ie`／`__re`／`__pd` 還在，無頭測試靠這個直接開工具頁、把 OPFS 假資料夾丟給 `setAssets()`／`setRoot()`。

## 專案資料夾

- 殼只讓人選 **專案根目錄**（game_02，要有 `public/assets/json/item.json`），handle 存在 IndexedDB `tools`（key `root`），Chrome 重開後按「重新授權」。各工具以前各自的 IndexedDB（`item`／`role`／`paperdoll`）不再使用。
- 交接：iframe 載入後 `postMessage({type:'ready'})` 給殼，殼回 `{type:'project', dir}`（handle 可以 structured clone；同 origin，殼授權過工具就能直接用）。殼重選資料夾時會再送給所有已載入的 iframe。
- 各工具往下找：道具／角色／能力／特效／試穿 `public/assets`（改名／刪除會掃 `src/`）；紙娃娃遊戲資料 `public/assets`、工作資料夾固定 `images/`（沒有就在狀態列提示）。

## 更新圖片清單

殼上方的「更新圖片清單」：`POST /__tools/textures`（`vite/config.dev.mjs` 的 `tools-api` plugin，server 端直接呼叫 `scripts/textures.js` 的 `run()`），成功就廣播 `{type:'saved', file:'textures.json'}`，各工具的選圖器（`icons.js`）重讀；分頁要重畫接 `IC.onReload(fn)`（重讀完才呼叫），別在 `onSaved` 收到 `textures.json` 就畫，那時清單還是舊的；失敗（撞名、格子衝突…）把錯誤顯示在狀態列，不寫檔。不用專案資料夾。遊戲要重新整理才會載到新圖。

平常不用按：`tools-api` 也掛 `server.watcher`，`textures/` 底下（不含 `.tbd/`、`minimap/`、`maps/`）的圖／`_sheet.json`／`_atlas.json` 新增、刪除、修改時 debounce 300ms 跑 `run()`，結果用 vite ws 自訂事件 `tools:textures` 推給殼（`import.meta.hot.on`），殼照按鈕的流程廣播。`run()` 回報 `changed`，清單內容沒變就不寫檔、狀態列不吭聲，但仍廣播讓選圖器重載被覆蓋的圖。按鈕留著當備援。場景分頁收到 `textures.json` 不重開 iframe，sandbox 只補載新 key（見 [scene-tool.md](scene-tool.md)）。

同一個 watcher 也看紙娃娃的工作資料夾 `images/`：`.png`、`.pdproj.json` 新增／刪除／修改跟資料夾新增／刪除，debounce 300ms 推 `tools:images` `{dirs, changed}`（相對 `images/`；`dirs` 是要重列的資料夾＝變動的上一層，`changed` 是內容改了的檔），紙娃娃自己 `import.meta.hot.on` 收（不經過殼），見 [paperdoll-tool.md](paperdoll-tool.md)。

## 存檔廣播與未存檔

- `BroadcastChannel('tools')`，訊息 `{type:'saved', file}`，`file` 是 `public/assets/json` 底下的檔名。發送：`doc.js` 存檔後、紙娃娃自動模式「存到 item…」寫了 `item.json` 後。
- 接收（`doc.js`）：是自己的檔且沒有未存修改 → 自動重讀；有未存修改 → 彈警告，存檔時照舊三方合併。角色編輯器另外在 `item.json` 存過時重抓唯讀參考資料（`loadRefs()`）。紙娃娃每次存都現讀 json，不用聽。
- 工具用 `setDirty()` 把未存狀態回報給殼（道具／角色＝`isDirty()`，紙娃娃＝專案標題有沒有 `*`），殼在分頁標籤加 ● 並統一處理關頁警告（`doc.js` 自己的 `beforeunload` 拿掉了；紙娃娃變形／像素模式中的那個還在）。

## 狀態列與警告

- `tools/common/dom.js`：**`status(msg)`**＝寫頁面底部狀態列（成功、進度、提示、沒東西可做、使用者取消）；**`showWarn(msg)`**＝警告，彈模態視窗（JS 自己建 `#dlgWarn`，不靠頁面 HTML；標題「⚠ 警告」、「知道了」／Enter／Esc 關），也寫狀態列；開著時再來的接在同一個視窗往下列，關掉後下一條重新開、舊的清掉。2026-12-02 起所有工具照這個分（紙娃娃原本的原生 `alert()` 也換掉了；`confirm()`／`ask()` 是詢問不動）。
- 算警告的：操作失敗（寫檔／讀檔失敗、`catch` 到的 `e.message`）、被擋下（撞名、有人在用不能刪、還沒選東西、還沒有場景）、輸入不合法被退回（id 格式、要是數字）、做了但要注意（別分頁存過會合併、其他檔案還有引用、src 要手動改、新圖要更新清單、路網有警告）、做一半沒做（零件變了沒改、PNG 已寫）；同一句有時是成功有時帶警告的就照條件選 `(cond ? showWarn : status)(msg)`。
- 不是警告的：已存／已改名／載入中／統計、「沒有修改」「沒有可以退的」「沒有 new 的列」、取消、固定的操作提示（例如「Tiled 開著這張圖要重新載入」）。
- 無頭測試（`navigator.webdriver`）不彈，記在 `window.__warns`（狀態列照寫，舊的檢查不用改）；要測彈窗本身先設 `window.__warnModal = true`。

測試：`node scripts/test/tools.mjs`（OPFS 假專案丟給殼，驗證各分頁拿到資料夾、lazy 載入、hash、存檔廣播重讀／提示／合併、圓點、單獨開的提示、警告彈窗）。
