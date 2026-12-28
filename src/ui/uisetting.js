import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {UI} from '../core/setting.js'
import Record from '../infra/record.js'

const item_width=350;

// 版面在 ui.json 的 panels.setting；分頁按鈕的 click 呼叫 onTab(btn)，btn.name＝main／other
export default class UiSetting extends UiFrame
{
    static instance = null;
    static need = ['tabs'];

    constructor(scene)
    {
        super(scene, {ui:'setting'}, UI.TAG.SETTING)
        UiSetting.instance=this;
        this._tabs = this.$('tabs');
        this._page = this._tabs.getElement('panel');
        this.layout().hide();
    }

    onTab(btn)
    {
        this._tab = btn.name;
        this.updatePage();
    }

    updatePage()
    {
        if(this._tab==='main') {this.page_Main();}
        else if(this._tab==='other') {this.page_Other();}
        this.layout();
    }

    page_Main()
    {
        const options = [{text:'中文',value:'zh-TW'},
                        {text:'ENGLISH',value:'en'},]
        if(import.meta.env.DEV) {options.push({text:'【偽翻譯】',value:'qps'});}
        const icons = ['ui-mute','ui-volume-low','ui-volume-mid','ui-volume-high'];
        this._page.clearAll();

        this._page.add(this.dropdown('ui-language',Record.setting,'lang',options,(v)=>this._setLang(v)),{align:'left'})
        this._page.add(this.slider(icons,Record.setting,'sfxVolume'),{align:'left'})
        this._page.add(this.slider('ui-music',Record.setting,'bgmVolume'),{align:'left'})
        // this._page.add(this.slider('🎵',Record.data,'bgmVolume'))
        // this._page.add(this.slider('🎵',Record.data,'bgmVolume'))
        this.layout();
    }

    page_Other()
    {
        this._page.clearAll();
        this._page.add(this.check('mouse_edge_move'.lab(),Record.setting,'mouseEdgeMove'),{align:'left'})
        this._page.add(this.check('pointer_lock'.lab(),Record.setting,'pointerLock'),{align:'left'})

        this.layout();

    }

    dropdown(name, obj, key, options, onchange)
    {
        return ui.uDropdown(this.scene,{
                        title:name,
                        width:item_width,
                        options:options,
                        onchange:onchange ?? ((v)=>{obj[key]=v;this.layout();})
                    })
                    .setValue(obj[key]);
    }

    // 顯示文字在載入時就換成目前語言（DB.load、UI 建構），所以換語言直接重新載入頁面；
    // dropdown 建立時也會用目前的值呼叫一次 onchange，值沒變就不動
    _setLang(v)
    {
        if(v === Record.setting.lang) {return;}
        Record.setting.lang = v;
        Record.saveSetting();
        window.location.reload();
    }

    check(name, obj, key)
    {
        return ui.uButton(this.scene, {
                        text:name, 
                        style:UI.BTN.CHECK,
                        onclick:(btn)=>{obj[key]=btn.value;}
                    })
                    .setValue(obj[key]);
    }

    slider(name, obj, key, {style=UI.SLIDER.VR,dp=1}={})
    {
        return ui.uSlider(this.scene,{
                    style:style,
                    icon:name,
                    width:item_width,
                    dp:dp,
                    onchange:(v)=>{obj[key]=v;}
                })
                .setRange(0,1,obj[key])
    }

    close()
    {
        super.close();
        Record.saveSetting();
    }

    show()
    {
        super.show();
        !this._tab&&this._tabs.init();
    }

    static show() {this.instance?.show();}
}
