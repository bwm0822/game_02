import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import {PQuest} from './pquest.js'
import {PMap} from './pmap.js'
import {PTitle} from './ptitle.js'

// 版面在 ui.json 的 panels.misc：tabs 的三頁 quest／map／title（切分頁 tabs 自己換顯示，再呼叫 onTab(btn)），內容由 PQuest／PMap／PTitle 填
export default class UiMisc extends UiFrame
{
    static instance = null;
    static need = ['tabs', 'quest', 'questList', 'questTitle', 'questBody', 'mapBtn', 'map', 'mapList', 'mapView', 'title', 'titleList'];

    constructor(scene)
    {
        super(scene, {ui:'misc'}, UI.TAG.MISC);
        UiMisc.instance = this;

        this._tabs = this.$('tabs');
        this._quest = new PQuest(this);
        this._map = new PMap(this);
        this._title = new PTitle(this);
        this.layout().hide();
    }

    onTab(btn)
    {
        this._pageName = btn.name;
        this.updatePage();
    }

    // 任務頁的 🗺️：切到地圖頁並對準選中任務的地點
    toMap()
    {
        const {pos, qid} = this._quest.target;
        this._tabs.pickPage('map');
        this._page.focusOn(pos, qid);
    }

    updatePage()
    {
        this._page?.mouseWheel(false);

        switch(this._pageName)
        {
            case 'quest': this._page=this._quest; break;
            case 'map': this._page=this._map; break;
            case 'title': this._page=this._title; break;
        }

        // 先 layout 撐開到正確大小，update() 內（例如 PMap 一進來對玩家 focus）
        // 才不會拿到撐開前的舊尺寸算錯位置
        this.layout();

        this._page.update();
        this._page.mouseWheel(true);
    }

    refresh()
    {
       this.updatePage();
    }

    show(owner)
    {
        super.show();
        this._owner=owner;
        this._tabs.init();
        //
        this.closeAll(GM.UI_CENTER);
        this.register(GM.UI_CENTER);
    }

    close()
    {
        super.close();
        this.unregister();
    }

    toggle(owner)
    {
        if(this.visible){this.close();}
        else{this.show(owner)}
    }

    static show(owner,cat) {this.instance?.show(owner,cat);}
    static toggle(owner) {this.instance?.toggle(owner);}
}

