# 釣魚

2026-12-15 完成（取代 `fishing-plan.md`）。由三塊組成：**持續動作** `COM_Busy`（通用）、**點位置瞄準** `COM_Aim`（通用）、**水**＝一格一格的水格 `COM_Pool`（Tiled 畫的湖泊／河流 §5、自己挖的水池 §6，2026-12-18 取代一整塊的池塘 `pond-01`／`COM_Fish`）。測試：`scripts/test/busy.mjs`、`fish.mjs`、`water.mjs`、`pool.mjs`。

## 1. 玩起來

1. 右鍵水 →「釣魚」（2026-12-20 起水沒有預設動作：hover 沒有釣魚游標，左鍵只走到岸邊）。人已經在**同一片水**的水邊（貼著任一格，含斜角）或水上（船、甲板、橋）＝原地馬上瞄準，不管點的是哪一格（`root.actHere(act, taker)`，`COM_Cmd` 看到就不走過去）；離水邊有距離＝先走到岸邊（靠岸的格子＝它旁邊，湖心＝離玩家＋點的位置最近的 8 個岸邊挑一個）。手上或包包要有魚竿（item `cat_sub` 有 `rod`），沒有＝訊息 `_fish_need_rod`。
2. 包包裡的魚竿自動暫拿（`hold()`，收竿時放回去），手上已經拿著就直接用。進入瞄準：以玩家為中心畫拋竿範圍圓（魚竿 `rod.range` 格），落點白＝可以（範圍內且在水面）、紅＝不行；右鍵／Esc 取消。
3. 點水面＝拋竿，浮標從竿頭飛到落點，落水後進入持續動作（動作見 §1b）：回合照 `rod.speed` 自動跑（村民照常走、時間照常過）。
4. 每回合：還沒魚上門 → 離浮標 `NOTICE`（56px）內最近的魚影擲骰注意（機率 `NOTICE_P`×(1−距離/NOTICE)，貼著 25%）→ 游過去 → 試探 1～2 下（浮標點一下）→ 每回合照魚的 `fish.bite` 擲骰咬鉤。
5. 咬鉤：回合停住、浮標沉、頭上 ❗、訊息 `_fish_bite`，**真實時間** `fish.window` ms 內點畫面任何地方＝玩家頭上出現 bar（§1c），在 bar 上點中才釣到：
   - 釣到：魚馬上進包包（裝不下＝掉在腳邊），那條魚影消失（湖泊照再生週期補，挖的水池不補），收竿甩上來後才跳 `_fish_get`
   - 沒點 ❗／bar 點歪／有效區縮完：`_fish_escape`，魚背對浮標竄 50～60px（`FLEE`，約 0.6 秒；前面是岸＝換角度、再縮短，沒地方竄＝直接照常游）後照常慢游，釣魚結束
6. 中斷：釣魚中（沒在咬鉤，也沒有 bar）點畫面／右鍵／Esc＝收竿；受傷、進入戰鬥、有敵對角色察覺自己＝自動收竿（`_fish_stop`）。存檔前一定先收竿，釣魚狀態不存檔。

## 1b. 動作（2026-12-19）

| 階段 | 手（`anim.json`） | 浮標、魚（程式，`fishwater.js`） |
|---|---|---|
| 拋竿 | `fish-cast`：往後舉、往前甩，hit＝放線，最後停在持竿姿勢（`hold`） | 浮標從竿頭沿拋物線飛到落點，落水起漣漪＋`fish-plop` |
| 等魚 | 停在持竿姿勢，`root.anim_tilt(度)` 每幀多轉一點：平常晃、試探點一下、咬鉤往下沉＋抖（`TILT`） | 咬鉤放 `fish-tug` |
| 釣到收竿 | `fish-pull`：hit＝破水，停在舉竿姿勢 | 魚掛在線尾甩到竿頭下面（`HANG`）、盪 `SHOW` ms、縮進身體，這時才跳訊息 |
| 空竿收竿 | `fish-reel` | 浮標飛回竿頭 |

- 影格在試穿的動畫分頁調；竿子固定朝左或右（`follow:false`），落點在正上下方＝保持原本面向。
- 拋竿跟收竿時 `sta=ACTION` 鎖住操作，受傷馬上中斷。自己收、魚跑掉、釣到才播收竿；受傷、敵人、存檔直接收掉。
- 拉竿成功那一刻魚就進包包，後面只是表演，被打斷也不會不見。
- 線上的魚用那種魚的 `equip.sprite`（沒有＝`icon`），大小＝`equip.scale`×(0.75＋0.25×`fish.size`)，`fish.mouth`＝嘴巴在圖上的比例 `[u,v]`（沒寫＝右緣中間），掛的時候嘴巴朝上。換圖時記得一起改。
- 不在 anim.json 裡、程式直接放的音效列在 `GM.SFX`（Preloader 照它載）；全部用 `scripts/sfx.mjs` 合成。

## 1c. 拉竿的 bar（2026-12-31）

點 ❗ 之後頭上出現一條水平 bar，回合繼續停住：
- 浮標從左端出發左右來回跑，一定跑到底才回頭；有效區在正中間，從兩邊等速往中間縮，縮到 0＝魚跑掉。
- 浮標中心在有效區裡時點畫面任何地方＝釣到；點歪＝馬上跑掉，沒有第二次。剛出現的 0.25 秒（`GRACE`）點了不算，避免點 ❗ 的連點。
- 點中整段閃亮綠、失敗閃紅，停 0.2 秒（`FLASH`）再收竿。右鍵／Esc＝收竿，受傷等照舊中斷。

每種魚的難度寫在 item.json 的 `fish.bar`（沒寫的欄位＝`fishbar.js` 的 `DEF`）：

| 魚 | `zone` 有效區起始（整條的幾成） | `time` 縮到 0（ms） | `sweep` 跑一趟（ms） | `wild` 亂度 0～1 |
|---|---|---|---|---|
| `raw_fish` | 0.45 | 5000 | 1100 | 0 |
| `fish_carp` | 0.35 | 4000 | 850 | 0.3 |
| `fish_catfish` | 0.28 | 3500 | 650 | 0.6 |

（暫定值）有效區起始再乘魚竿的 `rod.zone`（選填，沒寫＝1）、套幸運公式 `luckRate()`，最多 0.8。`wild` 只讓速度忽快忽慢。

程式：`src/core/fishbar.js`（`FishMeter` 純規則、`FishBar` 畫圖＋點擊、`barSpec()` 加成），`FishWater._fight()` 開、`_dropBar()` 收。

## 2. 資料

**usage.json**：`"pool": {"caps": ["pool", "scoop"], "defAct": "none"}`（`scoop`＝可以裝水，`COM_Scoop`，井的 `COM_Well` 繼承它；不寫 `defAct` 的話左鍵會照 `ORDER` 變成裝水）。湖泊的魚種、數量寫在 water.json，見 §5。

**item.json**：
- 魚竿 `fishing_rod`：`CAT_EQUIP`、`cat_sub:["rod"]`、`rod:{range, speed, zone?}`（拋竿範圍格數、釣魚中每回合 ms、bar 有效區倍率 §1c）；竿頭＝`equip.tip`（噴發點，道具通用，魚竿圖上的比例 `[u,v]`，沒寫＝`[0.5,0]` 上緣中間；2026-12-17 從 `rod.tip` 搬過來，道具編輯器填數字、試穿分頁拖點）；釣線每幀從竿頭（`root.itemTip(id, tip)`＝手上那件道具圖上一點的世界座標）畫到浮標
- 魚：`fish:{size, bite, window, bar?, mouth?}`——`mouth` 見 §1b、`bar` 見 §1c、`size` 1～3（魚影長＝8＋size×6 px）、`bite` 每回合咬鉤機率、`window` 點 ❗ 的反應窗 ms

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

## 5. 湖泊／河流（Tiled 畫的水，2026-12-18）

**怎麼做一個湖**：
1. 在 Tiled 工具列選「水域地形筆刷」，左鍵畫水、右鍵擦水；工具在 `water` 圖層自動拼接 `town-tiles` 的 47 種基礎水圖塊與 114 種弧線銜接圖塊。底下的地面保留。上下左右相連＝同一片（斜角不算），同一層可以畫很多片。舊的 `terrain_tiles_v2` 153 號也認得。
2. 物件層放一個 **Class＝`water`** 的點在那片水的任一格上，`water` 下拉選範本；`count`／`respawn`／`bury` 選填，蓋掉範本（數字沒填＝Tiled 顯示灰色 `0`、不寫進地圖檔＝照範本；自己填的 `0` 就是 0：`count` 0＝沒魚，要改回照範本就把那個屬性重設／移除；`respawn` 填 0、任何數字填負數＝地圖檢查警告、照範本；範本能填、這片不能填＝`bury` 要明確存成 false，沒存進去就勾一次再取消）。每片水各放一個。

**畫橋**（2026-12-18）：水照樣畫滿，再上面開一個圖層，用 `bridge_wood` tileset 的圖塊塗過去。tileset 屬性只要 `bridge:true`（沒寫 `weight`＝`navgrid.js` 的 `W_BRIDGE` 2），想加石橋就另外做 tileset 標同一個屬性。
- 疊在水上＝那格還是水（不切開湖、魚從底下過），多一片橋面、玩家跟 NPC 都走得過去（路網也算，改完要更新路網）；塗在陸地上＝一般地面。
- 不能拆、填平、裝水、釣魚，也不能把竿拋在上面；玩家可以用木板從旁邊接著蓋，自己蓋的才能拆。
- 圖塊畫什麼就顯示什麼（翻轉、旋轉也照著，同一格可以疊好幾層橋圖塊）；不存檔，照地圖建；填平過的格子後來在地圖上加了橋＝變回水＋橋。
- `bridge_wood.png`（6×3 格）：左 3×3＝轉角、T 字、十字（後兩種中間是一塊正方形大木板），右邊＝單排橫／直、寬橋的兩側邊跟中間。
- 程式：`map.js` `_createGraph()` 記下 `decks`、`COM_Pool` 的 `root.fixBridge(decks)`（`com.fixed`）、`waterTiles()`。

**水上的裝飾**（2026-12-18）：疊在水上面的圖塊除了橋都是**純裝飾**（荷葉、蘆葦…），那格還是水：
- 不切開湖，釣魚、拋竿、裝水、蓋橋、填平、通行都照普通的水；圖塊自己的 `weight`／`collide`／`block`／`till` 在水上不算。石塊也一樣當裝飾（要不要擋以後再說）。
- 由那格水自己畫（depth 0.55：魚影上面、橋面下面），蓋橋蓋住、拆橋露出來，填平一起不見，不存檔。塗在橋圖塊上面的＝跟橋面一起畫（例如橋上的地毯）。
- 要做小島就**把水圖塊擦掉**；把可開墾的地面（`till`）塗在水上，地圖檢查會警告（石板路之類沒有 `till` 的抓不到）。
- 同一格疊兩層水＝當一層。程式：`map.js` 的 `decor`、`COM_Pool` 的 `root.setDecor()`、`navgrid.js` `buildGrid()`、`waterTiles()`。

**範本 `public/assets/json/water.json`（手寫來源檔）**：`{<id>: {fish:[{id, w, time?}], count, respawn, bury, speed?, wave?, shine?}}`（後三個見 §5b）

| 欄位 | 說明 |
|---|---|
| `fish` | 魚種表：`id`＝item.json 有 `fish` 的道具、`w`＝權重、`time`＝`day`（6～18 點）／`night`，沒寫＝整天。只能在範本改 |
| `count` | 整片水最多幾條（不超過格數） |
| `respawn` | 再生週期：不滿時**整片共用一個倒數**，每幾分鐘（遊戲時間）補 1 條 |
| `bury` | 能不能用鏟子填平 |

**規則**：
- 動作：釣魚、裝水、蓋橋、觀察；不能放魚。`bury` 才有「填平」：一次 1 格，永久變陸地，可以再挖回來。
- 沒放設定物件的水＝沒魚、不能填的普通水（釣魚只提示 `_pool_no_fish`）。
- 填成兩片：設定沿用，總條數照格數分（`shareCount()`）。
- 玩家在旁邊挖水池接上＝併入湖：不繁殖、不能放魚，湖的上限不變，養的魚留在裡面；自己挖的格子隨時能填。
- 挖通兩個湖：魚混在一起游，各補各的魚、各有各的上限，能不能填照那格原本的湖。
- 河流到地圖邊不畫岸；相鄰兩張地圖的魚各算各的。
- NPC 背景走的路網一律把水當牆（圖塊 `weight:0`），玩家蓋的橋不影響。

**程式**：
- 圖塊屬性（`town-tiles.tsj` 的水域圖塊、`terrain_tiles_v2.tsj` 153）：`water:true`、`weight:0`（工具、路網當牆）、`block:false`（不擋視線，不寫的話 `weight:0` 會被當成高牆）。
- `map.js` `_createGraph()`：圖塊有 `water`＝水格（上面疊什麼都還是水），把圖塊拿掉、權重／視線／開墾還原成底下地面的；`_createWater()` 每格建一個 `Fixture.of('pool')`（prefab `pool-dug`，`init_water()`：`bb.wild`、`bb.lake`＝設定物件 id）。sandbox（場景分頁）不轉，照圖塊畫。
- `src/data/waterdata.js`（純函式，遊戲跟檢查共用）：`waterDef()`、`assignLakes()`（哪片水歸哪個物件）、`restock()`、`rollFish()`、`shareCount()`、`waterIssues()`／`checkWaters()`。
- `pools.js`：含任何 Tiled 水格的池＝`wild`，`update()` 走 `_restock()` 不走 `breed()`；魚記 `lake`；`_quota()` 每次分池重算各池的上限；地圖的水建好、挖的水（runtime）還沒建之前 `hold` 不分池。
- 存檔：`scenes[地圖]._water = {seen:[放過魚的湖], gone:[填掉的格], cells:{格:{fish:[id 或 [id, 湖]], at, bridge}}}`，在 `GameScene.save()` 整張圖一起寫，水格自己不存 runtime。
- 檢查（地圖分頁 ⚠、`node scripts/maps.js`）：範本不存在＝錯誤；設定不在水上、同一片水兩個設定（用第一個）、水底下沒有地面、地面塗在水上＝警告。地圖分頁只查有設定物件的地圖，`scripts/maps.js` 全查。
- 效能：600 格的湖，每幀程式時間跟空地一樣（約 8ms）、重新分池幾 ms。

**魚影**（`src/core/fishwater.js` 的 `FishWater`，一池一份）：
- Graphics 橢圓＋尾巴，照真實時間在水裡慢慢游（離邊 `MARGIN` px）
- 怎麼釣（拋竿、浮標、咬鉤、收竿）也在這裡；擲骰走 `pool.water._roll()`（測試換成固定值；不要動 `Math.random`，Phaser 的 texture UUID 會撞名）
- 對外：`root.inWater(pt)`、`root.fishShadows`（`[{id, size, x, y}]` 世界座標，測試用）

## 5b. 水流動（水面的畫面，2026-12-19）

只改畫面，不影響走路、划船、釣魚。湖和水池原地晃，河另外順著流向漂；自己挖的、沒設定的水照 `lake` 範本，只晃不流。

**怎麼做一條河**：`water` 物件的 `flow` 選河水最後流出去的那一邊（`n`／`e`／`s`／`w`，沒寫＝不流）。每張地圖各填各的。一條河只有一個出口方向。

| 欄位 | 寫在 | 意思 |
|---|---|---|
| `flow` | 只有 Tiled 物件 | 往哪一邊流出去 |
| `speed` | water.json，物件可蓋掉 | 往下游漂的速度 px／秒（上限 96） |
| `wave` | 同上 | 波紋扭動的幅度 px（上限 8） |
| `shine` | 同上 | 淡亮紋的強度 0～1 |

Tiled 的 `water` 物件不列這三個，平常寫在範本；某片水要不一樣就手動加同名屬性（float），遊戲照讀、蓋掉範本，`0`＝不動。範本也沒寫＝`watersurf.js` 的 `DEF`。漣漪的大小、時間在 `setting.js` 的 `GM.RIPPLE`。數字都是暫定值，用除錯指令邊看邊調，滿意再寫進 water.json：
- `water`：每片水印一行目前的數字，離玩家近的在前。被除錯蓋掉的標黃、附原值；沒有流向的印「不流動」；挖的水池合成一行「水池」。
- `water speed|wave|shine <數字>`：所有水面暫時改用這個數字（只在記憶體），`water reset` 還原，兩個做完都印同一份清單。
- 表單的數字欄自動帶入最近那片水目前的值（流速看最近會流的那片）。資料來自 `WaterSurf.info(x, y)`。

**流向**（`src/data/flowdata.js`，純函式）：
- 出口 `flowExits()`＝貼著地圖那一邊的水格，都沒有＝最靠那一邊的一排。照河**原本**的格子算，所以填平截斷後上游不會自己變出新出口。
- `flowField()`：當成每格都下一點雨、只能從出口排走，解出每格的水位，水往低處流（共軛梯度法，1200 格幾 ms）。只數離出口幾格的話，寬河的直段會斜斜撞上內側的岸。
- 流不到出口＝靜水；填平、挖通時重算（`Pools.drawSurf()`）。

**畫面**（`src/core/watersurf.js`）：
- 水格的圖用預製的 `town-water-cells.png` 及 pipeline `Water`（繼承 `SpotLightPipeline`，光照片段 `lightFrag()` 共用）。圖集分成水岸成品、泥岸疊圖、魚的游動距離三部分。shader 在會動的水上蓋泥岸；魚直接讀圖集的距離。`extensions/waterlayout.mjs` 共用 161 種接法，Tiled 和挖水池／填平時都依相鄰水格選圖塊。岸線內縮 4px，內凹、外凸均為 12px 圓弧，跨格延伸的內凹角由相鄰圖塊接續。
- `WaterSurf`（`scene.waterSurf`，一個場景一份）把每格的流速、`wave`、`shine` 存成「一格一像素」的貼圖，線性取樣就自己漸變；岸邊的地借旁邊水的值。
- 深水使用 `town-water-surface.png`，淺岸使用 `town-water-shallow.png` 的 128×128 循環材質。`WaterSurf` 依水格離陸地的距離產生水深貼圖，淺岸可見水底，水底隨波紋折射但不隨流向漂走。泥岸圖集由 `scripts/townwater.mjs` 預先產生，橋面使用 `town-tiles` 的木板素材。順流漂＝兩份錯開半個週期的圖交替淡入淡出；週期＝2 個水面材質寬度÷最快的流速，直的河兩份剛好重疊。同一張地圖有不同流速的河時，慢的那條看得出一點交替。
- 漣漪 `ripple(x, y, 大小)` 最多 16 圈，在河上跟著往下游漂：浮標落水、等魚偶爾冒小圈、試探、咬鉤跟拉竿兩圈（`FishWater._ring()`）、划船每 16px 一圈（`COM_Sail._wake()`）。
- 場景分頁（sandbox）不轉水格，水不會動。
- 測試：`node scripts/test/flow.mjs`（`GPU=1` 用顯示卡量幀率：600 格的湖 111～143fps，空地 134～144）。

## 6. 挖水池（自己養魚，2026-12-18）

**玩起來**：
1. 鏟子 `shovel`（`cat_sub:["shovel"]`，musk 賣，放包包就能用、不消耗）。右鍵空地 →「挖水池」，走到旁邊挖 3 下（3 回合的持續動作），好了直接有水；中斷＝沒挖。
2. 能挖的地同開墾（tileset `till`），另外：四周至少一邊站得了人、地上沒有掉落物、離地圖邊 2 格以上（`map.canDig()`）。**不檢查會不會擋路**（主人決定：擋到了就填平或蓋橋）。
3. 上下左右相鄰＝同一池（斜角不算），格數沒有上限。
4. 1 格養 1 條，可以混養。右鍵「放魚」開包包只亮魚（`UI.MODE.SOW`，同播種），一次 1 條。右鍵「釣魚」，釣一條少一條、不會自動補；沒魚＝只跳訊息。
5. 同種 ≥2 條而且有空位，每 `fish.breed` 天多一條（生魚 2、鯉魚 3、鯰魚 5，不用餵）。滿了或不足兩條＝倒數取消，恢復後重新算。離開地圖、快轉會補算。
6. 右鍵「填平」一次 1 格（要鏟子）：裝得下直接填，裝不下先問，確定後多的魚消失。四面都是水的那格不能填；釣魚中不能填。填平後恢復原地，可以再挖或開墾。
7. 接起來＝魚合在一起、同種倒數取比較快的；斷成兩池＝照魚的位置分，擠不下的移到另一邊，倒數兩邊沿用。
8. 上面停著船（或玩家坐在船上）的水格不能蓋橋、不能填平，大船算整個 3×3；浮標不能拋在自己的船底下，船見 [boat.md](boat.md)。
9. 蓋橋（2026-12-18）：右鍵水格 →「蓋橋」，用 1 片木板 `plank` 蓋 1 格，要從岸邊或另一格橋接出去。橋下還是水：同一池、照樣算 1 條魚的位置，魚從底下游過去。左鍵點橋＝走上去；右鍵只有「拆橋」（木板還回來）、觀察。橋上有人或有道具不能拆；要先拆橋才能填平；拋竿不能落在橋上。湖泊／河流也能蓋。

**資料**：usage `pool`（`["pool","scoop"]`、`defAct:"none"`）、prefab `pool-dug`（`weight:-1`＝牆但不擋視線）。每格水是一個 runtime 物件，Tiled 也可以直接擺（`templates/prefabs/pool-dug.tj`）。

**程式**：

| 檔案 | 做什麼 |
|---|---|
| `src/data/pooldata.js` | 規則純函式：分池 `components()`、繁殖補算 `breed()`；水岸接法由 `extensions/waterlayout.mjs` 共用 |
| `src/manager/pools.js` | `Pools`（每個場景一份）：水格增減後延後一次重新分池；`Pool`：一池的魚（`FishWater`）、繁殖、選用預製水岸圖塊 |
| `src/components/com_pool.js` | 一格水：釣魚、放魚、填平、觀察的狀態、存讀 |
| `src/components/com_dig.js` | 玩家的 `root.canDig(pt)`／`root.dig(pt)` |

- **橋**：不是另一個物件，是水格的狀態（`com_pool.js` 的 `_setBridge()`）：水格的 `weight` 從 −1 換成 1（加上地面＝2，走得過去，但不等於 `GM.W.EMPTY`，所以不會被當空地開墾／放東西）、`root.walkOver`（`GameScene._goEnt`：左鍵當成點地面）。橋面圖 `deckOf()` 照四周接法畫（`pooldata.js` 的 `bridgeOf()`），depth 0.6：魚影 0.5 在下面、浮標釣線 0.7 在上面
- **存檔**：每格存游在那格裡的魚＋這池的倒數 `{pool:{fish:[id], at:{id:總分鐘}, bridge?}}`，讀檔時所有水格建好才合起來算容量。item 裡找不到的魚 id＝沒有那條
- `root.dig()` 要等回合往下走才會做完，走到定位後的互動（`Spot.aEmit`）不能 await 它，不然回合卡住
- 水岸圖集每個 32×32 圖塊四周保留 4px 延伸像素，避免 WebGL 取樣到另一種水岸圖塊。橋面貼圖多畫一欄（33×32）以避免循環取樣出現暗線。
- 放魚動作＝anim.json 的 `stock`（音效 `splash`）、水花＝particle.json 的 `splash`；魚的 `equip` 只給這個動作暫拿
- 除錯指令 `dig`＝玩家旁邊第一個能挖的格子
- 測試：`node scripts/test/pool.mjs`

## 7. 頂替的圖（之後要換）

| 用途 | 現在 | 之後 |
|---|---|---|
| 魚影 | Graphics 半透明深色橢圓 | 魚剪影圖 |
| 浮標、釣線 | Graphics 紅白圓點、白線 | 浮標圖 |
| 鯉魚、鯰魚 icon | `icons:259`（同 raw_fish） | 每種魚一張 icon |
| 鏟子 | 鋤頭的圖（`hoe`／`hoe-icon`） | 鏟子圖 |
| 瞄準游標 | `fish` 借 `GM.ICON.TOOL` | 釣魚游標 |

## 8. 還沒做

- 魚餌（等製作系統）
- NPC 釣魚（作息 `do:"fish"`）
- water.json 的編輯分頁（目前手寫）
