import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import Ui from './uicommon.js'

const RAISE_MS = 5000;  // 新訊息浮在面板上面多久

// 版面在 ui.json 的 panels.message；每一行照樣板 msgLine 接在 lines 後面
// 平常排在所有面板底下，有新訊息整塊浮到面板上面，最後一則過 RAISE_MS 沉回去
export default class UiMessage extends UiFrame
{
    static instance = null;
    static need = ['lines'];

    constructor(scene)
    {
        super(scene, {ui:'message'}, UI.TAG.MESSAGE)
        UiMessage.instance=this;

        this.queue = [];
        this._lines = this.$('lines');
        this.layout().hide();
        this._sink();
    }

    _raise()
    {
        const option = Ui.get(UI.TAG.OPTION)?.layer;     // 右鍵選單以下都蓋過，確認框、黑幕還是在上面
        if(option) {this.scene.children.moveAbove(this.layer, option);}
        this._timer?.remove();
        this._timer = this.scene.time.delayedCall(RAISE_MS, ()=>this._sink());
    }

    _sink()
    {
        this._timer?.remove();
        this._timer = null;
        this.scene.children.sendToBack(this.layer);
    }

    get rows() {return this._lines.getElement('items');}

    process(next=false,{msgCnt=5,delay=500}={})
    {
        if (next) {this.queue.shift();}
        else if(this.queue.length>1){return;}   // 忙碌中
        if (this.queue.length===0) {return;}    // queue 為空

        if(this.rows.length === msgCnt)   // 超過msg上限，移除第一個msg
        {
            const old = this.rows[0];
            old.tween?.stop();
            this._lines.remove(old,true);
            this.layout();
        }

        this.addMsg(this.queue.at(0));

        setTimeout(()=>{if(this.scene) {this.process(true);}}, delay);     // 打輸重新讀檔時面板已經銷毀
    }

    addMsg(msg, {duration=2000}={})
    {
        const row = this.addRow('lines');
        if(!row) {return this;}
        row.setText(msg);
        this.layout();
        this._raise();
        row.tween=this.scene.tweens.addCounter({
            duration: duration,
            onComplete: () => {row.setColor(GM.COLOR.SUB)}
        })

        return this;
    }

    push(msg)
    {
        if(!this.visible) {this.show();}
        this.queue.push(msg);
        this.process();
        return this;
    }

    clean()
    {
        this.queue = [];
        // 強制關閉 tween，以避免移除物件後，還繼續執行 tween 而導致錯誤
        this.rows.forEach((row)=>{row.tween?.stop()})
        this._lines.removeAll(true);
        this.layout();
        this._sink();
        this.close();   // 沒有訊息就不留黑底
    }

    close()
    {
        super.close();
        this.unregister();
    }

    show()
    {
        super.show();
        this.register(GM.UI_MSG);
    }

    static clean() {this.instance?.clean();}
    static push(msg) {return this.instance?.push(msg);}
}
