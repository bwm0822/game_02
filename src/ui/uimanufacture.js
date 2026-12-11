import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'
import DB from '../data/db.js';
import UiInv from './uiinv.js'
import UiInfo from './uiinfo.js'

// 版面在 ui.json 的 panels.manufacture：menu＝配方清單、mats＝材料格、output＝成品格（格子變了 change 呼叫 check）、make 鈕
export default class UiManufacture extends UiFrame
{
    static instance = null;
    static need = ['menu', 'mats', 'output', 'make'];

    constructor(scene)
    {
        super(scene, {ui:'manufacture'}, UI.TAG.MANUFACTURE);
        UiManufacture.instance = this;

        this._menu = this.$('menu');
        this._mats = this.$('mats');
        this._output = this.$('output');
        this._make = this.$('make').setEnable(false);
        this.layout().hide();
    }

    check()
    {
        let on = this.owner.check();
        this._output.update();
        this._make.setEnable(on);
    }

    make()
    {
        const owner = this.owner;
        owner.make();
        this._mats.loop((mat)=>{mat.update()});
        this._output.update();
        this.check();
    }

    update()
    {
        const owner=this.owner;
        const scene=this.scene;

        // 1. menu
        let itmSel = null;
        const onover = (itm)=>{UiInfo.show(GM.IF_SLOT, itm);}
        const onout = ()=>{UiInfo.close();}  
        const onclick=(itm)=>{
            if(itmSel) {itmSel.setValue(false);}
            itmSel=itm;
            itmSel.setValue(true);
            owner.sel=itm.content.id;
            this._output.update();
            this.check();
        }

        this._menu.clearAll();
        owner.menu.forEach((id)=>{
            const itm=ui.uButton(scene,{text:id, 
                                        style:UI.BTN.ITEM,
                                        onclick:onclick,
                                        onover:onover,
                                        onout:onout,
                                    });
            itm.content = {id:id,type:'make'};
            itm.dat = DB.item(id)??id;
            if(id===owner.sel) {itm.setValue(true);itmSel=itm;}
            this._menu.add(itm);
            
        })

        // 2. materials
        this._mats.loop((mat)=>{mat.update(owner,owner.cat)});

        // 3. output
        this._output.update(owner);

        // 4. check
        this.check();

        // 5. layout
        this.layout();
    }

    show(owner)
    {
        super.show();
        this.owner=owner;
        this.update(owner);
        //
        this.on(GM.INV, this.player)
    }

    static show(owner) {this.instance.show(owner);}


}