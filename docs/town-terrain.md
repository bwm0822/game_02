# Tiled 城鎮地表

從 `game_02.tiled-project` 開啟世界地圖。Tiled 的擴充套件設定須允許此專案的 `extensions/`。在地形集面板選擇 `town-tiles`：

- 「地表」的草地、泥土路使用原生地形筆刷（T），自動選擇四角過渡。
- 「石板路」自動選取或在 `map` 上方建立 `map-1` 圖層，使用地形筆刷繪製。底層草地與泥土仍可獨立修改。
- 工具列的「一般草地 8×8」及「帶花草地 8×8」可點擊或拖曳，切換草地紋理。此設定存於地圖的 `townGrassStyles` 屬性。
- 工具列的「水域地形筆刷」在獨立的 `water` 圖層繪製水域，左鍵畫水、右鍵擦水，自動挑選中央、直邊、內角、外角等 47 種基礎泥岸圖塊及 114 種跨格圓弧銜接圖塊。既有水域也可以用「地圖 → 排列地表材質」重新接岸。

筆刷畫完後擴充套件立即依 `main.world` 的世界座標重選圖塊。草地及泥土以 8×8 格、石板以 4×4 格循環。草地風格以世界座標的 8×8 區塊為單位，地圖邊界處只更動當前地圖內的圖塊。兩種草地的每格接縫相容，因此可在泥土邊緣及地圖邊界混用。

若既有圖層需整張重新排列，使用「地圖 → 排列地表材質」。

## 素材維護

`scripts/towntiles.mjs` 產出 `town-tiles.png` 與 `town-tiles.tsj`，並共用 `extensions/terrainlayout.mjs` 的 tile ID 與排列公式。一般重產素材執行 `node scripts/towntiles.mjs`。有需要整批重排世界地圖及補屋旁石板才加入 `--redistribute`。

水域基礎圖塊使用中央 13 號與 128～173 號，銜接圖塊使用退役素材的空位，編號由 `extensions/waterlayout.mjs` 共用。`scripts/townwater.mjs` 另產出遊戲用 `town-water-cells.png`，內凹與外凸角使用 12px 圓弧。執行 `node scripts/towntiles.mjs --water` 可重產素材並轉換世界地圖現有的水格。

舊版重複的單格地表、過渡格、帶底車轍及多餘泥土變體已移除。圖集內保留透明空位，讓現有牆、地板、水、橋及其他有效圖塊的 ID 不需重新編號。舊 `town-lawn-tiles` 已從地圖和素材清單移除。
