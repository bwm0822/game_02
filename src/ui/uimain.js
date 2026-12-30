import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {GM,UI,GS} from '../core/setting.js'
import UiInv from '../ui/uiinv.js'
import UiProfile from '../ui/uiprofile.js'
import UiAbility from '../ui/uiability.js'
import UiDebuger from '../ui/uidebuger.js'
import UiMisc from '../ui/uimisc.js'
import UiCraft from '../ui/uicraft.js'
import UiConfirm from '../ui/uiconfirm.js'
import Ui from './uicommon.js'

// 版面在 ui.json 的 panels.main；按鈕的 click 呼叫下面的 _xxx()，技能格是 abslot
export default class UiMain extends UiFrame
{
    static instance = null;
    static need = ['hp', 'time'];

    constructor(scene)
    {
        super(scene, {ui:'main'}, UI.TAG.MAIN);
        UiMain.instance = this;

        this._hp = this.$('hp');
        // 三區各有自己的底，根節點沒有底：底要擋住點擊，才不會點穿到地圖
        this.$type('panel').map(p=>p.getElement('bg')).filter(Boolean)
            .forEach(bg=>bg.setInteractive().on('pointerover', ()=>this.send('clearpath')));
        this._enCtrl = ui.uBg.call(this, scene, {alpha:0});     // 蓋在最上面的透明底，_enable(false) 時擋住點擊
        this.layout().hide();
    }

    resetAbility() {this.$type('abslot').forEach(slot => slot.reset());}
    updateAbility() {this.$type('abslot').forEach(slot => slot.update());}

    // 取消選取中的技能(Esc、右鍵、選單點了別的動作)；沒在選技能回傳 false
    cancelAbility()
    {
        if(this.player?.sta!==GM.ST.ABILITY) {return false;}
        this.player.unselectAbility();
        this.resetAbility();
        return true;
    }

    _enable(en)
    {
        if(en){this._enCtrl.disableInteractive();}
        else{this._enCtrl.setInteractive();}
    }

    // 功能鍵
    // function內沒有用到 this 參數，就不需要 bind(this)
    _debug() {UiDebuger.show();}
    // function有用到 this 參數，需要 bind(this)
    _inv() {UiInv.toggle(this.player);}     
    _profile() {UiProfile.toggle(this.player);}
    _misc() {UiMisc.toggle(this.player);}
    _ability() {UiAbility.toggle();}
    _craft() {UiCraft.toggle(null);}
    _next() {this.player.next();}
    _step() {this.player.dbgStep();}
    async _menu()
    {
        if(GS.mode===GM.MODE.COMBAT && !await UiConfirm.msg('_leave_combat'.lab())) {return;}
        this.close();
        this.send('menu');
    }
    _mode() {GS.mode = GS.mode===GM.MODE.NORMAL? GM.MODE.COMBAT : GM.MODE.NORMAL;}
    _option(btn) 
    {
        const options = [
            {text:'mode_toggle'.lab({v:GS.mode}),onclick:()=>this._mode()},
            {text:'save'.lab(),onclick:()=>this.send('save')},
            {text:'leave'.lab(),onclick:()=>this._menu()},
        ]
        Ui.on(UI.TAG.BUTTONS,btn,options);
    }


    refresh()
    {
        let total = this.player.total;
        this._hp.setValue(total.states[GM.HP],total[GM.HPMAX]);
        this.resetAbility();
        this.updateAbility();
    }

    close()
    {
        super.close();
        this.unregister();
    }

    show()
    {
        super.show();
        this.register(GM.UI_BOTTOM);
    }

    // 右區的時間(D天 時:分)
    static updateTime(dt, time)
    {
        const pad = (v)=>String(v).padStart(2, '0');
        this.instance?.$('time').setText(`D${time.d} ${pad(time.h)}:${pad(time.m)}`);
    }

    static show() {this.instance?.show();}
    static enable(en) {this.instance?._enable(en);} 
}

