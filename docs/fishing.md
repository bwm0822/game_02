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

**usage.json**：`"pond": {"caps": ["fish"]}`。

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

- 魚影：Graphics 橢圓＋尾巴，放在 `root.putUnder()` 的容器裡（水面零件上面），照真實時間在水面內慢慢游（離邊 `MARGIN` px），出生時照魚種表＋現在時間抽種類
- 擲骰走 `com._roll()`（測試換成固定值；不要動 `Math.random`，Phaser 的 texture UUID 會撞名）
- 重生：`TimeSystem.register()` 每分鐘檢查＋釣魚中每回合也檢查；場景 shutdown 時取消註冊
- 存讀：只在有魚還沒補回來時存 `{fish:{n, respawns}}`（剩幾條＋每條補回的時間），種類下次進地圖重抽
- 對外：`root.inWater(pt)`、`root.fishShadows`（`[{id, size, x, y}]` 世界座標，測試用）

## 6. 頂替的圖（之後要換）

| 用途 | 現在 | 之後 |
|---|---|---|
| 池塘水面 | `terrain_tiles_v2:153` 拼 4×3 | 畫一張池塘圖 |
| 魚影 | Graphics 半透明深色橢圓 | 魚剪影圖 |
| 浮標、釣線 | Graphics 紅白圓點、白線 | 浮標圖 |
| 鯉魚、鯰魚 icon | `icons:259`（同 raw_fish） | 每種魚一張 icon |
| 揮竿動作 | `anim_melee`（武器揮擊） | `anim.json` 新增 `cast` |
| 瞄準游標 | `fish` 借 `GM.ICON.TOOL` | 釣魚游標 |

## 7. 還沒做

- 魚餌（等製作系統）
- NPC 釣魚（作息 `do:"fish"`）
- Tiled 畫的河（讓水格子也能回答 `inWater()`，釣魚程式不用改）
- 場景分頁的魚種表表單（工具歸主人）
