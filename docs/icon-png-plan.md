# Unicode icon 改成 PNG：討論紀錄

狀態（2026-12-28）：規劃、PNG 顯示支援、emoji 檢查、生圖及遊戲內引用替換已完成。83 張 PNG 均已納入圖片清單及遊戲引用。

專案是 Phaser 3＋Vite 的 2D RPG，程式在 `src/`，資料在 `public/assets/json/`，圖在 `public/assets/textures/`。整體規範見根目錄 `AGENTS.md`。

## 已定案

### 1. 範圍

換掉：

- **A 資料 icon**：技能、狀態效果、特效圖、投射物
- **B 介面按鈕**：主選單列、確認／取消、分頁、設定頁
- **C 頭上冒的、夾在文字裡的**

不換：

- 幾何符號 `☐ ☑ ▸ ▾ ■ □ ▶ ◀ ✔`：留作文字，跟著文字的顏色和大小
- 除錯面板的文字、console 輸出（如 `✅ ❌ ★`）、程式註解裡的符號
- 道具本身的 icon（含 `key_0000`、`lockpick` 與既有 `icons:<格子>`）。道具附帶的 `effects[].icon` 屬於狀態效果。

### 2. 圖的來源

全部換成新圖，不拿現有的 `icons.png` 格子頂替。

### 3. 畫風照作用分 4 組

每組一份共用提示詞。同一個概念在不同組是不同的圖，例如火在技能、狀態、特效各有一張。

| 組 | 用在 | 畫風 |
|---|---|---|
| 1 技能 | 技能 icon | 滿版方形插畫，有底色和氛圍 |
| 2 狀態 | 狀態效果 icon、頭上冒的 | 透明底、粗輪廓、高彩度，縮很小也看得懂 |
| 3 介面 | 按鈕、分頁、文字裡夾的 | 單色剪影，由程式上色 |
| 4 場景 | 投射物、場上特效 | 透明底，跟現有武器／道具同畫風 |

### 4. 流程

分批替換。先讓程式各處都支援 PNG 並保留 emoji 顯示，再準備 4 組共用提示詞。每完成一組圖片便替換該組，開發期間遊戲仍可正常運作。

### 5. 檔案格式與命名

每張圖為獨立 PNG，存於 `public/assets/textures/` 下，檔名帶組別前綴以避免 texture key 撞名。

| 組 | 資料夾 | 檔名範例 |
|---|---|---|
| 技能 | `icons/ability/` | `ab-fireball.png` |
| 狀態 | `icons/status/` | `st-poison.png` |
| 介面 | `icons/ui/` | `ui-bag.png` |
| 場景 | `fx/` | `fx-fireball.png` |

### 6. PNG 尺寸

| 組 | 輸出尺寸（px） |
|---|---|
| 技能 | 128×128 |
| 狀態 | 64×64 |
| 介面 | 64×64 |
| 場景 | 128×128 |

實際顯示尺寸由遊戲控制。

### 7. 戰鬥特效

施法、投射物及命中特效的 `img` 與 `ability.icon` 獨立。明確設定 `img` 時顯示指定圖；缺少或留空時不畫技能 icon，粒子與武器動畫依原本設定播放。配合分批流程，在替換技能圖之前先完成此調整及需要的場景特效圖。

### 8. 介面剪影配色

PNG 統一使用白色剪影，透明背景，由程式依狀態著色。

| 狀態 | 顏色 |
|---|---|
| 一般 | 白色 |
| 滑鼠懸停 | 淡金色 |
| 停用 | 灰色 |
| 選中 | 金色 |
| 確認 | 綠色 |
| 取消 | 紅色 |

### 9. 重複圖示

每個技能各有一張專屬圖，即使原來使用同一個 emoji。狀態、介面及場景特效的同組同用途圖示可以共用，例如介面的 `⏳` 和 `⌛` 共用沙漏圖。

### 10. Emoji 使用規則

保留 emoji 顯示功能，新內容可先用 emoji 佔位。新增檢查腳本，列出替換範圍內尚未使用 PNG 的圖示。

## 實作進度

- [x] `root.pop()` 接受 texture key，`root.speak()` 接受 `st-` 狀態圖，均保留原本的文字顯示。
- [x] `inlineIcon()`、`uIconText()` 支援按字級顯示行內 PNG；設定滑桿及下拉標題支援圖示。`ui-` 按鈕與分頁圖依狀態著色。
- [x] 能力的施法／飛行／命中圖與技能 icon 獨立，能力編輯器同步改為不顯示／自訂兩種選項。
- [x] `node scripts/icons.js` 列出 emoji 引用的位置（替換範圍內目前 0 處），`run_all.bat` 自動執行。
- [x] `prompts/prompt.json` 增加「圖示」分類、4 份共用提示詞、83 份單圖提示詞及各自檔名。
- [x] 依提示詞生成 83 張 PNG，以圖表切割方式存入各組目錄；逐張驗證尺寸、透明底、邊界與介面純白剪影，重產 `textures.json`。
- [x] 替換技能、狀態效果、頭頂提示、介面及場景特效的引用。舊存檔已知狀態效果的 emoji 在讀取時對應到 PNG，保留剩餘回合等數值。
- [x] 製作時間與燃料的圖示由程式在翻譯文字前加入，中文及英文資料同步更新。

| 組 | 提示詞分類 | 張數 |
|---|---|---:|
| 技能 | `圖示/技能` | 38 |
| 狀態 | `圖示/狀態` | 14 |
| 介面 | `圖示/介面` | 24 |
| 場景 | `圖示/場景` | 7 |

驗證：`scripts/test/uibuild.mjs`、`scripts/test/uicheck.mjs`、`scripts/test/ability.mjs` 全部通過。`scripts/run_all.bat` 完成，地圖水路及 `panels.test` 各有一項警告，語系檢查為 0 個錯誤。

生圖後驗證：83 張圖的檔名及路徑皆列入 `textures.json`，`scripts/test/textures.mjs` 與 `scripts/test/uibuild.mjs` 全部通過。

導入遊戲後驗證：83 張圖都有實際引用，`scripts/icons.js` 回報 0 處待換 emoji。`uibuild`、`uicheck`、`craft`、`enemy`、`particle`、`big`、`ability`、`fx-tool`、`item` 測試均通過，`scripts/run_all.bat` 無錯誤（原有地圖水路及 `panels.test` 警告）。

## 替換前的清單

以下保留原始 emoji 與使用位置作為遷移紀錄。

### 組 1：技能（`ability.json` 的 `<id>.icon`，38 個）

| id | 現在 | id | 現在 | id | 現在 |
|---|---|---|---|---|---|
| steal | 🧤 | fireball | 🔥 | heal | 💖 |
| lockpick | 🗝️ | firewall | 🧱 | cure | 🧪 |
| butcher | 🔪 | fireballvolley | 🔥 | holylight | ☀️ |
| stealth | 👤 | combustion | 🌋 | purify | ✨ |
| barter | 💰 | meteorshower | ☄️ | strboost | 💪 |
| slash | 🗡️ | icebolt | ❄️ | agiboost | 👟 |
| dash | 📍 | icewall | 🧊 | intboost | 🧠 |
| whirlwind | 🌪️ | deepfreeze | 🥶 | e_smash | 🔨 |
| swordmastery | ⚔️ | blizzard | 🌨️ | e_snipe | 🎯 |
| swordmaster | 👑 | poisondart | 🐍 | e_rush | 📍 |
| snipe | 🎯 | poisonmist | 🌫️ | e_fireblast | 🔥 |
| archeryexpert | 🏹 | venomburst | 🍄 | e_pounce | 🐺 |
| archerymaster | 🎖️ | | | e_quake | 💥 |

`e_` 開頭的是敵人專用技能，不在玩家的技能樹上。

### 組 2：狀態和頭上冒的

狀態效果（`effects[].icon`，在 `ability.json`、`item.json`、`role.json`）：

| 現在 | 意思 | 用在 |
|---|---|---|
| 🔥 | 燃燒 | 火系技能、`staff-3`、`staff-5`、`debug-sword` |
| ❄️ | 冰 | `staff-2`、`staff-4` |
| ☠️ | 中毒 | `dagger-2`～`5`、`debug-sword`、角色 `rogue-1`、`bandit-2` |
| 💫 | 暈眩 | `e_smash`、`hammer-2`～`5`、`debug-sword` |
| 🩸 | 流血 | `e_pounce`、`axe-2`～`5` |
| 💪 | 增益 | `debug-sword` |

頭上冒的（`root.pop()`，`❗` 等）：

| 現在 | 位置 |
|---|---|
| ❗ | `com_alarm.js:67`、`com_rally.js:47`、`fishwater.js:279` |
| ❓ | `com_sense.js:88` |
| 👁️‍🗨️ 和 ‼️ | `com_sense.js:93` |
| 💤 | `com_sleep.js:30` |
| ⏳ | `com_busy.js:73` |
| ⚒ | `com_craft.js:83` |
| 📢 | `com_rally.js:35`，這個走 `root.speak()` 對話框 |

### 組 3：介面

`ui.json`：

| 面板 | 現在 |
|---|---|
| `main` | 🎒 👤 📖 🧠 ⚒️ ⏳ ⚙️ 🐛 |
| `confirm`、`count`、`profile` | ❌ ✔️ |
| `profile` 的分頁（寫在 `text`，不是 `icon`） | 🎴 ❤️ |
| `misc` 任務頁 | 🗺️ |

程式和文字：

| 現在 | 位置 |
|---|---|
| 🔇 🔈 🔉 🔊 🌐 🎵 | `uisetting.js:41`～`46` |
| 🔒 | `uiclass.js` |
| 🔴 | `pquest.js` |
| 🏷️ 📜 | `uimaplegend.js` |
| ⌛ | `uiinfo.js` |
| ⏳ | `local.json` 的 `craft_bar_time`（`⏳{#n}`） |
| 🔥 | `local.json` 的 `craft_burn`（`🔥 {#n} 分`） |

### 組 4：場景特效

| 現在 | 位置 |
|---|---|
| 🔥 | `ability.json` 的 `fireball`、`fireballvolley`、`e_fireblast` 的 `travel.img` |
| ☄️ 和 🔥 | `ability.json` 的 `meteorshower.travel.img` 和 `meteorshower.fx.img` |
| 💫 ☠️ 🔥 💢 | `fx.json` 的 `stun`、`poison`、`firewall`、`windup` 的 `img` |

## 現有程式的狀況

- **多數 icon 已經吃得下 PNG**：`src/ui/uicomponents.js` 的 `Pic`／`Icon` 用 `Utility.isTexture()` 判斷，字串是 texture key（`key` 或 `key:frame`）就畫圖，否則當文字畫。按鈕標籤的 `icon` 也走同樣的判斷。粒子的 `img`（`src/core/particle.js`）同時支援兩種。
- **`root.pop()` 和 `root.speak()`**：`src/components/com_disp.js` 使用 `inlineIcon()`，傳入 texture key（`speak` 使用 `st-` 開頭）就可顯示圖片。
- **夾在文字裡的 PNG**：`inlineIcon(text, key, fallback)` 會登記 BBCode 圖片並回傳 `[img=…]`，未載入時使用 emoji 佔位。`ui-lock`、`ui-dot`、`ui-tag`、`ui-scroll`、`ui-hourglass`、`ui-fire` 已接好。
- **技能圖與場景特效**：`src/components/com_action.js` 的 `cast.img`、`travel.img`、`fx.img` 由各自的欄位決定。
- **新圖不用手動登記載入**：放進 `textures/` 後 `node scripts/textures.js` 會重產清單。texture key 就是檔名，整個 `textures/` 不能撞名。
- **資料 json 是手寫來源檔**：存成 UTF-8，不要用 PowerShell 5.1 改中文檔，會亂碼。

## 相關工具

- 提示詞存在 `prompts/prompt.json`，用工具殼的「提示詞」分頁編，見 `docs/prompt-tool.md`。
- 一張表切成多張單圖用紙娃娃編輯器的「分離」，名稱可以從提示詞分頁的「複製名稱表」貼過去，見 `docs/paperdoll-tool.md`。
- 介面面板改 `ui.json`，見 `docs/ui-editor.md`。
- `profile` 的 `tabs` 已將兩筆 `text` 改用 `icon: "ui-stats"`／`icon: "ui-heart"`，分頁 `name` 照原本設定。
- 改完跑 `scripts/run_all.bat` 檢查資料，介面另外跑 `node scripts/test/uibuild.mjs` 和 `node scripts/test/uicheck.mjs`。
