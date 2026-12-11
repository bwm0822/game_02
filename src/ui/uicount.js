import UiFrame from './uiframe.js'
import {UI} from '../core/setting.js'

// 版面在 ui.json 的 panels.count；按鈕的 click 呼叫 cancel()／confirm()
export default class UiCount extends UiFrame
{
    static instance = null;
    static need = ['slider'];

    constructor(scene)
    {
        super(scene, {ui:'count'}, UI.TAG.COUNT);
        UiCount.instance = this;
        this._slider = this.$('slider');
        this.layout().hide();
    }

    cancel()
    {
        this._resolve(0);
        this.close();
    }

    confirm()
    {
        this._resolve(this._slider.value);
        this.close();
    }

    show(min,max)
    {
        super.show();
        this._slider.setRange(min,max);
        return new Promise((resolve) => {
            this._resolve = resolve;
        });
    }

    static getCount(min,max) {return this.instance.show(min,max);}
}
