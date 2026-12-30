import {Sizer} from 'phaser3-rex-plugins/templates/ui/ui-components.js'
import Ui from './uicommon.js'
import * as ui from './uicomponents.js'
import {GM, UI} from '../core/setting.js'
import UiCursor from './uicursor.js'
import UiMark from './uimark.js'
import {T, dlog} from '../core/debug.js'
import {rootCfg, rootCover, buildUi, buildTemplate} from './uibuild.js'

//--------------------------------------------------
// 類別 : UI 視窗框架
// 功能 :
//  所有 UI 視窗都繼承此框架
//  參數 : 
//  config = {
//      cover: true,  // 有 ui 時忽略，改看 ui.json 根節點的 cover
//      ui: 'inv',   // ui.json 的面板 id：根節點參數當 Sizer config，children 建進來（this.$(id) 查）
//  }
//  static need = ['gold',...]：ui.json 一定要有的 id（缺了 dlog、scripts/ui.js 檢查）
//--------------------------------------------------
export default class UiFrame extends Sizer
{
    static _camMode = 0;

    constructor(scene, config, tag)
    {
        const {cover:jsCover,ui:uiId,...cfg}=config;
        super(scene, uiId ? {...rootCfg(uiId), ...cfg} : cfg);
        const cover = uiId ? rootCover(uiId) : jsCover;

        this._tag=tag;
        Ui.addToList(this);

        if(cover)   // 產生 container,將 cover 及 UiFrame 都加入
        {
            this.genCon(scene, tag, cover);
        }
        else
        {
            if(tag) {Ui.addLayer(scene, tag, this);}
            else {scene.add.existing(this);}
        }

        if(uiId) {this.build(scene, uiId);}
    }

    build(scene, id)
    {
        const {ids, types} = buildUi(this, scene, id);
        this._ui = ids;
        this._uiTypes = types;
        this._uiMissing = (this.constructor.need ?? []).filter(k => !ids[k]);
        if(this._uiMissing.length) {dlog(T.WARN)(`ui.json 面板 ${id} 缺 id：${this._uiMissing.join('、')}`);}
        return this;
    }

    $(id) {return this._ui?.[id];}

    $type(type) {return this._uiTypes?.[type] ?? [];}

    // list 節點照樣板重建項目：cb(row, data, i)，row.$(id) 查樣板裡的節點
    fill(id, data, cb) {return this.fillList(this.$(id), data, cb);}

    fillList(list, data, cb)
    {
        if(!list) {return this;}
        list.removeAll(true);
        data.forEach((d, i) => {
            const row = this._newRow(list);
            row && cb?.(row, d, i);
        });
        this.layout();
        return this;
    }

    // list 後面接一列（不清舊的、不 layout）；回傳那一列，row.$(id) 查樣板裡的節點
    addRow(id) {return this._newRow(this.$(id));}

    // 照 templates.<id> 建一個物件（不加進任何地方，加的時候用 obj._uiExt）
    tpl(id) {return buildTemplate(this, this.scene, id);}

    _newRow(list)
    {
        const row = list && buildTemplate(this, this.scene, list._uiNode?.item);
        if(row) {list.add(row, row._uiExt);}
        return row;
    }

    get tag() {return this._tag;}
    get layer() {return (this._con ?? this).displayList;}   // Ui.addLayer() 建的那層
    get player() {return GM.player;}

    send(event, ...args) {this.scene.events.emit(event, ...args);}

    closeAll(mode) {Ui.closeAll(mode);}
    refreshAll() {Ui.refreshAll();}
    register(type) {Ui.register(this,type);}
    unregister() {Ui.unregister(this);}
    on(tag,...args) {Ui.on(tag,...args);}
    off(tag) {Ui.off(tag);}

    addBg(scene,config)
    {
        const onover = ()=>{this.send('clearpath');}
        config = config ?? UI.BG.PANEL;
        ui.uBg.call(this,scene,{interactive:true,onover:onover,...config})

        return this;
    }

    addTop(scene,title)
    {
        ui.uTop.call(this, scene, { text: title?.lab(),
                                    onclose: this.close.bind(this)})
        return this;
    }

    // camera
    setCamera(mode) 
    {
        UiFrame._mode |= mode;
        this.send('camera', UiFrame._mode);
    }

    clrCamera(mode) 
    {
        UiFrame._mode &= ~mode;
        this.send('camera', UiFrame._mode);
    }

    // 新增 container，將 rect 及 uiFrame 都加入這個 container 之下
    genCon(scene, layername, cover)
    {
        const color = cover.color ?? GM.COLOR.PRIMARY;
        const touchClose = cover.touchClose ?? true;
        const alpha = cover.alpha ?? 0;

        // 1. 產生 container
        const con = scene.rexUI.add.container();

        // 2. 產生 rect，全螢幕大小，點擊時 close
        const config =
        {
            x: GM.w/2,
            y: GM.h/2,
            width: GM.w,
            height: GM.h,
            color: color,
            alpha: alpha,
            interactive: true,
            ondown: ()=>{touchClose&&this.close()}
        }
        const rect = ui.uRect(scene, config)

        // 3. container 加入 rect 及 uiFrame 
        con.add(rect).add(this)    

        // 4. 將 container 加入 layer
        Ui.addLayer(scene, layername, [con,rect,this]);

        // 5. 
        this._con=con;
    }

    hide()
    {
        if(this._con) {this._con.visible=false;} 
        else {super.hide();}
        return this;
    }

    // 重新定位，確保不會超出邊界
    rePos(m={left:0,top:0,right:GM.w,bottom:GM.h})
    {
        if(this.left<m.left) {this.x=m.left+this.width*0.5;}
        else if(this.right>m.right) {this.x=m.right-this.width*0.5;}
        if(this.top<m.top) {this.y=m.top+this.height*0.5;}
        else if(this.bottom>m.bottom) {this.y=m.bottom-this.height*0.5;}  
        this.layout();      
    }
    
    show()
    {
        const fresh = !this.isOpen;
        if(this._con) {this._con.visible=true;}
        else {super.show();}
        if(fresh && this.getElement('bg')?.skin === 'panel') {this._fadeIn();}
        return this;
    }

    // 打開時淡入。不能 tween Sizer 自己的 alpha：rexUI 會把孩子的 alpha 照父層重算，蓋掉直接設的(格子變暗、耐久條)
    // 內容在 show() 後才填好，所以等這次事件跑完再記每個元件的 alpha；淡入途中被別人改過的就放手
    _fadeIn()
    {
        Promise.resolve().then(()=>{
            this._fade?.stop();
            if(!this.scene || !this.isOpen) {return;}
            let list = this.getAllChildren().filter(c=>!c.isRexContainerLite && c.setAlpha).map(c=>({c, a:c.alpha, now:c.alpha}));
            const put = (f)=>{
                list = list.filter(o=>o.c.scene && o.c.alpha === o.now);
                list.forEach((o)=>{o.c.alpha = o.a * f; o.now = o.c.alpha;});
            };
            const k = {v:0};
            put(0);
            this._fade = this.scene.tweens.add({targets:k, v:1, duration:120, onUpdate:()=>put(k.v), onComplete:()=>{this._fade = null;},
                                                onStop:()=>{put(1); this._fade = null;}});
        });
    }

    close() {this.hide(); return this;}

    get isOpen() {return this._con ? this._con.visible : this.visible;}


}
