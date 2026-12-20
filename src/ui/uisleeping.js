import UiFrame from './uiframe.js'
import {UI} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
import Sleep from '../systems/sleep.js'
import {hhmm} from './timetext.js'

// 睡著時蓋住畫面的黑底＋時鐘：版面在 ui.json 的 panels.sleeping；點一下＝提早醒
export default class UiSleeping extends UiFrame
{
    static instance = null;
    static need = ['time'];

    constructor(scene)
    {
        super(scene, {ui:'sleeping'}, UI.TAG.SLEEPING);
        UiSleeping.instance = this;
        this.layout().hide();
        this.getElement('bg').on('pointerdown', ()=>Sleep.stop());
    }

    _fade(to)
    {
        return new Promise(res=>this.scene.tweens.add({targets:this, alpha:to, duration:400, onComplete:res}));
    }

    start()
    {
        super.show();
        this.setAlpha(0);
        this.updateTime(TimeSystem.time);
        return this._fade(0.95);
    }

    async done()
    {
        await this._fade(0);
        this.close();
    }

    updateTime(time)
    {
        if(!this.isOpen) {return;}
        this.$('time').setText(`D${time.d} ${hhmm(time.h * 60 + time.m)}`);
        this.layout();
    }

    static updateTime(dt, time) {this.instance?.updateTime(time);}
}
