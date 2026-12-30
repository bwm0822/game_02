# 特效工具（tools/fx）

視覺化編輯 `public/assets/json/fx.json`（手寫來源檔，沒有 xlsx、沒有轉檔腳本）。`npm run dev` 後開 `/tools/#fx`（殼見 [tools-shell.md](tools-shell.md)）。讀寫／undo／三方合併／改名刪除沿用 `tools/common/doc.js`，跟道具、角色編輯器一樣，見 [item-editor.md](item-editor.md)，這裡只寫特效專屬的。

## 資料

`fx.json` = `{id: {img, cell, spawn, idle, tick, end, body}}`，遊戲用 `DB.fx(id)` 查，查不到就不顯示。一筆是哪一種，由**誰引用它**決定（不另外存欄位）：

| 種類 | 誰引用 | 遊戲怎麼播 |
|---|---|---|
| 效果特效 | ability／item 的 `effects[].id`（`type: action` 的瞬間效果不播，不算） | `com_disp.js`：效果進 `_actives` 時 `fxOn`（spawn→idle 常駐），每回合扣血／控制刷新 `fxTick`，結束 `fxOff`（end）；`cell.flash:true` 不常駐，只在 tick 時播 spawn→tick→end |
| 區域特效 | 技能的 `zoneFx`（火牆 `firewall`） | `HazardZone` 讀 `DB.fx(ability.zoneFx)` 交給 `ZoneView`：每格一個，spawn 依 `stagger`／`from` 逐格長出來，角色站的那格 tick，到期 end |

- `img`：emoji，或 textures 的 key（`sheet:格子`／`atlas:frame`／單張圖）。選填：沒寫就只有粒子（沒 img 也沒粒子才警告）。
- `particle`／`tickParticle`：particle.json 的 id（[particle-architecture.md](particle-architecture.md)）。效果特效：效果期間在 cell 的位置持續噴（閃一下的也是）、每次 tick 噴一次；區域特效：spawn 完整片一個 emitter（條目寫每格的量）、tick 那格噴一次。表單在圖下面，下拉 particle.json 的 id、↗ 跳粒子分頁。
- `cell`：`size`（沒填 30）、`scale`（數字或 `[min, max]` 隨機）、`alpha`、`flipX`（`true`／`"random"`）；效果特效另有 `align`（`top`／`center`／`bottom`＝view 上緣／中間／下緣）、`ox`／`oy`、`flash`；區域特效另有 `jitter`（每格隨機偏移 ±px）。
- `spawn`／`idle`／`tick`／`end`：Phaser tween 設定，套在格子的 holder 上。`idle.randDelay` 是隨機延遲上限；區域的 `spawn.stagger`（逐格間隔 ms）、`spawn.from`（`center` 中心往外／`near` 離施法者近的先／`random`）。
- `body`：效果特效才有，套在角色身體 `view.shape` 上，只支援 `angle`，以腳底為支點轉（圖示跟著繞），解除時轉回 0。
- `ice`（選填，效果特效才有，2026-12-30，只有凍結 `frozen` 用＝冰封術、暴風雪）：冰柱前後夾住、整個人包起來，畫法在 `src/core/icecage.js` 的 `IceCage`（`attachCell()` 看到 `ice` 就建它，介面同 `FxCell`）。有 `ice` 就不看 `cell` 的大小跟 spawn／idle／tick／end，`img` 只當工具清單的圖示。
  - `{img, bits, ring, alpha, tint, glint, particle}`：冰柱 spritesheet（前 3 格高的包人、後 2 格矮的斜在兩側；圖要不透明、底邊貼齊格子下緣）、碎冰 spritesheet、霜圈單張圖、前排疊起來多實（預設 0.35，輪廓線和亮面照比例跟著變，`glass()` 第一次用到時烤一張玻璃版貼圖）、身體染的顏色、幾 ms 閃一次反光、竄出和炸碎時噴的粒子。
  - 流程：霜圈浮出 0.18 秒 → 停 0.12 秒 → 冰柱由兩側往中間竄出（約 0.2 秒），這段丟進 `root.wait()`，回合等它凍好；控制效果每回合刷新＝閃一次反光；解除＝身體馬上恢復、冰閃白炸碎、碎冰落到腳邊淡掉。讀檔直接是凍好的樣子；還沒凍好就結束（當場打死）＝霜圈淡掉，不炸。
  - 被打：`COM_Anim._hit()` 先問 `root.fxHit()`，有冰就身體不彈，改成冰抖一下、掉幾片碎冰（冰不會破，回合數照規則走）。
  - 前排緊接在 `view` 前面、後排和霜圈在 `view` 後面，傷害數字和頭上的圖示都在冰前面。大小照 `RoleView.bodyBox`（`rect` 扣掉圖片透明留白，看 role.json 的 `thumb`），越寬越多根。
  - 身體顏色走 `RoleView.tintBase(c)`：受傷閃白之後、期間換裝都會回到這個顏色，死亡變灰優先。冰不吃光照，晚上也看得清楚。
  - 圖是程式畫的頂替圖（`node scripts/ice.mjs`）；換成手繪圖時同檔名、同尺寸蓋掉就好，提示詞在提示詞分頁「冰封冰柱／冰封碎冰／冰封霜圈」，蓋掉後別再跑那支腳本。
- `zone`（選填，區域特效才有，2026-12-29，目前毒霧 `poisonmist`、暴風雪 `blizzard`、火牆 `firewall` 用；沒寫＝照舊）：
  - `rows`：粒子一排一個 emitter、depth＝那排格子中心 y+1，人泡在霧裡；格子輪到出現時才開始冒。沒寫＝spawn 播完才開整片一個 emitter、畫在最上層。兩種都只從有效的格子冒（牆、桌子不冒）。
  - `ground`：格子圖貼地（depth 0.3，同隕石坑），沒寫＝該格 y+1。
  - `lit`：格子圖和粒子吃 Light2D（tick 粒子跟 fx.json 其他特效不吃）；場景沒開光照（工具預覽）就照原色。
  - `particle`：出場時在中心噴一次。`light`：`{r, color, i, flicker, n}` 整片一盞燈，淡入淡出；`n`＝沿著長邊排幾盞、各抖各的（火牆 3 盞）。
  - `fire`（2026-12-30，只有火牆用）：`{h, front, speed, px, colors, particle}`＝連成一片的高火牆（`src/core/firewall.js` 的 `FireWall`）。有它就不畫格子圖，`img` 只當清單的圖示，`cell`／`idle`／`tick`／`end` 用不到，`spawn` 只剩 `stagger`／`from`。
    - 火焰由 pipeline `Fire` 即時算：雜訊往上竄、色階壓成 5 色（`colors`，外圈到焰心）、每 `px` 一個像素塊；不吃光照，晚上也最亮。`main.js` 的 postBoot 先裝好，特效工具用到才裝。
    - 一排裡連在一起的格子算一段（牆、桌子擋住就斷開、斷口收尖）；每段兩片：後排高 `h`、depth＝站那格的人後面，前排高 `front`、depth＝格子中心 y+1。朝左右放的 1×5 就是一排一段。
    - 每格自己的火力：出場竄到 1.3 倍再落回、燒到人那格竄到 1.55 倍（超過 1 同時變亮），一段裡線性內插所以看不出格子。快結束照 `fade` 變矮，到期 0.55 秒縮進地面，每格冒一團 `fire.particle`（煙）。
  - `mark`：`{img, glow, dur, scale}`＝結束後留在空地上的痕跡（`ZoneView._leaveMarks()` 用 `GroundMark`，規則同隕石坑：水面、有固定物件的格子不留、不存檔；工具預覽沒有）。
  - `vortex`（2026-12-30，只有暴風雪用，取代橫向的 `gale`）：`{img, n, arcs, period, h, flat, fogImg, fog}`＝罩住整片的直立漩渦（`src/core/vortex.js` 的 `Vortex`，自己畫、不走 particle.json）：像素弧線＋往上飄的雪點＋柱頂雪煙＋底部白霧。
    - 每條弧線／每顆雪繞自己的扁圈轉（圈心在範圍裡前後錯開，越扁錯開越多，才會整片塞滿、每一排的人都被繞到）。弧線照地面位置一段段畫進各排的 Graphics（depth＝那排格子中心 y+1），轉到人後面被擋住、轉到前面蓋過人。
    - `img`＝spritesheet，格子順序 小雪點、大雪點、雪煙、雪煙；`n`＝雪點數、`arcs`＝弧線數（含淡入淡出的）、`period`＝轉一圈 ms、`h`＝柱高 px、`flat`＝圈圈的高是寬的幾成（0.7＝45 度俯視，越小越像從側面看，柱高 `h` 要跟著配：俯視越多柱子越矮）、`fogImg`＝霧團的圖（沒寫＝沒有霧）、`fog`＝霧團數。
    - 底部的白霧：毒霧那張 `fx-mist`，大小、濃淡照 `poison-mist` 粒子，深淺混著染色才看得出在轉；沿圓角方形繞中心轉（約 2.5 秒一圈，`FOG_W`），分到各排，人泡在裡面。地上不鋪圖、沒有圓環，範圍就靠霧標示，所以四個角落也要有霧。
    - 弧線不吃 `lit`（晚上也亮），雪點、雪煙、霧照 `lit`。固定往同一邊轉，不看施法方向。
    - 出場＝細柱 0.6 秒從中心撐開；之後強度不變，有人受傷也不變（`tickParticle` 照噴，在角色身上）；快結束照 `fade` 變少變慢；到期 0.6 秒往外甩散。
    - 牆、樹的格子不受傷，但漩渦和霧照樣經過（毒霧的粒子只從有效格子冒，不一樣）。
  - `sfx`：`{in, loop, vol}`＝出場響一聲＋低聲循環（`audios/sfx/` 的檔名，Preloader 照 fx.json 載；`ZoneView` 放，工具預覽沒有聲音）。循環走 `AudioManager.startLoop()`：同一個 key 只播一份、音量取最大的那個 ×音效音量，快結束照 `fade` 變小、到期 0.6 秒淡出、換地圖就停。聲音由 `node scripts/sfx.mjs gale-in gale`（火牆 `flame-in flame`）合成。
  - `fade`：剩最後 1 回合時整片（粒子、格子圖、燈）淡到幾成。
  - 到期：停止冒，`rows` 的殘霧 1 秒內淡掉才銷毀。
  - 圖是程式產生的：`node scripts/mist.mjs`（`fx-mist` 白色霧團、顏色靠粒子 tint；`fx-poison-ground` 48px，邊緣漸層跟鄰格互補，所以 `cell.size` 要是 48 拼起來才均勻；`fx-vortex-bits` 48×48 四格；`fx-scorch`／`fx-scorch-glow` 火牆的焦痕和餘燼）。

播放邏輯都在 `src/core/fxcell.js`：`FxCell`（單格）、`attachCell()`（效果特效掛在角色哪裡）、`bodyTween()`、`zoneDelays()`（區域 spawn 先後）；整片區域（格子＋粒子＋燈）是 `src/core/zonefx.js` 的 `ZoneFx`。遊戲跟這個工具的預覽呼叫同一份，改動作改這裡。

## 介面

- 左：特效（有人引用）／未使用（灰）／缺特效（灰，effects 或 zoneFx 指到、fx.json 沒有的 id，點了可以「用範本建立」）。清單旁的小字是引用的種類（dot、debuff、區域…）。
- 表單：
  - 「用到的」列出每個引用，↗ 跳到能力／道具分頁那一筆。
  - 圖（選圖器同道具分頁）、格子（`cell`，依種類只顯示有用的欄位，其他 key 在「其他」JSON）。
  - 區域特效多一個「整片」框＝`zone`（勾選／數字／出場粒子／光），清空就刪 key。
  - 有 `ice` 的特效：「格子」和各階段換成「冰封」框，預覽按「被打」看冰抖。
  - 每個階段一個框，可「建立」「移除」。內容是半結構化表單：時間參數（時長、曲線（下拉 Phaser ease）、延遲、來回、重複 `-1`＝無限；idle 多隨機延遲、區域的 spawn 多逐格間隔／從哪開始）＋屬性列（`scale`／`scaleX`／`scaleY`／`alpha`／`x`／`y`／`angle`，值可以是數值、相對 `+=`／`-=`、從→到；換屬性名位置不變）；表單沒列到的 key 在「其他（JSON）」。框標題的「JSON」整段切成 JSON 框改。
- 版面（`.split`／`.form`／`.split > .pv`）跟粒子分頁共用 `tools/common/style.css`：表單在自己那欄折行、不蓋到預覽（見 [particle-tool.md](particle-tool.md)）。
- 右：預覽（Phaser，`preview.js`，`Phaser.AUTO`＝WebGL，粒子的 tint／ADD 跟遊戲一樣）。左邊框可拖改寬（同粒子分頁：`resizeRight()`，記 `tools.right.fx`，雙擊回 160×140 畫布×2；畫布照 8:7 跟著變大、看到更多，區域特效的自動縮放照新尺寸算）。粒子一起播（上身開、tick 噴、解除停、重播／停止全清），particle.json 存檔後重讀。
  - 效果特效套在角色上：下拉選 role.json 的角色（預設第一個怪物，記在 `localStorage` 的 `tools.fx.role`），照角色編輯器的 `partsOf()` 合成一張貼圖當 `view.shape`（部位查 `part.json`），root／view／shape 的關係跟 `RoleView` 一樣，所以 `align`、`body` 的支點跟遊戲一致。灰線是地面（角色位置）、灰框是 view（w×h）。
  - 區域特效不放角色，照第一個引用它的技能的 `zoneW×zoneH`（`src/data/zonecells.js`）排格子（鏡頭縮到放得下），施法者當作站在區域左邊兩格（`from: near` 用），tick 隨機挑一格。
  - 區域特效另有「快結束」鈕（`zone.fade`），自動循環在第 2 次 tick 後變淡。預覽沒有光照，`lit`／`light` 要到場景分頁看。
  - 上身（spawn→idle；閃一下的是 spawn→tick→end）、tick、解除（end）、重播；「自動循環」＝上身→每秒 tick 共 3 次→解除→停一秒再來（按上身／tick／解除會關掉自動循環）；速度 1×／0.5×／0.25×（tween 的 timeScale，循環的間隔一起變）。改了任何欄位就重播，畫布不重建。
- 總覽：圖、種類、大小、基準、閃、有哪些階段、用到的。

## 檢查（只警告）

沒有 img／textures.json 沒有那張圖、`cell` 欄位型別、`align`／`flipX` 不認識的值、階段不是物件、時長等不是數字、不認識的曲線、spawn／tick／end 無限重複（end 無限＝特效不會消失）、閃一下還有 idle／body（遊戲不會播）、`body` 有 `angle` 以外的屬性、區域特效有閃一下／body、`zone` 的型別／`fade` 超出 0～1／粒子不存在／光的顏色不是 `#rrggbb`、效果特效寫了 `zone`、同一個 id 同時被當區域跟效果特效、`ice` 的圖不是 spritesheet／`alpha` 超出 0～1／顏色不是 `#rrggbb`／粒子不存在。

能力分頁另外檢查技能的 `zoneFx` 有沒有在 fx.json（`zoneW`／`zoneH`／`zoneDur`／`zoneFx` 是能力表單的「區域寬／高／回合／特效」）。

## 改名／刪除

id 就是效果 id 或 `zoneFx`，改名只動 fx.json 的 key，確認框列出 ability.json／item.json 等檔案裡的引用（不跟著改，要自己到能力／道具分頁改）。

## 程式結構

| 檔案 | 內容 |
|---|---|
| `schema.js` | `CELL`、`STAGES`、`TIME`、`PROPS`、`EASES`、`valMode()`、`forKind()`（欄位只給區域／效果特效）、`template()` |
| `main.js` | 引用收集（`collectRefs()`：能力／道具／角色的 effects 陣列＋技能 `zoneFx`；有 `windup` 的技能算引用 `windup`）、檢查、表單、清單、總覽 |
| `preview.js` | Phaser 預覽（只裝 BBCode 外掛給 emoji 用），import 遊戲的 `src/core/fxcell.js`、`src/core/zonefx.js`；角色合成、textures 圖切貼圖用 `tools/common/pvstage.js`（粒子分頁共用） |

測試：`node scripts/test/fx-tool.mjs`（`window.__fx`，OPFS 假資料夾：原樣往返、引用與缺特效、cell 表單、tween 表單、檢查、改名列引用、預覽（stun 掛在上緣＋body 擺動、解除轉回正、改了重播、閃一下、自動循環、區域 5×1 格、毒霧 zone 表單與分排）、殼裡 ↗ 跳能力分頁）。
遊戲端的 `zone`：`node scripts/test/zonefx.mjs`（牆壁格不冒、由內往外、分排深度、變淡、結束清乾淨、火牆的前後排／斷開／竄高／變矮／三盞燈／焦痕、暴風雪的漩渦進出場／深度／白霧／風聲／室內禁用）。
冰封：`node scripts/test/icecage.mjs`（前後層、包過頭頂、回合等凍好、被打、解除清乾淨、竄到一半解除、凍著打死、讀檔、體型）。
