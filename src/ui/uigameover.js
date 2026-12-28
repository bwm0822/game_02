import UiFrame from './uiframe.js'
import {UI} from '../core/setting.js'

// 版面在 ui.json 的 panels.gameover；點底＝讀取上次存檔
export default class UiGameOver extends UiFrame
{
    static instance = null;

    constructor(scene)
    {
        super(scene, {ui:'gameover'}, UI.TAG.GAMEOVER)
        UiGameOver.instance=this;
        this.getElement('bg').on('pointerdown', () => this.ondown());
        this.layout().hide();
    }

    ondown() { this.close().send('restart'); }

    show()
    {
        super.show();
        this.scene.tweens.add({
            targets: this,
            alpha: {from:0, to:1},
            duration: 1000,
        })
    }

    static show() {this.instance?.show();}
}