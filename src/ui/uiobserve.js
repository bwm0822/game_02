import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {Ability} from './uiclass.js'
import {GM,UI} from '../core/setting.js'
import {Effect} from './uiclass.js'
import Utility from '../core/utility.js'
import {DEBUG} from '../core/debug.js'

// 版面在 ui.json 的 panels.observe；content 裡面照物件種類（可閱讀／物件／角色）由 update() 建
export default class UiObserve extends UiFrame
{
    static instance = null;
    static need = ['content'];

    constructor(scene)
    {
        super(scene, {ui:'observe'}, UI.TAG.OBSERVE);
        UiObserve.instance = this;
        this._content = this.$('content');
        this.layout().hide();
    }

    findEff(parent, id)
    {
        return parent.getElement('items').find(elm=>elm.dat.id===id);
    }
    
    addEff(parent, effect)
    {
        const elm = new Effect(this.scene,50,50,effect);
        parent.add(elm);
        return elm;
    }

    addAbilities(parent, abilities)
    {
        if(Utility.isEmpty(abilities)) {return;}
        const content=this._content;
        const scene=this.scene;
        ui.uBbc.call(parent,scene,{text:'ability'.lab(), tone:'head'});
        ui.uDiv.call(content,scene);
        const size=50;
        const config=
        {
            width : (size+5)*5,
            space: {item:5, line:5},
        }
        const fix=ui.uFix.call(content,scene,config);
        Object.entries(abilities).forEach(([id, props]) =>{
            fix.add(new Ability(scene,size,size,{id, ...props},this.owner));
        });
    }

    // debug: 顯示所有屬性(固定高度、捲動)
    addDebug(parent, total)
    {
        if(!DEBUG.enable) {return;}
        const scene=this.scene;

        ui.uDiv.call(parent,scene);
        ui.uBbc.call(parent,scene,{text:'[debug] 所有屬性',tone:'sub'})

        const scroll = ui.uScroll.call(parent,scene,{bg:{},height:200,space:5,ext:{expand:true}});
        this._statScroll = scroll;
        for(const key of GM.BASE) {ui.uStat.call(scroll,scene,key.lab(),total[key],{interactive:false})}
        for(const key of GM.COMBAT) {ui.uStat.call(scroll,scene,key.lab(),total[key],{interactive:false})}
        for(const key of GM.RESIST)
        {
            const value = `${Math.round((total.resists?.[key]??0)*100)}%`;
            ui.uStat.call(scroll,scene,key.lab(),value,{interactive:false})
        }
    }

    update()
    {
        const content=this._content;
        const scene=this.scene;

        content.removeAll(true)
        this._statScroll = null;

        // 可閱讀(路標…)：標題(沒有就不畫標題跟分隔線)＋內文
        const read = this.owner.readable;
        if(read)
        {
            if(read.title)
            {
                ui.uBbc.call(content,scene,{text:read.title, tone:'head'})
                ui.uDiv.call(content,scene,{expand:true})
            }
            ui.uDes.call(content,scene,read.text);
            this.layout();
            return;
        }

        // name
        const total = this.owner.total;
        const lv = total ? `  ${ui.goldText('lv'.lab({n:this.owner.level ?? this.owner.bb?.meta?.level ?? 1}))}` : '';
        ui.uBbc.call(content,scene,{text:ui.headText(this.owner.label) + lv})

        // 物件(prefab 的 lab/des)：只有名字＋說明
        if(!total)
        {
            ui.uDiv.call(content,scene,{expand:true})
            ui.uDes.call(content,scene,this.owner.des);
            const farm = this.owner.farmStatus?.() ?? this.owner.poolStatus?.();     // 種植格：作物、生長天數…；水池：幾條魚、多久生
            if(farm)
            {
                ui.uDiv.call(content,scene,{expand:true})
                ui.uDes.call(content,scene,farm.join('\n'));
            }
            this.layout();
            return;
        }

        // favor
        if(this.owner.getFavor)
        {
            const Fav=Math.floor(this.owner.getFavor(this.player.id));
            ui.uBbc.call(content,scene,{text:'_favor_value'.lab({v:Fav}),
                                        tone:'sub',
                                        ext:{padding:{top:5}}})
        }
        // hp
        ui.uDiv.call(content,scene,{expand:true})
        let value = `${total.states[GM.HP]}/${total[GM.HPMAX]}`;
        ui.uStat.call(content,scene,GM.HP.lab(),value,{interactive:false})

        // abilities
        const abilities = this.owner.abilities;
        this.addAbilities(content, abilities);

        // actives
        const actives = this.owner.actives;
        if(actives?.length>0)
        {
            ui.uBbc.call(content,scene,{text:'effect'.lab(), tone:'head'});
            ui.uDiv.call(content,scene);
            const size=50;
            const config=
            {
                width : (size+5)*5,
                space: {item:5, line:5},
            }

            const fix=ui.uFix.call(content,scene,config);

            actives.forEach(eff=>{
                if(eff.icon)
                {
                    const found = this.findEff(fix, eff.id);
                    if(!found) {this.addEff(fix, eff);}
                    else {found.set(eff);}
                }
            })
        }

        // des
        ui.uDiv.call(content,scene,{expand:true})
        ui.uDes.call(content,scene,this.owner.des);

        // debug(放最下面)
        this.addDebug(content, total);

        // layout
        this.layout();
    }

    show(owner)
    {
        super.show();
        this.owner = owner;
        this.update();
        this._statScroll?.setT(0);
        this._statScroll?.mouseWheel(true);
    }

    close()
    {
        if(!this.visible) {return;}

        super.close();
        this._statScroll?.mouseWheel(false);
    }

    static show(owner) {this.instance?.show(owner);}
}