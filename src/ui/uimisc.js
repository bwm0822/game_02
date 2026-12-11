import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import {PQuest} from './pquest.js'
import {PMap} from './pmap.js'

// 版面在 ui.json 的 panels.misc；分頁 click 呼叫 onTab(btn)，頁面（page:"sizer"）裡放任務／地圖兩頁
export default class UiMisc extends UiFrame
{
    static instance = null;
    static need = ['tabs'];

    constructor(scene)
    {
        super(scene, {ui:'misc'}, UI.TAG.MISC);
        UiMisc.instance = this;

        this._tabs = this.$('tabs');
        this._quest = new PQuest(scene, this.toMap.bind(this));
        this._map = new PMap(scene);
        this._tabs.getElement('panel')
            .add(this._quest,{expand:true,proportion:1})
            .add(this._map,{expand:true,proportion:1});
        this.layout().hide();
    }

    onTab(btn)
    {
        this._pageName = btn.name;
        this.updatePage();
    }

    toMap(pos, questId)
    {
        this._tabs.emitButtonClick('top', 1);
        this._page.focusOn(pos, questId);
    }

    updatePage()
    {
        this._page?.hide();
        this._page?.mouseWheel(false);

        switch(this._pageName)
        {
            case 'quest': this._page=this._quest; break;
            case 'map': this._page=this._map; break;
        }

        // 先 show + layout 撐開到正確大小，update() 內（例如 PMap 一進來對玩家 focus）
        // 才不會拿到撐開前的舊尺寸算錯位置
        this._page.show();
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

