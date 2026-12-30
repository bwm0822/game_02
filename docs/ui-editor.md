# ui.json 與介面分頁

UI 面板的**版面**寫在 `public/assets/json/ui.json`（手寫來源檔，用工具殼「介面」分頁編），遊戲照它建面板；**行為**（show／refresh／拖曳／右鍵）還是寫在面板 class 裡，兩邊用節點的 `id` 當約定（同 Godot `$Name`、Unity UI Toolkit `Q("name")`、Unreal `BindWidget`）。2026-12-10 定案＋7 步完成，先導面板是背包 `UiInv`。

基底架構（`UiFrame`、`uicomponents.js`）見 [ui-architecture.md](ui-architecture.md)。

## 1. 格式

```json
{
  "panels": {
    "inv": {
      "anchor": "right-top", "width": 100, "height": 100, "orientation": "y", "space": "FRAME", "bg": true,
      "children": [
        {"type": "top", "lab": "bag"},
        {"type": "panel", "id": "equips", "orientation": "y", "bg": "BORDER", "space": "LRTBI_5", "align": "left", "children": [ ... ]},
        {"type": "storage", "id": "bag", "column": 5, "row": 4}
      ]
    }
  },
  "templates": {
    "questRow": {"type": "panel", "orientation": "x", "children": [{"type": "text", "id": "title"}]}
  }
}
```

- **排版模型**採用 rexUI Sizer 巢狀樹。`panel` 用 `orientation`（x／y）自動排列，`width`／`height` 設定最小尺寸。子節點可用 `align`／`expand`／`proportion`／`padding`／`offsetX`／`offsetY`（`EXT_KEYS`）設定在父層裡的排法。
- **自由定位**用 `overlap`。子節點預設 `align: "left-top"`、`expand: false`，`offsetX`／`offsetY` 為距左上角的像素數。子節點可重疊、超出外框，外框不會被內容撐大。在預覽內拖移可調整偏移量，同一容器內拖移會保留疊放順序。
- **文字框與按鈕**可指定 `width` 和 `height`。有寬度時文字在框內換行，有高度時放不下會縮字。呼叫 `setText()` 更換內容時重新從原字級計算。
- **面板根節點**（`panels.<id>`）沒有 `type`：`anchor`＝`<left|center|right>-<top|center|bottom>` 貼畫面邊（同時當 origin），`x`／`y` 再偏移；`bg:true`＝`UiFrame.addBg()` 的面板預設底（可互動、滑過 `clearpath`），也可寫 `UI.BG` 名字（＝預設底色 `GM.COLOR.PRIMARY`＋那個樣式，如 `BORDER_DARK` 只有框線）。`register`／`setCamera` 這些行為留在程式。
- **遮罩 `cover`**（只能寫在面板根節點，2026-12-11 從 JS 搬過來）：沒寫＝沒遮罩；`true`＝全預設；物件 `{alpha?, touchClose?}` 只寫跟預設（`COVER_DEF`＝`{alpha:0, touchClose:true}`）不同的。`UiFrame.genCon()` 照它包一層全螢幕 rect（`touchClose`＝點遮罩呼叫 `close()`）。面板用了 `{ui:'<id>'}` 就**只看 ui.json**，JS 傳的 `cover` 忽略（檢查會警告）；沒用 ui.json 的舊面板照舊在 JS 寫。有遮罩的面板 `visible` 一直是 true（藏的是 `_con`），開沒開要看 `isOpen`。關面板：`top` 的 ✕、`cover.touchClose`、`button` 寫 `"click": "close"`。
- **樣式寫名字**：`space`／`padding` 可以是數字、`UI.SPACE` 的名字（可帶 `.`，如 `LRTBI.p5`）或物件（`{"$": "LRTB_5", "item": 5}`＝拿名字（或數字＝四邊）當底再蓋）；數字＝只有四邊（rexUI 規則，item 不吃）；**沒寫的 key 用 schema 的預設**（`params.<欄>.def`，物件或 `(節點)=>物件`；有寫的疊上去：scroll／tabs 捲動頁四邊 5、matgrid 四邊＋column／row 5、tabs 的 `tabSpace` 見 tabs，其他 0），`keys`＝這個元件吃的 key（表單一格一個、`uicheck` 對自己寫的多餘 key 警告、名字帶來的不算），解析是 `uischema.js` 的 `spaceOwn()`／`resolveSpace()`（遊戲 `uibuild.js` 跟工具共用）；`bg` 是 `UI.BG` 的名字。常數還在 `setting.js`，全部面板搬完才把表搬成資料（`styles`，資料只寫名字所以 ui.json 不用改）。
- **文字**：`lab`＝local.json 的 key（共用的字，如「背包」），`text`＝原文（情境 `uipanel.<面板>`／`uitpl.<樣板>`，[i18n-architecture.md](i18n-architecture.md)）。兩個只寫一個。
- **id** 只在同一個面板（或樣板）裡唯一，ASCII。

## 2. 型別

規格（純資料，遊戲／檢查／編輯器共用）在 `src/data/uischema.js` 的 `SCHEMA`：`kids`（能不能有 children）、`ext`（加進父 Sizer 的預設參數）、`params`（欄位＋型別 `num/str/enum/space/bg/lab/text/template/cat/json`，介面分頁照它長表單、`uicheck.js` 照它檢查）。怎麼建物件在 `src/ui/uitypes.js` 的 `MAKE`（照 `SCHEMA` 註冊進 `uibuild.js` 的 `TYPES`；分開是因為 `uiclass.js` 裡有面板繼承 `UiFrame`，`uiframe.js` 直接 import 會循環）。

| type | 是什麼 | 主要參數 |
|---|---|---|
| `panel` | `uPanel`（Sizer），容器 | orientation／space／bg／width／height |
| `overlap` | OverlapSizer，自由定位容器，預設 240×160 | width／height／bg |
| `list` | 容器，項目照樣板重建（`fill()`） | 同 panel＋`item`（樣板 id） |
| `custom` | 空 Sizer 佔位格，程式自己往裡面塞（技能樹、小地圖這種畫布） | width／height |
| `text` | `uBbc` | lab／text／tone（`title`／`head`／`sub`＝標題／小節／補充，沒寫＝內文，[ui-architecture.md](ui-architecture.md) §6）／width／height／fontSize／color／wrapWidth／wrap／images（bbcode `[img]`，沒寫寬高＝`GM.FONT_SIZE`）；`wrap:"fill"`＝`rexUI.wrapExpandText()`，跟著父層分到的寬度換行、最小寬 0 不撐寬，要配 `expand:true`（如製作面板的 `hint`） |
| `rect` | `uRect`（空白、色塊） | width／height／bg |
| `top` | `uTop` 標題列＋關閉鈕（`frame.close()`），預設 `expand`、`key:'top'` | lab／text |
| `storage` | `uStorage` 捲動格子（格子由程式 `init()` 填） | column／row／slotSize |
| `equip` | `EquipSlot` | slot（owner.equips 索引）／cat（`GM.CAT` 名字用 `|` 連；表單是下拉勾選：只列單一 bit 的名字（不列 ALL／ARMOR）、照宣告順序接、清單外的名字保留標 ⚠、全不勾＝刪欄位＋檢查警告「放不進任何東西」、同一次打開連續勾＝一步 undo）／size |
| `doll` | `Doll` 紙娃娃 | width／height |
| `pic` | `Pic` 圖框（頭像，程式 `setIcon()`），沒寫寬高＝`GM.PORTRAITS_W/H` | width／height／bg |
| `button` | `uButton`；`click`＝按下時呼叫面板的哪個方法（帶 btn，如 `close`、`confirm`、`_option`，沒有那個方法 dlog 警告）；符號鈕寫 `icon`（不進翻譯）；`style`＝`UI.BTN` 的值（`itm`＝清單項目）；沒 icon 也沒字＝空字（樣板用，程式 `setText()`）；`bg`＝`UI.BG` 名字（hover 回復成它的顏色／alpha）；`on:"down"`＝按下就觸發（右鍵選單，避免放開右鍵誤按）；`fontSize`＝文字跟文字圖示的字級（如 misc 的 🗺️） | lab／text／width／height／icon／fontSize／click／style／bg／on |
| `spacer` | rexUI `addSpace()` 的彈性空白，預設 `proportion:1` | — |
| `slider` | `uSlider`（數值滑桿，程式 `setRange()`／`value`），預設 `expand` | width |
| `tabs` | `uTabs`＋捲動頁 `uScroll`（`getElement('panel')`；**children＝頁**（2026-12-13）：一個 child 一頁，child 的 `id` 對分頁鈕的 `name`，建好只顯示第一頁＋第一顆鈕選中，點分頁鈕＝先只顯示那一頁再呼叫 `click`，程式切頁用 `tabs.pickPage(name)`（`pickPage(name, false)`＝只換顯示＋鈕畫成選中、不呼叫 click），頁裡的節點照樣 `$()` 拿；沒有 children＝照舊由程式放內容；`page:"sizer"`＝改成空的直排 Sizer、程式自己放頁面，`fill:"yes"`＝頁面跟著 tabs 撐開，tabs 自己要寫 `proportion`）；`tabs`＝分頁按鈕 `[{text|lab, name}]`（`text` 原樣、不進翻譯，`lab`＝local.json key）、`side`＝按鈕在哪邊、`click`＝按分頁呼叫面板方法（帶 btn）、width／height／bg／space＝頁面（`page:"sizer"` 的 space 預設 0、捲動頁預設四邊 5；選中的分頁鈕照抄 bg 的填色／透明度／框線、圓角維持分頁形狀，沒寫 bg＝透明；沒選中的透明；tabs 本身沒有底）、`slider:"auto"`＝不能捲時藏捲軸；`tabSpace`＝tabs 外框（2026-12-13）`{left,right,top,bottom,item,gap,offset}`，沒寫的 key 照預設 10／10／10／10／10／0／0：四邊照傳、`item`＝鈕跟鈕之間（`<side>Button`）、`gap`＝鈕那排跟內容頁之間（左／右側＝`column`、上／下側＝`row`，只加在鈕那一邊）、`offset`＝第一顆鈕往後推（`<side>ButtonsOffset`）；分頁鈕自己的 padding 10／圓角 20 寫死；`tabs.init()` 預設點 `side` 那排第一個 | tabs／side／click／width／height／bg／space／tabSpace／slider |
| `progress` | `uProgress` 進度條（`setValue(cur, max, 條上的字?)`）；`color`＝`GM.COLOR` 名字；`trail:"yes"`＝變少時留殘影、低於 30% 閃爍（血條） | width／height／color／trail |
| `abslot` | `AbilitySlot` 技能快捷格 | slot（技能欄索引）／size（預設 50） |
| `scroll` | `uScroll` 捲動框（項目程式 `addItem()`／`clearAll()`、`mouseWheel()`），預設 `expand`；bg 沒寫＝`BORDER` | width／height／bg／space／slider／scrollMode（`y`｜`x`｜`both`）／content（`sizer`＝一排項目｜`container`＝自由擺放，程式自己 `setContentSize`） |
| `matgrid` | `uGrid`＋`CraftSlot` 材料格（column×row 格），內容由面板 `slot.display()` 給 | column／row／size（80）／bg／space |
| `craftslot` | 單一個 `CraftSlot`；`slot`＝`output` 成品格／`fuel` 燃料格 | slot／size（80） |
| `fix` | `uFix`（rexUI FixWidthSizer，排滿 width 自動換行），項目由程式 `add()`；`lineAlign`＝每行怎麼對齊 | width／lineAlign／space／bg |

加新型別：`uischema.js` 加規格（連 `des` 一句說明、`init` 起手值）、`GROUPS` 歸到一組、`uitypes.js` 的 `MAKE` 加一個建法。帶行為的元件（`Slot` 之類）整個當一種葉子，不拆。

## 3. 程式端

```js
export default class UiInv extends UiFrame
{
    static need = ['doll', 'gold', 'bag'];      // ui.json 一定要有的 id（缺了 dlog，scripts/ui.js 報錯）
    constructor(scene)
    {
        super(scene, {ui:'inv'}, UI.TAG.INV);   // 根節點參數當 Sizer config，children 建進來，origin 照 anchor
        this._gold = this.$('gold');
        this._equips = {loop:(cb)=>{this.$type('equip').forEach(cb);}};
        this.layout().hide();
    }
}
```

- `this.$(id)`＝節點建出來的物件；`this.$type(type)`＝同一種的全部（照樹的順序）。
- `this.fill(id, data, cb)`（或 `fillList(listObj, …)`）：清掉 list 重建，每筆照樣板建一列再 `cb(row, d, i)`，`row.$(id)` 查樣板裡的節點；項目在 list 裡怎麼排看樣板根節點自己的 `align`／`expand`…；最後 `layout()`。
- `this.tpl(id)`：照 `templates.<id>` 建一個物件、不加進任何地方（程式自己 `add(obj, obj._uiExt)`；如 `UiOption` 第一次見到的指令）。`scanUiSrc` 會掃 `.tpl('<id>')`：用到的樣板不算「沒人用」，樣板不存在報錯。
- `this.addRow(id)`：list 後面接一列（不清舊的、不 layout），回傳那一列；逐行累加的面板用（如 `UiMessage`，樣板 `msgLine`）。
- 建出來的物件掛 `_uiNode`（對到的 ui.json 節點），預覽用它對節點路徑。
- 核心：`src/ui/uibuild.js`（`rootCfg()`／`buildUi()`／`buildTemplate()`／`resolveSpace()`／`resolveBg()`），`UiFrame` 的 `build()`／`$()`／`$type()`／`fill()`；資料 `DB.ui(id)`／`DB.uiTemplate(id)`／`DB.setUi()`，Preloader 載 `json/ui.json`。

## 4. 檢查

`src/data/uicheck.js`（純函式，`setting.js` 也要能在 node 載入：別在它最上層 import Phaser 的東西）：`scanUiSrc(files)` 掃 `src/ui/*.js` 的文字（去掉註解）找 `{ui:'<id>'}` 跟 `static need = [...]`（一個檔一個面板 class），`checkUi(ui, {src, local})` 回傳 `[{level, where:'panels.<id>'|'templates.<id>'|檔名, path:[子節點索引…], msg}]`。

- 錯誤：不認識的 type、不能有 children 的有 children、id 重複、tabs 的頁沒寫 id／id 對不到分頁鈕的 name／分頁鈕沒有對應的頁（有 children 才查）、參數型別／enum／anchor／align 不對、`UI.SPACE`／`UI.BG`／`GM.CAT` 沒有那個名字、list 沒寫 item 或樣板不存在、`need` 的 id 不見、程式用了 ui.json 沒有的面板、`cover` 不是 true／物件、有不認識的 key、alpha 不在 0～1、寫在非根節點或樣板
- 警告：`lab` 不在 local.json、`lab`＋`text` 都寫、custom 沒寫寬高、不認識的欄位、沒有 class 用的面板、沒有 list 用的樣板、面板 class 用了 `{ui}` 還在 JS 寫 `cover:`（`scanUiSrc` 的 `cover`）

`node scripts/ui.js` 印出來（有錯 exit 1，run_all 自動跑），介面分頁即時標 ⚠＋左下檢查清單。

## 5. 介面分頁（tools/ui/）

殼的「介面」分頁（排在場景後面），三欄：

- **左欄**（2026-12-13 字級統一 16px（含右鍵選單）、預設寬 300px）：由上到下 清單（`#ldocs`，tag 面板｜樣板）｜節點樹（元件）｜`[▴ 檢查] ❌n ⚠n … ↶ ↷` 一列＋狀態列；清單窗格固定高度（預設 320px，記 `tools.pane.ui.docs`、最少 40、節點樹至少留 80，`splitter.js` 的 `resizeHeight()`），一根把手（清單｜元件），視窗縮放＝節點樹吸收（吃剩下的、下緣固定）；**tag**（2026-12-12）：清單標題列＝`[面板 n ● ⚠ ◦] [樣板 n …]  全部儲存 ＋`，一次只列一種、＋左邊排序鍵（2026-12-13，`⇅` 檔案順序 ⇄ `A↓` 照 id 名字排（不分大小寫），面板／樣板共用一個、記 `tools.ui.sort`、預設檔案順序、元件 tag 不出；只排左欄顯示、ui.json 不動，右欄樣板下拉一律照名字、↗／改名的 `tplUses()` 照檔案順序）、＋新增目前 tag 那種、「全部儲存」跨兩種；手動點 tag 只換清單（不開關預覽、不動選取），記 `tools.ui.tab`；**目前的換人且是另一種＝自動切一次**（↗、預覽點到別的面板、undo 加開、新增、檢查清單跳過去…，`renderList()` 比對上次的目前 `tabFor`），手動切走後目前的沒換人就不拉回；面板裡就地編樣板不算（目前的還是面板）；tag 上：數字＝筆數、● 那一類有未存、⚠ 那一類有檢查問題、◦ 那一類有開著但不是目前的（只在非目前 tag 顯示），tag 列＝左欄底色 `#25272b`、tag 上下撐滿左邊貼齊，選中的黃底深字、沒選中的左欄底色灰字（hover 金黃）；**檢查清單**不佔位置：黃底「檢查」鈕開關（預設收起、開關記 `tools.ui.issues`、不自動開、點一筆跳過去清單還開著），展開＝往上浮在節點樹上（固定 200px、超過捲動），數量在鈕右邊（錯誤紅 ❌、警告橘 ⚠、沒問題綠 ✔）；各自捲動，元件的標題列暗金黃底（`#c9a227`）、黏在頂端，元件標題後面接目前面板／樣板的 id。面板／樣板清單（＋新增、右鍵改名／複製／刪除；**多開**（2026-12-11）：一進來全部關著；**點**（2026-12-12）：點關著的列＝**其他全關、只留它**＋設為**目前面板**、點開著的（不管是不是目前）＝只關掉它，關的是目前的＝剩下最後打開的接手（都沒了＝節點樹／表單清空）；**Ctrl＋點＝加開／切換、不關**：關著的加開（其他留著）＋設為目前、開著不是目前的＝切成目前（不重建預覽）、目前的不動；刪掉目前的同樣最後打開的接手；目前＝實心藍、其他開著的＝淡藍（`.open`）；節點樹／表單只編目前面板；**樣板獨佔**（開樣板＝其他全關、開面板＝樣板關掉）；開著哪些只在記憶體（`S.open`／`S.sel`），改檔／undo／切語言／帶入角色／重開／focus 重讀都保持；新增／複製、翻譯 ↗、左欄樣板 ↗、檢查清單點一筆＝同點關著的列：只留它＋設為目前（`select()`），undo／redo＝疊加：那個沒開就加開、開著就設為目前（`select(…, true)`）；改名跟著改、刪除從開著的拿掉；樣板改名連帶改 `list.item`、有 list 用擋刪除；程式用到的面板擋刪除、改名提醒手動改程式）、節點樹（點選、右鍵 新增…／上移／下移／包一層 panel／拆掉這層（子節點留下）／複製（id 拿掉）／刪除、Del、拖曳：上 1/4 插前面、下 1/4 插後面、中間放進容器）、檢查清單（點了跳過去）、↶↷。
- **元件庫**（2026-12-12）：清單窗格第三個 tag `[元件]`（`TAB='lib'`，同樣記 `tools.ui.tab`；**不參與「目前的換人＝自動切」**，待在元件 tag 就不會被拉走），列出 `uischema.js` 的 `GROUPS`（版面／基本／遊戲，標題可摺疊、記 `tools.ui.libFold`），一列＝符號＋型別＋`des`；沒有 ＋。新節點一律 `newNode(type)`＝`{type, ...init}`（起手值讓拖進去看得到；文字用 `text` 原文、不碰 local.json；`list` 沒 `item` 留給檢查標錯）。**拖**＝HTML 拖放、`dataTransfer` 帶 `application/x-uinode`（`S.lib`＝正在拖的 type）：進節點樹＝同樹搬移（上 1/4 前、下 1/4 後、中間放進容器，`dropRow()` 的 `S.lib` 分支→`addNew()`），進預覽＝UiLab 在 canvas 聽 `dragover`／`drop`（`_libDnd()`，client 座標換世界座標 `_libPoint()`），位置同畫面搬移的 `_dropAt(x, y, null)`（`from`＝null＝指著哪份資料就插哪份：樣板列上＝插進樣板），橘框＋插入線，放下送 `{ul:'add', type, to, index}`→`addAt()`；指著空白／目前面板外／沒開面板＝不 `preventDefault`（游標禁止）＋狀態列提示一次。插完都選中新節點、進草稿＋undo。**點一下＝元件預覽**（2026-12-12，取代原本的「插進選中的」；`S.peek`＝type，`peek()`）：那列實心藍；中欄只畫這一個元件（分頁把試玩節點當成假樣板 `PEEK`＝`'·元件'` 送 `load`＋`lib:true`，照樣板單獨開的規則置中；開著的面板／目前面板／選取照記著不動、節點樹照舊但不標選取）；右欄＝標題「元件 <type>」＋［重設］（回 `init`）、說明＋分組、型別自己的參數表單（沒有 id、在父層裡怎麼排、JSON），改了即時重畫；「帶入角色」反灰（一律空殼）。**試玩值** `TRY[type]`（只在記憶體、不寫檔、沒有 undo，重新整理就沒了）：拖曳插入、右鍵新增都用 `trial(type)`＝試玩值或起手值。畫面上：點哪裡都選根、拉把手寫試玩值的 width／height、雙擊改試玩值的 `text`（有 `lab` 換成 `text`，不碰 local.json）、沒有右鍵／拖曳搬移、元件拖進來不能放（提示）；`list` 選了 `item` 照樣板填 3 列；沒大小的（空容器、spacer）畫 16px 淡黃虛線小框，空容器狀態列提示。**離開**：再點同一列、Esc、點節點樹的列（＋選中）、點面板／樣板清單列、各種目前的換人（`select()`：↗、undo、檢查清單…）；只切 tag 不離開；預覽中 Del 不作用。右鍵「新增節點…」照舊，型別下拉照 `GROUPS` 分 `<optgroup>`、同樣用起手值；表單標題的型別 hover＝`des`。
- **節點樹摺疊**（2026-12-11）：底下有東西的列（有 `children` 的容器、長樣板子樹的 `list`）前面 ▸／▾，葉子留空位對齊；面板根／樣板根不能摺（面板裡的樣板子樹由 list 那列摺）。點箭頭＝切換（不選取）、Alt＋點＝連子孫一起；**點已選中的那列（整列任何地方）也＝切換**（2026-12-13，同樣吃 Alt；沒選中的列＝只選取、葉子／根點了照舊選取、元件預覽（peek）開著時那一下只離開＋選取；只有節點樹，預覽畫面點不會摺）；元件標題列右邊 ⊞ 全展開｜⊟ 全摺疊（只動目前面板，全摺疊＝每個能摺的都摺）。預設全展開，摺起來的記 `tools.ui.fold`（`<目前面板的 where>:<完整路徑>`，同一份樣板就地看／單獨開各記各的）；`edit()` 改之前把每個 key 每段（照 `t` 切）對到節點物件、改完照物件找新路徑（`foldRefs()`／`remapFold()`，搬移／插入／包拆都跟著、刪掉的丟掉；undo／redo 不追，可能錯位），面板／樣板改名換前綴、刪除丟掉（`renameFold()`）。選取換了（樹上點、預覽點、Alt、↗、搬完）＝祖先全部展開（寫進記憶）＋捲到看得見（`reveal()`，同一個選取不再展開＝摺選取的祖先不會被打開）。摺起來的列後面淡灰 `(n)`＝藏了幾列（含樣板子樹），裡面有檢查問題就冒 ⚠（有錯誤紅、只有警告黃，hover「裡面有 n 個問題」，跟自己的問題併成一個）。
- **面板裡就地編樣板**（2026-12-11）：路徑段 `'t'`＝進 list 的樣板（`[2,'t']`＝第 2 個子節點那個 list 的樣板根、`[2,'t',0]`＝樣板根的第 0 個子節點；可以巢狀）。分頁用 `loc(ui, path)` 解成 `{doc, p, pre, where, tpl}`（最後一段在哪份資料、doc 裡的路徑、前綴），所有節點操作（表單、新增／包／拆／複製／刪除、搬移、把手、雙擊）都走它＝改的是 `templates.<id>`（**算樣板自己的草稿＋undo**，見「存檔」）。節點樹在 list 底下長出樣板子樹（淡紫底 `.tpl`，樣板根前面標「⧉ 樣板 <id>」，預設展開；樣板裡的 list 又用到同一個樣板不再展開）；右欄標題前面「⧉ 樣板 <id> ›」＋提示每一列都會變。**不能跨界搬**（面板↔樣板、不同 list 的樣板之間：樹的拖曳不給放、`moveNode`／`moveTo` 擋下＋狀態列），樣板根跟面板根一樣不能上移／下移／複製／刪除／拖。左欄樣板列有 list 用時多一顆「↗」（被好幾個用標 `×n`）＝打開第一個用它的面板＋選中樣板根，左欄點＝開關的規則不變（樣板照舊獨佔）。
- **中欄**：iframe 跑遊戲 `/?uilab=1`（`src/scenes/UiLab.js`，見下）；工具列 底色／語言／☐ 帶入角色＋角色／重開／倍率（%）／`1:1`／`符合`。
- **右欄**（2026-12-12 分成兩塊；2026-12-13 字級統一 16px、預設寬 360px）：上面 title `#rtitle`（固定、不捲；黃底黑字粗體 16px，一行：`⧉ 樣板 <id> ›`＋type／「面板 <id>」＋路徑＋`JSON｜表單` 鈕）、下面內容 `#rbody`（自己上下捲：樣板提示→⚠ 檢查問題→表單／JSON；JSON 模式加 `.json`＝內容區不捲、JSON 框撐滿剩下高度自己上下左右捲）。內容是選中節點的表單，照 `SCHEMA` 的 params（根節點用 `ROOT`）＋「在父層裡怎麼排」（`EXT_KEYS`，沒設顯示型別預設值）；`space` 型別的欄（space／tabSpace／padding）是一張小表（2026-12-13）：第一列「底」（下拉：（無）＋UI.SPACE 名字，不能打字；資料是數字＝最上面多一項「5（數字）」原樣選著、名字查不到＝多一項「⚠ 名字」選著＋紅框，換掉就消失；新的數字到下面四格填）＋每個 `keys` 一格數字欄，空格灰字＝底查出來的值（沒有＝schema 預設），存最精簡（只有底＝名字／數字、底＋格子＝`{$, …}`、沒底＝物件），同一格連改併一步 undo，資料裡 schema 沒列的 key 排最後標 ⚠（hover「這個元件不認得」）＋✕ 刪；**可摺疊**（2026-12-13）：點欄位名那格（`▸／▾ 欄位名`）切換，摺著＝只有底那格（照樣能改，沒有摘要），有 ⚠（底查不到或有不認得的 key）＝欄位名標 ⚠、不強制展開；**hover**（2026-12-13）：底＝那個名字的內容 `{left:10, right:10, …}`（查不到＝「UI.SPACE 沒有 X」），底的下拉選項各自同一段（原生 `<option title>`、`spaceTip()`，（無）不顯示）；**bg 下拉同款**（2026-12-13）：`bg`／`rootbg` 的下拉跟選項 hover＝那個 UI.BG 名字的內容（`bgTip()`，`color`／`strokeColor` 轉 `#rrggbb`、物件照 JSON，「面板預設底」＝「面板預設底（可互動）」），名字查不到＝最上面多一項「⚠ 名字」選著＋紅框（換掉就消失），只做下拉、沒有每 key 一格（遊戲 `resolveBg()` 不認 `$`），欄位名／space 小表的 key／一般屬性／「在父層裡怎麼排」／id＝說明（`uischema.js` 參數的 `des`、space 的 `kdes`（四邊有預設），「在父層裡怎麼排」的規格也搬到 `uischema.js` 的 `EXT`；遊戲不讀，加參數要一起寫）；狀態不記（`SPACE_OPEN`）：預設全摺，換節點／面板／元件（`spaceScope()`）才摺回去，同一個裡改值／undo 重畫不動；元件預覽的試玩值表單同規則；`lab` 欄自動完成 local.json；根節點的 `cover`＝☐ 遮罩＋alpha（0～1）＋☑ 點外面關閉（沒勾＝刪欄位、全預設寫 `true`、否則只寫不同的，alpha 連改併一步 undo）。
  - **JSON 模式**（2026-12-12）：標題列右邊 `JSON｜表單` 切換（記 `tools.ui.json`，換節點／面板／重新整理都保持）。顯示**選中節點連整棵子樹**（選根＝整個面板／樣板；list 的 `item` 照原樣、樣板不展開；就地編樣板＝那份樣板的子樹），排版同存檔的 `store.js` `fmt()`、不換行。用 `common/jsonedit.js` 編（左邊 ▸▾ 可摺疊，規則見 [item-editor.md](item-editor.md) 的 JSON 框；`k`＝JSON 草稿那個 key，摺疊照節點各記一份），失焦套用＝整個節點換掉，進那份草稿＋一步 undo；只擋「缺 `type`」（面板根不用），其他交給檢查。換掉的子樹摺疊照路徑補回。**打錯還沒套用**（語法錯／缺 type）＝原文留成那個節點的 JSON 草稿（`JDRAFT`，key `<where>:<那份裡的路徑>`，只在記憶體）：回來原文還在、節點樹那列紅 ⚠（失焦當下直接加標記、不重畫樹，免得吃掉正在點的那一下）、儲存那份時問 丟掉繼續存／取消；那個節點的內容被改了（undo、拖曳、表單…，`refresh()` 的 `pruneJson()` 比對）＝丟掉＋狀態列提示；取消／改名／刪除那份一起丟。
- **存檔＝按儲存才寫**（2026-12-11）：每個面板／樣板（`panels.<id>`／`templates.<id>`）各自一份**草稿＋自己的 undo**（`main.js` 的 `DOCS`，只在記憶體），面板跟樣板互不相干（面板裡就地編樣板＝樣板的）。`S.disk`＝硬碟、`S.ui`／`S.local`＝`compose()` 疊上所有草稿（硬碟順序、新的接後面），預覽／檢查／表單都看它。
  - **左欄**：有草稿的列 `●`（hover 列出未存的檔）＋［儲存］［取消］；兩個以上有草稿時「面板」標題列多「全部儲存」。**Ctrl+S**（輸入框裡也行，先失焦套用）／**Ctrl+Z／Y**／↶↷ 只作用在**目前的**（選中的節點在樣板子樹＝那個樣板）。取消先問「放棄 X 的修改？（n 步／新的還沒存過）」→ 丟草稿＋清 undo。多開時關掉不丟草稿。有草稿就 `SH.setDirty(true)`（殼標記＋離開警告）。
  - **儲存一份**：現讀硬碟、只換這一筆（其他照硬碟、key 順序不變）；硬碟那筆跟草稿起點（`base`）不一樣＝問 覆蓋／取消。存完 undo 保留（退回去又算未存，看 `saved` 全文比對）。格式＝沒有 children、一行放得下（110 字）的節點排一行，其他 2 格縮排（`tools/ui/store.js`）。
  - **local.json**：雙擊改字掛在那個節點所在的面板／樣板底下（`locals:{key:{from,to}}`，只留跟硬碟不同的），存那份時只寫它改的 key（照文字工具的格式），硬碟那個 key 也被改過＝問 用我的／用硬碟的／取消；同一個 key 已掛在別份草稿＝擋。local 的 undo 記 key 的差異（硬碟重讀後疊上去不會退掉別人的）。
  - **重讀**（focus／local.json 廣播）：沒改過的那份跟著硬碟（undo 清掉），有草稿的留著、硬碟那筆變了左欄標 ⚠（存檔時問）；local.json 一律重讀再疊草稿。
  - **新增／複製**＝新草稿（取消＝不見）；**改名／刪除**＝確認後直接寫檔、不能 undo，牽涉到的有草稿就擋（改樣板名連用它的面板一起看）。
- 記住：預覽設定 `tools.ui.view`（`{lang, owner, on}`）；開著的面板不記（舊的 `tools.ui.sel` 拿掉了）。
- 收 `onGoto([kind, id])`（翻譯分頁 ↗）。

## 6. 預覽場景 UiLab

開發版 `/?uilab`：`main.js` 才加進場景清單（正式版不建），Preloader 完直接進（Sandbox＞UiLab＞MainMenu）。畫布跟著 iframe 大小（RESIZE，同 sandbox），`GM.w/GM.h` 固定 config 的 1024×768，面板照 anchor 擺在遊戲裡的位置。

- **鏡頭**（2026-12-11）：遊戲螢幕畫成一個框（框內＝選的底色、框外固定深色 `C.OUT`＋灰框線）；預設＝符合（框剛好塞滿畫布），滾輪以游標為中心 ×1.2、中鍵拖曳平移（倍率 0.1～20、不設邊界），`1:1`＝以畫面中心回 100%、`符合`＝回預設；不記 view（換面板倍率／位置不動，重新整理才回符合；「重開」照原本的鏡頭還原）；改大小（拖右欄、視窗）時還沒動過鏡頭＝重新符合，動過＝畫面中心那一點不動。疊層（選取框、hover 標籤、把手、插入線）不跟著縮放：線寬／大小／把手命中／拖曳門檻都除以 zoom，Shift 吸 5 還是 ui.json 單位。狀態 `_view={zoom, cx, cy, fit}`（cx/cy＝畫面中心的世界座標）。文字放大會糊（Phaser 文字照 1 倍點陣化），先接受。

- **多個面板**：`_P`＝開著的 `{kind, id, frame, root, objs, nodes}`（照開啟順序），`_cur`＝目前面板（`_frame`／`_objs`／`_nodes`／`_id`／`_kind` 是它的 getter）；`_setCur()` 照順序設最外層（layer 或 frame，`topOf()`）的 depth、目前面板最大＝最上層，外面畫淡黃虛線框。命中 `_hitAny()` 由上往下（目前→後開的→先開的）；hover 跨面板，點到／右鍵／雙擊到別的面板＝`_switch()` 切成目前（送 `pick`／`menu`／`dbl` 帶 `id`，分頁 `adoptCur()` 跟上）；選取框、把手、拖曳插入線只在目前面板（`_hit()`／`_dropAt()`），拖曳不跨面板。關＝分頁送新的 `load`（拿掉那個），直接 destroy，不呼叫 `close()`。
- **tabs 的頁**（2026-12-13）：選中的節點（樹、表單、畫面上點、Alt…都一樣）在 tabs 的某一頁裡＝預覽切到那一頁（`_showPage()`，`_draw()` 開頭比對選取有沒有換；`pickPage(id, false)`＝只換顯示＋鈕畫成選中，帶入角色也不呼叫面板的 click），只是 lab 的顯示狀態、不寫檔；重建後先回第一頁再照選取切。畫面上只點得到顯示中的那一頁，拖曳插入線不算藏起來的頁；在預覽點分頁鈕只是選到 tabs 節點。插進 tabs 的新節點＝新的一頁，不自動補 `id`／分頁鈕，交給檢查報錯。
- 只看不玩：面板、子孫跟 `cover` 的 rect（在 `_con` 裡）都 `disableInteractive()`＝遮罩照 alpha 畫出來但點不到、不會 `touchClose`，點空白照舊是選取。
- **空殼**（預設）：`LabFrame` 照 ui.json 建，不呼叫 `show()`、沒有 owner，list 用樣板填 3 列；樣板單獨建在畫面中央。
- **帶入角色**：分頁送 `owner`（role id）＋每個開著面板的 `cls`（`scanUiSrc` 找到的面板 class 檔）→ 重建時 `Ui.reset()` 一次、`Ui._list` 換成替身表（`Ui.get()` 查不到的 tag 回什麼都不做的 Proxy `STUB`，面板 show 碰到 cursor 之類沒建的 UI 不會炸），每個 `import('/src/ui/xxx.js')`、`new Cls(scene)`、`show(木偶)`；lab 一開始就把 `Ui.closeAll` 換成不做事＝面板 `show()` 裡的 `closeAll()` 不會把別的開著的關掉（開著哪些只看左欄）。木偶＝`Puppet.init_runtime({id})`，放畫面外、`scene.map` 是什麼都不做的 Proxy 替身、`_data.map=''`。樣板／沒有 class 的面板只能看空殼（狀態列提示）。
- 建完把所有物件 `disableInteractive()`（Slot 的 hover 會叫遊戲 UI），重建時連 layer 一起清。
- **語言**：`{ul:'lang', code}` 只改記憶體的 `Record.setting.lang`＋`Lang.load()`（原文／qps 不讀檔，其他 fetch `assets/lang/<code>.json`），重建。
- **樣板列**（2026-12-11）：`_index()` 把 list 填出來的列也對到路徑（往上找最近的樣板根，它的父 Sizer＝list，路徑＝list 的路徑＋`t`＋樣板裡的路徑；父 Sizer 用 `rexContainer.parent`，文字／圖片沒有 `getParentSizer()`）；`objs`＝路徑→第一個物件、`all`＝路徑→所有物件（照列的順序），命中 `_hitAt()` 回 `{path, i}`。選中樣板節點＝所有列都框：點到的那列（`_selI`）實線＋把手、其他列淡黃虛線；分頁選的（樹／表單）換了路徑＝框第一列，list 沒有列（帶入角色時資料是空的）送 `info` 狀態列提示。Alt 往上跨過界線（樣板子節點→樣板根→list）；拖曳只在同一份資料（`docKey()`＝到最後一個 `t` 為止）、插入線在指著的那一列裡算，樣板根不能拖。空殼／帶入角色規則一樣。
- **畫面上編輯**：hover 藍框＋`type #id` 標籤（樣板根標 `⧉ <id> <type>`）；點選最深的節點（同深度取後面），Alt＝選中的上一層；拖超過 5px＝搬移（指著的最深節點往上找容器、照容器方向用子節點中心算插第幾個前面，橘框＋插入線，不能拖進自己裡面）；選中有寬高參數的節點（panel／list／custom／rect／doll／面板根）畫三個白把手（右、下、右下），拉＝寫 `width`／`height`（Shift 吸 5）；右鍵＝分頁的節點選單；雙擊有 `lab`／`text` 參數的節點＝改文字（`text` 直接改；`lab` 問「改 local.json（ui.json 裡共用 n 處一起變）／改成這裡自己的 text」）。
- 訊息（都帶 `ul`）：分頁 → `load {ui, local, open:[{kind, id, cls}], cur, sel, owner?, lib?}`（`lib`＝元件預覽：`_peek`，樣板裡的 list 照樣板填列、點選釘在根、沒有右鍵／搬移、不收元件拖放）、`select {path}`、`cur {id, path}`（切目前面板，不重建）、`bg {color}`、`lang {code}`、`zoom {z}`、`fit`、`view {zoom, cx, cy, fit}`（重開後還原）；UiLab → `ready`、`view {zoom, cx, cy, fit}`、`built {real:[id]}`、`error {msg}`、`info {msg}`（狀態列）、`pick {id, path}`、`menu {id, path, x, y}`、`move {from, to, index}`（目前面板，index＝搬之前的索引）、`size {path, size}`、`dbl {id, path}`。節點路徑在訊息裡是索引陣列（可以有 `'t'` 段），UiLab 內部用 `'0.2.1'`／`'2.t.0'` 字串（根＝`''`）。

## 7. 搬面板的流程

1. `scripts/test/uibuild.mjs` 的 `PANELS` 加那個面板的 tag，`node scripts/test/uibuild.mjs --record` 用舊程式錄版面快照（`scripts/test/snap/ui-<tag>.json`：面板＋所有子物件的類別名＋bounds）。
2. 寫 ui.json、面板 class 改成 `{ui:'<id>'}`＋`static need`＋`$()`。
3. `node scripts/test/uibuild.mjs`：物件數量、類別、位置大小差 >1px 都 ✘；一致後刪快照（之後測試只查 need 的 id 都在）。

已搬（版面跟舊程式完全一致）：背包 `UiInv`、倉庫 `UiStorage`、偷竊 `UiSteal`、交易 `UiTrade`（2026-12-11，加了 `pic`）、確認 `UiConfirm`、數量 `UiCount`（同日，加了 `button`／`spacer`／`slider`，`cancle()` 改名 `cancel()`）、提示框 `UiPopup`（固定 `text#msg` 換字）、訊息 `UiMessage`（`list#lines`＋樣板 `msgLine`、`addRow()`；多一層 list，文字位置一樣）、角色資訊 `UiProfile`（加了 `tabs`、`UI.BG.PRIMARY`；屬性列由程式填進 `stats`）、觀察 `UiObserve`（只資料化外框＋`content`，內容照物件種類由 `update()` 建）、快捷列 `UiMain`（加了 `progress`／`abslot`；擋點擊的透明底 `_enCtrl` 留在 JS）、設定 `UiSetting`（tabs 加 `side`／`space`／`slider`／`lab`；設定項目照舊由程式建）。`UiSetting` 是主選單場景建的，`uibuild.mjs` 用 `FRESH` 在 UI 場景現建一個再量、選角 `UiSelect`（同上 FRESH；角色按鈕＝`list#roles`＋樣板 `roleBtn`，click `onRole(btn)`、`btn.roleId`）、時間 `UiTime`（2026-12-30 併進 `UiMain` 的 `text#time`）、日誌 `UiMisc`（tabs `page:"sizer"`＋`fill`，2026-12-13 任務／地圖頁的骨架搬成 tabs 的頁 `quest`／`map`（清單 `questList`／`mapList`、標題 `questTitle`、內容 `questBody`、🗺️ `mapBtn` click `toMap`、縮圖 `mapView`），`PQuest`／`PMap` 改成邏輯類別（`new PQuest(frame)`，用 `$()` 拿節點、重排走 `frame.layout()`），清單項目／摺疊／群組／地圖節點照舊由程式建；寬高寫死 1024×768＝`GM.w/h`；標題 `misc` 原本 local.json 沒有、一直顯示紅字，補成「日誌」）、地圖圖例 `UiMapLegend`（`UI.BG` 加 `CLEAR`／`DIM`／`DIM_L`；收合鈕原本寫 `tcon`、`uLabel` 不認，一直沒箭頭，改成 `icon` 修好；勾選鈕前面的 🏷️／📜 由 JS 加在 lab 前）、效果列 `UiEffect`（加了 `fix`）、小選單 `UiButtons`（`list#opts`＋樣板 `optBtn`，click `onOpt(btn)`、`btn._opt`；`UI.BG.DARK_BORDER`；多一層 list，按鈕位置一樣）、全螢幕底 `UiGameOver`（點底的 `restart` 由 JS 掛在 `getElement('bg')`；`GameOver` 改成會翻譯的 `text`）／`UiChangeScene`／`UiCover`（`UI.BG` 加 `BLACK`／`DARK_DIM`；寬高同 misc 寫死 1024×768）、資訊框 `UiInfo`（只資料化外框＝底＋內距，內容照滑到的東西由 `update()` 建）、右鍵選單 `UiOption`（32 顆固定指令鈕 `id`＝`lab`＝指令、`on:"down"`、click 指到原本的方法，`act(btn)` 用 `btn._key`；新指令用樣板 `optItem`＋`tpl()`；兩顆除錯鈕留 JS；`UI.BG.DARK_BORDER3`；順手補了一直紅字的 enter／chop／turn_on／turn_off／place）、對話 `UiDialog`（加了 `scroll`、`UI.BG.LIGHT`／`DARK`；選項按鈕／tease 灰字照舊由程式建、翻頁 rexTextPage 由 JS 掛在 `text`）、製作 `UiCraft`（2026-12-15 取代 `UiManufacture`：清單／細節是 scroll、配方列由程式建；`matgrid`／`output` 型別留著沒人用）、技能樹 `UiAbility`（`menu` 樹清單＋`tree` 是 `content:"container"`、`scrollMode:"both"` 的捲動框，技能格跟連線由 JS 畫進去）。`uibuild.mjs` 的 `PANELS` 用 `ARGS` 給 show 參數、`PUSH` 給 push 訊息，其他用 `Object.create(玩家)` 當 owner（`stopSteal`／`stopTrade`／`close` 是空函式）。**明文不搬**：`UiCursor`、`UiDragged`、`UiDebuger`、`UiMark`（不是版面型 UI）。畫布型面板（技能樹、小地圖）用 `custom` 佔位格只把外框資料化。

## 8. 沒做的（定案時排除）

資料綁定（`bind:"owner.gold"`）、間距在畫面上拉、遊戲執行中熱重載 ui.json、mod 覆寫 UI。要做 mod 時再在 B1（id 查節點）上面疊綁定。

## 測試

- `node scripts/test/uibuild.mjs`：遊戲裡建面板（need 的 id、`$()`、text、top、rect、custom、anchor、list fill、缺 id、tabs 的頁（第一頁、點鈕先換頁再 click、`pickPage(name, false)`）、misc 切頁），`--record` 錄快照
- `node scripts/test/uicheck.mjs`（純 node）：`scanUiSrc`、每種檢查、翻譯抽取 `uiTexts`
- `node scripts/test/ui-tool.mjs`：介面分頁（OPFS 假專案）清單／樹／預覽對節點、節點樹摺疊（箭頭、(n)、問題冒上來、選到展開祖先、搬移 key 跟著走、全展開／全摺疊）、草稿（不寫檔、● 儲存 取消、Ctrl+S、存完 undo、取消、新的取消＝不見、硬碟改過 ⚠＋問覆蓋、local 掛草稿／別份擋、樣板自己的草稿、改名有草稿擋；舊斷言用 `disk()`＝先全部儲存再讀）、表單寫檔、新增／搬移／刪除、undo（含 local.json）、畫面點選／Alt／hover／拖曳／把手／鏡頭（符合／1:1／滾輪／中鍵／把手命中）／右鍵／雙擊、語言（`UI_JSON=<路徑>` 可換測試用的 ui.json）、帶入角色、遮罩表單、多開（預設全關、點＝只留它／關掉、Ctrl＋點＝加開／切成目前、關掉／刪掉目前的由最後打開的接手、預覽點別的面板切換、上層優先、undo 自動打開、刪除）、樣板獨佔、↗ goto、面板裡就地編樣板（子樹、點第幾列、Alt 跨界、表單寫 templates、跨界不能搬、樣板裡搬、畫面拖曳、樣板根不能刪、沒有列提示、左欄 ↗）、左欄 tag（只列一種、＋跟著、記住、◦／●、目前的換種類自動切、手動切不拉回、就地編樣板不動）、元件庫（起手值過檢查、分組摺疊、不被自動切、元件預覽（點一下進入、試玩值表單／把手、不進草稿、預覽中不能放、再點／Esc／點樹離開、list 填列、插入用試玩值、重設）、拖進樹前面／容器、拖進預覽插入線＋放下、樣板列插進樣板、空白／沒面板提示、右鍵新增分組下拉）、清單窗格高度（拖／上下限／記住／雙擊回預設）、標題黃底、檢查清單（收起／展開浮在元件樹上／數量顏色／點一筆跳過去）、tabs 的頁（預覽先第一頁、樹選到第二頁的節點切過去、選回來切回來）
