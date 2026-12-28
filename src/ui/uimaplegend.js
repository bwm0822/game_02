import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import {inlineIcon} from './uicomponents.js'

// 版面在 ui.json 的 panels.maplegend；shift 鈕把 menu 收到畫面外／拉回來
export default class UiMapLegend extends UiFrame
{
    static instance=null;
    static need = ['shift', 'menu', 'names', 'quests'];

    constructor(scene)
    {
        super(scene, {ui:'maplegend'}, UI.TAG.MAPLEGEND);
        UiMapLegend.instance = this;
        this._btn = this.$('shift');
        this._p = this.$('menu');
        this._ndName = this.$('names');
        this._ndTag = this.$('quests');
        this._ndName.setText(`${inlineIcon(this._ndName._text, 'ui-tag', '🏷️')}${this._ndName._text.text}`);
        this._ndTag.setText(`${inlineIcon(this._ndTag._text, 'ui-scroll', '📜')}${this._ndTag._text.text}`);
        this.layout().hide();
    }

    shift()
    {
        this.x+=this.x>GM.w?-this._p.width:this._p.width;
        this._btn.setTcon(this.x>GM.w?'◀':'▶')
    }

    focusPlayer() {this.send('focusOnPlayer');}
    onNames(btn) {this.send('showNodeName',btn.value);}
    onQuests(btn) {this.send('showNodeTag',btn.value);}

    close()
    {
        super.close();
        this.unregister();
    }

    reset()
    {
        if(this.x>GM.w)
        {
            this.x+=-this._p.width;
            this._btn.setTcon('▶');
        }
        this._ndName.setValue(true);
        this._ndTag.setValue(true);
    }

    show()
    {
        super.show();
        this.reset();
        this.register(GM.UI_RIGHT);
    }
}
