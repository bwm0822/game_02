import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import Ui from './uicommon.js'
import {Slot} from './uiclass.js'
import {goldText} from './uicomponents.js'

// 版面在 ui.json 的 panels.inv；裝備格的 slot 是 owner.equips 的索引，3(手套)目前不顯示
export default class UiInv extends UiFrame
{
    static instance = null;
    static need = ['doll', 'gold', 'bag'];

    constructor(scene)
    {
        super(scene, {ui:'inv'}, UI.TAG.INV);
        UiInv.instance = this;

        this._doll = this.$('doll');
        this._gold = this.$('gold');
        this._bag = this.$('bag');
        this._equips = {loop:(cb)=>{this.$type('equip').forEach(cb);}};
        this.layout().hide();
    }

    init(owner)
    {
        const addItem = (i) => new Slot(this.scene, GM.SLOT_SIZE, GM.SLOT_SIZE, i);
        this._bag.init(addItem, owner.storage);
        this.refresh();
        this.layout();
    }

    filter(conds)
    {
        this._equips.loop(slot=>slot?.filter(conds));
        this._bag.loop(slot=>slot?.filter(conds));  
        this.refresh(); 
    }

    // 檢查所有裝備欄位，符合類別的裝備欄位，背景設置為 COLOR_SLOT_DRAG，否則設置為 COLOR_SLOT
    checkEquipSlots(cat, dat)
    {
        this._equips.loop(elm => {elm?.checkIfSameCat(cat, dat);});
    }

    refresh()
    {
        const owner=this.owner;
        this._equips.loop((elm)=>elm?.update(owner));
        this._doll.update(owner);
        this._bag.loop((elm)=>elm?.update(owner));
        this._gold.setText(`${goldText('[img=gold]')} ${owner.gold}`)
    }

    toggle(owner)
    {
        if(this.isOpen) {this.close();}
        else {this.show(owner);}
    }

    close()
    {
        super.close();
        this._bag.mouseWheel(false);
        this.unregister()
        this.closeAll(GM.UI_LEFT);
        Ui.setMode(GM.UI_MODE_NORMAL);
        // UiCover.close();
        // UiCursor.set();
        Ui.off(UI.TAG.COVER);
        Ui.get(UI.TAG.CURSOR).set();
        this.clrCamera(GM.CAM_LEFT);
    }

    show(owner,conds=[])
    {
        if(this.isOpen) {return;}
        super.show();
        this.owner=owner;
        this.init(owner);
        this._bag.mouseWheel(true);
        this.filter(conds); //呼叫 filter() 之前，至少要先執行過一次 refresh()
        this.closeAll(GM.UI_RIGHT);
        this.register(GM.UI_RIGHT);
        this.setCamera(GM.CAM_LEFT);
    }

    static show(owner,cat) {this.instance?.show(owner,cat);}
    static toggle(owner) {this.instance?.toggle(owner);}
    static checkEquipSlots(cat, dat) {this.instance?.checkEquipSlots(cat, dat);}
    static filter(conds) {this.instance?.filter(conds);}
}

