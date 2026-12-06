import Com from './com.js'
import {GM} from '../core/setting.js'
import {tr} from '../infra/lang.js'
const _tag = 'read';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : read
// 功能 : 可閱讀(路標、告示…)：bb.text＝內文、bb.title＝標題(沒寫用 prefab 的 lab)，原文寫在 Tiled，情境 map.<地圖名>
//        要在 ItemView 之前掛(設 bb.interactive；ItemView 看到 read 就不給「觀察」)
//--------------------------------------------------
export class COM_Read extends Com
{
    get tag() {return _tag;}

    get _ctx() {return `map.${this.root.mapName}`;}

    _readable()
    {
        const {root, bb} = this.ctx;
        return {title: bb.title ? tr(this._ctx, bb.title) : (root.label ?? ''), text: tr(this._ctx, bb.text)};
    }

    _read(role) {if(role?.isPlayer) {this.ctx.send('read', this.root);}}

    bind(root)
    {
        super.bind(root);
        root.bb.interactive = true;

        // 1.提供 [外部操作的指令]
        root._setAct(GM.READ, ()=>GM.EN);
        root._defAct = GM.READ;

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.addP('readable', {get:this._readable.bind(this), ro:true});

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.READ, this._read.bind(this));
    }
}
