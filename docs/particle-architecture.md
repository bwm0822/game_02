# 粒子特效架構

一套粒子系統：資料在 `public/assets/json/particle.json`（手寫來源檔），播放在 `src/core/particle.js`（Phaser 3.86 內建 ParticleEmitter 的薄包裝）。遊戲跟工具的 Phaser 預覽共用同一支，core 不 import DB，遊戲端自己 `DB.particle(id)` 查（查不到 `dlog(T.WARN)`）。

## 條目格式

一筆＝Phaser `ParticleEmitterConfig` 原樣，加上自己的欄位：

| 欄位 | 說明 |
|---|---|
| `img` | `p-dot`／`p-soft`／`p-spark`／`p-square`／`p-ring`＝內建形狀（第一次用到才用 canvas 畫）；texture key（`key` 或 `key:frame`）；其他字＝emoji，畫成 32px 的 `emoji:<字>` 貼圖快取。沒寫＝`p-dot` |
| `mode` | `burst`＝一次噴 `count` 顆（預設 10），噴完自動銷毀；`stream`（預設）＝持續噴 |
| `duration` | stream 噴多久（ms）。呼叫端傳的優先；兩邊都沒有＝噴到 `stop()` |
| `local` | `true`＝emitter 加進 parent container，粒子跟著物件走；預設 world＋follow，噴出去的粒子留在原地 |
| `depth` | `'under'`＝畫在目標底下（目標 depth −0.5，每幀跟著更新）；預設 `Infinity` |
| `x`, `y` | 發射點偏移 |

友善寫法（`emitterConfig()` 轉換）：`tint`／`color` 可寫 `'#ff6600'`（單值、陣列、`{start,end}`、`{min,max}`、`{random:[]}` 都行）；`blendMode` 可寫 `'ADD'`；`emitZone`／`deathZone` 的 `source` 寫 `{x,y,w,h}`（沒寫 x/y＝置中）、`{x,y,r}`、`{x1,y1,x2,y2}`；deathZone 要勾 `local` 才相對發射點（follow 模式粒子是世界座標，見 particle-tool.md 的陷阱）。emoji 粒子丟掉 `tint`／`color`（彩色字形染色會髒）。

`p-` 開頭保留給內建形狀，`scripts/textures.js` 擋 `textures/` 裡 `p-` 開頭的檔名。

## 播放

```js
import {playParticle} from '../core/particle.js';
const h = playParticle(scene, DB.particle('ember'), {target: role, oy: -20});
h.stop();          // 停止發射，剩下的飄完才銷毀
h.stop(true);      // 立刻清掉
await h.done;      // 銷毀時 resolve（預設不等，粒子只是裝飾）
```

`opts`：`x`/`y`（沒 target 時的世界座標）、`target`、`parent`（local 用，沒給＝target）、`ox`/`oy`、`duration`、`count`、`area:{w,h,cells}`（區域：發射範圍改成置中的 w×h 矩形，stream 的 `quantity`／burst 的 `count` 乘 `cells`）、`depth`、`followDepth`（world 模式的「最上層」改成 target depth +0.5 每幀跟著，不是 `Infinity`；只有 prefab 粒子零件用，技能／狀態特效／Tiled 物件粒子照舊蓋過全場景）、`flipX`（左右鏡像：`mirrorDef()` 把 `speedX`／`accelerationX`／`gravityX`／`x`／`rotate` 取負、`angle`→`180−a`、emitZone／deathZone 鏡像；粒子一律照「面向右」寫）、`at`（`()=>{x,y}`：沒 target／parent 時每幀把發射點挪過去＋`def.x/y`，已經噴出去的留在原地；回傳 null＝不動）。

生命週期：
- follow 模式 emitter 放 (0,0)（Phaser 的 follow 是粒子出生在 target＋offset 再套 emitter transform）
- 目標 `active` 變 false 或 `scene` 沒了就自動 `stop()`——不聽目標的 `destroy` 事件（GameObject 覆寫了 `on/off/emit`，聽不到）
- emitter 自己的 `destroy`（parent container 被砍、場景關閉）→ 拿掉 update 監聽、resolve `done`
- 不存檔

ADD 粒子放進掛了 postFX（hover 外框 rexOutline）的 container：Phaser 的 `PostFXPipeline.bindAndDraw()` 合成時不設混色，container 最後畫的是 ADD 就整塊被 ADD 到背景上變白（prefab 的 local 火星，hover 著點火最容易遇到）。`src/core/postfxblend.js` 在 `postBoot` 把它包一層、合成前換回 NORMAL，`prefab.mjs` 最後一段驗。

## 使用端（規劃，見計畫順序）

- 技能（已完成，`com_action.js`）：`cast`／`travel`／`fx` 物件內的 `particle`
  - `cast.particle`：`_castFx()` 在施法者身上噴（follow），不等；`cast.img` 有設定才跳指定圖。summon 型（`com_ability.js`）走 `root.castFx`
  - `travel.particle`：`Projectile` 的 `trail`（spell／fall／ranged 都有），world＋follow 投射物，命中時 `stop()` 讓殘留的飄散；emitter 比投射物先建，同 depth 畫在後面
  - `fx.particle`：`_hitFx()` 在命中點（目標的 pos，或補位空格）噴，不等；`fx.img` 有設定才跳指定圖
  - 能力分頁檢查 `cast`／`travel`／`fx` 的 `particle` 在 particle.json 有沒有（這三個物件在表單的「特效框」改，見 [ability-tool.md](ability-tool.md)）
- 武器動畫（2026-12-17，`anim.json` 的 `fx:[{particle, from?, to?}]`）：`COM_Anim` 時間軸到 `from`（沒寫＝hit）開始噴、到 `to`（沒寫＝end＝開始收回；`hold` 動畫沒寫＝放開 `anim_end()` 才停）`stop()`，被打斷也停；發射點＝動的那隻手上道具的 `equip.tip`（暫拿工具優先，`view.handTip(node)`，空手＝手腕）用 `at` 每幀跟著，噴的當下照 `root.faceDir()` 帶 `flipX`；粒子分頁把 anim.json 算進引用（↗ 跳試穿動畫分頁）。見 [fit-tool.md](fit-tool.md)
- fx.json（已完成）：上層 `particle`（狀態期間持續）／`tickParticle`（tick 時噴、不等），`img` 改選填
  - 效果特效（`com_disp.js`）：`_fxOn` 開 `particle`（follow 角色，位置＝`cellPos()`＝cell 的 align＋ox/oy，`fxcell.js` 跟 attachCell 共用），閃一下的特效也常駐粒子（沒 particle 的閃一下照舊不建 entry）；`_fxTick` 噴 `tickParticle`；`_fxOff` stop。沒 img＝不建 cell（body 照樣能套，`bodyTween` 的 holder 可以是空的）
  - 區域（`ZoneView`）：`_playSpawn` 播完才開整片一個 emitter（`area.source`＝只從有生成的格子冒，`cells`＝有生成的格數），`_playTick` 在那格噴 `tickParticle`，`_playEnd` stop，`_remove` 立刻清；沒 img 的區域格子照樣登記（權重、`hasCell`），只是沒有圖。以上在 `src/core/zonefx.js` 的 `ZoneFx`；fx 有 `zone.rows` 時改成一排一個 emitter（`area.source` 自訂發射範圍、`lit` 吃 Light2D），見 [fx-tool.md](fx-tool.md)「資料」
  - 特效分頁：圖下面多「粒子／tick 粒子」兩格（下拉 particle.json 的 id、↗ 跳粒子分頁），檢查 id 存在、沒 img 也沒粒子才警告；預覽改 `Phaser.AUTO`（WebGL，tint／ADD 才看得到）連粒子一起播，所有播出去的粒子記在 `st.bursts`，`stop()` 全清
- 地圖（已完成，`src/manager/map.js`）：
  - Tiled 物件的自訂屬性 `particle`（string）＋選填 `px`/`py`（int）：`_objParticle()` 在物件中心（矩形＝中心、點＝本身、tile 物件的 y 是底部所以往上半格）＋px/py 持續噴。這個物件有建成 GameObject（有 type）就 follow 它（被銷毀自動停），照存檔已經不在了（init_prefab 後 `active` 是 false）就不噴；沒有 type 的純裝飾點就固定在那裡。`@群組` 條件不成立的 layer 整層跳過，不噴
  - 地圖本身的自訂屬性 `particle`：`_mapParticle()` 環境粒子（下雨、落葉…），`opts.screen`＝emitter 放在畫面上緣中間＋def.x/y、`setScrollFactor(0)` 跟著鏡頭；`emitZone` 自己寫畫面寬的範圍（如 rain 的 `{x:-600, w:1200}`）。動態天氣（劇情指令蓋掉）以後再做
  - 換地圖＝GameScene 重建，emitter 跟著場景清掉；不存檔
  - 粒子分頁有專案資料夾時掃 `maps/**/*.json`、`templates/**/*.tj` 的 `properties` 裡 `name:'particle'` 算引用（顯示 檔名・物件名稱／「地圖」，不能 ↗）
- 工具殼「粒子」分頁（特效後面）：已完成，見 [particle-tool.md](particle-tool.md)；`builtinCanvas(key)` 給工具畫內建形狀圖示

測試：`node scripts/test/particle.mjs`。
