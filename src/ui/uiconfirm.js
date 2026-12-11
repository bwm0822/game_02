import UiFrame from './uiframe.js'
import {UI} from '../core/setting.js'
import Ui from './uicommon.js'

// 版面在 ui.json 的 panels.confirm；按鈕的 click 呼叫 cancel()／confirm()
export default class UiConfirm extends UiFrame
{
    static instance = null;
    static need = ['msg'];

    constructor(scene)
    {
        super(scene, {ui:'confirm'}, UI.TAG.CONFIRM);
        UiConfirm.instance = this;
        this._msg = this.$('msg');
        this.layout().hide();
    }

    cancel() {this.close();}

    confirm()
    {
        this._answer(true);
        this.close();
    }

    // 點遮罩等任何關法都要回答，不然 await 的人會卡住
    close()
    {
        this._answer(false);
        return super.close();
    }

    _answer(v)
    {
        const r = this._resolve;
        this._resolve = null;
        r?.(v);
    }

    show(msg)
    {
        Ui.off(UI.TAG.INFO);
        super.show();
        this._msg.setText(msg);
        this.layout();
        return new Promise((resolve) => {
            this._resolve = resolve;
        });
    }

    static msg(msg) {return this.instance?.show(msg);}
}
