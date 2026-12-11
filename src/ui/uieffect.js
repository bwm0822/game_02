import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import {Effect} from './uiclass.js'

// 版面在 ui.json 的 panels.effect；main（fix）裡放玩家身上的效果圖示
export default class UiEffect extends UiFrame
{
    static instance = null;
    static need = ['main'];

    constructor(scene)
    {
        super(scene, {ui:'effect'}, UI.TAG.EFFECT);
        UiEffect.instance = this;
        this._main = this.$('main');
        this.layout().hide();
    }

    findEff(id)
    {
        return this._main.getElement('items').find(elm=>elm.dat.id===id);
    }
    
    addEff(effect)
    {
        const elm = new Effect(this.scene,50,50,effect);
        this._main.add(elm);
        return elm;
    }

    refresh()
    {
        this._main.removeAll(true);

        const actives = this.player?.actives;
        if(actives)
        {
            actives.forEach(eff=>{
                if(eff.icon)
                {
                    const found = this.findEff(eff.id);
                    if(!found) {this.addEff(eff);}
                    else {found.set(eff);}
                }
            })
        }

        this.layout();
    }

    show()
    {
        super.show();
        this.register(GM.UI_TOP);
        this.refresh()
    }

    static show() {this.instance?.show();}

    static close() {this.instance?.close(true);}
}