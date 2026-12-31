import UiFrame from "./uiframe"
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'
import Utility from '../core/utility.js';
import Story from '../systems/story.js'

const WIDTH=250;

// 外框在 ui.json 的 panels.info；內容照滑到的東西（道具／技能／效果／節點）由 update() 建
export default class UiInfo extends UiFrame
{
    static instance = null;

    constructor(scene)
    {
        super(scene, {ui:'info'}, UI.TAG.INFO);
        UiInfo.instance = this;
        this.layout().hide();
    }

    setW(wid)
    {
        this.setMinWidth(wid)
            .layout()
    }

    // 分隔線先欠著，等後面真的有內容才畫：相鄰兩段都要線也只有一條，最後面不會懸空
    div() {this._owe = true;}

    add(...args)
    {
        if(this._owe)
        {
            this._owe = false;
            ui.uDiv.call(this,this.scene);
        }
        return super.add(...args);
    }

    uStat(key, val)
    {
        ui.uStat.call(this,this.scene,key,val,{interactive:false})
    }

    addTitle(elm)
    {
        const scene = this.scene;
        ui.uBbc.call(this,scene,{text:elm.dat.lab, tone:'head'});
        return this;
    }

    addCat(elm)
    {
        if(elm.dat.cat)
        {
            const scene = this.scene;
            ui.uBbc.call(this,scene,{text:elm.dat.cat.lab(), tone:'sub'});
            if(elm.dat.sex) {ui.uBbc.call(this,scene,{text:`sex_${elm.dat.sex}`.lab(), tone:'sub'});}
            this.div();
        }
        return this;
    }

    addDes(elm, div=true)
    {
        if(elm)
        {
            const scene=this.scene;
            const des = elm.dat.des;
            if(des)
            {
                div && this.div();
                ui.uDes.call(this,scene,{
                        text:Utility.fmt_Des(des, elm),
                        tone:'sub'},300)
            }
        }
        return this;
    }

    addMeta(elm)
    {
        const {def,atk}=elm.dat;
        let val = def || atk;
        let key = def ? GM.DEF.lab() : GM.ATK.lab();
        if(val)
        {
            ui.uBbc.call(this,this.scene,{text:`${val} ${key}`})
            this.div();
        }
        return this;
    }

    addMods(elm)
    {
        const effs=elm.dat.effects;
        if(effs)
        {
            effs.forEach((eff)=>{
                if(!eff.stage)
                {
                    this.uStat(eff.key.lab(),Utility.fmt_Mod(eff));
                }
            })
        }

        return this;
    }

    addEffs(elm, div=true)
    {
        const effs=elm.dat.effects;
        if(effs)
        {
            let hasDiv=false;
            effs.forEach((eff)=>{
                if(!eff.stage) {return;}
                if(div&&!hasDiv) {this.div();hasDiv=true;}
                ui.uDes.call(this,this.scene,{
                            text:Utility.fmt_Eff(eff),
                            tone:'sub'},300);
            })
        }
        return this;
    }

    addActive(elm)
    {
        const layers = elm.layers;
        const text = layers.length===1 ? Utility.fmt_Active(layers[0])
                    : layers.map(eff=>'_active_remaining'.lab({eff:Utility.fmt_Active(eff), n:eff.remaining})).join('\n');
        ui.uDes.call(this,this.scene,{
                    text:text,
                    tone:'sub'})
        return this;
    }

    addStats(keys, elm)
    {
        for(let key of keys)
        {
            let value = elm.dat[key];
            if(value)
            {            
                this.uStat(key.lab(),Utility.fmt_Stat(key,value,elm));
            }
        }
        
        return this;
    }

    addGold(elm)
    {
        if(elm.dat.gold)
        {
            let images = {gold:{key:'buffs',frame:210,width:GM.FONT_SIZE,height:GM.FONT_SIZE,tintFill:true }};
            let text = `\n${ui.goldText('[img=gold]')} ${(elm.priceCount??elm.content.count??1)*elm.dat.gold}`
            ui.uBbc.call(this,this.scene,{text:text,images:images,ext:{align:'right'}});
        }

        return this;
    }

    addCd(ability, div=true)
    {
        const scene=this.scene;
        div && this.div();
        const p = ui.uPanel.call(this,scene,{ext:{expand:true}});
        ui.uBbc.call(p,scene,{text:ability.dat.mode.lab()});
        p.addSpace();
        if(ability.dat.cd)
        {
            const cd = ui.uBbc.call(p,scene);
            cd.setText(`${ui.inlineIcon(cd, 'ui-hourglass', '⌛')}${ability.dat.cd}`);
        }

        return this;
    }

    addReqClass(elm)
    {
        const req = elm.dat.reqClass;
        if(req)
        {
            const ok = GM.player.equippedWeaponSub().includes(req);
            const color = (text)=>ok ? text : `[color=red]${text}[/color]`;
            this.uStat(color('reqClass'.lab()), color(req.lab()));
        }
        return this;
    }

    // 只能在室外用的技能：現在在室內＝紅字
    addOutdoor(elm)
    {
        if(elm.dat.outdoor)
        {
            const text = '_outdoor_only'.lab();
            ui.uDes.call(this,this.scene,{text:GM.player.scene.map.indoor ? `[color=red]${text}[/color]` : text, tone:'sub'},300);
        }
        return this;
    }

    addHint(elm, div=false)
    {
        if(elm.hint)
        {
            div && this.div();
            ui.uDes.call(this,this.scene,{text:elm.hint,tone:'sub'},300);
        }
        return this;
    }

    addText(text)
    {
        ui.uBbc.call(this,this.scene,{text:text,ext:{align:'center'}});
    }

    ifAbility(elm)
    {
        this.addTitle(elm)
            .addCd(elm)
            .addStats([GM.RANGE, GM.SCOPE], elm)
            .addMods(elm)
            .addReqClass(elm)
            .addDes(elm)
            .addOutdoor(elm)
            .addEffs(elm,false)
            .setW(WIDTH)
    }


    ifActive(elm)
    {
        const scene=this.scene;
        const id = elm.dat.id;

        ui.uBbc.call(this,scene,{text:id.lab(), tone:'head'});
        this.div();
        this.addActive(elm)
            .setW(WIDTH)
    }

    ifSlot(elm)
    {
        this.addTitle(elm)
            .addCat(elm)
            .addMeta(elm)
            .addStats([GM.RANGE], elm)
            .addMods(elm)
            .addStats(GM.ITEMS, elm)
            .addEffs(elm)
            .addDes(elm)
            .addGold(elm)
            .addHint(elm, true)
            .setW(WIDTH)
    }

    ifNode(elm)
    {
        const scene = this.scene;
        elm.qs.forEach((q)=>{
            const itm = ui.uPanel(scene,{orientation:'x',space:{item:5}});
            ui.uBbc.call(itm,scene,{text:'-',ext:{align:'left-top'}});
            ui.uBbc.call(itm,scene,{text:Story.curLine(q.id),wrapWidth:230,ext:{align:'left',expand:true}});

            ui.uGroup.call(this,scene,{title:q.title,divider:false})
                .addItem(itm);
        })
        this.setW(0)
    }

    update(style, elm)
    {
        this.removeAll(true);
        this._owe = false;

        switch(style)
        {
            case UI.INFO.SLOT:
                if(elm.hint && !elm.dat) {this.addHint(elm).setW(0);}
                else if(typeof elm.dat === 'object') {this.ifSlot(elm);}
                // else {this.addText(elm.dat.des(),{align:'center'});}
                else {this.addText(elm.dat,{align:'center'});}
                break;

            case UI.INFO.PROP:
                this.addText(elm.p.des(),{align:'center'});
                break;

            case UI.INFO.BTN:
                this.addText(elm.key.lab(),{align:'center'});
                // this.addText(elm.key.des());
                break;

            case UI.INFO.ABILITY.LR:
            case UI.INFO.ABILITY.TB:
                this.ifAbility(elm)
                break;

            case UI.INFO.ACTIVE.LR:
            case UI.INFO.ACTIVE.TB:
                this.ifActive(elm)
                break;

            case UI.INFO.NODE:
                this.ifNode(elm)
                break;
        }

        this.layout()
    }

    show(style, elm, cam)
    {
        super.show();
        let b=Utility.getBound(elm.row ?? elm, cam);     // PROP 的 elm＝{p:屬性 key, row:那一列}
        let [x,y]=[b.x,b.y];
        
        switch(style)
        {
            case UI.INFO.BTN:
            case UI.INFO.ACTIVE.TB:
            case UI.INFO.ABILITY.TB:
                if(y>GM.h/2) {this.setOrigin(0.5,1); y=b.t;}
                else {this.setOrigin(0.5,0); y=b.b;}
                break;
            case UI.INFO.NODE:
                this.setOrigin(0.5,1); y=b.t;
                break;
            default:
                if(x>GM.w/2) {this.setOrigin(1,0.5); x=b.l;}
                else {this.setOrigin(0,0.5); x=b.r;}
                break;
        }

        this.update(style, elm);
        this.setPosition(x,y).rePos(style, b);
    }

    rePos(style, b)
    {
        switch(style)
        {
            case UI.INFO.NODE:
                if(this.top<b.m.top) {this.setOrigin(0.5,0);this.y=b.b;}
                break;
        }
        super.rePos(b.m);
    }

    static close() {
        // console.log('close info')
        this.instance?.hide();
    }

    static show(type, elm, cam) {this.instance?.show(type, elm, cam);}



}
