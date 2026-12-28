# 冒險者公會／組織

村子 house-03 是冒險者公會分部，櫃台人員是妮可基嫚（`kidman`）。委託板每天早上換一批委託（交貨、討伐、跑腿），玩家在板子上接、做完回櫃台跟妮可基嫚回報，拿金幣、公會點數跟好感；點數升等換職銜、解鎖更難的委託。把釣魚、種菜、製作、挖礦、戰鬥串成「每天有事做」的循環。

**組織是通用的**：冒險者公會只是 `org.json` 的一筆，以後的盜賊工會、教會、商會都只加資料。

2026-12-15 拷問定案（14 題）＋5 步全部完成。

---

## 1. 玩法

1. **入會**：跟妮可基嫚對話登記（免費）→ `guild.rank` = 第一級（F）。沒入會只能看委託板，按「接受」提示「先到櫃台登記」。
2. **委託板** `board-01`（prefab，usage `board`，寫它屬於哪個組織 `org`）掛在 house-03 牆上，24 小時能看能接。左鍵＝開 `UiBoard`（委託板模式）：
   - 上半「布告」：今天貼著的委託（3～5 張），每張：委託人頭像＋名字、標題、要做什麼、報酬、期限、等級
   - 下半「進行中」：已接的（上限 3，D 級 4），顯示進度
3. **接受**：卡片從布告移到進行中；跑腿型這時公會把要送的東西放進包包。
4. **做**：
   - 交貨：把東西帶在身上
   - 討伐：接了之後**玩家親手殺的**才算（角色 id 或 `@群組`，不另外 spawn 怪）
   - 跑腿：跟收件人對話「送委託的東西」（`_common` 條件節點）→ 扣東西、標成已送達
5. **回報**：一定要回櫃台。跟妮可基嫚對話「回報委託」→ 開同一個 `UiBoard`（櫃台模式），進行中能完成的亮「回報」，一張一張按；交貨型這時才從包包扣。拿到金幣、組織點數、（有寫的）道具、好感（交貨／討伐給委託人 `who`，跑腿給收件人 `to`）。
6. **櫃台時間**：妮可基嫚 08:00～20:00 在櫃台，其他時間回 house-10；不在就回報不了（委託板照樣能接）。
7. **失敗**：接了 `days` 天內沒回報＝過期；面板上也能「放棄」。失敗＝收回跑腿的東西（還在包包就扣掉）＋扣組織點數，不扣好感、沒有罰金。
8. **換一批**：每天 6:00 布告重抽（進行中的不動）；照時間補算（同種菜，讀檔／時間前進時算，不靠背景管理員），睡過好幾天只算一次。
9. **升級**：回報時點數到門檻 → 妮可基嫚宣布升級＋給禮物（`org.json` 的 `gift`）。
10. **職銜分頁**：`UiMisc` 多一頁「職銜」，列已加入的組織：組織名、職銜（如「F 級冒險者」）、點數、離下一級還差多少；沒加入任何組織顯示「尚未加入任何組織」。

## 2. 資料

### `public/assets/json/org.json`（手寫來源檔）

```json
{
  "guild": {
    "lab": "冒險者公會", "staff": "kidman", "board": 3, "active": 3, "fail": 5,
    "ranks": [
      {"id": "F", "lab": "F 級冒險者", "pts": 0},
      {"id": "E", "lab": "E 級冒險者", "pts": 50,  "gift": {"cooked_meat": 2}},
      {"id": "D", "lab": "D 級冒險者", "pts": 150, "gift": {"gold": 100}, "board": 1, "active": 1},
      {"id": "C", "lab": "C 級冒險者", "pts": 400, "gift": {"gold": 300}}
    ]
  }
}
```

| 欄位 | 意思 |
|---|---|
| `lab` | 組織名（原文，情境 `org.<id>`） |
| `staff` | 櫃台人員 role id（回報、入會、升級台詞找他） |
| `board`／`active` | 布告張數／進行中上限的基本值（預設 3） |
| `fail` | 失敗扣幾點（預設 5；點數不會小於 0，等級只升不降） |
| `ranks[]` | 由低到高：`id`、`lab` 職銜、`pts` 累積點數門檻、`gift`（`{道具:數量}`，`gold` 是金幣）、`board`／`active`（布告張數、進行中上限多幾個，累加） |

數字是暫定值。

### `public/assets/json/request.json`（手寫來源檔）

```json
{
  "carp_for_inn": {
    "org": "guild", "who": "melanie", "rank": "F", "w": 3, "days": 3,
    "lab": "旅館要鯉魚", "des": "今晚的客人點了烤鯉魚，幫我釣幾條回來吧！",
    "need": {"item": {"fish_carp": 3}},
    "reward": {"gold": 60, "exp": 40, "pts": 10, "favor": 5}
  },
  "parcel_to_karen": {
    "org": "guild", "who": "trump", "rank": "F", "w": 2, "days": 2,
    "lab": "送貨給 karen", "des": "這包鹽是 karen 訂的，幫我送過去。",
    "need": {"deliver": {"to": "karen", "items": {"salt": 2}}},
    "reward": {"gold": 30, "exp": 40, "pts": 5, "favor": 5}
  }
}
```

| 欄位 | 意思 |
|---|---|
| `org` | 哪個組織的委託 |
| `who` | 委託人（role id，顯示頭像／名字） |
| `rank` | 最低等級（`org.json` 那個組織的 rank id） |
| `w` | 抽中的權重 |
| `days` | 接了幾天內要回報 |
| `if` | 條件（`script.js` 同劇情語法），不成立不會被抽到 |
| `repeat` | `false`＝只出現一次（做完就不再抽），沒寫＝可重複 |
| `lab`／`des` | 原文，翻譯情境 `request.<id>` |
| `need.item` | `{道具:數量}` 交貨（回報時扣） |
| `need.kill` | `{角色 id 或 @群組:數量}` 接了之後玩家殺的才算 |
| `need.deliver` | `{to:收件人, items:{道具:數量}}` 跑腿：接的時候給、跟 `to` 對話送達 |
| `reward` | `gold`、`exp`（經驗，F／E／D／C＝40／80／150／250）、`pts`、`items {id:n}`、`favor`（交貨／討伐給 `who`，跑腿給 `to`）、`do`（額外指令陣列，同劇情 `effects`） |

檢查 `src/data/requestcheck.js`（org.json＋request.json）＝`node scripts/request.js`（run_all 跑）：組織／rank／道具／角色存在、`if` 能解析、quality 有宣告、需求只能一種。

## 3. 程式

- `src/systems/org.js`（`Org`，系統不是元件）：`join(org)`／`isMember(org)`／`rank(org)`／`addPts(org, n)`（回傳升級了沒）／`title(org)`／`members()`（職銜分頁用）
- `src/systems/guild.js`（`Guild`）：`refresh()`（照時間補算換布告）、`board(org)`／`active(org)`、`accept(id)`／`abandon(id)`、`canSubmit(id)`／`submit(id)`、`deliver(id)`（跑腿送達）、`onKill(role)`、`progress(id)`
- 委託板＝`Fixture` 能力 `board`（`COM_Board`，act `GM.BOARD`）→ `send('board', org)` → `UiBoard`（ui.json `panels.board`）
- 櫃台：妮可基嫚的對話卡（story.json 劇情線 `guild`）：「登記成冒險者」（`join guild`）、「回報委託」（`board guild`＝開 `UiBoard` 櫃台模式＋關對話框），條件 `map==m_04x05/house-03`，不在公會時 tease 反灰；升級在 UiBoard 回報時跳訊息；跑腿送達是 dialog.json `_common` 的 `n_default`／`n_cold` 選項（條件 fact `deliver`＝`Guild.deliverable(npc)` 幾筆，`Line.facts()` 給）→ 指令 `deliver` → `n_deliver`；三個指令在 `COM_Talk._exec` 處理、`storycheck.js` 的 `OPS` 認得
- 任務頁「委託」段：`PQuest` 把 `Guild.active()` 當成一筆任務列（文字跟 UiBoard 共用 `src/ui/reqtext.js`）
- 存檔：組織狀態全在 quality `<org>.rank`（第幾級，0＝沒入會）／`<org>.pts`（要在 story.json `qualities` 宣告，劇情條件直接用）；委託 `Record.game.guild = {day, board:{<org>:[id]}, active:[{id, at, kills, sent}], done:{id:n}}`
- 討伐：`npc._ondead(attacker)` → `Guild.onKill(id, qid, attacker)`，attacker 不是玩家不算
- 錯誤回傳 local key（`_guild_not_member`／`_guild_full`／`_guild_not_on_board`／`_guild_not_ready`），過期跳 `_guild_expired`
- `UiMisc` 多一頁「職銜」（`PTitle`，ui.json tabs 頁 `title`，讀 `Org.members()`）
- 除錯指令：`guild refresh`、`org pts <org> <n>`

## 4. 擺進遊戲

- house-03（10×10）：頂替 prefab `counter-01`（deco，桌子圖拉長，擋第 3 列 3～6）、`board-01`（usage `board`、`org:"guild"`，路標圖掛牆，站點 `pts` 在它正下方 (7,1)），Tiled 三件組已產生
- 妮可基嫚作息：`@08:00` house-03 `at:[4,2]`（櫃台後面）、`@20:00` house-10，路網已重跑
- 委託 12 筆（數值暫定）：F＝鯉魚（melanie）、木材（musk）、送鹽給 karen（trump）、蘋果（macron）、蘑菇（melanie）、送烤蘋果給守衛（melanie）；E＝鐵礦（musk）、蘑菇湯（jobs）、土匪 bandit-4／5（karen，`repeat:false`，m_04x05 的土匪不會重生）、狼（xi，`if` 狼患進行中＝`@wolves` 有生出來）；D＝鯰魚（trump）、獸人（xi，`repeat:false`）
- 討伐只能指地圖上真的會出現的怪：不會重生的寫 `repeat:false`，只在 `@群組` 出現的用 `if` 跟群組的 spawn 條件對齊

## 5. 不做（以後再談）

- `request.json` 的工具分頁（手寫＋檢查）
- 升級考核委託、討伐時生出一群怪、trump 引子台詞

## 6. 測試

`scripts/test/guild.mjs`：沒入會不能接、入會後接受／上限、交貨回報扣東西給報酬＋好感＋點數、討伐只算接了之後玩家殺的（真的打死 NPC 也算）、跑腿接時給東西／送達／回報、過期失敗收回東西扣點、放棄、6:00 換布告（進行中不動）、睡好幾天只換一次、`if`／`rank`／`repeat:false` 篩選、升級＋禮物、換地圖還在、request.json 拿掉的 id 不當；house-03 櫃台擋路／委託板站點／妮可基嫚站櫃台；UiBoard 兩種模式的按鈕；對話入會／回報開櫃台／不在公會反灰／跑腿送達；任務頁委託段、職銜頁；除錯指令。
