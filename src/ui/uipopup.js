import UiFrame from './uiframe.js'
import {UI} from '../core/setting.js'

// 版面在 ui.json 的 panels.popup（換行寬度寫在 msg 的 wrapWidth）
export default class UiPopup extends UiFrame
{
    static instance = null;
    static need = ['msg'];

    constructor(scene)
    {
        super(scene, {ui:'popup'}, UI.TAG.POPUP);

        UiPopup.instance = this;
        this._queue = [];
        this._busy = false;
        this._msg = this.$('msg');
        this.layout().hide();
    }

    // 排隊輪流顯示；跟隊伍最後一則相同的訊息不重複排
    push(msg, options)
    {
        if(this._queue.at(-1)?.msg !== msg) {this._queue.push({msg, options});}
        if(!this._busy) {this._next();}
        return this;
    }

    _next()
    {
        const item = this._queue.shift();
        this._busy = !!item;
        if(item) {this._show(item.msg, item.options);}
        else {this.hide();}
    }

    _show(msg, {duration=3000, animDuration=300}={})
    {
        this._msg.setText(msg);

        // 在 rexUI 裡，被 hide() 的元件會被標記為 hidden，
        // layout() 計算尺寸和位置時會跳過 hidden 的元件（不佔空間）。
        // 所以順序會影響結果：
        this.show().layout();   // 先 show()，再layout()，才會正確

        this.scene.time.delayedCall(0, () => {
            const startY = -this.height;
            const endY = 10;

            this.y = startY;

            this.scene.tweens.add({
                targets: this,
                y: endY,
                duration: animDuration,
                ease: 'Quad.easeOut',
                onComplete: () => {
                    this.scene.tweens.add({
                        targets: this,
                        y: startY,
                        duration: animDuration,
                        delay: duration,
                        ease: 'Quad.easeIn',
                        onComplete: () => this._next(),
                    });
                }
            });
        });
    }

    static push(msg, options)
    {
        return this.instance?.push(msg, options);
    }
}
