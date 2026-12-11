import UiFrame from "./uiframe"
import {UI} from '../core/setting.js'

// 版面在 ui.json 的 panels.time
export default class UiTime extends UiFrame
{
    static instance=null;
    static need = ['time'];

    constructor(scene)
    {
        super(scene, {ui:'time'}, UI.TAG.TIME)
        UiTime.instance=this;
        this._time = this.$('time');
        this._time.setText('D1 00:00');     // 底框照這個寬度量（updateTime 不重排）
        this.layout();
    }

    static updateTime(dt,time)
    {
        let h = String(time.h).padStart(2, '0');
        let m = String(time.m).padStart(2, '0');
        this.instance._time.setText(`D${time.d} ${h}:${m}`);
    }
}
