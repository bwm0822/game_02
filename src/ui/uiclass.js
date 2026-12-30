import {Pic, Icon, uRect, uBbc, uBar, inlineIcon} from './uicomponents.js'
import {GM, UI, CAT2ICON, ROLE_PART, PART_NODE, flatDepth, nodeFor} from '../core/setting.js'
import {T,dlog} from '../core/debug.js'
import DB from '../data/db.js'
import Utility from '../core/utility.js'
import {slotSkin} from './skin.js'
import {equipFor, sexOk, hiddenParts, heldOf, handItems, isHandheld, handClash, ROLE_PARTS, flatPart} from '../core/equip.js'
import Ui from './uicommon.js'
import UiInv from './uiinv.js'
import UiInfo from './uiinfo.js'
import UiDragged from './uidragged.js'
import UiOption from './uioption.js'
import UiConfirm from './uiconfirm.js'
import UiMessage from './uimessage.js'
import DragService from '../services/dragService.js'
import UiCursor from './uicursor.js'
import {FUEL_SLOT} from '../systems/manufacture.js'

// 格子底換狀態色(GM.COLOR.SLOT_*)；sel＝選中，平常那張換成亮框
function paintSlot(bg, color, sel)
{
    if(!bg.setSkin) {bg.fillColor = color; return;}
    const skin = slotSkin(color);
    bg.setSkin(sel && skin === 'slot' ? 'slot-sel' : skin);
}

export class Slot extends Icon
{
    constructor(scene, w, h, i, config)
    {
        super(scene, w, h, config);
        this._bar=uBar.call(this,scene,{width:0,height:5,value:0,barColor:GM.COLOR.BAR_GREEN,
                                            ext:{align:'bottom',expand:{width:true},offsetY:5}})
        this._progress=uBar.call(this,scene,{width:0,height:5,value:0,barColor:GM.COLOR.BAR_GREEN,trackColor:GM.COLOR.BLACK,
                                            ext:{align:'bottom',expand:{width:true},offsetY:5}})
        this._times=uBbc.call(this,scene,{text:'',fontSize:16, lineSpacing:-8,color:'#fff',
                                            ext:{align:'left-bottom',expand:false,offsetY:5}})
        this._disabled=uRect.call(this,scene,{color:GM.COLOR.BLACK, alpha:0})
        this.addBackground(this._disabled,'disabled');

        this._i = i;
        this._filter = true;
        this.addListener();
    }

    get i() {return this._i;}
    get cps() {return this.dat.cps;}
    get count() {return this.content.count;}
    set count(value) {return this.content.count=value;}
    get props() {return this.dat.props;}
    // get label() {return this.content.id.lab();}
    get label() {return this.dat.lab;}
    get tp() {return GM.IF_SLOT;}

    get id() {return this.content?.id;}
    // content
    get content() {return this.owner.storage.items[this._i];}
    set content(value) {this.owner.receive(value, this._i, this.isEquip); this.setSlot(value);}
    // dat
    get dat() {return this._dat;}
    set dat(value) {return this._dat=value;}
    // cat
    get cat() {return GM.CAT.ALL;}
    set cat(value) {}
    get isValid() {return UiDragged.checkCat(this.cat)&&this.dropable;}
    // others
    get gold() {return this.dat.gold;}
    get price() {return this.content.count*this.dat.gold;}

    get isEmpty() {return Utility.isEmpty(this.content)||this.content.count==0;}
    get capacity() {return this.owner?.storage?.capacity; }

    get storage() {return this.content.storage;}

    get acts()
    {
        dlog(T.UI)(this.owner)

        let acts = {};

        if(this.mode_Trade)    // 交易
        {
            if(this.owner.info?.type === GM.BUYER) {acts = {'sell':GM.EN,'drop':GM.EN};}
            else {acts = {'buy':GM.EN};}
            if(this.content.count>1) {acts = {...acts,'split':GM.EN};}
        }
        else
        {
            if(this.dat.useable && this.owner===GM.player) // 可使用的(只有自己背包裡的才能用)
            {
                if(this.content?.times===0 || this.content?.capacity===0)
                    acts = {...acts,'use':GM.DIS};
                else
                    acts = {...acts,'use':GM.EN};
            }

            if(this.owner.info?.target) // 有target，可以transfer，如:打開箱子
            {
                acts = {...acts,'transfer':GM.EN,'drop':GM.EN};
                if(this.content.count>1) {acts = {...acts,'split':GM.EN};}
                else if(this.content.storage) {acts = {...acts,'openbag':GM.DIS};}
            }
            else
            {
                if(this.content.count>1) {acts = {...acts,'drop':GM.EN,'split':GM.EN};}
                else if(this.dat.storage) {acts = {...acts,'drop':GM.EN,'openbag':GM.EN};}
                else {acts = {...acts,'drop':GM.EN};}
            }

            if(this.dat.cat & GM.CAT.DEVICE) {acts = {...acts,'place':GM.EN};}
        }

        return acts;
    }

    get trading() {return this.owner.info?.act===GM.TRADE && this.owner!==UiDragged.owner;}
    get mode_Trade() {return this.owner.info?.act===GM.TRADE;}
    get mode_Steal() {return this.owner.info?.act===GM.STEAL;}
    get isVictim() {return this.owner.info?.type===GM.VICTIM;}
    get enabled() {return this._on!==false;}
    get dropable() {return true;}


    setSlot(content)
    {
        this.dat = DB.item(content?.id);
        this.setIcon(this.dat?.icon,{alpha:content?.count>0?1:0.25});
        this.setCount(content?.count>1?content.count:'');

        this.setBar(false);
        this.setProgress(false);
        this.setTimes(false);

        if(this.dat) 
        { 
            const fmap = {  [GM.ENDURANCE] : this.setBar.bind(this),
                            [GM.CAPACITY] : this.setProgress.bind(this),
                            [GM.TIMES] : this.setTimes.bind(this),
                            [GM.STORAGE] : null        };

            Object.keys(fmap).forEach(key=>{
                if(this.dat[key])
                {
                    if(content[key]===undefined) 
                    {
                        content[key]=key===GM.STORAGE ? {capacity:this.dat[key],items:[]}
                                                        : this.dat[GM.DFT]??this.dat[key];
                    }
                    fmap[key]?.(true, content[key], this.dat[key]);
                }
            })
        }
    }

    setBar(visible, cur, max)
    {
        const elm=this._bar;
        // 用 alpha 取代 visible，因為 scrollablePanel 滑動時，會去設 visible
        elm.alpha=visible?1:0   // elm.visible=visible;
        if(visible) {elm.setValue(cur/max);}
    }

    setProgress(visible, cur, max)
    {
        const elm=this._progress;
        // 用 alpha 取代 visible，因為 scrollablePanel 滑動時，會去設 visible
        elm.alpha=visible?1:0   // elm.visible = visible;
        if(visible) {elm.setValue(cur/max);}
    }

    setTimes(visible, cur, max)
    {
        const elm=this._times;
        elm.alpha=visible?1:0   // elm.visible = visible;
        if(visible) 
        {
            let times = '';
            for(let i=0;i<max;i++) 
            {
                times += cur>i?'■':'□';
                if(i%6==5 && i!=max-1) {times += '\n';}
            }
            elm.setText(times);
            this.layout();  // 長度會改變，所以要加 layout()
        }
    }

    addListener()
    {
        this.setInteractive({draggable:true,dropZone:true})
        .on('pointerover', ()=>{this.over();})
        .on('pointerout', ()=>{this.out();})
        .on('pointerdown', (pointer,x,y)=>{
            if (pointer.rightButtonDown()) {this.rightButtonDown(x,y);}
            else if(pointer.middleButtonDown()) {}
            else {this.leftButtonDown(x,y);}
        })
        .on('dragleave', (pointer,gameObject)=>{this.leave(gameObject);})
        .on('dragenter', (pointer,gameObject)=>{this.enter(gameObject);})
        // .on('pointerup', (pointer,x,y)=>{
        //     if(pointer.middleButtonUp())
        //     {
        //         //console.log('middle');
        //         UiOption.show(this.x-this.width/2+x,this.y-this.height/2+y);
        //     }
        // })
        // .on('dragstart',(pointer)=>{this.dragStart();})
        // .on('drag',(pointer,x,y)=>{this.drag(x,y);})
        // .on('dragend', (pointer,x,y,dropped)=>{this.dragend(x,y,dropped);})
        // .on('dragenter', (pointer,gameObject)=>{this.dragenter(gameObject);})
        // .on('dragleave', (pointer,gameObject)=>{this.dragleave(gameObject);})
        // .on('dragover', (pointer,gameObject)=>{console.log('dragover',gameObject);})
        // .on('drop', (pointer,gameObject)=>{this.drop(gameObject);})
    }

    setBgColor(color) {paintSlot(this.getElement('background'), color, this._sel);}

    filter(conds)
    {
        conds = conds||[];
        this._filter=true;
        for(const cond of conds)
        {
            if(this.isEmpty) {this._filter=false; return}
            if(cond.cat)
            {
                if((this.dat.cat&cond.cat)!==cond.cat)
                {
                    this._filter=false;
                    return;
                }
            }
            if(cond.p)
            {
                const ps= [].concat(cond.p);
                for(const p of ps)
                {
                    if(this.dat[p]===undefined)
                    {
                        this._filter=false;
                        return;
                    }
                }
                
            }
            if(cond.id)
            {
                const ids = [].concat(cond.id);
                if(!ids.includes(this.id))
                {
                    this._filter=false;
                    return;
                }
            }
        }
    }

    update(owner,cat)
    {
        owner && (this.owner=owner);
        cat && (this.cat=cat);
        this.setSlot(this.content);
        const fit = this.capacity==-1 || this._i<this.capacity;
        this.setEnable(fit&&this._filter);
    }

    // 只切換視覺/邏輯上的 enabled 狀態，slot 本身仍保持 interactive，
    // 讓點擊/放開事件依然會落在 slot 上（避免被 DragService 誤判成點在背景，觸發丟到地上）
    // 實際的權限判斷交給呼叫端檢查 this.enabled（見 InventoryService.handleDrop、DragService._tryPickFromSlot）
    setEnable(on)
    {
        this._on = on;
        if(on)
        {
            this._disabled.fillAlpha=0;
        }
        else
        {
            this.setBgColor(GM.COLOR.SLOT);
            this._disabled.fillAlpha=0.35;
            this.bringChildToTop(this._disabled);
        }
    }

    empty() {super.empty();this.content=null;this.dat=null;}
    
    over(checkEquip=true)
    {
        if(Ui.mode!==UI.MODE.NORMAL || !this.enabled) {return;}

        if(this.mode_Steal)
        {
            if(this.isEmpty) {UiCursor.set();}
            else if(this.isVictim) 
            {
                this.setBgColor(GM.COLOR.SLOT_OVER);
                const chance=`${this.owner.stolenRate(this)}%`;
                UiCursor.set('pickup',chance);
                // 使用 delacyCall 延遲執行 UiInfo.show()
                Ui.delayCall(() => {UiInfo.show(UI.INFO.SLOT,this);}); 
            }
        }
        else if(this.dropable && UiDragged.isSlot)
        {
            if(this.trading)
            {
                if(this.isEmpty)
                {
                    this.setBgColor(this.isValid ? GM.COLOR.SLOT_TRADE : GM.COLOR.SLOT_INVALID);
                }
                else
                {
                    this.setBgColor(GM.COLOR.SLOT_DISABLE);
                }
            }
            else
            {
                this.setBgColor(this.isValid ? GM.COLOR.SLOT_DRAG : GM.COLOR.SLOT_INVALID);
            }
        }
        else if(!this.isEmpty && !UiDragged.isAbility)
        {
            this.setBgColor(GM.COLOR.SLOT_OVER);

            // 使用 delacyCall 延遲執行 UiInfo.show()
            Ui.delayCall(() => {UiInfo.show(UI.INFO.SLOT,this);}); 
            // 檢查裝備欄位，符合類別的裝備，設置背景顏色為 COLOR_SLOT_DRAG，否，設置為 COLOR_SLOT
            checkEquip && UiInv.checkEquipSlots(this.dat.cat, this.dat);
        }
    }

    out(checkEquip=true)
    { 
        Ui.cancelDelayCall();    
        this.setBgColor(GM.COLOR.SLOT);
        UiInfo.close();
        // 將裝備欄位的背景顏色設置為 COLOR.SLOT
        checkEquip && UiInv.checkEquipSlots(null);   
    }

    leave(gameObject)
    {
        UiDragged.on && gameObject.setBgColor(GM.COLOR.SLOT);
    }

    enter(gameObject)
    {
        UiDragged.on && this.noTrade && gameObject.setBgColor(GM.COLOR.SLOT_DRAG);
    }

    rightButtonDown(x,y)
    {
        // if(!this.isEmpty) {UiOption.show(this.left+x-20,this.top+y-20, this.acts, this);}
        if(this.mode_Steal || !this.enabled) {return;}
        if(!this.isEmpty) {UiOption.show(this.left+x+20,this.top+y-20, this.acts, this);}
    }

    leftButtonDown(x,y)
    {
        if(this.mode_Steal) {this.stolen();}
        else if(Ui.mode===UI.MODE.FILL) {this.fill();}
        else if(Ui.mode===UI.MODE.SOW) {this.sow();}
        else {DragService.onSlotDown(this, x, y);}
    }

    // 播種模式：點一包種子＝先關包包(看得到動作)，再種進模式帶的種植格
    sow()
    {
        if(this.isEmpty || !this.enabled) {return;}
        const [plot, owner, id] = [Ui.modeData, this.owner, this.id];
        Ui.off(UI.TAG.INV);
        return plot?.sow?.(owner, id);
    }

    async stolen()
    {
        if(this.isEmpty) {return;}
        if(this.isVictim && await Ui.on(UI.TAG.CONFIRM,'_steal_confirm'.lab()))
        {
            if(this.owner.stolen(this)) {Ui.refreshAll();}
            else {Ui.off(UI.TAG.STEAL);}
        }
    }

    fill()
    {
        if(this.owner.fill(this))
        {
            this.update();
            UiMessage.push('_fill_water'.lab({who:this.owner.label}))
        }
        else
        {
            UiMessage.push('_bottle_full'.lab({who:this.owner.label}))
        }
    }

}

export class EquipSlot extends Slot
{
    static cat2Icon(cat) {return CAT2ICON[cat];}

    constructor(scene, w, h, i, config)
    {
        super(scene, w, h, i, config);
        this._cat = config?.cat;
        this.setIcon();
    }

    get capacity() {return -1;}

    get cat() {return this._cat;}

    get isEquip() {return true;}

    // get, set 都要 assign 才會正常 work
    get content() {return this.owner.equips[this._i];}
    set content(value) {
        this.owner.receive(value, this._i, this.isEquip);
        this.setSlot(value);
        Ui.refreshAll();
    }

    // 拖過來的道具限定性別（item.sex）跟這格的主人不符、或跟別格拿著的東西搶同一隻手就不能放
    get isValid() {return super.isValid && sexOk(UiDragged.dat, this.owner?.bb.meta?.sex) && !this.handBlock(UiDragged.dat);}

    // 別格裡跟 dat 搶同一隻手的道具（弓跟火把都在後手）
    handBlock(dat)
    {
        return (this.owner?.equips ?? []).map((eq, i)=>i!==this._i && eq ? DB.item(eq.id??eq) : null)
                .find(o=>handClash(o, dat, GM.CAT));
    }

    _isSameCat(cat)   {return (this.cat & cat) == cat;}

    over() {super.over(false);}
    out() {super.out(false);}

    // 檢查裝備欄位，是否有是符合類別的裝備，是，設置背景顏色為 COLOR_SLOT_DRAG，否，設置為 COLOR_SLOT
    checkIfSameCat(cat, dat)
    {
        this.setBgColor( this._isSameCat(cat) && sexOk(dat, this.owner?.bb.meta?.sex) && !this.handBlock(dat) ? GM.COLOR.SLOT_DRAG : GM.COLOR.SLOT);
    }

    setIcon(icon)
    {
        if(icon) {return super.setIcon(icon);}
        else {return super.setIcon(EquipSlot.cat2Icon(this.cat),{alpha:0.25,tint:0x0});}
    }

}

// 製作面板的格子：內容由面板 display() 給；owner＝工作站（隨手做＝null，只能看）
//  拖曳＝整疊從工作站拿出來、算玩家的（dragOwner），只有燃料格收東西
//  hint＝hover 時物品資訊下面多的一段（燃料格：可用燃料，空格也顯示）
export class CraftSlot extends Slot
{
    constructor(scene, w, h, i, config)
    {
        super(scene, w, h, i, config);
        this._have=uBbc.call(this,scene,{text:'',fontSize:20,color:'#fff',strokeThickness:5,
                                        ext:{align:'right-top',expand:false,offsetY:-10,offsetX:10}})
        this.layout();
    }

    // 右上角的字（材料格：背包裡有幾個）
    setHave(text)
    {
        this._have.setText(text === '' ? '' : `[stroke=#000]${text}[/stroke]`);
        this.layout();
        return this;
    }

    get content() {return this._value;}
    set content(value) {this._value = value; this.setSlot(value);}
    get dragOwner() {return GM.player;}
    get mode_Trade() {return false;}
    get mode_Steal() {return false;}
    get trading() {return false;}
    get dropable() {return this.i === FUEL_SLOT;}
    get isValid() {return this.dropable && UiDragged.isSlot && UiDragged.owner === GM.player && !!this.owner?.canManufactureFuel(UiDragged.obj.content?.id);}

    // pick＝可以拿走／放入，dim＝變暗，preview＝選中配方的材料預覽(數量 0 也看得到資訊、價錢算單價)
    display(item, pick, dim=!pick, preview=false)
    {
        this.content = item ? {...item} : null;
        this.preview = preview && !!item;
        this.setHave('');
        this.setEnable(!dim);
        this._on = pick;
        return this;
    }

    get priceCount() {return this.preview ? 1 : undefined;}

    // 不能拿的格子也看得到物品資訊
    over()
    {
        if(Ui.mode !== UI.MODE.NORMAL) {return;}
        if(this.dropable && UiDragged.isSlot) {super.over(); return;}
        if((this.isEmpty && !this.preview && !this.hint) || UiDragged.isAbility) {return;}
        this.setBgColor(GM.COLOR.SLOT_OVER);
        Ui.delayCall(()=>{UiInfo.show(UI.INFO.SLOT, this);});
    }

    out() {super.out(false);}

    // 被拖起來：從工作站拿走
    empty()
    {
        this.owner?.pullManufacture(this.i);
        super.empty();
        Ui.refreshAll();
    }

    // 燃料格：同種疊上去、不同種把格子裡那疊換到游標上
    acceptDragged(from)
    {
        if(!this.isValid) {return false;}
        const old = this.owner.addManufactureFuel({...from.content});
        if(old === false) {return false;}
        from.content = old;
        return true;
    }

    get acts() {return {claim:GM.EN};}

    // 右鍵＝領取(整疊收進包包、放不下拿到裝得下為止)；變暗／空格／數量 0 的預覽不跳
    rightButtonDown(x,y)
    {
        if(!this.owner || !this.enabled || this.isEmpty) {return;}
        UiOption.show(this.left+x+20,this.top+y-20, this.acts, this);
    }

    claim() {return this.owner.takeManufacture(this.i, GM.player) > 0;}
}

// 製作面板的生產清單格：成品圖示（一次出 n 個標 xN）、hover＝道具資訊＋配方 hint、左鍵＝onpick(rid)
//  不能拖、不能放、沒有右鍵；不夠做＝只有圖示變淡(底色不變，深色圖示才看得清楚)；選中＝亮框
export class RecipeSlot extends CraftSlot
{
    constructor(scene, w, h, rid, out, onpick)
    {
        super(scene, w, h, -1);
        this.rid = rid;
        this._onpick = onpick;
        this.display({id:out.id, count:out.n}, false, false, true);
        this.setCount(out.n > 1 ? `x${out.n}` : '');
    }

    get priceCount() {return this.content?.count ?? 1;}

    setAble(on)
    {
        this.able = on;
        this.setChildAlpha(this._img ?? this._bbc, on ? 1 : 0.7);
    }

    // 清單只是挑配方：不畫耐久／容量／次數；用 setChildAlpha，格子的 alpha 同步時才不會被蓋回來
    setBar() {this.setChildAlpha(this._bar, 0);}
    setProgress() {this.setChildAlpha(this._progress, 0);}
    setTimes() {this.setChildAlpha(this._times, 0);}

    setSel(on)
    {
        this._sel = on;
        this.setBgColor(GM.COLOR.SLOT);
        return this;
    }

    rightButtonDown() {}

    leftButtonDown() {this._onpick?.(this.rid);}
}

export class AbilitySlot extends Pic
{
    static selected = null; // 用來記錄目前選擇的技能
    constructor(scene, w, h, i)
    {
        super(scene, w, h, {scl:0.5,space:GM.ABSLOT_PAD,bg:UI.BG.SLOT});
        this._disabled=uRect.call(this,scene,{color:GM.COLOR.BLACK, alpha:0})
        this._remain=uBbc.call(this,scene,{fontSize:20,color:'#fff',
                                            ext:{align:'right-bottom',expand:false}})
        this.addListener();
        this._i = i;            // 技能欄位索引
        this._dat = null;       // 用來存放技能資料
    }

    get owner() {return GM.player;}
    get id() {return this.owner.getSlot(this._i);}
    get remain() {return this.owner.abilities[this.id].remain;}
    get ready() {return this.remain===0 && this.owner.canUseAb(this.id);}
    get i() {return this._i;}
    get dat() {return this._dat;}
    get isEmpty() {return this._dat===null;}

    addListener()
    {
        this.setInteractive({draggable:true,dropZone:true})
        .on('pointerover', ()=>{this.over();})
        .on('pointerout', ()=>{this.out();})
        .on('pointerdown', (pointer,x,y)=>{this.leftButtonDown(x,y);})
        .on('pointerup', (pointer,x,y)=>{this.leftButtonUp(x,y);})
    }

    setBgColor(color) {paintSlot(this.getElement('background'), color, this._sel);}
    setSel(on) {this._sel = on; this.setBgColor(GM.COLOR.SLOT);}
    over() { this.scale=1.1;this.id && !UiDragged.on && Ui.delayCall(()=>{UiInfo.show(UI.INFO.ABILITY.TB,this);}); } // 使用 delacyCall 延遲執行 UiInfo.show()}
    out() { this.scale=1;Ui.cancelDelayCall();UiInfo.close(); }

    leftButtonDown(x,y)
    {
        if(this.isEmpty || AbilitySlot.selected) {return;}
        Ui.delayCall(() => {DragService.onAbilityDown(this);}, GM.PRESS_DELAY) ;
    }

    leftButtonUp(x,y)
    {
        Ui.cancelDelayCall();  
        DragService.onAbilityUp(this);
    }

    update()
    {
        if(this.id) {this.set();}
        else {this.empty();}
    }

    toggle()
    {
        if(AbilitySlot.selected===this)   // 點同一格，取消選取
        {
            this.unselect();
        }
        else                              // 點別格，直接切換過去(不用先取消)
        {
            AbilitySlot.selected?.unselect();
            if(this.ready) {this.select();}
            else if(this.owner.isIndoorBan(this.id)) {UiMessage.push('_no_indoor'.lab());}
        }
    }

    select()
    {
        AbilitySlot.selected = this; // 設定目前選擇的技能
        this.setSel(true);
        this.owner.selectAbility(this.id); // 設定角色的技能

    }

    unselect()
    {
        AbilitySlot.selected = null; // 清除目前選擇的技能
        this.setSel(false);
        this.owner.unselectAbility();// 清除角色的技能
    }

    reset() // call by role.resetAbility()
    {
        AbilitySlot.selected = null; // 清除目前選擇的技能
        this.setSel(false);
        this.update();
    }

    set()
    {
        this._dat = DB.ability(this.id);
        this.setIcon(this._dat.icon);
        this._remain.setText(this.remain>0 ? this.remain : '');
        this._disabled.fillAlpha = this.ready ? 0 : 0.5;
        this.bringChildToTop(this._disabled);
        this.bringChildToTop(this._remain);
        this.layout();
    }

    empty()
    {
        this._dat = null
        this.setIcon();
        this._remain.setText('');
        this._disabled.fillAlpha = 0;
        this.bringChildToTop(this._disabled);
        this.bringChildToTop(this._remain);
        this.owner.clearSlot(this.i); // 清除技能欄位   
    }
}

export class AbilityItem extends Pic
{
    constructor(scene, w, h)
    {
        const config = {scl:0.5,bg:{color:GM.COLOR.SLOT,strokeColor:GM.COLOR.WHITE}};
        super(scene, w, h, config);
        this._disabled=uRect.call(this,scene,{color:GM.COLOR.BLACK, alpha:0});
        this._locked=uBbc.call(this,scene,{fontSize:20,color:'#fff',
                                        ext:{align:'center-center',expand:false}})
        // this.setIcon(config?.icon);
        this.addListener();
        this._id = null;
        this._ability = null;     // 用來存放技能狀態
        this._dat = null;       // 用來存放技能資料
    }

    get owner() {return GM.player;}
    get id() {return this._id;}
    get i() {return this._i;}
    get dat() {return this._dat;}

    get en() {return this._ability;}

    get locked()
    {
        if(this.en) {return false;}
        let ret = this._dat.refs?.find(ref=> this.owner.abilities[ref]===undefined || this.owner.abilities[ref].en===false);
        return ret!==undefined;
    }
    

    leave() {UiDragged.interact(true);}
    enter(gameObject) {(gameObject instanceof AbilitySlot) && UiDragged.interact(false);}
    over() {Ui.delayCall(() => {UiInfo.show(UI.INFO.ABILITY.LR,this);});} // 使用 delacyCall 延遲執行 UiInfo.show()}
    out() {Ui.cancelDelayCall();UiInfo.close();}

    addListener()
    {
        this.setInteractive({draggable:true,dropZone:true})
        .on('pointerover', ()=>{this.over();})
        .on('pointerout', ()=>{this.out();})
        .on('pointerdown', async (pointer,x,y)=>{this.leftButtonDown(x,y);})
        .on('pointerup', (pointer,x,y)=>{this.leftButtonUp(x,y);})
        .on('dragleave', (pointer,gameObject)=>{this.leave(gameObject);})
        .on('dragenter', (pointer,gameObject)=>{this.enter(gameObject);})
    }

    async leftButtonDown(x,y)
    {
        if(this.locked || AbilitySlot.selected) {return;}
       
        if(!this._ability)
        {
            let ret = await UiConfirm.msg('_learn_confirm'.lab());
            if(ret)
            {
                this.owner.learnAbility(this._id);
                Ui.refreshAll();
            }
        }
        else if(this.dat.mode !== GM.PASSIVE)
        {
            Ui.delayCall(() => {DragService.onAbilityDown(this);}, GM.PRESS_DELAY) ;
        }
    }

    leftButtonUp(x,y)
    {
        Ui.cancelDelayCall();
        UiDragged.empty();
    }

    // 技能樹節點只是「指派到熱鍵」，不是「拿走」，拖曳時不該清空圖示(蓋掉繼承自 Pic.empty() 的隱藏行為)
    empty() {}

    update()
    {
        this._locked.setText(this.locked ? inlineIcon(this._locked, 'ui-lock', '🔒') : '');
        this._disabled.fillAlpha=this.en?0:0.6;
        // 框線內側一半被圖示蓋住，看得到的只有外側 3px
        this.getElement('background').setStrokeStyle(6, this.en?GM.COLOR.BRASS:GM.COLOR.GRAY, 1);
    }

    set(id, x, y)
    {
        this._id = id;
        this.x = x;
        this.y = y;
        this._ability =  this.owner.abilities[this._id];
        this._dat = DB.ability(this._id);
        this.setIcon(this._dat.icon);
        this.update();
        this.bringChildToTop(this._disabled);
        this.bringChildToTop(this._locked);
        this.layout();
    }

}

export class Ability extends Pic
{
    static selected = null; // 用來記錄目前選擇的技能
    constructor(scene, w, h, ability, owner)
    {
        super(scene, w, h, {scl:0.5,space:GM.ABSLOT_PAD,bg:UI.BG.SLOT});
        this._disabled=uRect.call(this,scene,{color:GM.COLOR.BLACK, alpha:0})
        this._remain=uBbc.call(this,scene,{fontSize:20,color:'#fff',
                                            ext:{align:'right-bottom',expand:false}})
        this._owner = owner;
        this.addListener();
        this.set(ability);
    }

    get dat() {return this._dat;}
    get owner() {return this._owner;}

    addListener()
    {
        this.setInteractive({draggable:true,dropZone:true})
        .on('pointerover', ()=>{this.over();})
        .on('pointerout', ()=>{this.out();})
    }

    over() { this.scale=1.1;Ui.delayCall(()=>{UiInfo.show(UI.INFO.ABILITY.TB,this);}); } // 使用 delacyCall 延遲執行 UiInfo.show()}
    out() { this.scale=1;Ui.cancelDelayCall();UiInfo.close(); }

    set(ability)
    {
        this._dat = DB.ability(ability.id);
        this.setIcon(this._dat.icon);
        const rem = ability.skip ? ability.remain : ability.remain-1;
        this._remain.setText(rem>0 ? rem : '');
        this._disabled.fillAlpha = rem>0 ? 0.5 : 0;
        this.bringChildToTop(this._disabled);
        this.bringChildToTop(this._remain);
        this.layout();
    }
}

export class Effect extends Pic
{
    constructor(scene, w, h, eff, style=UI.INFO.ACTIVE.TB)
    {
        super(scene, w, h, {scl:0.5,bg:UI.BG.SLOT_NB,icon:eff.icon});

        this._dat=eff;
        this._style=style;
        this._layers=[eff];

        this._remaining=uBbc.call(this,scene,{  
                                text:`[stroke=#000]${eff.remaining}[/stroke]`,
                                fontSize:20,
                                color:'#fff',
                                ext:{align:'bottom-right',expand:false}})

        this._stack=uBbc.call(this,scene,{  
                                text:`[stroke=#000]${this.tStack}[/stroke]`,
                                fontSize:20,
                                color:'#fff',
                                ext:{align:'top-left',expand:false}})
        this.layout()
        this.addListener()
    } 

    get dat() {return this._dat;}
    get layers() {return this._layers;}
    get tStack() {return this._dat.stack===1 ? '' : this._layers.length+'x'}


    addListener()
    {
        this.setInteractive({draggable:true,dropZone:true})
        .on('pointerover', ()=>{this.over();})
        .on('pointerout', ()=>{this.out();})
        .once('destroy', ()=>{this._hover && this.out();})      // 滑鼠停在上面時被重建，收不到 pointerout
    }

    over() {this._hover = true; Ui.delayCall(() => {UiInfo.show(this._style,this);});} // 使用 delacyCall 延遲執行 UiInfo.show()}
    out() {this._hover = false; Ui.cancelDelayCall();UiInfo.close();}

    set(eff)
    {
        this._layers.push(eff);
        const remaining = Math.max(...this._layers.map(e=>e.remaining));
        this._stack.setText(`[stroke=#000]${this.tStack}[/stroke]`);
        this._remaining.setText(`[stroke=#000]${remaining}[/stroke]`);
    }

}

// 照 RoleView 的規則合成靜態紙娃娃(身體零件 + 裝備的 equip 圖)；只用身體零件算縮放跟位置，換裝不會改變人物大小
export class Doll extends Pic
{
    constructor(scene, w, h, config={})
    {
        super(scene, w, h, config);
        this._w = w;
        this._h = h;
        this._shape = scene.add.container(0,0);
        this._root = scene.add.container(this.x, this.y, [this._shape]);
        this.pin(this._root);
    }

    _addPart(part, type, node=PART_NODE[type])
    {
        const sps = [];
        const depth = flatDepth(type, node);
        // 手套的 handB 用同一組數字相對 wristB
        const rear = part.handB && flatPart(part, this._body, 'wristB', this._held);
        if(type!==GM.PART.BODY) {part = flatPart(part, this._body, node, this._held);}
        const add = (sprite, depth, p=part)=>{
            if(!sprite) {return;}
            const [key,frame] = sprite.split(':');
            if(!key) {return;}
            const sp = this.scene.add.sprite(p.x ?? 0, p.y ?? 0, key, frame);
            sp.setScale(p.scale ?? 1);
            sp.setOrigin(p.ox ?? 0.5, p.oy ?? 1);
            sp.angle = p.a ?? 0;
            sp.depth = depth;
            this._shape.add(sp);
            sps.push(sp);
        };
        add(part.sprite, depth.sprite);
        add(part.ext, depth.ext);
        add(part.back, depth.back);
        add(part.handB?.sprite, depth.rear, rear);
        add(part.handB?.back, depth.rearBack, rear);
        return sps;
    }

    _fit()
    {
        const sps = this._shape.getAll();
        if(sps.length===0) {this._box = null; return;}
        let l=Infinity, r=-Infinity, t=Infinity, b=-Infinity;
        sps.forEach((sp)=>{
            const x = sp.x - sp.originX*sp.displayWidth;
            const y = sp.y - sp.originY*sp.displayHeight;
            l = Math.min(l, x); r = Math.max(r, x+sp.displayWidth);
            t = Math.min(t, y); b = Math.max(b, y+sp.displayHeight);
        });
        this._box = {l, r, t, b};
        this._place();
    }

    // expand/proportion 撐大時實際大小在 layout 後才知道，照當下大小重擺
    _place()
    {
        if(!this._box) {return;}
        const {l, r, t, b} = this._box;
        const w = this.width || this._w, h = this.height || this._h;
        const pad = 10;
        const s = Math.min((w-pad*2)/(r-l), (h-pad*2)/(b-t));
        this._shape.setScale(s);
        this._shape.x = -(l+r)/2*s;
        this._shape.y = h/2 - pad - b*s;
    }

    resize(w, h)
    {
        super.resize(w, h);
        this._place?.();
        return this;
    }

    update(owner)
    {
        this._shape.removeAll(true);
        const meta = owner?.bb.meta ?? {};
        this._body = DB.rolePart(meta, 'body');
        const dats = (owner?.equips ?? []).filter(Boolean).map(eq=>DB.item(eq.id??eq)).filter(dat=>dat?.equip);
        const parts = {};
        const addParts = ()=>{
            for(const k of ROLE_PARTS)
            {
                const p = DB.rolePart(meta, k);
                parts[k] = p ? this._addPart(p, ROLE_PART[k]) : [];
            }
        };
        // 縮放照空手算(手持道具會挪手腕)，再照手腕重擺
        this._held = null;
        addParts();
        this._fit();
        this._held = heldOf(dats, GM.CAT);
        if(this._held) {this._shape.removeAll(true); addParts();}

        const hands = handItems(dats, GM.CAT);
        dats.filter(dat=>!isHandheld(dat, GM.CAT) || hands.includes(dat)).forEach((dat)=>{this._addPart(equipFor(dat.equip, meta.sex, dat.sex), dat.cat, nodeFor(dat.cat, dat.equip));});
        const hide = hiddenParts(dats, GM.CAT, DB.rolePart(meta, 'hat'));
        for(const [k, sps] of Object.entries(parts)) {sps.forEach((sp)=>{sp.setVisible(!hide.has(k));});}

        this._shape.sort('depth');
    }
}


