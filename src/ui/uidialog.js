import UiFrame from "./uiframe"
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'

// 版面在 ui.json 的 panels.dialog：spkA＝對方（頭像 picA、name、text 分頁顯示），spkB＝玩家（頭像 picB、選項捲動框 opts）
export default class UiDialog extends UiFrame
{
    static instance = null;
    static need = ['spkA', 'picA', 'name', 'text', 'spkB', 'picB', 'opts'];

    constructor(scene)
    {
        super(scene, {ui:'dialog'}, UI.TAG.DIALOG)
        UiDialog.instance = this;

        this.addSpeakerA(scene)
            .addSpeakerB(scene)
            .layout()
            .hide()
    }

    addSpeakerA(scene)
    {
        const p = this.$('spkA');
        const uIcon = this.$('picA');
        const uName = this.$('name');
        const uText = this.$('text');

        // page
        const lineCnt=3;
        const uPage = scene.plugins.get('rexTextPage').add(uText,{maxLines:lineCnt});

        // 操作介面
        p.setIcon = (icon)=>{uIcon.setIcon(icon); return p;}
        p.setName = (name)=>{uName.setText(`[color=yellow]${name}[/color]`); return p;}
        p.setDialog = (dialog)=>{uPage.setText(dialog); return p;}
        p.updatePage = ()=>{
            const np = uPage.getNextPage();
            uText.setText(np);
            return uPage.isLastPage;
        }

        this._spkA = p;
        return this;
    }

    addSpeakerB(scene)
    {
        const p = this.$('spkB');
        const pic = this.$('picB');
        const scroll = this.$('opts');

        p.setIcon = (icon)=>{pic.setIcon(icon); return p;}
        p.setDialog = (options)=>{
            scroll.clearAll();
            options.forEach(option=>{
                // tease 中的對話卡：灰色、不能點，附上 hint
                if(option.enabled === false)
                {
                    const hint = option.hint ? '_dlg_hint'.lab({hint:option.hint}) : '';
                    scroll.addItem(ui.uBbc(scene,{text:`[color=gray]${option.text}${hint}[/color]`}));
                    return;
                }
                scroll.addItem(ui.uButton(scene,{
                    text:option.text,
                    ondown:()=>{this.owner.select(option, this.cb.bind(this))},
                    cDEF:GM.COLOR.WHITE,
                    space:0,
                    style:UI.BTN.ITEM}));
            })

            return p;
        }

        this._spkB=p;
        this._scroll=scroll;
        return this;

    }

    cb(cmd)
    {
        switch(cmd)
        {
            case 'close':
            case 'exit': this.close(); return;
            case 'goto': this.updateDialog(); return;
            case 'next': this.updatePage(); return;
        }
    }

    updateDialog()
    {
        this.dialog = this.owner.getDialog(); 
        this._spkA.setDialog(this.dialog.A);
        this.updatePage();
    }

    updatePage()
    {
        const nxtp = [{text:'_dlg_listen'.lab(),actions:['next']}];
        const lastPage = this._spkA.updatePage();
        this._spkB.setDialog(lastPage ? this.dialog.B : nxtp);
        this.layout();
        return this;
    }

    close()
    {
        this._scroll.mouseWheel(false);
        super.close();
        this.on(UI.TAG.MAIN);
    }

    show(owner)
    {
        this.owner = owner;
        // this.dialog = owner.getDialog();
        super.show();
        this._spkA.setIcon(owner.icon).setName(owner.label)
        this._spkB.setIcon(this.player.icon)
        this._scroll.mouseWheel(true);
        this._scroll.setT(0);
        this.updateDialog();
        this.closeAll(~GM.UI_MSG);
    }

    static show(owner) {if(this.instance) {this.instance.show(owner);}}
}