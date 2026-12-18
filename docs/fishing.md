# 釣魚

2026-12-15 完成（取代 `fishing-plan.md`）。由三塊組成：**持續動作** `COM_Busy`（通用）、**點位置瞄準** `COM_Aim`（通用）、**水域** `COM_Fish`（池塘那一側）。測試：`scripts/test/busy.mjs`、`scripts/test/fish.mjs`。

## 1. 玩起來

1. 左鍵點池塘（預設動作 `fish`）＝走到岸邊的互動點（prefab `pts`）。手上或包包要有魚竿（item `cat_sub` 有 `rod`），沒有＝訊息 `_fish_need_rod`。
2. 包包裡的魚竿自動暫拿（`hold()`，收竿時放回去），手上已經拿著就直接用。進入瞄準：以玩家為中心畫拋竿範圍圓（魚竿 `rod.range` 格），落點白＝可以（範圍內且在水面）、紅＝不行；右鍵／Esc 取消。
3. 點水面＝揮竿（先借 `anim_melee`）、浮標＋釣線，進入持續動作：回合照 `rod.speed` 自動跑（村民照常走、時間照常過）。
4. 每回合：還沒魚上門 → 離浮標 `NOTICE`（56px）內最近的魚影擲骰注意（機率 `NOTICE_P`×(1−距離/NOTICE)，貼著 25%）→ 游過去 → 試探 1～2 下（浮標點一下）→ 每回合照魚的 `fish.bite` 擲骰咬鉤。
5. 咬鉤：回合停住、浮標沉、頭上 ❗、訊息 `_fish_bite`，**真實時間** `fish.window` ms 內點畫面任何地方＝拉竿：
   - 釣到：魚進包包（`_fish_get`），那條魚影消失，`respawn` 分鐘（遊戲時間）後補一條
   - 沒點：`_fish_escape`，魚快速游開，釣魚結束
6. 中斷：釣魚中（沒在咬鉤）點畫面／右鍵／Esc＝收竿；受傷、進入戰鬥、有敵對角色察覺自己＝自動收竿（`_fish_stop`）。存檔前一定先收竿，釣魚狀態不存檔。

## 2. 資料

**usage.json**：`"pond": {"caps": ["fish", "scoop"], "defAct": "fish"}`（`scoop`＝可以裝水，`COM_Scoop`，井的 `COM_Well` 繼承它；`ORDER` 裡裝水排在釣魚前面，所以要寫 `defAct`）；自己挖的水池 `pool` 見 §6。

**caps.js `CAPS.fish`**：`act:true`，prefab 參數（`pf`）：

| 參數 | 預設 | 說明 |
|---|---|---|
| `shadows` | 3 | 同時幾條魚影 |
| `respawn` | 120 | 釣走一條後幾分鐘（遊戲時間）補回來 |

**魚種表**寫在 prefab 最上層 `fish:[{id, w, time?}]`（item id、權重、`time` 選填 `day`／`night`，白天＝6～18 點）。**不放 `CAPS.pf`**：場景分頁不認得這種型別會變成文字框、存檔時可能蓋掉，先手寫 prefab.json。

**水面範圍**＝prefab 的 `hoverPoly`（相對錨點），沒有＝`zone` 方框。`root.inWater(pt)` 回答世界座標的點在不在水上。

**prefab.json `pond-01`**：4×3 格水（`terrain_tiles_v2:153`）、錨點在水面上緣中間、`hoverPoly` 切角八邊形、岸邊 14 個 `pts`；放在 `m_04x06` 的 `obj` 層（錨點格 (54, 6)）。

**item.json**：
- 魚竿 `fishing_rod`：`CAT_EQUIP`、`cat_sub:["rod"]`、`rod:{range, speed}`（拋竿範圍格數、釣魚中每回合 ms）；竿頭＝`equip.tip`（噴發點，道具通用，魚竿圖上的比例 `[u,v]`，沒寫＝`[0.5,0]` 上緣中間；2026-12-17 從 `rod.tip` 搬過來，道具編輯器填數字、試穿分頁拖點）；釣線每幀從竿頭（`root.itemTip(id, tip)`＝手上那件道具圖上一點的世界座標）畫到浮標
- 魚：`fish:{size, bite, window}`——`size` 1～3（魚影長＝8＋size×6 px）、`bite` 每回合咬鉤機率、`window` 反應窗 ms

| 魚 | size | bite | window | 出現 |
|---|---|---|---|---|
| `raw_fish` | 1 | 0.5 | 1600 | 全天 |
| `fish_carp` | 2 | 0.35 | 1200 | 全天 |
| `fish_catfish` | 3 | 0.25 | 900 | 晚上 |

（暫定值，邊玩邊調）

**local.json**：`fish`（動作名）、`_fish_need_rod`／`_fish_bite`／`_fish_get`／`_fish_escape`／`_fish_stop`，英文在 `lang/en.json`（`mt`）。

## 3. 持續動作 `COM_Busy`（玩家身上）

- `root.busy(action)`：`bb.sta = GM.ST.BUSY`；`action` 由發起的一方提供
  - `speed`：每回合停幾 ms（真實時間）
  - `step()`：每回合一次，回傳 `'done'`＝結束、其他＝繼續；可以 async（咬鉤就在裡面等反應窗）
  - `click(pt)`：BUSY 中點畫面，回傳 `true`＝處理掉了，否則＝取消
  - `stop(why)`：收尾，`why`＝`done`／`cancel`／`hurt`／`threat`／`save`／`replace`
- `player.process()`：BUSY 時不 `_pause()`，改 `await busyStep()`；有 `ctrl`（被控制）＝`stopBusy('hurt')`
- `GameScene`：BUSY 時左鍵＝`busyClick(pt)`、其他鍵／Esc＝`stopBusy('cancel')`；`save()` 先 `stopBusy('save')`
- `root.idleFor(分鐘, speed=20)`：原地等（頭上 ⏳），除錯面板 `wait <分鐘>`
- 之後的睡覺快轉、在工作站做東西也走同一個 `root.busy()`

## 4. 點位置瞄準 `COM_Aim`（玩家身上）

- `root.aim({range, valid(pt), pick(pt), cancel()})`：`bb.sta = GM.ST.AIM`，畫範圍圓（從自己的錨點量、歐氏距離）＋落點準星；等輸入時回合不走（同技能瞄準）
- `GameScene`：AIM 時移動＝`aimHover(pt)`（游標 `fish`／禁止）、左鍵＝`aimPick(pt)`（不合格不做事）、右鍵／Esc＝`aimCancel()`；`_aiming()`＝技能瞄準或 AIM；`save()` 先 `aimCancel()`
- 跟技能瞄準分開：只看距離＋`valid`，不看格子能不能站

## 5. 水域 `COM_Fish`（Fixture 的 `fish` 能力）

- 魚影怎麼游、怎麼釣（拋竿、浮標、咬鉤、收竿）在 `src/core/fishwater.js` 的 `FishWater`，池塘跟挖的水池共用；水域只提供範圍 `inside()`、隨便一點 `randPt()`、釣走之後 `onCatch()`。`COM_Fish` 只剩池塘自己的：水面多邊形、魚種表、重生
- 魚影：Graphics 橢圓＋尾巴，放在 `root.putUnder()` 的容器裡（水面零件上面），照真實時間在水面內慢慢游（離邊 `MARGIN` px），出生時照魚種表＋現在時間抽種類
- 擲骰走 `com.water._roll()`（測試換成固定值；不要動 `Math.random`，Phaser 的 texture UUID 會撞名）
- 重生：`TimeSystem.register()` 每分鐘檢查＋釣魚中每回合也檢查；場景 shutdown 時取消註冊
- 存讀：只在有魚還沒補回來時存 `{fish:{n, respawns}}`（剩幾條＋每條補回的時間），種類下次進地圖重抽
- 對外：`root.inWater(pt)`、`root.fishShadows`（`[{id, size, x, y}]` 世界座標，測試用）

## 6. 挖水池（自己養魚，2026-12-18）

**玩起來**：
1. 鏟子 `shovel`（`cat_sub:["shovel"]`，musk 賣，放包包就能用、不消耗）。右鍵空地 →「挖水池」，走到旁邊挖 3 下（3 回合的持續動作），好了直接有水；中斷＝沒挖。
2. 能挖的地同開墾（tileset `till`），另外：四周至少一邊站得了人、地上沒有掉落物、離地圖邊 2 格以上（`map.canDig()`）。**不檢查會不會擋路**（主人決定：擋到了就填平或蓋橋）。
3. 上下左右相鄰＝同一池（斜角不算），格數沒有上限。
4. 1 格養 1 條，可以混養。右鍵「放魚」開包包只亮魚（`UI.MODE.SOW`，同播種），一次 1 條。左鍵＝釣魚，釣一條少一條、不會自動補；沒魚＝只跳訊息。
5. 同種 ≥2 條而且有空位，每 `fish.breed` 天多一條（生魚 2、鯉魚 3、鯰魚 5，不用餵）。滿了或不足兩條＝倒數取消，恢復後重新算。離開地圖、快轉會補算。
6. 右鍵「填平」一次 1 格（要鏟子）：裝得下直接填，裝不下先問，確定後多的魚消失。四面都是水的那格不能填；釣魚中不能填。填平後恢復原地，可以再挖或開墾。
7. 接起來＝魚合在一起、同種倒數取比較快的；斷成兩池＝照魚的位置分，擠不下的移到另一邊，倒數兩邊沿用。
8. 蓋橋（2026-12-18）：右鍵水格 →「蓋橋」，用 1 片木板 `plank` 蓋 1 格，要從岸邊或另一格橋接出去。橋下還是水：同一池、照樣算 1 條魚的位置，魚從底下游過去。左鍵點橋＝走上去；右鍵只有「拆橋」（木板還回來）、觀察。橋上有人或有道具不能拆；要先拆橋才能填平；拋竿不能落在橋上。只有挖的水池能蓋，`pond-01` 是一整塊的物件，不行。

**資料**：usage `pool`（`["pool","scoop"]`、`defAct:"fish"`）、prefab `pool-dug`（`weight:-1`＝牆但不擋視線）。每格水是一個 runtime 物件，Tiled 也可以直接擺（`templates/prefabs/pool-dug.tj`）。

**程式**：

| 檔案 | 做什麼 |
|---|---|
| `src/data/pooldata.js` | 規則純函式：分池 `components()`、岸邊形狀 `maskOf()`／`shoreAt()`、繁殖補算 `breed()` |
| `src/manager/pools.js` | `Pools`（每個場景一份）：水格增減後延後一次重新分池；`Pool`：一池的魚（`FishWater`）、繁殖、畫岸邊的圖（`_pool_<形狀>`，同形狀共用） |
| `src/components/com_pool.js` | 一格水：釣魚、放魚、填平、觀察的狀態、存讀 |
| `src/components/com_dig.js` | 玩家的 `root.canDig(pt)`／`root.dig(pt)` |

- **橋**：不是另一個物件，是水格的狀態（`com_pool.js` 的 `_setBridge()`）：水格的 `weight` 從 −1 換成 1（加上地面＝2，走得過去，但不等於 `GM.W.EMPTY`，所以不會被當空地開墾／放東西）、`root.walkOver`（`GameScene._goEnt`：左鍵當成點地面）、`_defAct` 換成 `none`。橋面圖 `deckOf()` 照四周接法畫（`pooldata.js` 的 `bridgeOf()`），depth 0.6：魚影 0.5 在下面、浮標釣線 0.7 在上面
- **存檔**：每格存游在那格裡的魚＋這池的倒數 `{pool:{fish:[id], at:{id:總分鐘}, bridge?}}`，讀檔時所有水格建好才合起來算容量。item 裡找不到的魚 id＝沒有那條
- `root.dig()` 要等回合往下走才會做完，走到定位後的互動（`Spot.aEmit`）不能 await 它，不然回合卡住
- 岸邊的貼圖多畫一欄（33×32）：邊長是 2 的次方的貼圖 WebGL 會循環取樣，格子接縫會出現暗線
- 放魚動作＝anim.json 的 `stock`（音效 `splash`）、水花＝particle.json 的 `splash`；魚的 `equip` 只給這個動作暫拿
- 除錯指令 `dig`＝玩家旁邊第一個能挖的格子
- 測試：`node scripts/test/pool.mjs`

## 7. 頂替的圖（之後要換）

| 用途 | 現在 | 之後 |
|---|---|---|
| 池塘水面 | `terrain_tiles_v2:153` 拼 4×3 | 畫一張池塘圖 |
| 魚影 | Graphics 半透明深色橢圓 | 魚剪影圖 |
| 浮標、釣線 | Graphics 紅白圓點、白線 | 浮標圖 |
| 鯉魚、鯰魚 icon | `icons:259`（同 raw_fish） | 每種魚一張 icon |
| 揮竿動作 | `anim_melee`（武器揮擊） | `anim.json` 新增 `cast` |
| 鏟子 | 鋤頭的圖（`hoe`／`hoe-icon`） | 鏟子圖 |
| 瞄準游標 | `fish` 借 `GM.ICON.TOOL` | 釣魚游標 |

## 8. 還沒做

- 魚餌（等製作系統）
- NPC 釣魚（作息 `do:"fish"`）
- Tiled 畫的河（讓水格子也能回答 `inWater()`，釣魚程式不用改）
- 場景分頁的魚種表表單（工具歸主人）
