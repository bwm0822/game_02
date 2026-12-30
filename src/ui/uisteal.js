import UiFrame from "./uiframe.js"
import {GM, UI} from '../core/setting.js'
import {Slot} from './uiclass.js'

// 版面在 ui.json 的 panels.steal
export default class UiSteal extends UiFrame
{
    static instance = null;
    static need = ['pic', 'des', 'bag'];

    constructor(scene)
    {
        super(scene, {ui:'steal'}, UI.TAG.STEAL);
        UiSteal.instance = this;
        this._bag = this.$('bag');
        this.layout().hide();
    }

    updateInfo()
    {
        const owner = this.owner;
        this.$('pic').setIcon(owner.icon);
        this.$('des').setText(`${owner.label}\n${owner.job?.lab()}`);
    }

    refresh()
    {
        this._bag.loop((elm) => elm?.update(this.owner));
    }

    init(owner)
    {
        const addItem = (i) => new Slot(this.scene, GM.SLOT_SIZE, GM.SLOT_SIZE, i);
        this._bag.init(addItem, owner.storage);
        this.refresh();
        this.layout();
    }

    close()
    {
        this.owner.stopSteal();
        this.unregister();
        super.close();
        this._bag.mouseWheel(false);
        this.clrCamera(GM.CAM_TOP);
    }

    show(owner)
    {
        super.show();
        this.owner = owner;
        this.updateInfo();
        this.init(owner);
        this._bag.mouseWheel(true);
        this.closeAll();
        this.register(GM.UI_CENTER);
        this.setCamera(GM.CAM_TOP);
    }

    static show(owner) {this.instance?.show(owner);}
}
