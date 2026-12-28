# 睡覺與訂房

玩家右鍵床「休息」→ 睡覺面板選起床時刻 → 按「睡覺」躺下、畫面變暗、時間快轉 → 自動下床站床邊、存檔。NPC 不走這套，照作息直接躺下。

## 規則

1. **面板**（`UiSleep`，ui.json `panels.sleep`）：日夜色帶，最左＝現在、最右＝24 小時後，點或拖選起床時刻。對齊半小時，最後一格剛好 24 小時（或退房時間）；離現在不到 10 分鐘的那格不列。預設：18:00～05:00 睡到 06:00，其他時候約 1 小時。
2. **快轉**：每段 10 分鐘，整段大約演 2.5 秒。作物、公會布告、補魚、NPC 作息都照經過的時間算。
3. **身體**：飢餓、口渴都低於 70% 時每 5 分鐘回 1 點生命，跟醒著一樣；飢餓口渴照醒著的 1/4 增加；增益、冷卻照分鐘扣；中毒燃燒一次算完剩下的傷害，至少留 1 點生命。
4. **不能睡**：戰鬥中、有敵人察覺、飢餓或口渴到 100%。
5. **提早醒**：點畫面或 Esc，時間停在當下；飢餓或口渴到 100% 自動醒來。
6. **別人的床**：空床都能睡，面板不預告。床主回來要睡時把玩家趕下床、唸一句、扣 5 好感；玩家先醒就不扣。守衛共用的床，誰回來扣誰。
7. **訂房**：跟川普或梅蘭妮（在旅館一樓時）花 10 金，錢不夠反灰。用到隔天 12:00，00:00～06:00 訂的算前一晚＝當天 12:00。期間可以睡很多次，色帶超過退房時間的部分選不到。沒訂房，客床的「休息」反灰。

## 檔案

| 檔案 | 做什麼 |
|---|---|
| `src/data/sleepplan.js` | 時間規則純函式：`wakeTimes()`、`defaultWake()`、`checkoutAt()` |
| `src/systems/sleep.js` | `Sleep.open(床)` 開面板、`start(床, 起床時刻)` 整段流程、`stop()` 提早醒；快轉速度、扣的好感是檔案開頭的常數 |
| `src/systems/inn.js` | `Inn.canUse(key)`／`until(key)`／`rent(key)`，過期在 `onTime` 歸 0 |
| `src/ui/uisleep.js`／`uisleeping.js` | 面板＋色帶 `SleepBar`／變暗的畫面＋時鐘（`panels.sleeping`） |
| `src/data/ambient.js` | 每小時的環境光，遊戲日夜跟色帶共用 |
| `src/components/com_bed.js` | 玩家「休息」→ `send('bed')`；真的躺下是 `床.lie(人)` |

時刻一律是絕對分鐘（`TimeSystem.toTotalMinutes`）。

## 快轉怎麼跑

回合停在等玩家輸入，時間由 `Sleep.start()` 直接 `TimeSystem.inc()` 推進：

1. `ScheduleManager.detach()` 把畫面上有作息的 NPC 交回背景，`hold = true` 期間只推進狀態、不生實體。
2. 每段 `inc(10)` ＋ `player.passTime(10)`（`COM_Stats` 算狀態，再發 `GM.EVT.PASSTIME` 給 `COM_Ability` 扣冷卻）。
3. 每段問 `ScheduleManager.restingAt('地圖:床名')`：有人的作息停在這張床＝床主回來了，結束。**床主就是作息目的地是這張床的人**，不用另外標。
4. 玩家先下床、放掉 `hold`、`update()` 把 NPC 重擺（這樣床主才躺得上去），再扣好感、存檔、畫面亮回來。

Phaser 場景自己有 `sleep` 事件，所以床的事件叫 `bed`。

## 加一間要訂房的旅館

1. `story.json` 的 `qualities` 宣告一個，例如 `inn.trump`（1＝有房、0＝沒有）。
2. Tiled 的床填屬性 `rent` ＝那個名字。沒填＝免費。
3. 對話卡：`requires` 用 `!inn.trump && gold>=10`，`effects` 寫 `gold-10`、`rent inn.trump`。已訂的人再下 `rent` 不會延長，只提示退房時間。

到期時間存在 `Record.game.rent`（`{quality: 絕對分鐘}`）。

測試：`node scripts/test/sleep.mjs`（`SHOT=1` 另存面板與變暗畫面的截圖到 `scripts/test/out/`）。
