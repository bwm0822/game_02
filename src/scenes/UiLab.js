import {Scene} from 'phaser'
import {loadData} from './MainMenu.js'
import DB from '../data/db.js'
import Local from '../infra/local.js'
import Lang from '../infra/lang.js'
import Record from '../infra/record.js'
import Ui from '../ui/uicommon.js'
import Puppet from '../roles/puppet.js'
import {GM} from '../core/setting.js'
import UiFrame from '../ui/uiframe.js'
import '../ui/uitypes.js'
import {buildTemplate} from '../ui/uibuild.js'
import {SCHEMA} from '../data/uischema.js'

// 開發版 /?uilab：工具殼「介面」分頁的 iframe（docs/ui-editor.md），照分頁送來的 ui.json 建一個面板／樣板的空殼（不呼叫 show、沒有 owner）
// 節點路徑＝子節點索引用 . 連（'0.2.1'），根＝''；訊息都帶 ul 欄位：
//   分頁 → {ul:'load', ui, local, kind:'panel'|'template', id, sel, owner?, cls?}、{ul:'select', path}、{ul:'bg', color}、{ul:'lang', code}
//          owner＝role.json id＋cls＝面板 class 的檔（src/ui/xxx.js）：帶入角色＝new 真的面板 class、用木偶當 owner 跑 show(owner)
//          （木偶在畫面外、scene.map 是什麼都不做的替身；只看不玩，元件互動照樣關掉）
//   這裡 → {ul:'ready'}、{ul:'built'}、{ul:'error', msg}、
//          {ul:'pick', path}（點選；Alt＝選中的上一層）、{ul:'menu', path, x, y}（右鍵，iframe 裡的 client 座標）、
//          {ul:'move', from, to, index}（拖到容器 to 的第 index 個前面）、{ul:'size', path, size:{width?,height?}}（拉把手）、{ul:'dbl', path}（雙擊）
class LabFrame extends UiFrame
{
    close() {return this;}
}

const LIST_ROWS = 3;
const C = {SEL:0xffd633, HOVER:0x4fc3f7, DROP:0xff9f43, HANDLE:6, DRAG:5, DBL:350};
const toArr = (s) => s === '' ? [] : s.split('.').map(Number);
const up = (s) => s === '' ? null : s.includes('.') ? s.slice(0, s.lastIndexOf('.')) : '';
const depth = (s) => s === '' ? 0 : s.split('.').length;
const inside = (s, from) => s === from || s.startsWith(from + '.');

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
        this._tag = this.add.text(0, 0, '', {fontSize:'13px', color:'#000', backgroundColor:'#4fc3f7', padding:{x:3, y:1}}).setDepth(1e9).setVisible(false);
        this._objs = new Map();     // 路徑 → 建出來的物件
        this._nodes = new Map();    // 路徑 → ui.json 節點
        this._onMsg = (e)=>{if(e.source===window.parent && e.data?.ul) {this._recv(e.data);}};
        addEventListener('message', this._onMsg);
        this.events.once('shutdown', ()=>removeEventListener('message', this._onMsg));
        this.input.mouse?.disableContextMenu();
        this.input.on('pointerdown', this._down, this);
        this.input.on('pointermove', this._move, this);
        this.input.on('pointerup', this._up, this);
        this.input.on('gameout', ()=>{this._hover = null; this._draw();});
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
                if(m.local) {Local._local = m.local;}
                Object.assign(this, {_kind:m.kind, _id:m.id, _sel:m.sel ? m.sel.join('.') : null, _ownerId:m.owner ?? null, _cls:m.cls ?? null});
                this._build();
                break;
            case 'select': this._sel = m.path ? m.path.join('.') : null; this._draw(); break;
            case 'bg': this.cameras.main.setBackgroundColor(m.color); break;
            case 'lang': this._lang(m.code); break;
        }
    }

    // 只換記憶體裡的語言（不存設定）；原文／qps 不用翻譯檔
    async _lang(code)
    {
        Record.setting.lang = code;
        let file = null;
        if(Lang.needsTable)
        {
            try {file = await (await fetch(`assets/lang/${code}.json`, {cache:'no-store'})).json();}
            catch(e) {this._send({ul:'error', msg:`讀不到 lang/${code}.json：${e.message}`});}
        }
        Lang.load(file);
        this._build();
    }

    _ownerOf(id)
    {
        if(this._owner?.id === id && this._owner.active) {return this._owner;}
        this._owner?.destroy();
        this._owner = null;
        this._data ??= {map:''};
        this.map ??= new Proxy({}, {get:()=>()=>{}});
        const p = new Puppet(this, -4000, -4000);
        if(!p.init_runtime({id, key:'lab'})) {p.destroy(); return null;}
        p.setVisible(false);
        return this._owner = p;
    }

    _clear()
    {
        const f = this._frame;
        this._frame = null;
        this._objs.clear();
        this._nodes.clear();
        if(!f) {return;}
        const layer = f._con?.displayList ?? f.displayList;
        f._con?.destroy();
        f.destroy();
        if(layer?.type === 'Layer') {layer.destroy();}
    }

    async _build()
    {
        const token = this._token = (this._token ?? 0) + 1;
        this._clear();
        const def = this._kind === 'template' ? DB.uiTemplate(this._id) : DB.ui(this._id);
        if(!def) {this._draw(); this._send({ul:'built'}); return;}
        let f = null, root = null;
        try
        {
            if(this._kind === 'template')
            {
                f = root = new LabFrame(this, {x:GM.w/2, y:GM.h/2});
                const row = buildTemplate(f, this, this._id);
                if(row) {f.add(row, row._uiExt); root = row;}
            }
            else if(this._ownerId && this._cls)
            {
                const {default: Cls} = await import(/* @vite-ignore */ `/${this._cls}`);
                if(token !== this._token) {return;}
                const owner = this._ownerOf(this._ownerId);
                if(!owner) {throw new Error(`role.json 沒有 ${this._ownerId}`);}
                Ui.reset();
                f = root = new Cls(this);
                f.show(owner);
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
            this._send({ul:'built', real:!(f instanceof LabFrame)});
        }
        catch(e)
        {
            if(f && !this._frame) {this._frame = f; this._clear();}
            this._send({ul:'error', msg:`建不出來：${e.message}`});
        }
        this._draw();
    }

    // list 填的樣板列不算（它們的 _uiNode 是樣板的節點）
    _index(def, root)
    {
        const paths = new Map();
        const walk = (n, p) => {const k = p.join('.'); paths.set(n, k); this._nodes.set(k, n); (n.children ?? []).forEach((c, i) => walk(c, [...p, i]));};
        walk(def, []);
        this._objs.set('', root);
        for(const o of this._frame.getAllChildren())
        {
            if(o === root || !o._uiNode) {continue;}
            const p = paths.get(o._uiNode);
            if(p !== undefined && !this._objs.has(p)) {this._objs.set(p, o);}
        }
    }

    // ---------- 命中 ----------
    _bounds(p) {const o = this._objs.get(p); return o ? o.getBounds() : null;}

    _isBox(p)
    {
        if(p === '' && this._kind !== 'template') {return true;}
        return !!SCHEMA[this._nodes.get(p)?.type]?.kids;
    }

    // 點到的最深的節點（同深度取後面的）；skip＝這個路徑跟底下的不算
    _hit(x, y, skip = null)
    {
        let best = null;
        for(const [p, o] of this._objs)
        {
            if(skip !== null && inside(p, skip)) {continue;}
            if(!o.visible) {continue;}
            if(!o.getBounds().contains(x, y)) {continue;}
            if(best === null || depth(p) >= depth(best)) {best = p;}
        }
        return best;
    }

    _resizable(p)
    {
        if(p === null) {return false;}
        const n = this._nodes.get(p);
        if(p === '' && this._kind !== 'template') {return true;}
        return !!SCHEMA[n?.type]?.params?.width;
    }

    // 選中節點的把手：r＝右邊、b＝下邊、rb＝右下角
    _handle(x, y)
    {
        if(!this._resizable(this._sel)) {return null;}
        const b = this._bounds(this._sel);
        if(!b) {return null;}
        const near = (ax, ay) => Math.abs(x - ax) <= C.HANDLE && Math.abs(y - ay) <= C.HANDLE;
        if(near(b.right, b.bottom)) {return 'rb';}
        if(near(b.right, b.centerY)) {return 'r';}
        if(near(b.centerX, b.bottom)) {return 'b';}
        return null;
    }

    // 拖曳放下的地方：指著的最深節點往上找到容器，照它的方向用子節點中心算插在第幾個前面
    _dropAt(x, y, from)
    {
        let c = this._hit(x, y, from);
        while(c !== null && !this._isBox(c)) {c = up(c);}
        if(c === null) {return null;}
        const n = this._nodes.get(c), cb = this._bounds(c);
        const vert = (n.orientation ?? 'x') === 'y';
        const kids = (n.children ?? []).map((_, i) => c === '' ? `${i}` : `${c}.${i}`).filter(k => k !== from && this._objs.has(k));
        let index = (n.children ?? []).length, before = null;
        for(const k of kids)
        {
            const b = this._bounds(k);
            if((vert ? y < b.centerY : x < b.centerX)) {index = toArr(k).at(-1); before = b; break;}
        }
        let line;
        if(before) {line = vert ? [before.left, before.top - 2, before.right, before.top - 2] : [before.left - 2, before.top, before.left - 2, before.bottom];}
        else if(kids.length)
        {
            const b = this._bounds(kids.at(-1));
            line = vert ? [b.left, b.bottom + 2, b.right, b.bottom + 2] : [b.right + 2, b.top, b.right + 2, b.bottom];
        }
        else {line = vert ? [cb.left, cb.centerY, cb.right, cb.centerY] : [cb.centerX, cb.top, cb.centerX, cb.bottom];}
        return {to:c, index, line, box:cb};
    }

    // ---------- 滑鼠 ----------
    _down(p)
    {
        const x = p.worldX, y = p.worldY;
        if(p.rightButtonDown())
        {
            const path = this._hit(x, y);
            if(path !== null) {this._sel = path; this._draw(); this._send({ul:'menu', path:toArr(path), x:p.event.clientX, y:p.event.clientY});}
            return;
        }
        const now = p.downTime ?? performance.now();
        if(this._last && now - this._last.t < C.DBL && Math.hypot(x - this._last.x, y - this._last.y) < C.DRAG)
        {
            this._last = null;
            const path = this._hit(x, y);
            if(path !== null) {this._send({ul:'dbl', path:toArr(path)});}
            return;
        }
        this._last = {t:now, x, y};
        const h = this._handle(x, y);
        if(h)
        {
            const b = this._bounds(this._sel);
            this._rs = {path:this._sel, edge:h, b, x0:x, y0:y, w:b.width, h:b.height};
            return;
        }
        let path = this._hit(x, y);
        if(path === null) {return;}
        if(p.event.altKey && this._sel !== null) {path = up(this._sel) ?? this._sel;}
        this._sel = path;
        this._press = {path, x0:x, y0:y};
        this._send({ul:'pick', path:toArr(path)});
        this._draw();
    }

    _move(p)
    {
        const x = p.worldX, y = p.worldY;
        if(this._rs)
        {
            const r = this._rs, snap = p.event.shiftKey ? 5 : 1;
            const q = (v) => Math.max(0, Math.round(v / snap) * snap);
            if(r.edge.includes('r')) {r.w = q(r.b.width + x - r.x0);}
            if(r.edge.includes('b')) {r.h = q(r.b.height + y - r.y0);}
        }
        else if(this._press)
        {
            const d = this._press;
            if(!this._drag && d.path !== '' && Math.hypot(x - d.x0, y - d.y0) > C.DRAG) {this._drag = {from:d.path};}
            if(this._drag) {this._drag.at = this._dropAt(x, y, this._drag.from);}
        }
        else {this._hover = this._hit(x, y);}
        this._draw();
    }

    _up()
    {
        if(this._rs)
        {
            const r = this._rs, size = {};
            if(r.edge.includes('r') && r.w !== Math.round(r.b.width)) {size.width = r.w;}
            if(r.edge.includes('b') && r.h !== Math.round(r.b.height)) {size.height = r.h;}
            if(Object.keys(size).length) {this._send({ul:'size', path:toArr(r.path), size});}
        }
        else if(this._drag?.at)
        {
            const {from, at} = this._drag;
            this._send({ul:'move', from:toArr(from), to:toArr(at.to), index:at.index});
        }
        this._rs = this._press = this._drag = null;
        this._draw();
    }

    // ---------- 畫 ----------
    _label(p)
    {
        const n = this._nodes.get(p);
        if(!n) {return '';}
        const t = p === '' && this._kind !== 'template' ? `面板 ${this._id}` : n.type;
        return n.id ? `${t} #${n.id}` : t;
    }

    _draw()
    {
        const g = this._g;
        g.clear();
        this._tag.setVisible(false);
        const rect = (b, color, w = 2) => g.lineStyle(w, color, 1).strokeRect(b.x - 1, b.y - 1, b.width + 2, b.height + 2);
        const tag = (p, b, color) => {
            this._tag.setText(this._label(p)).setBackgroundColor(`#${color.toString(16).padStart(6, '0')}`);
            this._tag.setPosition(b.x, Math.max(0, b.y - this._tag.height - 2)).setVisible(true);
        };
        if(this._hover != null && this._hover !== this._sel && !this._drag && !this._rs)
        {
            const b = this._bounds(this._hover);
            if(b) {rect(b, C.HOVER, 1); tag(this._hover, b, C.HOVER);}
        }
        const sb = this._sel != null && this._bounds(this._sel);
        if(sb)
        {
            rect(sb, C.SEL);
            if(this._hover == null || this._hover === this._sel || this._drag || this._rs) {tag(this._sel, sb, C.SEL);}
            if(this._resizable(this._sel))
            {
                const r = this._rs;
                const w = r ? r.w : sb.width, h = r ? r.h : sb.height;
                if(r) {g.lineStyle(1, C.SEL, 1).strokeRect(sb.x, sb.y, w, h);}
                const pts = [[sb.x + w, sb.y + h / 2], [sb.x + w / 2, sb.y + h], [sb.x + w, sb.y + h]];
                for(const [x, y] of pts) {g.fillStyle(0xffffff, 1).fillRect(x - 4, y - 4, 8, 8).lineStyle(1, 0x000000, 1).strokeRect(x - 4, y - 4, 8, 8);}
            }
        }
        const at = this._drag?.at;
        if(at)
        {
            rect(at.box, C.DROP, 1);
            g.lineStyle(4, C.DROP, 1).lineBetween(...at.line);
        }
    }
}
