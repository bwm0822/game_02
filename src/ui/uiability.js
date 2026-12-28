import UiFrame from './uiframe.js'
import {GM,UI} from '../core/setting.js'
import * as ui from './uicomponents.js'
import {AbilityItem} from './uiclass.js'
import {T,dlog} from '../core/debug.js'

const CELL_SIZE = 80;
const HALF_CELL = CELL_SIZE / 2;


// 版面在 ui.json 的 panels.ability：menu＝技能樹清單、tree＝畫技能格跟連線的畫布（container 捲動框）
export default class UiAbility extends UiFrame
{
    static instance = null;
    static need = ['menu', 'tree'];

    constructor(scene)
    {
        super(scene, {ui:'ability'}, UI.TAG.ABILITY);
        UiAbility.instance = this;
        this._menu = this.$('menu');
        this._panel = this.$('tree');
        this.layout().hide();
    }


    showMenu()
    {
        const onclick=(item)=>{
            this._itemSel?.setValue(false);
            this._itemSel = item;
            this.drawTree(this.player.abTree[item.id]);
            item.setValue(true);
        }
    
        this._itemSel=null;
        this._menu.clearAll();
        Object.keys(this.player.abTree).forEach((tree,i)=>{

            
            const item = ui.uButton(this.scene,{text:tree.lab(),
                                                style:UI.BTN.ITEM,
                                                onclick:()=>{onclick(item);}});
            item.id = tree;
            this._menu.addItem(item,{expand:true})
            if(i===0)
            {
                item.emit('pointerup',item);
            }

        })
        this.layout();
    }

    drawLink(p0,p1,en)
    {
        this._graphic.lineStyle(4, en?0xffffff:0x505050, 1);

        if(p0.x===p1.x)
        {
            if(p0.y===p1.y)   // 自我標記(鎖定狀態小短線)
            {
                const s0={x:p1.x, y:p1.y-CELL_SIZE};
                const s1={x:p1.x, y:p1.y-HALF_CELL};
                this._graphic.lineBetween(s0.x,s0.y,s1.x,s1.y);
            }
            else              // 同欄父子連線，依實際間距延伸
            {
                const s0={x:p1.x, y:p0.y+HALF_CELL};
                const s1={x:p1.x, y:p1.y-HALF_CELL};
                this._graphic.lineBetween(s0.x,s0.y,s1.x,s1.y);
            }
        }
        else
        {
            const s0={x:p0.x, y:p0.y+HALF_CELL};
            const s1={x:p0.x, y:p1.y-CELL_SIZE};
            const s2={x:p1.x, y:p1.y-CELL_SIZE};
            this._graphic.lineBetween(s0.x,s0.y,s1.x,s1.y);
            this._graphic.lineBetween(s1.x,s1.y,s2.x,s2.y);
        }
    }

    drawTree(tree)
    {
        this._panel.clearAll();
        //
        this._graphic = this.scene.add.graphics();
        this._panel.addItem(this._graphic);
        this._graphic.lineStyle(4, 0x808080, 1);

        //
        const M = 5;   // 邊界留白，避免最外圈技能格的框線貼齊面板邊緣被裁切/遮住
        let xMax=0, yMax=0;
        const slots=[];
        tree.forEach(ab=>{
            const slot = new AbilityItem(this.scene,CELL_SIZE,CELL_SIZE);
            slots.push(slot);
            const x = HALF_CELL+M+ab.x*CELL_SIZE;
            const y = HALF_CELL+M+ab.y*CELL_SIZE
            slot.set(ab.id,x,y)
            this._panel.addItem(slot)
            xMax = Math.max(xMax, x);
            yMax = Math.max(yMax, y);
        })

        slots.forEach((slot)=>{
            slot.dat.refs?.forEach(ref=>{
                const found=slots.find(slot=>slot.id===ref);
                this.drawLink(found,slot,found.en);
            })
            if(slot.dat.refs) {this.drawLink(slot,slot,!slot.locked);}
        });

        dlog(T.UI)(xMax,yMax)
        this._panel.setContentSize(xMax+HALF_CELL+M,yMax+HALF_CELL+M);
        this.layout();
    }

    refresh() 
    {
        let item = this._itemSel;
        this.drawTree(this.player.abTree[item.id])
    }

    show()
    {
        super.show();
        this.showMenu();
        this.closeAll(GM.UI_CENTER);
        this.register(GM.UI_CENTER);
        this._menu.mouseWheel(true);
        this._panel.mouseWheel(true);

    }

    close()
    {
        super.close();
        this.unregister();
        this._menu.mouseWheel(false);
        this._panel.mouseWheel(false);
    }

    toggle()
    {
        if(this.visible){this.close();}
        else{this.show()}
    }

    static toggle() {this.instance?.toggle();}
}
