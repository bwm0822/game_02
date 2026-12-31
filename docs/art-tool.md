# 美術清單（tools/art/）

殼的「美術清單」分頁，排在提示詞後面。列出重畫／新做需要哪些 prefab、哪些圖檔、圖檔分幾張生，並對照遊戲現況顯示進度。**只是規劃清單，不改 `prefab.json`、不搬圖檔。**

第一份內容是 2026-12-31 的城鎮重構：52 個 prefab（31 個換圖、21 個新做）、72 張圖、12 個生圖分組。

## 檔案

`tools/art.json`（手寫／工具寫，進 git，遊戲不讀）：

```json
{
  "style": "整份共用的畫風（提示詞的 {style}）",
  "sheets":  {"<id>": {"lab", "cols", "rows", "des", "prompt?"}},
  "images":  {"<texture key>": {"lab", "sheet", "w", "h", "use", "old?", "des"}},
  "prefabs": {"<prefab id>": {"lab", "grp", "mode", "usage", "grid?": [寬, 高], "imgs": ["<texture key>"], "des?"}}
}
```

- `sheets`＝生圖分組，一組一次生成一張圖，再用紙娃娃「分離」拆開。
- `prompt`＝這組的生圖提示詞範本，`compose()` 代換 `{name}`、`{file}`（`town-<分組 id>-sheet`）、`{cols}`、`{rows}`、`{style}`、`{list}`（組裡每張圖的名稱、key、大小、畫什麼，照順序編號）；分組表單下方看組合結果、複製提示詞／存檔指令。**不用提示詞分頁**（主人指定）。
- `images` 的 key＝新圖要存的檔名（texture key），不能跟現有的圖撞名；`w`／`h` 單位是格（32 px）；`old`＝現在用的圖（`key`、`sheet:格子`），沒寫＝全新的；`use`＝`prefab`／`tile`（地圖圖塊）／`role`。**同一組裡的順序＝`images` 裡的先後**。
- `prefabs` 的 `mode`＝`redo`（換圖）／`new`（新做）；`grid` 沒寫＝不佔格。

## 進度與檢查

進度不存檔，每次現算：

- 圖檔：`textures.json` 有這個 key＝圖已到。
- prefab：`prefab.json` 同 id 的 png 零件用齊 `imgs` 列的圖＝已換新圖。圖到齊但還沒換，顯示「圖齊了，還沒換／還沒建」。

⚠ 只提醒、不擋存檔：引用的圖不在清單、標「換圖」但 prefab 不存在、usage 不認識、舊圖找不到、沒有分組、沒有大小、沒有 prefab 用到、分組裡的圖超過格數。

## 畫面

- 左欄：`Prefab｜圖檔｜生圖分組` 切換、搜尋、篩選（還沒完成／已完成／新做的／有問題的）、分組摺疊（`fold.js`）。
- 右欄：沒選＝總表，選了＝表單；名稱都是連結，可以在三種資料間互跳。
- id 改名會連引用一起改；圖檔、分組還有人用時不能刪。
- 分組表單照欄數排出格子，←／→ 換順序，「複製名稱表」貼到紙娃娃「分離」。
- Ctrl+S 存檔、Ctrl+Z／Y 復原重做；檔案被外部改過時以每一筆為單位合併。

測試：`node scripts/test/art.mjs`（`window.__art`；讀真的 `tools/art.json` 檢查沒有警告，行為用固定資料測）。
