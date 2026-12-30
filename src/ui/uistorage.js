import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import {Slot} from './uiclass.js'

// 版面在 ui.json 的 panels.storage
export default class UiStorage extends UiFrame
{
    static instance = null;
    static need = ['bag'];

    constructor(scene)
    {
        super(scene, {ui:'storage'}, UI.TAG.STORAGE);
        UiStorage.instance = this;
        this._storage = this.$('bag');
        this.layout().hide();
    }

    refresh()
    {
        this._storage.loop((elm)=>{elm?.update(this.owner);});
    }

    close()
    {
        if(!this.visible) {return;}
        super.close();
        this._storage.mouseWheel(false);
        this.unregister();
        this.clrCamera(GM.CAM_RIGHT);
        this.owner.close?.();
    }

    init(owner)
    {
        const addItem = (i) => new Slot(this.scene, GM.SLOT_SIZE, GM.SLOT_SIZE, i);
        this._storage.init(addItem, owner.storage);
        this.refresh();
        this.layout();
    }

    show(owner)
    {
        if(this.visible) {return;}
        super.show();
        this.owner=owner;
        this.init(owner);
        this._storage.mouseWheel(true);
        //
        this.closeAll(GM.UI_LEFT_P);
        this.register(GM.UI_LEFT);
        this.setCamera(GM.CAM_RIGHT);
        this.on(UI.TAG.INV, this.player);
    }

    static show(owner,cat) {this.instance?.show(owner,cat);}
}
