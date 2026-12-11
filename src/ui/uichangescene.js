import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import {T,dlog} from '../core/debug.js'

// 版面在 ui.json 的 panels.changescene（換場景時淡入的全黑底）
export default class UiChangeScene extends UiFrame
{
    static instance = null;

    constructor(scene)
    {
        super(scene, {ui:'changescene'}, UI.TAG.CHANGESCENE)
        UiChangeScene.instance=this;
        this.layout().hide();
    }

    start(gotoScene, duration=GM.T_CHANGE_SCENE)
    {
        super.show();
        this.scene.tweens.add({
            targets: this,
            alpha: {from:0,to:1},
            duration: duration,
            onComplete: ()=>{gotoScene();this._t = this.scene.time.now;}
        })
    }

    done()
    {
        this.close();
    }

    show()
    {
        super.show();
        dlog(T.UI)('----------------- show')
    }

    static done() {this.instance?.done();}
    static start(changeScene) {this.instance?.start(changeScene);}
    static show() {this.instance?.show();}
}
