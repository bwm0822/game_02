import UiFrame from './uiframe.js'
import {UI} from '../core/setting.js'

// 版面在 ui.json 的 panels.cover；show／close 計次，最後一個 close 才藏
export default class UiCover extends UiFrame
{
    constructor(scene)
    {
        super(scene, {ui:'cover'}, UI.TAG.COVER);
        UiCover.instance = this;
        this.layout().hide();
        this.setInteractive();
        this._cnt=0;
    }

    show()
    {
        super.show();
        this._cnt++;
    }

    close()
    {
        if(--this._cnt<=0)
        {
            this.hide();
            this._cnt=0;
        }
    }

    static show() {this.instance?.show();}
    static close() {this.instance?.close();}
}