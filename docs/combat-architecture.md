# 戰鬥系統架構筆記

修改戰鬥相關程式碼（`src/core/combat.js`、`src/components/com_stats.js`、`com_action.js`、`com_ability.js`、`src/components/ai/`）之前先看這份筆記。這是目前唯一一份戰鬥系統文件，內容是直接讀程式碼整理出來的，不是設計文件——遇到跟程式碼對不上的地方，以程式碼為準。

## 1. 傷害公式（`src/core/combat.js`）

`computeDamage(attacker, defender, skill)` 是唯一的傷害計算入口（普攻時 `skill` 是 `undefined`，見 §6 武器攻擊 vs 施法）：

```js
// 1. 命中/閃避判定（_hitChance 算、_checkHit 擲骰）
acc = luckRate(攻擊方.acc + (skill.dat?.self?.hit ?? 0), 攻擊方.luk)     // 不封頂
eva = luckRate(防禦方.eva + (skill.dat?.target?.dodge ?? 0), 防禦方.luk)
rnd = Math.random()
rnd >= min(99%, acc) → MISS
rnd >= (acc-eva)  → EVA(閃避)

// 2. 基礎傷害
dmg  = 攻擊方[skill.src ?? 'atk']   // 預設用 atk，技能可指定用別的屬性(例如法術用 int)
baseDamage = dmg * (skill.pow ?? 1) + (skill.flat ?? 0)

// 3. 防禦削減(遞減曲線，防禦越高邊際效益越低)
effectiveDef = 防禦方.def * (1 - (skill.pen ?? 0))     // pen = 穿透率
defFactor = baseDamage / (baseDamage + effectiveDef)
damage = baseDamage * defFactor

// 4. 元素抗性
damage *= 1 - 防禦方.resists[RESIST_MAP[skill.elm ?? 'phy']]

// 5. 暴擊
if(Math.random() < luckRate(攻擊方.cri, 攻擊方.luk)) damage *= 攻擊方.crd

// 6. 隨機浮動 0.95~1.05，最後取整、下限 1
```

⚠️ `skill?.dat?.self?.hit`/`skill?.dat?.target?.dodge` 這條「技能額外命中/閃避加成」的路徑目前是死的——`ability.json` 裡沒有任何技能填過 `dat` 欄位，永遠是 `??0`。

`computeHealing(caster, skill)` 是治療版本，簡單很多：`amount = caster[skill.src ?? 'int'] * (skill.pow ?? 1) + (skill.flat ?? 0)`，沒有隨機浮動、沒有抗性。

檔案裡 91~178 行是一段舊版 `_calculateDamage` 的註解草稿，已經被取代，不用理它。

**命中率顯示**（2026-12-28）：`hitRate(attacker, defender, skill)` 跟 `_checkHit` 共用 `_hitChance()`，只算不擲骰，屬性走 `root.calcStats()`（同 `getTotalStats` 但不動快取），UI 要預估數字一律用它。`GameScene._refreshHitRate()` 每幀更新游標上方的白字「85%」（無條件捨去）：攻擊游標＝普攻（射程外照樣顯示，木樁也有），選了單體技能（SINGLE／DASH）而且打得到＝那個技能（`root.abHitRate(ent)`），範圍類技能、左鍵不是攻擊的角色不顯示。測試 `scripts/test/hitrate.mjs`。

## 1b. 等級、五圍、經驗、幸運（`src/core/level.js`，純函式，2026-12-28）

- **角色共用一套**：五圍總點數＝25＋2×(等級−1)，1 級各 5。`role.json` 寫 `level`＋`ratio {str,dex,con,int,luk}`，`allot()` 照比例分配、總和一定剛好；沒寫＝1 級、平均。`attrs` 是「直接蓋掉公式」，只剩木樁、`resists` 這種特例在用，敵人不要再寫 `atk`／`def`／`hpMax`
- `innate(meta)`＝level＋ratio＋attrs 算出來的天生屬性（`COM_Stats`、選角面板共用）
- **玩家**（`com_exp.js` 的 `COM_Exp`，存 `{exp:{level, exp, alloc}}`，舊存檔沒有＝1 級）：每級 2 點、10 級封頂、升下一級要 目前等級×50；配的點在 `bb.alloc`，`COM_Stats` 加進五圍。`root.gainExp(n)`、`root.freePts()`、`root.allotPts({str:1})`、`root.respec()`（每點 50 金幣）；點體質時目前生命一起加，重置時一起扣（不能拿來補血），升級不補血
- **經驗來源**：打死 `kind` 是 rogue／monster／animal／boss 的（等級×10，要是玩家打死的，見 `npc._ondead`）、委託 `reward.exp`、劇情指令 `exp+50`
- **幸運** `luckRate(p, luk, max=0.95)`＝p×(1＋3%×(幸運−5))，用擲骰那一方的幸運。套在命中、閃避、暴擊、效果的 `chance`（`addEffs` 第 4 個參數 `{by}`＝施加的人）、偷竊、撬鎖、魚咬鉤；傷害 ±5%、外觀和台詞的隨機不套。畫面上的閃避、暴率是還沒套幸運的
- 面板：`UiProfile` 五圍旁的 ＋ 先記著，按 ✔️ 才分配；`UiObserve` 名字旁顯示等級；除錯指令 `exp <n>`；測試 `scripts/test/level.mjs`

## 2. 屬性計算管線（`src/components/com_stats.js`）

`getTotalStats({attacker, stage, skill})`（綁在 `root.getTotalStats`，[com_stats.js:637](../src/components/com_stats.js#L637)）是屬性彙總的唯一入口：

```
五圍基礎值(str/dex/con/int/luk，§1b)＋玩家配的點
  → 裝備 meta(_metaOfEquips：atk/def/range/type，來自 item.json 的欄位)
  → buff/debuff/裝備 mods(_getMods：basA/basM 疊加在基礎五圍上、derA/derM 疊加在衍生屬性上)
  → 衍生屬性(_derivedStats)：
      HPMAX = CON x 10
      ATK   = 五圍 x 1.5 + 裝備atk；法杖看 INT、弓看 DEX、其他(空手也是)看 STR
      DEF   = CON + 裝備def
      EVA   = DEX x 0.01
      CRI   = min(50%, DEX x 0.01)
      CRD   = 1.5(基礎暴擊倍率)
```

結果會快取在 `this._total`，靠 `_dirty` 旗標控制（[com_stats.js:241](../src/components/com_stats.js#L241)）；只要呼叫時帶了 `attacker`/`stage`/`skill` 任一參數就強制重算（每次真的攻擊都會重算，平常讀取用快取）。

### 2.1 回合制持續效果

`_processEffs_TurnStart`/`_processEffs_TurnEnd` 處理 DOT/HOT、暈眩、buff/debuff 倒數——這塊是完整可用的，不是半成品。

### 2.2 扣血與死亡

`_takeDamage(dmg)`（[com_stats.js:337](../src/components/com_stats.js#L337)）：套用 HP 變化、依 `dmg.type`（`GM.CRIT`/`GM.MISS`/`GM.EVA`/`GM.HIT`）噴對應的傷害數字彈窗、`emit(GM.EVT.DAMAGE)`；HP 第一次歸零時（`alive && hp<=0`）額外 `emit(GM.EVT.ONDEAD)`，之後不會重複觸發。

玩家造成的效果帶 `by:'player'`（跟著存檔）：被持續傷害弄死時，`ONDEAD` 的攻擊者＝最後讓牠中這個效果的人，討伐委託跟經驗才算得到。給自己的效果先放 `_tmp`，回合結束才加入；一招打多個目標時每次命中都會累加進去。

## 2b. 飢渴與回血（2026-12-28，`com_stats.js`，只有 `role.json` 寫 `survival` 的角色＝玩家）

- 每回合飢餓 +0.05%、口渴 +0.25%。兩個都低於 70%、不在戰鬥中：每 5 回合生命 +1（`_naturalRegen()`，常數在檔案開頭）
- 到 100% 每回合各扣 1，會死（`_starve()`）。不走 `_takeDamage()`，不發 `DAMAGE`，所以不會每回合打斷持續動作；只有剛到 100% 那一下中斷。70%、100% 各顯示一次訊息，`root.starving`＝有一個到 100%
- 這兩件事在 `_turnStart()` 的 `await` 之前做：一般模式不等 `TURNSTART`
- 睡覺 `passTime()` 每分鐘算一次，飢渴 1/4、回血速度相同；到 100% 由 `Sleep` 叫醒，睡著時不扣血
- 食物不回血；`small_heal_potion` 效果 `{key:"hp", a:20}`。戰鬥中 `Player.use()` 花一回合，還沒輪到自己時不能用；換裝備不算
- 測試 `scripts/test/survival.mjs`

## 3. 攻擊流程

### 3.1 玩家點擊

`com_cmd.js` 的 `_cmd({pt, ent, act})`：
- `bb.sta===GM.ST.ABILITY`（已經用 `selectAbility` 選好技能待點擊目標)→ 呼叫 `root.useAbility(ent)`
- **取消選取**（2026-12-29）：點同一個技能格、Esc、右鍵點空地（含沒有選單的物件，這一下不跳開墾／挖的選單）。右鍵點有選單的角色／物件＝照樣開選單、技能留著，「觀察」也不取消；點選單其他動作＝先取消再做。都走 `UiMain.cancelAbility()`（角色狀態跟技能格紅框一起清），場景端是 `GameScene.cancelAbility()`（多還原游標、重算路徑）。測試 `scripts/test/abcancel.mjs`
- 一般攻擊（`act===GM.ATTACK`）→ 有射程就 `root.attack(bb.ent)`，沒射程先移動靠近

⚠️ **`root.useAbility` 疑似沒有接線**：全專案 grep `root.useAbility\s*=` 找不到任何綁定，`com_ability.js` 只綁了 `root.selectAbility`/`root.unselectAbility`/`root.useAb`（[com_ability.js:272-276](../src/components/com_ability.js#L272-L276)），沒有 `useAbility`。照現在的程式碼，選完技能點擊目標會直接噴 `TypeError: root.useAbility is not a function`，還沒實測確認，但這條路徑看起來是斷的。

### 3.2 NPC AI 觸發

見 §4，最後一樣會走到 `root.attack(target, ability)`。

### 3.3 共同路徑：動畫 → 傷害 → 死亡

```
root.attack(target, ability)                          // com_action.js _attack()
  → 近戰(_attack_Melee)：位移動畫，到位後 onHit
  → 遠程/法術(_attack_Ranged/_attack_Spell)：Projectile 投射物，命中後 onHit
  → onHit = _onDamage(target, ability)
      → computeDamage(attacker, target, ability)       // combat.js
      → target.takeDamage(dmg, attacker)                // com_stats.js _takeDamage
          → 扣血、噴彈窗、emit(GM.EVT.DAMAGE)
          → HP 歸零 → emit(GM.EVT.ONDEAD, attacker)（只觸發一次）
```

讀檔時已死的 NPC 由 `npc.js` 補發 `emit(GM.EVT.ONDEAD, null, true)`，第二個參數 `instant` 讓 view 直接擺成屍體、不播動畫。

### 3.4 `ONDEAD` 之後的收尾（事件驅動，各元件各自處理）

| 元件 | 動作 |
|---|---|
| `view.js` `_ondead` | 關互動 zone、等彈窗跑完、移除 weight/block、depth 降半格(墊在活人下面)；有 `meta.corpse` 就換成該圖(之後不再重畫裝備)，沒有就「躺平」：整個 shape 以支點（`view.pivot`，身體中心，見 [anchor.md](anchor.md)）轉 `meta.fall`(預設 90，四足動物填 180)度並移到 grid 中心、往背對攻擊者方向倒(沒攻擊者就往面向的反方向)、漸變灰色 tint；死亡演出的 promise 由 `root.waitDying()` 取得 |
| `com_inventory.js` `_strip` | 把裝備、`loot`、金幣倒進屍體。`kind` 是 `GM.LOOT_KINDS`（rogue／monster／boss）的裝備每件只有 `GM.LOOT_EQUIP`（20%，吃玩家幸運）留下；背包裡的東西、`role.json` 的 `loot:[道具 id]` 一定留（身上正好有那件＝那件一定留，不多給）；一般 NPC 全留。金幣＝`gold`，有 `goldMax` 就每隻在兩者之間隨機。任務要的東西一定要寫 `loot` |
| `com_loot.js` `_ondead` | 有 `meta.skin`/`meta.meat` 就開「解剖」互動（需要持有 sword 類武器） |
| `npc.js` `_ondead` | 狀態改 `GM.ST.DEATH`、`QuestManager.onKill(id)`、關閉 observe/attack 互動、5 個 tick 後移除（有排程的話改標 `removed:true` 存檔） |
| `player.js` `_ondead` | 狀態改 DEATH、取消回合註冊、等 `waitDying()` 倒地播完再停 500ms 才送出 `'gameover'` |
| `com_anim.js` `_ondead` | 停 idle、標記死亡，之後 `anim_hit` 不再閃白/後退(不然 clearTint 會洗掉屍體的灰色) |
| `com_stolen`/`com_trade`/`com_talk`/`com_disp`/`com_inventory`/`com_nav` | 各自收掉自己的互動/路徑資源 |

## 4. AI 決策（`src/components/ai/`）

Utility AI（不是狀態機/行為樹）：`com_ai.js` 的 `UtilityDecider.decide()` 每個 tick 幫每個行為算分，跑分數最高的那個。

行為權重表 `wTBL`（[com_ai.js:82](../src/components/ai/com_ai.js#L82)）依 `role.json` 的 `meta.style` 決定：

| style | flee | attack | idle |
|---|---|---|---|
| `aggressive`（例：wolf） | 0 | 3.0 | 1.0 |
| `skittish`（例：horse） | 3.0 | 0 | 1.0 |
| `passive_fighter`（預設值，未知/未設定 style 都會落到這個） | 0 | 2.0 | 1.0 |
| `passive_coward`（例：melanie） | 2.0 | 0 | 1.0 |

`BehAttack`/`BehFlee` 的 `score()`：`aggressive`/`skittish` 無條件觸發；其他 style 要看好感度（favor）是否 `<= GM.FAV.HATE` 才會攻擊/逃跑。

⚠️ `role.json` 有些角色的 `meta.style` 寫 `weak`，但 `wTBL` 沒有這個 key，會靜默 fallback 成 `passive_fighter` 的權重——不確定是刻意（`weak` 只影響數值、不影響 AI 行為）還是漏掉，改 AI 權重前先確認一下。

**AI 只會偵測/鎖定玩家**（`com_sense.js` `_sensePlayer()` 只回傳玩家或 `null`），沒有 NPC 對 NPC 的戰鬥/仇恨系統。

`BehAttack.act()` 想用技能時呼叫 `root.useAb('atk')`/`root.useAb('heal')`（`com_ability._query(tag)` 依 `DB.ability(id).tag` 篩選），見 §5 的資料缺口。

`ai_tmp.js`、`com_ai.js` 裡被註解掉的 `BehChase`/`BehTest` 是實驗性/未接線的行為，不在目前跑的行為清單裡。

## 4b. 重招預告（第 2 批，2026-12-28）

`ability.json` 有 `windup`（蓄力幾回合）的技能＝敵人的重招，id 用 `e_` 開頭、不上能力樹。`root.queryAb()` 查不到它，要用 `root.queryHeavy()`；玩家不能用（`com_ability` 不認識 `line`／`leap`）。

| 檔案 | 做什麼 |
|---|---|
| `src/core/heavy.js` | 純計算：`heavyPlan()` 打哪些格子（用不了＝null）、`heavyVictims()`、衝刺／撲擊落點 |
| `src/components/com_windup.js` | `root.windup(target, id)` 開始、`root.stepWindup()` 倒數到就出招、`root.breakWindup()` 打斷；狀態 `bb.windup={id,left,cells,aim}`，不存檔 |
| `com_action.js` `_heavyAttack()` | 出招的動畫跟傷害（箭、火球、衝刺、撲擊、震地），傷害走 `_onDamage()` |

- 範圍在開始那一刻鎖定成格子，之後不跟玩家；出招時站在紅格裡的都打，**包含其他敵人**
- `scope`：`line` 直線 `range` 格（遇牆停；`rush`＝自己衝過去）、`arc` 面前 3 格、`area` 射程內 `w×h`、`group` 身體往外擴到 `w×h`、`leap` 跳 `range` 格咬目標那格。`minRange`＝比這近就不用
- 開始時就進冷卻，所以被打斷也算用過。打斷：控制效果（`com_stats._addToActives`）、真的被推動（`com_action._knock`）；死掉紅格立刻收掉
- 姿勢：武器動畫停在 `ready`（`hold` 的拉弓停在最後一格），出招才放開；身上的樣子是 fx.json 的 `windup`
- 紅格最後一回合較濃，還要再等的較淡；玩家在範圍裡又正在走路或忙，會先停下來
- 角色自己的 `effects`（role.json）＝只有普攻附加的效果，匕首盜匪的中毒寫在這裡

## 5. 技能資料（`public/assets/json/ability.json`）

`DB.ability(id)` 讀取。目前約 24 個技能，**只有 `fireball`/`firewall` 有完整的戰鬥數值**：

```json
"fireball": {
    "type": "spell", "tag": "atk", "cd": 3, "range": 5,
    "pow": 1.5, "flat": 10, "elm": "fire", "src": "int",
    "sprite": {...}
}
```

其他技能（`slash`、`dash`、`whirlwind`、`heal`、`cure`、`steal`、`lockpick`、`butcher`、`stealth`、`barter`...）都只有 `icon`/`type`/`tw`/`us`（圖示+中英文說明文字），**沒有 `pow`/`flat`/`elm`/`src`/`tag`/`cd`/`range` 這些實際跑戰鬥計算需要的欄位**——`slash` 的說明文字寫「造成 115% 傷害」，但完全沒有對應資料，純粹是文案佔位。

⚠️ **`COM_Ability._use(target, id)`（[com_ability.js:213](../src/components/com_ability.js#L213)）目前用 `type` 分流,但 `type:"active"` 同時被攻擊技能（`slash`/`dash`）跟治療技能（`heal`/`cure`）共用**：

```js
if(this._ability.type===GM.ACTIVE)     // GM.ACTIVE === 'active'
{
    // 一律當成治療處理：computeHealing() + root.heal()
}
else if(target && this._isInRange(target.pos))
{
    // 只有 type==='spell' 的技能(目前只有 fireball/firewall)會走到這裡
    root.attack?.(target, this._ability);
}
```
實際驗證過：`slash`/`dash`（近戰攻擊技能）跟 `heal`/`cure`（治療技能）的 `type` 值都是 `"active"`，兩者現在完全走同一條「治療」分支——用 `slash` 只會嘗試治療目標，不會攻擊。目前唯一能正常造成傷害的技能路徑是 `type:"spell"` 的 fireball/firewall。要修的話，分流依據應該換成 `tag`（`atk`/`heal`/...）而不是 `type`，但目前 `tag` 欄位在資料裡也幾乎沒填（只有 `fireball` 有 `tag:"atk"`），兩件事要一起補。

`ab_tree.json`（`DB.abTree`）是技能樹的節點座標＋前置技能 `refs`（例如 `whirlwind` refs `slash`/`dash`），沒有解鎖花費/等級需求欄位——這塊解鎖規則（如果有）應該在 UI 端（`uiability.js`），沒在這次調查範圍內確認。

### 5.1 遮擋（視線/攻擊）

「擋不擋」跟「能不能走」(weight) 是分開的兩套資料：

- `map.blockGrid[ty][tx]`：整數計數，`>0` 就擋。`map.isBlocked(tx,ty)` = 地圖外 ‖ `blockGrid>0`
- Tile：`collide` 或 `weight=0` 預設擋；tile 屬性 `block`（bool）可明確覆寫
- 物件：View 的 `isBlock`（Tiled 屬性，預設 false）為 true 時，`_addWeight`/`_removeWeight` 會在 `gridTiles` 範圍 ±1；門開關用 `root.setBlock(on)` 切換。目前設 `isBlock=true` 的 template：建築、cabinet、stove、well、tree、door；桌椅床箱不擋（桌子 `weight=-1` 不可走，但不擋）
- 角色不進 blockGrid：`map.los(from,to,{roles})` 在 `roles:true` 時另外檢查活著的角色所在格
- 技能會不會被角色擋由技能的 `roles`（`ability.json`，預設 `false`，不分敵我）決定，套用在施法範圍格（`_genRangeGrid`）、cone 格子（`_coneTiles`）、group/area 找目標（`_findTargets`）；目前沒有技能填 `roles:true`（火球、弓箭都不被人擋）
- 用到的地方：`map.los()`（技能遮擋、NPC 感知 `com_sense._canSee`）、`com_ability` 的 cone 格子跟施法範圍格（`isBlocked` 的格子不能選）
- 打不到自己的技能（`tag:"atk"` 而且不是 AREA）選取時不畫自己那格，點那格照樣算在範圍內（`_showRange()`）
- 施法範圍格：SUMMON/AREA 只排除地圖外、不看遮擋/LOS（可以隔牆放、中心可以指在爐子上），SUMMON 另外要 `_zoneCells()` 至少一格可生成才算範圍內；其他技能排除 `isBlocked` 的格子
- area-like 技能（SUMMON/AREA/CONE）的中心/方向 = `pt ?? target?.pos`（玩家用游標、AI 用目標），選取中 hover 物件不顯示白框
- DASH scope（衝刺）：點 Chebyshev ≤range 內的角色，落點 = 目標周圍 8 格中 `map.isStandable()`、`map.los(me,p,{walk:true})` 直線可達且距離 ≤range 的最近格（已貼身就原地），`_use()` 改走 `root.dashAttack(target, landing, ability)`（不經 `root.attack()`）：出發就佔落點格子、舉刀完才直線衝到目標中心前 20px，抵達揮砍命中，接著跟擊退同時滑回落點；技能的 `knock`（格數）在 `_onDamage` 命中（非 MISS/EVA）且目標沒死時，沿「攻擊者→目標」方向真的換格子推開，推不動就不推
- ARC scope（斬擊 `slash`）：操作同 CONE（點哪都只決定方向、不畫施法範圍網格），方向吸附到 8 方向，打「那格＋周圍 8 格環上的左右鄰格」共 3 格（排除 `isBlocked`，不看 LOS/牆角），沒目標不發動；`_use()` 改走 `root.sweepAttack(targets, center, ability)`：手臂+劍以角色中心為軸、轉到方向 -90° 起手，前衝 12px 到位才順時針掃 180°，掃完所有目標同時命中
- 火牆（`ZoneView`）：`map.isOpenGround()`（可走且不擋）以外的格子不生成、不登記 weight、不燒人，施放預覽也不畫；外觀是 fx.json 的 `zone.fire`（[fx-tool.md](fx-tool.md)）：前後兩排火夾住站在裡面的人；技能的 `cast.wait`＝先聚氣幾 ms 才放

### 5.2 地面痕跡 `mark`（隕石坑，2026-12-29）

技能寫 `mark:{img, glow?, dur?, scale?}`＝投射物打到地上那一刻，在落點留一個坑（目前只有流星雨 `meteorshower`）。**純視覺**：不佔格、不影響尋路和傷害、不存檔，換地圖或讀檔就沒了。

- 只有 `travel.type` 是 `spell`／`fall` 的會留（`com_action.js` 的 `_fly()` → `_leaveMark()`），砸中角色的跟 `minCount` 補位的空格都算；飛到一半被牆擋下的不留。敵人的重招（`_heavyAttack()`）不走這裡。
- `map.isBareGround()` 的格子才留：走得過去的地形、沒有固定物件擋著、不是水（蓋了橋的水格也不算）；角色站著沒關係。跟火牆的 `isOpenGround()` 不同，那個連樹、桌子的格子都算。
- 大小：寬＝投射物大小（`travel.size` × 這顆隨機到的 `travel.scale`）× `mark.scale`（沒寫＝1），高照圖的比例，左右隨機翻面。`glow` 跟 `img` 要畫在同樣大小、同中心的畫布上。
- 時間：`GroundMark`（`src/misc/effs.js`）聽 `TimeSystem`，留 `dur` 回合（沒寫＝5）。施放那回合的結算不算，所以是接下來 `dur` 個回合看得到：第 1 回合疊 `glow`（不吃光照，晚上也亮）、最後 1 回合變淡、然後消失。流星雨 `cd` 是 6，下次放之前舊坑剛好清完。
- depth 0.3：地面圖層上面，角色、物件下面。
- 測試 `scripts/test/crater.mjs`。

### 5.3 隕石 `meteor`（流星雨的外觀，2026-12-30）

`travel.type` 是 `fall` 的技能寫 `meteor:{launch?, particle?, light?, shake?, sfxIn?, sfxHit?}`＝投射物換成火球包著石頭、落地炸開。**只管外觀**，傷害跟 `minCount` 補位照舊（每個敵人一顆，不足的隨機砸空格）。程式在 `src/core/meteor.js` 的 `Meteors`，一個場景一份（`Meteors.of(scene)`），燈、聲音、震動的上限全場共用。

- 順序：`cast`（聚火，`wait`）→ `launch` 一道火光衝天 → `sfxIn` 呼嘯 → 各顆照 `randomDelay` 落下 → 落地炸開。空格的那幾顆（`_attackDecor()`）等同一個 `_casting`，聚火時不會先掉。
- 飛行：`travel.img`＝不帶火的石頭（`fx-meteor-rock`，`scripts/mist.mjs` 從 `fx-meteor` 切出來），寬＝大小 × 0.36；火是 pipeline `Meteor` 即時算的，顏色跟像素格同火牆。落點有影子＋紅光，越近越大。
- 落地：傷害、隕石坑、`fx.particle` 都在炸開那一刻。空地＝碎石（`particle`）＋一團團往外推的塵土；水面＝只有漣漪；屋頂、樹、牆＝只有火、畫在最上層。
- 閃光：半徑＝大小 × `light`，約 0.4 秒，同時最多 4 盞，滿了搬最舊的。
- 震動：每顆 120ms，強度照大小 `shake` 的 0.5～1 倍；前一下沒震完，只有更強的才蓋過去，不疊加。
- 聲音：`sfxHit` 寫多個就隨機挑，越大越低沉越響，同時最多 4 聲；檔案由 `scripts/sfx.mjs` 合成，Preloader 照 ability.json 載。
- 測試 `scripts/test/meteor.mjs`（`SHOT=<資料夾>` 另外拍白天、晚上的慢動作圖）。

### 5.4 火浪 `nova`（燃燒術的外觀，2026-12-31）

`scope` 是 `group`、沒有 `travel` 的技能寫 `nova:{h?, ms?, pillar?, particle?, light?, shake?, sfxIn?, sfxHit?, vol?}`＝一圈立著的火從施法者腳下掃到 `w×h` 的邊緣。**只管外觀**，傷害、附加效果照舊；唯一的差別是扣血時機。程式在 `src/core/nova.js` 的 `Nova`（放一次建一個，播完自己清）＋ `com_action.js` 的 `_attack_Nova()`。

- 順序：`cast`（聚火粒子，`wait` ms）同時身體泛紅、火光變亮、`sfxIn` → 爆開（`fx.particle` 噴在施法者身上、`sfxHit`、震一下、一盞跟著火浪擴大的燈）→ 火浪 `ms` 內掃到邊緣（越外面越慢）→ 餘火自己熄。火浪掃到邊緣就往下走，不等餘火。
- 火浪：pipeline `Nova`，色階、像素格同火牆，不吃光照。每 8px 一排，各排照火腳的位置排 depth，所以人後面的火被人擋住、人前面的蓋住人。形狀是圓角方形，四個角也掃得到。
- 燒得到的格子跟施法範圍格同規則（`isBlocked`、看不到的不燒），所以牆上、牆後沒有火。
- 命中：掃到誰，誰才扣血（`reach()`，大型目標看離施法者最近那格）。沒閃過的在自己佔的格子竄起火柱 `pillar` px（借火牆的 `FireWall`，前後夾住人）、噴 `particle`；落空、閃避只跳文字。
- 焦痕：`mark`（§5.2 的 `GroundMark`）零散留在空地，中心密、邊緣疏，寬＝一格 × `mark.scale`。
- 範圍內沒人照樣放、照樣進冷卻；範圍內除了自己都會中，包含村民。
- 測試 `scripts/test/nova.mjs`（`SHOT=<資料夾>` 另外拍白天、晚上的慢動作圖）。

## 6. 裝備數值（`public/assets/json/item.json`）

武器（`cat:"CAT_WEAPON"`）的 `type`（`melee`/`ranged`）、`range`、`atk`、`effects`（`{type:"mod", key:"str", a:1}` 這種修正值陣列，餵給 `com_stats.js` 的 `_metaOfEquips`/`_getMods`）目前是實際在跑的部分——現階段角色的戰鬥力主要由裝備決定，技能系統（除了 fireball/firewall）幾乎不影響數值。

武器的 `anim`（`anim.json` 的 id，如匕首 `stab`）是普攻動畫，`_metaOfEquips` 另外帶進 `total.anim`（`GM.ANIM` 不在 `GM.COMBAT` 裡，因為 `COMBAT` 會列在屬性面板）；選法見 [fit-tool.md](fit-tool.md)。

**武器攻擊 vs 施法**：武器 `effects` 裡帶 `stage` 的效果（`atk` 的命中/閃避修正、`hit` 的附加 debuff/DOT/吸血/自我 buff）只在「武器攻擊」時生效——普攻（`computeDamage` 的 `skill` 為 `undefined`）或技能有 `weapon:true`（`ability.json`，目前 `slash`/`dash`/`whirlwind`/`snipe`）。其他技能算施法，這些效果由 `com_stats.js` 的 `_equipEffects()` 濾掉；武器上沒有 `stage` 的常駐 mod、非武器裝備的效果不受影響。`weapon` 跟 `reqClass` 是兩回事：`reqClass` 只管能不能用，新增武器技能要兩個都記得填。

## 7. `GM` 常數（`src/core/setting.js`）值得注意的地方

- `GM.ATTACK='attack'`（互動指令名）跟 `GM.ST.ABILITY='ability'`（`bb.sta`，代表「已選技能待點擊目標」）是兩個不同用途、字串恰好相關的常數，改的時候別搞混。
- `GM.EVT`（403 行附近）：`ONDEAD`/`UNDERATK`/`DAMAGE`/`TURNSTART`/`TURNEND`，戰鬥事件都掛在這裡。
- **戰鬥開始與結束**（`src/systems/battle.js` 的 `Battle`，2026-12-28）：`GS.mode` 是 `GM.MODE.NORMAL`／`COMBAT`，影響 `GameScene.process()` 是同時還是依序處理回合。
  - 開始：`com_action.js` 的 `_onDamage()` 有人出手（木樁除外）→ `Battle.start()`
  - 結束：每回合 `Battle.tick(scene)`，連續 3 回合沒有敵人盯著（`watchers()`）→ 回 `NORMAL`＋訊息「戰鬥結束」；有人出手的那回合不算。盯著＝活著、`root.isHostile()`、而且有 `bb.sensePlayer`、`bb.alarmPos`（被同伴叫來正趕路）或 `bb.windup`（蓄力中）；昏迷的不會更新感知，8 格內一律算盯著
  - `root.isHostile()`（`COM_AI`）＝會還手（權重 `attack > 0`）而且（`aggressive` 或好感 ≤ `HATE`）；`COM_Busy` 的威脅判斷也用它
  - `Battle.cornered()`：盯著玩家的敵人貼在旁邊（含斜角）＝不能換地圖（`GameScene._changeScene()` 擋）
  - 戰鬥中不能手動存檔；選單「離開」先問，不存檔就回主選單
- **打輸**：`GameScene.restart()` 讀取上次存檔（`Game` 場景），不再刪檔。上次存檔＝進地圖、睡醒、手動存檔、離開到主選單時寫的那份；進地圖那次要等場上物件都建好才存（`create()` 最後），因為 `createRuntime()` 會先清空 `runtime`。**換地圖花一回合**：`_changeScene()` 確定能換才呼叫 `Player.passTurn()`（TURNEND→時間 +1→TURNSTART，燃燒扣血、狀態倒數、飢渴都算），被擋下不花時間；燒死就留在原地圖。**死了就不寫檔**（`save()`）、也不能換地圖（變暗途中死掉就取消，留在原地等 GameOver）；舊版留下的生命 0 存檔，讀進來時補滿血
- 除錯指令：`spawn <角色> [數量]`（盜匪、怪物、動物，離開地圖就消失）、`heal`、`exp <n>`
- ⚠️ `GM.P`（177~235 行附近）是一整組跟頂層 `GM.*`（238~316 行附近）重複的戰鬥常數（`BASE`/`COMBAT`/`RESIST` 等），命名還不一致（`GM.P` 用 `CRID`，頂層用 `CRD`）。目前 `combat.js`/`com_stats.js` 全部都用**頂層**那組，`GM.P` 沒人在用，疑似是沒清掉的舊草稿，不要照著 `GM.P` 的命名去改東西。

## 8. 已知缺口總結（依影響排序）

1. `COM_Ability._use()` 用 `type` 分流攻擊/治療，但 `slash`/`dash` 這類攻擊技能跟 `heal`/`cure` 治療技能的 `type` 都是 `"active"`，現在用非 spell 技能一律會被當成治療處理，不會造成傷害
2. `ability.json` 24 個技能只有 2 個（`fireball`/`firewall`）填了 `pow`/`flat`/`elm`/`src` 等戰鬥數值，其餘都是圖示+文案佔位
3. `com_cmd.js` 呼叫 `root.useAbility(ent)`，但沒有任何元件綁定這個方法名（只有 `selectAbility`/`unselectAbility`/`useAb`），選技能點擊目標這條路徑疑似會直接噴錯，需要實測確認
4. AI 的 `queryAb('atk')`/`queryAb('heal')` 依賴 `tag` 欄位，資料裡幾乎沒填，AI 實質上只能用 fireball 施法
5. AI 只鎖定玩家，沒有 NPC 對 NPC 的戰鬥（重招會誤傷同伴，但不會因此打起來）
6. `role.json` 的 `style:"weak"` 在 AI 權重表裡沒有對應項目，會靜默 fallback

這份筆記本身沒有動任何程式碼——上面列的都是現況記錄，要修哪一項再個別討論怎麼改。
