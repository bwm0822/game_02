import UiFrame from "./uiframe.js"
import {UI} from '../core/setting.js'
import Utility from '../core/utility.js';

// 版面在 ui.json 的 panels.buttons；選項照樣板 optBtn 填進 opts（click 呼叫 onOpt(btn)）
export default class UiButtons extends UiFrame
{
    static instance = null;
    static need = ['opts'];

    constructor(scene)
    {
        super(scene, {ui:'buttons'}, UI.TAG.BUTTONS);
        UiButtons.instance = this;
        this.layout().hide();
    }

    onOpt(btn)
    {
        btn._opt.onclick();
        this.close();
    }

    // options＝[{text, onclick}]，跳在 elm 上方
    show(elm,options)
    {
        super.show();
        const b=Utility.getBound(elm);

        this.fill('opts', options, (btn, opt) => {
            btn._opt = opt;
            btn.setText(opt.text);
        });

        this.setOrigin(0.5,1)
        this.setPosition(b.x,b.t).rePos();
    }
}
