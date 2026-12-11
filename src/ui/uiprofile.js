import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {GM, UI} from '../core/setting.js'

// 版面在 ui.json 的 panels.profile；分頁按鈕的 click 呼叫 onTab(btn)，btn.name＝stats／states
export default class UiProfile extends UiFrame
{
    static instance = null;
    static need = ['pic', 'des', 'stats', 'tabs'];

    constructor(scene)
    {
        super(scene, {ui:'profile'}, UI.TAG.PROFILE);
        UiProfile.instance=this;

        this._tabs = this.$('tabs');
        this._page = this._tabs.getElement('panel');
        this.layout().hide();
    }

    onTab(btn)
    {
        this._tab = btn.name;
        this.updatePage();
    }

    updateInfo()
    {
        const owner = this.owner, stats = this.$('stats');
        this.$('pic').setIcon(owner.icon);
        this.$('des').setText(`${owner.label}\n${owner.job?.lab()}`);

        stats.removeAll(true);
        for(const key of GM.BASE)
        {
            ui.uStat.call(stats, this.scene, key.lab(), this.total[key]);
        }

        return this;
    }

    updatePage()
    {
        const scene = this.scene;
        const addItem = (key,val)=>{this._page.addItem(ui.uStat(scene,key.lab(),val,true))}
        const addSeg = (seg)=>{this._page.addItem( ui.uBbc(scene,{text:`[color=yellow]${seg.lab()}[/color]`}), {} );}

        this._page.clearAll();

        switch(this._tab)
        {
            case 'states': 
                const survival=this.owner.bb.meta.survival;
                const keys = survival?[GM.HP,...GM.SURVIVAL]:[GM.HP]
                for(const key of keys)
                {
                    const max = this.total[key+'Max'];
                    const val= this.total.states[key];
                    const value = max ? `${val}/${max}` : `${Math.floor(val)}%`;
                    addItem(key,value)
                }
                break;

            case 'stats':
            {
                addSeg('combat');
                const pctKeys = [GM.ACC, GM.EVA, GM.CRI];
                const intKeys = [GM.ATK, GM.DEF, GM.RANGE];
                for(const key of GM.COMBAT)
                {
                    const raw = this.total[key];
                    const value = pctKeys.includes(key) ? `${Math.round(raw*100)}%`
                        : intKeys.includes(key) ? Math.round(raw)
                        : raw;
                    addItem(key,value)
                }
                addSeg('resist');
                for(const key of GM.RESIST)
                {
                    const value = `${Math.round((this.total.resists[key]??0)*100)}%`;
                    addItem(key,value)
                }
                break;
            }
        }

        this.layout();

        return this;
    }

    refresh() // call by Ui.refreshAll()
    {
        if(this.visible)
        {
            this.total = this.owner.total;
            this.updateInfo()
                .updatePage()
                .layout();
        }
    }  

    show(owner)
    {
        super.show();
        this.owner = owner;
        this.total = this.owner.total;
        this.updateInfo()
        this._tabs.init();
        this._page.mouseWheel(true);
        this._page.setT(0);
        //
        this.closeAll(GM.UI_LEFT_P);
        this.register(GM.UI_LEFT_P);
        this.setCamera(GM.CAM_RIGHT);
    }


    close()
    {
        if(!this.visible) {return;}

        super.close();
        this._page.mouseWheel(false);

        this.unregister();
        this.clrCamera(GM.CAM_RIGHT);
    }
    
    toggle(owner)
    {
        if(this.visible){this.close();}
        else{this.show(owner)}
    }

    static show(owner) {this.instance?.show(owner);}
    static close() {this.instance?.close();}
    // static refresh() {UiProfile.instance?.update();}
    static toggle(owner) {this.instance?.toggle(owner);}
    static get shown() {this.instance?.visible;}
    

}



