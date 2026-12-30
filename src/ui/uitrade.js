import UiFrame from "./uiframe"
import {GM,UI} from '../core/setting.js'
import {Slot} from './uiclass.js'
import {goldText} from './uicomponents.js'

// 版面在 ui.json 的 panels.trade
export default class UiTrade extends UiFrame
{
    static instance = null;
    static need = ['pic', 'des', 'gold', 'bag'];

    constructor(scene)
    {
        super(scene, {ui:'trade'}, UI.TAG.TRADE);
        UiTrade.instance = this;
        this._gold = this.$('gold');
        this._bag = this.$('bag');
        this.layout().hide();
    }

    updateInfo()
    {
        const owner=this.owner;
        this.$('pic').setIcon(owner.icon);
        this.$('des').setText(`${owner.label}\n${owner.job?.lab()}`);
    }

    init(owner)
    {
        const addItem = (i) => new Slot(this.scene, GM.SLOT_SIZE, GM.SLOT_SIZE, i);
        this._bag.init(addItem, owner.storage);
        this.refresh();
        this.layout();
    }

    refresh()
    {
        const owner=this.owner;
        this._bag.loop((elm)=>elm?.update(owner));
        this._gold.setText(`${goldText('[img=gold]')} ${owner.gold}`)
    }

    close()
    {
        this.owner.stopTrade();
        super.close();
        this._bag.mouseWheel(false);
        this.unregister();
        this.clrCamera(GM.CAM_RIGHT);
    }

    show(owner)
    {
        super.show();
        this.owner=owner;
        this.updateInfo();
        this.init(owner);
        this._bag.mouseWheel(true);
        //
        this.closeAll(GM.UI_LEFT);
        this.register(GM.UI_LEFT);
        this.setCamera(GM.CAM_RIGHT);
        this.on(UI.TAG.INV, this.player);
    }

    static show(owner) {this.instance?.show(owner);}
}
