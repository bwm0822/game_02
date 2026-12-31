# 種菜

地圖上的田＋可以放的種植箱（同一種種植格）；每一格自己的鐘，種下起每 24 小時一輪，這輪有澆水就長一天，沒澆不長、不會死；肥料讓收成多幾個。2026-12-15 提案定案＋5 步完成（原 `farming-plan.md`）。

---

## 1. 玩法

1. 跟 karen 買種子（蘿蔔／馬鈴薯／番茄）、肥料、種植箱、澆水器。
2. 種植格有三種（第三種＝自己開墾的田，見下面「開墾／剷平」）：
   - **田** `field-01`：Tiled 一格一個擺好的（村子 m_00_00 圍籬菜園 3×2，tile x37–39、y38–39），可以走上去（`weight:4`）、撿不走。**錨點在格子上緣中間**（同椅子，2026-12-17）：田跟作物是同一個 `_shape`、depth＝錨點 y，站在田那格的角色（錨點＝格子中心）比它大＝整個人在土跟作物前面；站在上面那格的角色照樣被長高的作物擋腳。`cropY` 相對錨點（田寫 24＝底邊往上 8）。
   - **種植箱** `planter-01`：包包裡的裝置（item `planter`），放法同鍋子（放置模式、玩家附近空地）；空的時候右鍵撿回來，有作物撿不起來；跟著 runtime 存檔。
3. 空格右鍵＝**播種**：走過去開包包（`UI.MODE.SOW`），只有種子（item 有 `grow`）亮，點一包：包包先關，再做動作（見下面「動作」）種下（扣 1）。
4. 每一輪右鍵＝**澆水**：要**澆水器**（`cat_sub` 有 `watering` 的道具，如 `watering-can`；水瓶 `bottle` 不行，2026-12-17），手上的先用、再來包包裡第一個有水的；包包的暫拿到手上（`root.hold()`），播 `anim.json` 的 `pour`（倒下去那一刻＝hit），水滴是 pour 的 `fx`（`water-pour`，stream：hit 開始從壺嘴噴、開始收回時停，壺嘴＝item `equip.tip`＝圖上比例 `[u,v]`，面向左自動鏡像，見 [fit-tool.md](fit-tool.md)），`root.anim_done()` 等手收回來才放回去；hit 那一刻扣 1 格、土變濕。動畫不寫在 item 的 `anim`（那是裝備時的普攻動畫）。同一輪澆過不扣；沒澆水器／澆水器空的各有訊息（「澆水」照樣出現，點了才說）。音效＝`pour` 的 `sfx`。澆過的土變暗。
5. 一輪結束（種下後滿 24 小時的倍數）：這輪有澆＝長一天、土變乾；沒澆＝停著。
6. 右鍵＝**施肥**（扣 1 個 `cat_sub` 有 `fertilizer` 的道具，一格一次，成熟前）：收成多 `fert` 個。
7. 成熟右鍵＝**收成**：作物進包包（滿了掉地上），格子變空。成熟的放著不會爛。
8. 右鍵＝**觀察**：名字＋說明下面多一段狀態（`root.farmStatus()`）：空的可以播種／作物 生長 n／m 天／需要澆水 或 已澆水（還有 N 小時長大）／可以施肥 或 已施肥／成熟了可以收成。

**左鍵只走過去**（三種種植格、所有狀態，2026-12-18；井也一樣）：走到旁邊停下，不做事、不開選單，游標是一般箭頭；動作都從右鍵選單做。

### 播種／澆水／施肥／收成的動作（2026-12-18）

四個共用玩家的 `root.anim_use(target, id, anim, apply, {inHand})`（`COM_Anim`，果樹／蘑菇的採集也用它）：面向這格、暫拿道具（`root.hold()`，手上本來就有的不用）→ 播 `anim.json` → **hit 那一刻**才扣道具、改狀態、發訊息（`apply()`）→ `root.anim_done()` 手收回來才放下。

| 動作 | 拿 | 動畫 | 粒子（動畫的 `fx`） | 音效（動畫的 `sfx`） |
|---|---|---|---|---|
| 播種 | 那包種子 | `sow`：抖兩下 | `seed-pour`（抖一下一撮） | `sow` ×2 |
| 施肥 | 肥料 | `fert`：左右橫掃 | `fert-pour` | `fert` |
| 澆水 | 澆水器 | `pour`：往前倒 | `water-pour` | `pour` |
| 收成 | 空手（`root.hold(null)`＝前手的武器這段時間收起來） | `reap`：伸下去抓住往上拔 | `reap-burst`（葉子，噴一次） | `reap` |

- hit 前動畫被打斷＝沒做、不扣；hit 後＝做完了。播不了動畫（沒有手腕、沒這個動畫）＝直接生效。
- 期間玩家 `sta=GM.ST.ACTION`：點畫面、`root.cmd()`、`root.next()` 都不理，做完回原本的狀態。
- 種子、肥料是 `CAT_ITEM`，寫 `equip`（圖、大小、握點、角度、噴發點 `tip`）就能暫拿（`isHandheld()`），不能裝備；沒寫 `equip`＝手上不畫東西，粒子從手腕噴。擺放在試穿分頁的「道具」格調。
- 音效是 `node scripts/sfx.mjs` 合成的 wav，要調聲音改那支的數字重跑。

### 只站左右施作（2026-12-17）

種植格（三種都是）上的**所有動作**（播種、澆水、施肥、收成、觀察、剷平、撿種植箱）跟開墾，都只能站在格子的**左邊或右邊**（側面揮鋤頭／倒水動畫才逼真），不站上下：

- 能力宣告：`caps.js` 的 `CAPS.farm.side:'lr'`（`sideOf(usage)`），`Fixture` 設 `root.side`，`GameObject.getPts()` 照它叫 `map.getApproachEps(rect, tile, {side})`→`ringEps(…, {side:'lr'})` 只列左右；開墾的 `Spot` 也是 `'lr'`。
- **左右都站不了＝不能做**（不退回上下）：右鍵空地不出「開墾」（`map.canTill()` 多看 `map.hasSide()`）、種植箱放置模式不給放（`GameScene._placeTileOk()`，綠色範圍也不畫那格）、Tiled 擺的種植格 `node scripts/maps.js` 警告（`mapcheck.js` 的 `sideIssue()`）。
- 「站得了」**只看地形＋固定物件，不算角色**（`map._staticWeight()` 扣掉站在那格的角色 weight）：玩家自己站在旁邊、NPC 路過都不影響能不能做；真的走過去才照當下找路，一邊有人就走另一邊。並排的田站得上去（`weight:4`），一排田照樣能從隔壁那塊施作。

### 開墾／剷平（2026-12-17）

第三種種植格＝**自己開的田**：

1. 跟 musk 買鋤頭（item `hoe`，`CAT_EQUIP`＋`cat_sub:["hoe"]`，20 金，圖暫借十字鎬）。手上或包包有就算（同斧頭／十字鎬，用的時候自動暫拿），不消耗。
2. **右鍵空地**（沒指著物件、一般模式、玩家閒著）：這格能開墾才跳選單「開墾」（有鏟子時同一個選單還會有「挖水池」，見 [fishing.md](fishing.md) §6），都不能就什麼都不做（不跳反灰選單）。
3. 能開墾＝這格**最上層非空的圖塊**在 tileset 有 `till:true`（`town-tiles.tsj`、`terrain_tiles_v2.tsj` 標了純草地＋純泥土的中心格，過渡邊／懸崖／棧板／水沒標），而且沒被物件或角色佔（weight＝空地）、不擋、左右至少一邊站得了人（見上面「只站左右施作」）。
4. 選「開墾」＝走到那格左邊或右邊、揮一下（1 回合），原地長出一格田：usage `tilled`（`farm`＋`level`）、prefab `field-tilled`（圖先抄 `field-01`），跟著 runtime 存檔（`{x,y,type:'tilled',prefab:'field-tilled'}`，沒有 item id；錨點同 `field-01` 在格子上緣，2026-12-17 從底邊改過來，之前存檔的開墾田會掉一格、剷平重開）。永遠留著、不限數量。
5. 田右鍵「**剷平**」：要鋤頭，走過去揮一下，整個物件移除（底下的圖塊從頭到尾沒改過）。有作物先跳確認（作物名），作物直接沒了；空田不問。村子 Tiled 的田（`plot`）沒有剷平。

## 2. 資料

### item.json：種子的 `grow`

```json
"seed_carrot": {
  "cat": "CAT_ITEM", "cat_sub": ["seed"], "icon": "carrot-seed", "gold": 5, "cps": 20,
  "lab": "蘿蔔種子", "des": "種在田裡，每天澆水，三天收成",
  "grow": {"days": 3, "out": {"id": "carrot", "n": 2}, "fert": 1, "img": ["carrot-sprout", "carrot-growing", "carrot-mature"]},
  "equip": {"sprite": "carrot-seed", "scale": 0.2, "oy": 0.6, "a": 90, "tip": [0.5, 0.05]}
}
```

| 欄位 | 意思 |
|---|---|
| `days` | 要澆幾輪水才成熟（正整數） |
| `out` | 收成 `{id, n}`（`n` 沒寫＝1） |
| `fert` | 施過肥多收幾個（沒寫＝1，0 以上整數） |
| `img` | 生長階段的圖（texture key，可寫 `key:frame`），最後一張＝成熟，前面的照 `grow/days` 平均分；至少兩張，**不能用 maps 的圖**（Preloader 不先載） |

`cat_sub` 要有 `seed`（沒有＝警告），有 `seed` 沒 `grow`＝錯誤。檢查 `src/data/farmcheck.js`（`node scripts/farm.js`，run_all 會跑）。

作物 9 種（種子 `seed_<作物>`，天數／收成／施肥＋／種子價／作物價）：

| 作物 | 天 | 收 | 肥 | 種子 | 作物 |
|---|---|---|---|---|---|
| `carrot` 蘿蔔 | 3 | 2 | 1 | 5 | 8 |
| `cabbage` 高麗菜 | 4 | 1 | 1 | 8 | 20 |
| `potato` 馬鈴薯 | 4 | 3 | 1 | 6 | 8 |
| `tomato` 番茄 | 5 | 3 | 1 | 6 | 10 |
| `onion` 洋蔥 | 5 | 3 | 1 | 6 | 10 |
| `corn` 玉米 | 5 | 2 | 1 | 8 | 15 |
| `wheat` 麥束 | 6 | 4 | 2 | 8 | 8 |
| `rice` 米 | 6 | 4 | 2 | 8 | 8 |
| `pumpkin` 南瓜 | 8 | 1 | 1 | 15 | 50 |

圖在 `textures/crops/`：種子 icon `<作物>-seed`、`grow.img`＝`<作物>-sprout`／`-growing`／`-mature`、作物 icon `<作物>`；`-withered` 還沒用（沒澆水不會死）。作物用單張圖、不用 prefab（位置／大小不對再考慮）。食物（`CAT_FOOD`，生吃 hunger −0.05）；`wheat`／`rice` 是素材（`CAT_ITEM`＋`material`，麵粉／白飯配方還沒做）。

其他道具：`fertilizer`、`planter`（`CAT_DEVICE`、`bb.prefab:"planter-01"`、`device.type:"planter"`）、`baked_potato`、`veggie_soup`。karen 的初始貨架（role.json `inv`）有 9 種種子各 10、肥料 10、種植箱 2、澆水器 2。

配方（recipe.json）：烤馬鈴薯、番茄蔬菜湯（灶）、種植箱（工作台，木板 4）。

### usage.json

```json
"plot":    {"caps": ["farm"], "defAct": "none"},
"planter": {"caps": ["farm", "pickable"], "defAct": "none"},
"tilled":  {"caps": ["farm", "level"], "defAct": "none"}
```

田只有 `farm`＝撿不走；種植箱多 `pickable`，`COM_Pickable` 的 pickup 看 `root.canPickup()`（`COM_Farm` 掛：沒作物才 true）；開墾的田多 `level`（剷平）。

### prefab.json

| 欄位 | 意思 |
|---|---|
| `cropY` | 作物圖底邊的 y（相對錨點，預設 −8）；`caps.js` 的 farm `pf`，場景分頁屬性區看得到 |
| look `wet`／`dry` | 有零件寫 `look:"wet"`＝澆過換那張；**都沒有＝所有 png 染暗**（`WET_TINT`，頂替） |
| `hoverPoly` | 田一格緊貼一格：描 png 的外框跟著物件 depth，會被隔壁的田蓋住，所以 `field-01` 用方框多邊形（最上層） |

錨點在格子底邊中間（放置模式放 prefab 的位置），`thumb`／`grid`／`zone` 一格 `{x:-16, y:-32, w:32, h:32}`（種植箱高 35）。

## 3. 程式

| 檔案 | 內容 |
|---|---|
| `src/components/com_farm.js` | `COM_Farm`：狀態 `{seed, at, grow, water, fert, round}`、補算、動作、作物圖、觀察狀態、存讀 |
| `src/data/caps.js` | `CAPS.farm`（`act`、`side:'lr'`、`pf.cropY`）、`sideOf()` |
| `src/core/gameobject.js` | `root.side`：`getPts()` 傳給 `getApproachEps()` |
| `src/data/mapcheck.js` | `isSideObj()`／`sideIssue()`：種植格左右都站不了人＝警告（`scripts/maps.js`）；`navgrid.js` 的 `objectWeight()` 也讀 prefab 的 `weight`（同遊戲） |
| `src/items/fixture.js` | `COMS.farm` |
| `src/components/com_pickable.js` | pickup 看 `root.canPickup?.()` |
| `src/scenes/GameScene.js` | `sow(plot)`（同 `fill()`：開包包＋只亮 `grow`＋`Ui.setMode(UI.MODE.SOW, plot)`）、聽 `send('sow')` |
| `src/ui/uicommon.js` | `Ui.setMode(mode, data)`＋`Ui.modeData` |
| `src/ui/uiclass.js` | SOW 模式點格子＝`sow()`：`Ui.modeData.sow(owner, id)`，種好關包包 |
| `src/ui/uiobserve.js` | 物件有 `farmStatus` 就在說明下面畫 |
| `src/components/view.js` | `ItemView._occSprites()` 也算 `putUnder` 夾進來的單張圖（作物） |
| `src/core/setting.js` | `GM.REAP/SOW/WATER/FERT`（ORDER 在 FISH 後面）、`UI.MODE.SOW` |
| `src/ui/uicursor.js` | `reap`／`sow`／`water` 游標 |
| `src/ui/uidebuger.js` | `grow [天數]`：玩家 2 格內有作物的直接長 n 天；`till`：上下左右第一個能開墾的格子直接開 |
| `src/manager/map.js` | `tillGrid`（建圖時照最上層 tile 的 `till`）、`canTill(pt)`、`hasSide(tx,ty)`／`_staticWeight()`（不算角色）、`ringEps({side})`、`addRuntime(type, x, y, obj)` |
| `src/components/com_till.js` | `COM_Till`（玩家）：`root.canTill(pt)`／`root.till(pt)`／`root.takeTool(cat)`（拿出工具＝回傳放下函式，沒有＝null＋訊息） |
| `src/components/com_level.js` | `COM_Level`（能力 `level`）：act `level`，`root.level(taker)` |
| `src/items/spot.js` | `Spot`：空地一格（不是 GameObject），右鍵選單的目標，`getPts()`＝左右兩格、`aEmit('till')` 轉給玩家 |
| `src/scenes/GameScene.js` | `groundOption(pointer)`（右鍵空地）、聽 `send('confirm', msg, cb)`（元件要問是非題） |
| `src/items/fixture.js` | `init_runtime({prefab})`：沒有道具、直接給 prefab 的 runtime 物件，存檔寫 `prefab` |

### 生長（照種植時間，不靠背景管理員）

```
at    ＝種下的時間（TimeSystem 總分鐘）
輪    ＝floor((現在 − at) / 1440)，種下那一刻＝第 0 輪
round ＝補算到哪一輪；water ＝最後澆水那一輪（沒澆過 −1）
_catchUp(): while(round < 目前輪){ if(water===round && grow<days) grow++; round++; }
濕＝沒成熟且 water===目前輪；成熟＝grow≥days
```

`TimeSystem.register` 每次時間前進補算（場景 shutdown 取消）、`load()` 也補，所以離開地圖再回來照算，只補到最後澆水那一輪。

### root 上的 API

| | |
|---|---|
| `farm` | 狀態副本＋`ripe`／`wet`，空＝null |
| `sow(taker, seedId)`／`water(taker)`／`fert(taker)`／`reap(taker)` | 都是 async（等動作做完）；成功回傳 true，失敗發訊息 |
| `farmStatus()` | 觀察的字（陣列一行一筆） |
| `farmGrow(n)` | 除錯：直接長 n 天 |
| `canPickup()` | 沒作物＝true |

動作 act 照狀態 `EN`／`HIDE`；左鍵只走過去＝usage.json 寫 `"defAct": "none"`（`GameObject.act` 回 undefined，`COM_Cmd` 走到就停；prefab 的 `defAct` 可以蓋掉，見 [prefab.md](prefab.md)「左鍵預設動作」），井也一樣。

### 存檔

`{farm:{seed, at, grow, water, fert, round}}`，空格存 `{farm:null}`（什麼都不回 `GameObject.save()` 不寫，舊狀態會留著）。田照 uid（prefab），種植箱走 runtime（`init_runtime` 帶回，`objType`＝`planter`）。種子 id 不見了（mod 拿掉）＝空格。

## 4. 頂替圖

| 用在 | 現在用 | 之後要畫 |
|---|---|---|
| 田 | `town-tiles:12`（耕地格） | 翻過的田土 |
| 濕土 | 同一張染暗（`WET_TINT`） | 濕土（寫 `look:"wet"` 零件就不染） |
| 種植箱 | `crate_open_01` ×0.82 | 木框種植箱 |
| 芽／小苗 | `icons:196`／`icons:197`（盆栽 icon，看起來像種了一盆盆的花） | 土裡的芽、各作物小苗 |
| 成熟作物 | `icons:230` 蘿蔔、`icons:232` 大蒜（頂替馬鈴薯）、`icons:233` 番茄 | 長在土裡的蘿蔔／馬鈴薯／番茄 |
| 種子 icon | `icons:198`（三種共用） | 各一張 |
| 馬鈴薯 icon | `icons:232` 大蒜 | 馬鈴薯 |
| 肥料 icon | `icons:322` | 肥料袋 |
| 種植箱 icon | `icons:195`（空盆） | 種植箱 |
| 烤馬鈴薯／番茄蔬菜湯 icon | `icons:192`／`icons:249` | 各一張 |

## 5. 測試

`node scripts/test/farm.mjs`：播種／澆水（水瓶不行、澆的時候澆水器在手上、澆完放回）／換輪（23:59 不算、滿 24 小時才長）／沒澆不長／離開三輪只補一輪／施肥／收成數量／觀察字／存讀 null／種子不見＝空格／左鍵田、井只走過去／SOW 模式（種子亮、其他不亮、先關包包再播動作）／播種、施肥拿在手上、hit 前不扣、鎖操作、打斷不扣／作物圖階段／村子 6 格田（可走、不能撿、觀察、染暗、離開再回來狀態還在）／種植箱（放置、能力、有作物不能撿、cropY、離開再回來還在、收完撿回）／karen 貨架／配方。

`node scripts/test/till.mjs`：tileset till 讀進來／沒鋤頭不跳選單／右鍵空地選單只有開墾（目標 Spot）／不能鋤的格子不跳／開墾（type、prefab、能力、動作、這格不能再開、可走、鋤頭不消耗、runtime 寫 prefab）／種東西離開再回來還在／剷平（有作物問、取消、沒鋤頭不問、確定移除、這格又能開、存檔不復活、空田不問）／村子的田沒剷平／musk 賣鋤頭。

## 6. 還沒做

- 鋤頭的圖（現在借十字鎬）、開墾田自己的圖（現在抄 `field-01`）。
- 地圖整張禁止開墾的開關（城鎮廣場之類，需要時再加）。
- 澆水壺、一次澆一排、灑水器。
- 季節、天氣（下雨自動澆）、枯萎、爛掉、蟲害。
- 多次收成的作物。
- 收成給種子／種子製作。
- NPC 幫忙種、村子田地的劇情。
- 種子 `grow` 的工具分頁（現在手寫 item.json）。
