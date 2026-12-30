# UI 架構筆記（src/ui/）

修改 UI 之前先看這份筆記。涵蓋基底架構、共用元件、既有面板分類，以及新增面板的標準寫法。

## 1. 核心架構

### 1.1 `Ui`（uicommon.js）—— 靜態全域註冊表

`Ui` 不是被繼承的基底類別，而是純靜態（無實例）的全域協調中樞：

| 方法 | 用途 |
|---|---|
| `addToList(ui)` / `on(tag,...args)` / `off(tag)` / `get(tag)` | 以 `tag` 為 key 的「面板總表」，`Ui.on('inv', player)` 等同呼叫 `UiInv.instance.show(player)` |
| `register(ui,type)` / `unregister(ui)` | 以 `tag` 為 key 的「目前開啟面板表」，`type` 是 `GM.UI_LEFT/UI_RIGHT/UI_BOTTOM/...` 之類的 bitmask，供 `closeAll` 分組關閉 |
| `closeAll(mode)` | 依 bitmask 關閉所有符合條件的已註冊面板 |
| `refreshAll()` | 呼叫所有已註冊面板的 `refresh()`（若有實作） |
| `setMode(mode)` / `mode`（getter） | 全域 UI 互動模式：`UI.MODE.NORMAL / FILL / PLACE` |
| `addLayer(scene,name,top)` | 建立 Phaser layer 並加入面板，控制繪製順序 |
| `delayCall(func, delay=GM.OVER_DELAY)` / `cancelDelayCall()` | 統一管理 tooltip（`UiInfo`）顯示延遲的計時器 |

### 1.2 `UiFrame`（uiframe.js）—— 真正的面板基底類別

所有具體面板都 `extends UiFrame`（繼承 rexUI 的 `Sizer`）。

- **建構期** `constructor(scene, config, tag)`：`config.cover` 若給值，會另外包一層全螢幕遮罩 container（可設定點擊遮罩即關閉 `touchClose`）；沒有 `cover` 則面板直接加進該 tag 對應的 layer。自動呼叫 `Ui.addToList(this)`。`config.ui:'<id>'`＝版面照 `ui.json` 的 `panels.<id>` 建（見 1.4），這時遮罩改看 ui.json 根節點的 `cover`、`config.cover` 忽略；有遮罩時判斷開沒開用 `isOpen`（`visible` 一直是 true）。
- **生命週期**：`show()`/`hide()` 開關可見性；`close()` 預設是 `this.hide()`，各面板通常會 override 並額外呼叫 `unregister()`。
- **輔助方法**：
  - `addBg(scene,config)`：加入背景矩形，滑鼠移入時 `send('clearpath')`
  - `addTop(scene,title)`：加入標題列 + 右上關閉按鈕（綁定 `this.close`）
  - `register(type)`/`unregister()`/`closeAll(mode)`/`refreshAll()`/`on(tag,...)`/`off(tag)`：對 `Ui` 靜態方法的薄包裝
  - `setCamera(mode)`/`clrCamera(mode)`：發送 `'camera'` 事件給 scene（開面板時攝影機偏移，避免擋住玩家）
  - `rePos(margin)`：確保面板不超出畫面邊界

**標準寫法**（以 `UiInv` 為例）：

```js
export default class UiInv extends UiFrame {
    static instance = null;
    constructor(scene) {
        const config = {...};
        super(scene, config, UI.TAG.INV);
        UiInv.instance = this;
        this.addBg(scene).addTop(scene,'bag').addEquips(scene)...
            .setOrigin(1,0).layout().hide();
    }
    show(owner) { super.show(); ...; this.register(GM.UI_RIGHT); }
    close() { super.close(); this.unregister(); }
    static show(owner) {this.instance?.show(owner);}
}
```

### 1.3 `ui.js` 與 `UI` Scene

`src/ui/ui.js` 匯出 `createUI(scene)` 工廠函式；真正的 Phaser Scene 定義在 `src/scenes/UI.js`，與遊戲場景（`GameArea`/`GameScene`）以 `scene.launch()` 並行執行。

雙向溝通：
- UI → 遊戲場景：`UiFrame.send(event, ...args)` → `scene.events.emit(event, ...args)`（如 `send('clearpath')`、`send('save')`、`send('menu')`）
- 遊戲場景 → UI：`area.events.emit('stop_ui')` 觸發 `UI.stop()`

`createUI(scene)` 依序 `new` 出所有面板單例，**順序即 z-order**（越後面越上層），因此 `UiCursor`、`UiInfo`、`UiOption`、`UiMessage`、`UiPopup`、`UiConfirm`、`UiButtons`、`UiChangeScene` 排在最後。

### 1.4 版面資料化（ui.json）

面板的版面可以寫在 `public/assets/json/ui.json`（rexUI Sizer 巢狀樹，工具殼「介面」分頁視覺化編），面板 class 只寫行為：`super(scene, {ui:'inv'}, tag)`、`static need = [...]`（必要 id）、`this.$(id)`／`this.$type(type)`／`this.fill(listId, data, cb)`。格式、型別表、檢查、預覽場景、搬面板的流程見 [ui-editor.md](ui-editor.md)。目前已搬：`UiInv`；其他面板還是下面 §4 的寫法，**新面板優先用 ui.json**。

## 2. 共用基礎設施

| 檔案 | 提供內容 | 何時使用 |
|---|---|---|
| `uiframe.js` | `UiFrame` 基底類別 | 寫任何新面板一定 `extends UiFrame` |
| `uibuild.js`／`uitypes.js` | 照 ui.json 建面板（`buildUi`／`buildTemplate`）、型別怎麼建（規格在 `src/data/uischema.js`） | 面板用 `{ui:'<id>'}` 時自動用；加新節點型別改這兩個＋uischema |
| `uicomponents.js` | 元件工廠函式集：`Pic`/`Icon`、`uRect`、`uBbc`（BBCode 文字）、`uDes`、`uPanel`/`uLabel`/`uButton`（`UI.BTN.DEF/ITEM/OPTION/CHECK/FOLD/DROP`）、`uBar`/`uProgress`、`uScroll`、`uStorage`、`uGrid`/`uFix`、`uTabs`、`uSlider`/`uDropdown`、`uInput`、`uFold`、`uGroup` | 建立面板內任何 UI 元素，優先用這裡而不要直接呼叫 rexUI API |
| `uiclass.js` | ⚠️ 不是 UI 類別註冊表，是遊戲物件層級的可互動元件：`Slot`（物品格，含拖曳/右鍵選單/tooltip）、`EquipSlot`、`CraftSlot`、`AbilitySlot`、`AbilityItem`/`Ability`、`Effect` | 面板要顯示「物品格/技能格/buff 圖示」時直接 import 使用 |
| `uibuttons.js`（`UiButtons`） | 通用「垂直選單彈窗」 | 需要「點一下彈出幾個選項按鈕」時 |
| `uicursor.js`（`UiCursor`） | 自製游標（取代瀏覽器游標），`static icons` 定義各互動狀態對應圖示 | 新增互動類型時在 `static icons` 補一筆 |
| `uidragged.js`（`UiDragged`） | 拖曳中物品/技能圖示，跟隨滑鼠 | 拖放邏輯核心，由 `DragService` 呼叫 |
| `uipopup.js`（`UiPopup`） | 左上角浮出/收回通知（tween 動畫） | 短暫提示（對比 `uimessage.js` 的訊息佇列） |
| `uiconfirm.js`（`UiConfirm`） | Promise 化確認彈窗，`await UiConfirm.msg('...')` | 任何需要「確定/取消」的操作 |
| `uimisc.js`（`UiMisc`） | 「任務/地圖」頁籤容器（ui.json `panels.misc`，tabs 的頁 `quest`／`map`），內容委派給 `PQuest`/`PMap` | 見面板分類 |
| `pmap.js`（`PMap`） | 地圖頁的邏輯（不是 UI 物件，`new PMap(frame)` 用 `$()` 拿 `mapList`／`mapView`），讀 `MiniMap` 縮圖、畫任務地點 | `UiMisc` 內嵌使用 |
| `pquest.js`（`PQuest`） | 任務頁的邏輯（同上，拿 `questList`／`questTitle`／`questBody`／`mapBtn`），資料來源 `Story.threads()` | `UiMisc` 內嵌使用 |
| `unode.js`（`UNode`） | 地圖上可互動地點的容器，非「UI 面板」而是小地圖裡的節點物件 | `PMap._addNode()` 建立 |

### 2.1 `Slot.owner` 的隱性契約與虛擬 owner 模式

`Slot`（uiclass.js）的 `owner` 不一定要是真正的角色/容器 GameObject，只要滿足 `Slot` 當下用到的介面即可，常見成員：`info`（`{act,type,target}`）、`storage`（`{capacity,items}`）、`receive(content,i)`、`close()`、`drop(dragged)`、`setEnable(on)`、`sell()`/`split()`。

需要讓某個非 GameObject 的來源（例如背包裡的另一個道具本身也有 storage）當成 `owner` 時，**不要**把這些方法加到 `Slot` 類別本身（會讓 UI 格子跟 owner 模擬邏輯混在一起）。改成寫一個小型 adapter 工廠，只實作用得到的介面——參考 `InventoryService.asOwner(ent)`（openbag 開啟背包內的包包時使用）。

### 2.2 `Slot.setEnable(on)` / `get enabled()` 的語意

`setEnable()` **不會**呼叫 `setInteractive()`/`disableInteractive()`——slot 永遠保持可互動，只切換 `_on` 旗標（`get enabled()` 回傳它）與灰階視覺（`_disabled` 遮罩）。因此任何要尊重「disabled」狀態的互動邏輯都必須自己檢查 `.enabled`，不能假設 disabled 的 slot 不會收到 pointer 事件：

- 拖曳放入：`InventoryService.handleDrop` 檢查 `to.enabled`
- 拖曳撿取：`DragService._tryPickFromSlot` 檢查 `slot.enabled`
- hover／右鍵選單：`Slot.over()`/`rightButtonDown()` 開頭檢查 `this.enabled`

新增互動路徑時，記得比照上面幾個加上 `enabled` 檢查，否則 disabled 的 slot 該擋的操作不會被擋。

## 3. 既有面板分類

> 全數 `extends UiFrame`，在 `ui.js` 的 `createUI()` 中 new 出來，除非特別註明。

**物品/裝備/交易**：`uiinv.js`（背包+裝備）、`uistorage.js`（外部容器）、`uitrade.js`（NPC 交易）、`uisteal.js`（偷竊）、`uicraft.js`（製作：隨手做／工作站，見 [crafting.md](crafting.md)）、`uicount.js`（拆分數量 Promise 彈窗）

**角色/能力**：`uiprofile.js`（角色屬性）、`uiability.js`（技能樹）、`uieffect.js`（buff/debuff 常駐列）、`uiobserve.js`（觀察 NPC 資訊卡）

**對話/任務**：`uidialog.js`（NPC 對話框）、`uimisc.js`（任務/地圖頁籤，委派 `PQuest`/`PMap`）

**系統/設定**：`uimain.js`（底部 HUD，見 §6）、`uisetting.js`（遊戲設定）、`uiselect.js`（新遊戲選角，跟 `uisetting.js` 一樣由 `MainMenu` 自己 new，不在 `createUI()`）、`uichangescene.js`（黑幕轉場）、`uicover.js`（全螢幕遮罩，計數器支援巢狀開關）、`uigameover.js`（結束畫面）、`uimaplegend.js`（小地圖圖例）、`uidebuger.js`（開發主控台）

**共通彈窗/HUD/游標**：`uiinfo.js`（通用 tooltip）、`uioption.js`（右鍵動作選單）、`uimessage.js`（左下角訊息佇列）

**特殊**：`uimark.js`（`UiMark`——不是 `UiFrame` 子類，是遊戲世界座標的移動目的地標記，在 `GameScene` 而非 `UI` scene 中建立，命名容易誤導）

**⚠️ 已知死代碼（暫未清除，需要時再處理）**：
- `uiframe.js` 有未使用的 `import UiMark from './uimark.js'`。
- `UiInv` 的舊寫法（`addEquips`／`addGold`／`addBag`）2026-12-10 已換成 ui.json。
- `uidragged.js`／`uicursor.js`／`uicomponents.js`（`Icon`）內留有大段被註解掉的舊版實作。

## 4. 新增 UI 面板的標準作法

> **優先用 ui.json**：介面分頁新增面板＋擺版面，class 寫 `super(scene, {ui:'<id>'}, UI.TAG.X)`（遮罩寫在 ui.json 根節點的 `cover`）＋`static need`＋`this.$()`，取代下面第 3～4 點的 `addXxx()` 鏈（見 [ui-editor.md](ui-editor.md) §3）。其他步驟（TAG、show／close／register、createUI、入口）照舊。

以假設的「成就面板 `UiAchieve`」為例（舊的全程式寫法）：

1. **命名**：檔名全小寫無底線、`ui` 開頭 → `uiachieve.js`；類別 `UiAchieve`（export default）。
2. **在 `src/core/setting.js` 的 `UI.TAG` 補上識別字串**：`ACHIEVE:'achieve'`。若要被 `Ui.closeAll()` 分組管理，用 `GM.UI_LEFT/UI_RIGHT/UI_BOTTOM/UI_TOP/UI_CENTER` bitmask。
3. **繼承 `UiFrame`**：

```js
import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'

export default class UiAchieve extends UiFrame {
    static instance = null;
    constructor(scene) {
        const config = { x:GM.w/2, y:GM.h/2, width:400, orientation:'y',
                          space:UI.SPACE.FRAME, cover:{alpha:0.5} };
        super(scene, config, UI.TAG.ACHIEVE);
        UiAchieve.instance = this;
        this.addBg(scene).addTop(scene,'achieve')
            .layout().hide();
    }
    show(owner) {
        super.show();
        this.owner = owner;
        this.closeAll(GM.UI_CENTER);   // 視需要決定是否關掉同區域其他面板
        this.register(GM.UI_CENTER);
    }
    close() { super.close(); this.unregister(); }
    refresh() { if(this.visible) { /* 供 Ui.refreshAll() 呼叫 */ } }
    static show(owner) {this.instance?.show(owner);}
    static toggle(owner) {this.instance?.visible ? this.instance.close() : this.instance.show(owner);}
}
```

4. **內部元素一律用 `uicomponents.js` 的工廠函式**；需要物品格/技能格時引用 `uiclass.js`。
5. **在 `src/ui/ui.js` 的 `createUI(scene)` 內 import 並 `new UiAchieve(scene)`**（注意 new 的順序影響繪製層級）。
6. **開啟入口**：通常在 `uimain.js` 加按鈕呼叫 `UiAchieve.toggle(this.player)`；或由 `uioption.js` 右鍵選單觸發；或其他面板用 `this.on(UI.TAG.ACHIEVE, target)`。
7. **跨面板通訊慣例**：
   - 順便打開另一面板：`this.on(UI.TAG.B, arg)`
   - 跟遊戲場景溝通：`this.send('eventName', ...args)`
   - 需要使用者確認：`await UiConfirm.msg('...')` 或 `await UiCount.getCount(min,max)`
   - Tooltip：滑鼠移入 `Ui.delayCall(()=>{UiInfo.show(UI.INFO.XXX, this)})`，移出 `Ui.cancelDelayCall(); UiInfo.close();`
8. **狀態存取**：`GM.player` 是全域玩家單例；跨面板刷新資料用 `Ui.refreshAll()`（`refresh()` 內要有 `if(this.visible)` 判斷）。

## 5. `setting.js` 中與 UI 相關的常數速查

- `UI.MODE`：`NORMAL/FILL/PLACE`——全域互動模式（注意：舊常數 `GM.UI_MODE_NORMAL/FILL` 仍與此並存，數值對得上但屬技術債，新代碼一律用 `UI.MODE`）
- `UI.TAG`：每個面板的唯一識別字串（`Ui.on/off/get` 與 `UiFrame` 建構子第三參數用）
- `UI.INFO`：`UiInfo` 支援的 tooltip 樣式（`SLOT/PROP/BTN/ABILITY.{LR,TB}/ACTIVE.{LR,TB}/NODE`）
- `UI.BTN`：`uButton` 支援的按鈕樣式（`DEF/ITEM/OPTION/CHECK/FOLD/DROP`）
- `UI.BG`/`UI.SPACE`：預先定義好的背景樣式與版面間距組合，盡量重用；`UI.BG` 的 `skin` 見 §6
- `UI.TONE`：文字層級 `title`／`head`／`sub`（見 §6）；`UI.TXT`：文字顏色
- `UI.SCROLL`/`UI.SLIDER`/`UI.PROGRESS`：對應元件的樣式列舉
- `GM.UI_LEFT/UI_LEFT_P/UI_RIGHT/UI_CENTER/UI_BOTTOM/UI_TOP/UI_MSG/UI_ALL`：`register()`/`closeAll()` 用的區域 bitmask
- `GM.CAM_LEFT/CAM_RIGHT/CAM_TOP/CAM_LEFT_TOP/CAM_BOTTOM`：對應 `setCamera()`/`clrCamera()` 的攝影機偏移模式
- `GM.OVER_DELAY`（100ms）、`GM.PRESS_DELAY`（250ms）：tooltip 顯示延遲、技能長按延遲，由 `Ui.delayCall()` 使用

## 6. 外觀：皮膚、文字層級、HUD、動態

2026-12-30 定案：深色木頭皮革＋黃銅細邊，全部面板共用。

**皮膚**（`src/ui/skin.js`）
- `SKIN` 表：名字 → 九宮格圖 `{img, b 邊寬, tile?}`；圖在 `textures/ui/skin-*.png`，由 `node scripts/uiskin.mjs` 畫的。要換成別的美術：同檔名蓋掉，邊寬不同就改 `b`（重跑腳本會蓋回程式畫的）。
- 背景設定寫 `skin:'<名字>'`，`uRect` 就用皮膚；`UI.BG` 的名字大多帶了，面板照舊寫 `bg` 名字即可。圖沒載到退回純色。
- 有皮膚的底**沒有** `setFillStyle`／`fillColor`，換狀態用 `bg.setSkin('slot-over')`、判斷用 `bg.skin`。道具格的狀態色走 `uiclass.js` 的 `paintSlot()`。
- 面板根節點的底沒寫＝`UI.BG.PANEL`（木框＋鉚釘）。

**文字層級**（`UI.TONE`，`uBbc` 的 `tone`、ui.json text 的 `tone`）

| tone | 用在 | 樣子 |
|---|---|---|
| `title` | 面板標題（`uTop` 自動） | 26px 粗體暖金 |
| `head` | 小節標題、名字 | 20px 粗體暗金 |
| 沒寫 | 內文、數值 | 20px 米白 |
| `sub` | 補充說明 | 16px 灰褐 |

自己寫的 `color`／`fontSize` 優先。粗體是把字包成 `[b]…[/b]`（BBCodeText 的 fontStyle 沒作用），所以 `.text` 會帶標記，要比對文字用 `getPlainText()`。同一段文字裡混用：`goldText`／`headText`／`subText`／`noteText`。

**HUD**（`panels.main`＋`UiMain`）
- 三區各有自己的底：左 5 個功能鈕、中 血條＋10 格技能（較高；血條佔 1/3，右邊 2/3 預留）、右 3 鈕＋時間 `text#time`。根節點沒有底，左右兩區上方的地圖照樣點得到；三塊底有掛互動，擋住點穿。
- 時間由 `UiMain.updateTime()` 更新（原本的 `UiTime` 併進來），跟著 HUD 出現／收起。
- 面板不能壓到 HUD：中區上緣 y=664（x 224～793）、左右區 y=710。`skin.mjs` 會檢查。
- 訊息（`panels.message`＋`UiMessage`）貼在 HUD 左區正上方，寬 224（不超出左區，中區比較高）、半透明黑底、不擋點擊、沒訊息就不顯示。平常排在所有面板**底下**，有新訊息整塊浮到面板上面（提示框、右鍵選單之上，確認框、黑幕之下），最後一則變灰（2 秒，`FADE_MS`）就沉回去：`_raise()`／`_sink()` 搬的是 `Ui.addLayer()` 建的 layer（`frame.layer`）。

**滾輪**：`uScroll`、`uStorage` 都要面板自己在 show／close 呼叫 `mouseWheel(true／false)`。`uStorage`（包包、箱子、交易、偷竊）一格捲一列，捲動時收起道具說明框。

**動態**
- 面板打開 120ms 淡入（底是 `panel` 皮膚、原本關著才播；關閉立刻消失）：`UiFrame._fadeIn()` 逐一改子元件的 alpha，**不能 tween Sizer 自己的 alpha**，rexUI 會把孩子的 alpha 照父層重算。
- 按鈕滑過換 `btn-over`、按下沉 1px：`sinkButton()`。
- 進度條 `trail:"yes"`：變少時留一段殘影慢慢跟上、低於 30% 閃爍（`trailBar()`，血條用）。
