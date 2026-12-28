import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import Ui from './uicommon.js'
import UiConfirm from './uiconfirm.js'
import UiInfo from './uiinfo.js'
import {GM, UI} from '../core/setting.js'
import {RESPEC_COST} from '../core/level.js'

// 配點：五圍旁的 ＋ 先記在 _add，按 ✔️ 才真的分配(root.allotPts)、❌ 清掉，關面板也清掉
// 版面在 ui.json 的 panels.profile；分頁按鈕的 click 呼叫 onTab(btn)，btn.name＝stats／states
export default class UiProfile extends UiFrame
{
    static instance = null;
    static need = ['pic', 'des', 'expRow', 'exp', 'stats', 'tabs', 'growth', 'pts', 'ptCancel', 'ptOk', 'respec'];

    constructor(scene)
    {
        super(scene, {ui:'profile'}, UI.TAG.PROFILE);
        UiProfile.instance=this;

        this._tabs = this.$('tabs');
        this._page = this._tabs.getElement('panel');
        this._add = {};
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
        this.$('des').setText(`${owner.label}\n${'lv'.lab({n:owner.level ?? 1})}  ${owner.job?.lab() ?? ''}`);
        this._updateExp();

        const left = this._left;
        this._closeInfo();
        stats.removeAll(true);
        for(const key of GM.BASE)
        {
            const add = this._add[key] ?? 0;
            const row = this._stat(stats, key, add ? `[color=lime]${this.total[key] + add}[/color]` : this.total[key]);
            const plus = ui.uButton.call(row, this.scene, {text:'＋', space:0, onclick:()=>this.onPlus(key)});
            row.setChildVisible(plus, left > 0);    // 沒點數只是看不見，位置留著
        }
        this._updateGrowth(left);

        return this;
    }

    get _pending() {return GM.BASE.reduce((n, k)=>n + (this._add[k] ?? 0), 0);}

    get _left() {return (this.owner.freePts?.() ?? 0) - this._pending;}

    // 一列屬性，滑到顯示說明(local.json 的 des)
    _stat(parent, key, val)
    {
        const row = ui.uStat.call(parent, this.scene, key.lab(), val, {
            onover: ()=>{this._hover = true; Ui.delayCall(()=>UiInfo.show(UI.INFO.PROP, {p:key, row}));},
            onout: ()=>this._closeInfo(),
        });
        return row;
    }

    // 列重建時收不到 pointerout，重建前、關面板都要自己收
    _closeInfo()
    {
        if(!this._hover) {return;}
        this._hover = false;
        Ui.cancelDelayCall();
        UiInfo.close();
    }

    _vis(id, on) {const o = this.$(id); on ? o.show() : o.hide();}

    // 沒有下一級(滿級)＝滿條＋MAX
    _updateExp()
    {
        const next = this.owner.expNext?.();
        this._vis('expRow', next !== undefined);
        if(next === undefined) {return;}
        if(Number.isFinite(next)) {this.$('exp').setValue(this.owner.exp, next);}
        else {this.$('exp').setValue(1, 1, 'MAX');}
    }

    // 剩餘點數那一排：玩家一直顯示，重置跟 ❌ ✔️ 用同一個位置
    _updateGrowth(left)
    {
        const pending = this._pending > 0, used = this.owner.usedPts?.() > 0;
        this.$('pts').setText('free_pts'.lab({n:left}));
        this._vis('growth', !!this.owner.freePts);
        this._vis('ptCancel', pending);
        this._vis('ptOk', pending);
        this._vis('respec', used && !pending);
    }

    onPlus(key)
    {
        if(this._left <= 0) {return;}
        this._add[key] = (this._add[key] ?? 0) + 1;
        this.refresh();
    }

    onPtCancel() {this._add = {}; this.refresh();}

    onPtOk()
    {
        const add = this._add;
        this._add = {};
        this.owner.allotPts(add);
        this.refresh();
    }

    async onRespec()
    {
        const {owner} = this, n = owner.usedPts(), gold = n * RESPEC_COST;
        if(!await UiConfirm.msg('_respec_confirm'.lab({gold, n}))) {return;}
        if(!owner.respec()) {Ui.get(UI.TAG.POPUP)?.push('_not_enough_gold'.lab());}
        this.refresh();
    }

    updatePage()
    {
        const scene = this.scene;
        const addItem = (key,val)=>{this._page.addItem(this._stat(null,key,val))}
        const addSeg = (seg)=>{this._page.addItem( ui.uBbc(scene,{text:`[color=yellow]${seg.lab()}[/color]`}), {} );}

        this._closeInfo();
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
        this._add = {};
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
        this._closeInfo();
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



