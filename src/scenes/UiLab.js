import {Scene} from 'phaser'
import {loadData} from './MainMenu.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import UiFrame from '../ui/uiframe.js'
import '../ui/uitypes.js'
import {buildTemplate} from '../ui/uibuild.js'

// 開發版 /?uilab：工具殼「介面」分頁的 iframe（docs/ui-editor.md），照分頁送來的 ui.json 建一個面板／樣板的空殼（不呼叫 show、沒有 owner）
// 訊息都帶 ul 欄位：分頁 → {ul:'load', ui, kind:'panel'|'template', id, sel}、{ul:'select', path}、{ul:'bg', color}
//                  這裡 → {ul:'ready'}、{ul:'built'}、{ul:'error', msg}
class LabFrame extends UiFrame
{
    close() {return this;}
}

const LIST_ROWS = 3;

export class UiLab extends Scene
{
    constructor() {super('UiLab');}

    create()
    {
        loadData(this);
        GM.w = this.sys.canvas.width;
        GM.h = this.sys.canvas.height;
        this.cameras.main.setBackgroundColor('#202226');
        this._g = this.add.graphics().setDepth(1e9);
        this._objs = new Map();
        this._onMsg = (e)=>{if(e.source===window.parent && e.data?.ul) {this._recv(e.data);}};
        addEventListener('message', this._onMsg);
        this.events.once('shutdown', ()=>removeEventListener('message', this._onMsg));
        if(import.meta.env.DEV) {window.__ul = this;}
        this._send({ul:'ready'});
    }

    _send(m) {window.parent?.postMessage(m, '*');}

    _recv(m)
    {
        switch(m.ul)
        {
            case 'load':
                DB.setUi(m.ui);
                Object.assign(this, {_kind:m.kind, _id:m.id, _sel:m.sel ?? null});
                this._build();
                break;
            case 'select': this._sel = m.path ?? null; this._draw(); break;
            case 'bg': this.cameras.main.setBackgroundColor(m.color); break;
        }
    }

    _build()
    {
        this._frame?.destroy();
        this._frame = null;
        this._objs.clear();
        const def = this._kind === 'template' ? DB.uiTemplate(this._id) : DB.ui(this._id);
        if(!def) {this._draw(); this._send({ul:'built'}); return;}
        try
        {
            let f, root;
            if(this._kind === 'template')
            {
                f = root = new LabFrame(this, {x:GM.w/2, y:GM.h/2});
                const row = buildTemplate(f, this, this._id);
                if(row) {f.add(row, row._uiExt); root = row;}
            }
            else
            {
                f = root = new LabFrame(this, {ui:this._id});
                for(const list of f.$type('list')) {f.fillList(list, Array.from({length:LIST_ROWS}, (_, i)=>i));}
            }
            f.layout();
            this._frame = f;
            for(const o of [f, ...f.getAllChildren()]) {o.disableInteractive?.();}
            this._index(def, root);
            this._send({ul:'built'});
        }
        catch(e)
        {
            this._send({ul:'error', msg:`建不出來：${e.message}`});
        }
        this._draw();
    }

    // 節點路徑（'0.2.1'）→ 建出來的物件；list 填的樣板列不算
    _index(def, root)
    {
        const paths = new Map();
        const walk = (n, p) => {paths.set(n, p.join('.')); (n.children ?? []).forEach((c, i) => walk(c, [...p, i]));};
        walk(def, []);
        this._objs.set('', root);
        for(const o of this._frame.getAllChildren())
        {
            if(o === root || !o._uiNode) {continue;}
            const p = paths.get(o._uiNode);
            if(p !== undefined && !this._objs.has(p)) {this._objs.set(p, o);}
        }
    }

    _draw()
    {
        const g = this._g;
        g.clear();
        const o = this._sel != null && this._objs.get(this._sel.join('.'));
        if(!o) {return;}
        const b = o.getBounds();
        g.lineStyle(2, 0xffd633, 1).strokeRect(b.x - 1, b.y - 1, b.width + 2, b.height + 2);
    }
}
