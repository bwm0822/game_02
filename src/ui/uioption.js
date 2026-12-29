import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import Ui from './uicommon.js'
import {GM,UI} from '../core/setting.js'
import {T,dlog,DEBUG} from '../core/debug.js'

import InventoryService from '../services/inventoryService.js'

// import UiObserve from './uiobserve.js'
// import UiInv from './uiinv.js'
// import UiProfile from './uiprofile.js'
// import UiStorage from './uistorage.js'
import UiCount from '../ui/uicount.js'


// 版面在 ui.json 的 panels.option：按鈕 id＝指令（GM.TALK…），click 指到下面的方法（預設 act）；
// 沒見過的指令（prefab 的 acts）照樣板 optItem 建；兩顆除錯鈕不是正式版面，留在這裡建
export default class UiOption extends UiFrame
{
    static instance = null;

    constructor(scene)
    {
        super(scene, {ui:'option'}, UI.TAG.OPTION);
        UiOption.instance = this;

        this._items = {};
        for(const btn of this.$type('button'))
        {
            btn._key = btn._uiNode.id;
            this._items[btn._key] = btn;
        }

        this.addDbgSense()
            .addDbgStory()
            .layout()
            .hide();
    }

    get owner() {return this.ent.owner;}
    get target() {return this.ent.owner.target;}

    addItem(key)
    {
        const item = this.tpl('optItem');
        if(!item) {return this;}
        item._key = key;
        item.setText(key.lab());
        this.add(item, item._uiExt);
        this._items[key] = item;
        return this;
    }

    addDbgSense()
    {
        this._dbgSense = ui.uButton.call(this,this.scene,{
                        style: UI.BTN.OPTION,
                        text: '',
                        ondown: ()=>{
                            this.close();
                            this.ent.dbgSense(!this.ent.dbgSense());
                        },
                        ext:{expand:true},
                    })
        return this;
    }

    addDbgStory()
    {
        this._dbgStory = ui.uButton.call(this,this.scene,{
                        style: UI.BTN.OPTION,
                        text: '劇情除錯',
                        ondown: ()=>{
                            this.close();
                            this.on(UI.TAG.DEBUGER, `story ${this.ent.id}`);
                        },
                        ext:{expand:true},
                    })
        return this;
    }

    // 沒見過的指令(prefab 的 acts)第一次用到才建按鈕，之後重用；文字 k.lab()
    checkItem(k,v)
    {
        if(v===GM.HIDE) {return;}
        if(!this._items[k]) {this.addItem(k);}
        this._items[k].show().setEnable(v===GM.EN);
    }

    // 觀察以外的動作：先取消選取中的技能，不然 cmd() 會變成對目標放技能
    _cancelAbility() {Ui.get(UI.TAG.MAIN)?.cancelAbility();}

    act(btn)
    {
        this.close();
        this._cancelAbility();
        this.player.cmd({ent:this.ent,act:btn._key});
    }

    wake()
    {
        this.close();
        this._cancelAbility();
        this.ent.wake();
    }

    observe()
    {
        this.close();
        this.on(UI.TAG.OBSERVE, this.ent);
    }

    inv()
    {
        this.close();
        this._cancelAbility();
        this.on(UI.TAG.INV,this.player);
    }

    profile()
    {
        this.close();
        this._cancelAbility();
        this.on(UI.TAG.PROFILE,this.player);
    }


    //////////////////////////////////////////////////
    // for slot
    //////////////////////////////////////////////////
    sell()
    {
        this.close();
        if(this.owner.sell(this.ent))
        {
            this.ent.empty();
            this.refreshAll();
        }
    }

    transfer()
    {
        this.close();
        if(this.owner.transfer(this.ent))
        {
            this.refreshAll();
        }
    }

    claim()
    {
        this.close();
        if(this.ent.claim()) {this.refreshAll();}
    }

    use()
    {
        this.close();
        this.owner.use(this.ent);
        this.refreshAll();
    }

    async split()
    {
        this.close();
        dlog(T.UI)('split',this.ent);
        let cnt = await UiCount.getCount(1, this.ent.content.count-1)
        // if(cnt==0) {return;}
        // this.owner.split(this.ent,cnt);
        // this.refreshAll();

        if (cnt==0) {return;}
        const ok = InventoryService.split(this.ent, cnt);
        if (ok) this.refreshAll();
    }

    drop()
    {
        this.close();
        this.owner.drop(this.ent);
        this.refreshAll();
    }

    openbag()
    {
        this.close();
        this.on(UI.TAG.STORAGE, InventoryService.asOwner(this.ent), ~GM.CAT.BAG);
        this.ent.setEnable(false);
    }

    place()
    {
        this.close();
        GM.player.scene.events.emit('place', this.ent.dat, this.ent);
    }


    rePos()
    {
        if(this.right>GM.w) {this.x-=this.right-GM.w;}
        else if(this.left<0) {this.x-=this.left;}
        if(this.bottom>GM.h) {this.y-=this.bottom-GM.h;}
        else if(this.top<0) {this.y-=this.top;}
        return this;
    }

    show(x,y,options,ent)
    {
        super.show();

        Ui.get(UI.TAG.CURSOR).set()
        
        //
        this.ent = ent;
        
        // 設定 options
        Object.values(this._items).forEach((item)=>{item.hide();})
        Object.entries(options).forEach(([k,v])=>{
            dlog(T.UI)(k,v)
            this.checkItem(k,v);
        })

        if(DEBUG.enable && ent?.dbgSense)
        {
            this._dbgSense.show().setText(`${ent.dbgSense() ? '☑' : '☐'} 感知除錯`);
        }
        else {this._dbgSense.hide();}

        if(DEBUG.enable && ent?.getDialog) {this._dbgStory.show();}
        else {this._dbgStory.hide();}

        // 設定位置，注意要在 layout() 之後再 setPosition()，否則會有 offset 的問題
        this.layout()
            .setPosition(x,y)
            .rePos() 
    }

    static show(x,y,options,ent) {this.instance.show?.(x,y,options,ent);}
}




// export default class UiOption_1 extends ContainerLite
// {
//     constructor(scene, layername)
//     {
//         super(scene);        
//         if(layername) {Ui.addLayer(scene, layername, this);}
//         else {scene.add.existing(this);}

//         const config =
//         {
//             x: GM.w/2,
//             y: GM.h/2,
//             width: GM.w,
//             height: GM.h,
//             color: GM.COLOR.RED,
//             alpha: 0.1,
//             interactive: true,
//             ondown: ()=>{console.log('down')}
//         }

//         const bg = ui.uRect(scene, config)
//         this.add(bg)
//         this.createPanel(scene);
//         this.visible=false;
//     }

//     createPanel(scene)
//     {
//         const config=
//         {
//             x: 500,
//             y: 500,
//             width: 150,
//             height: 150,
//             orientation:'y',
//             color: GM.COLOR.WHITE,
//         }

//         const p = ui.uPanel.call(this,scene,config);

//         ui.uItem.call(p,scene,{text:'123',ext:{expand:true}});
//         ui.uItem.call(p,scene,{text:'456',ext:{expand:true}});
//         p.layout();

//     }




// }