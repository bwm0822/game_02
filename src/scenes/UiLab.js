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

// 開發版 /?uilab：工具殼「介面」分頁的 iframe（docs/ui-editor.md），照分頁送來的 ui.json 建開著的面板（可以好幾個）或一個樣板
// 節點路徑＝子節點索引用 . 連（'0.2.1'），根＝''；目前面板（cur）＝節點樹／表單在編的那個，畫在最上層＋淡黃虛線外框；訊息都帶 ul 欄位：
//   分頁 → {ul:'load', ui, local, open:[{kind:'panel'|'template', id, cls?}], cur:id|null, sel, owner?}、{ul:'select', path}、{ul:'cur', id, path}、{ul:'bg', color}、{ul:'lang', code}
//          owner＝role.json id、cls＝面板 class 的檔（src/ui/xxx.js）：帶入角色＝new 真的面板 class、用木偶當 owner 跑 show(owner)
//          （木偶在畫面外、scene.map 是什麼都不做的替身；Ui.closeAll 不做事＝面板不互關；只看不玩，元件跟 cover 的互動都關掉）
//   這裡 → {ul:'ready'}、{ul:'built', real:[id]}、{ul:'error', msg}、
//          {ul:'pick', id, path}（點選；點到別的面板＝切成目前；Alt＝選中的上一層）、{ul:'menu', id, path, x, y}（右鍵，iframe 裡的 client 座標）、
//          {ul:'move', from, to, index}（目前面板裡拖到容器 to 的第 index 個前面）、{ul:'size', path, size:{width?,height?}}（拉把手）、{ul:'dbl', id, path}（雙擊）
// 鏡頭：畫布跟著 iframe 大小，遊戲螢幕固定 config 的寬高（GM.w/GM.h）畫成一個框；滾輪以游標為中心縮放、中鍵拖曳平移，
//   預設＝符合（框塞滿畫布，還沒動過鏡頭時改大小會重新符合）；分頁 → {ul:'zoom', z}（以畫面中心）、{ul:'fit'}、{ul:'view', ...}（重開後還原），
//   這裡 → {ul:'view', zoom, cx, cy, fit}（cx/cy＝畫面中心的世界座標）
//   疊層（選取框、把手、標籤、插入線）不跟著縮放：線寬／大小／命中距離都除以 zoom
class LabFrame extends UiFrame {}

// 帶入角色時面板的 show 會碰別的全域 UI（cursor…），預覽裡沒建：Ui.get() 查不到的回這個什麼都不做的替身
const STUB = new Proxy(function(){}, {get:(t, k) => k === 'then' || typeof k === 'symbol' ? undefined : STUB, apply:() => STUB});
const stubList = () => new Proxy({}, {get:(t, k) => k in t ? t[k] : typeof k === 'symbol' ? undefined : STUB});

const LIST_ROWS = 3;
const C = {SEL:0xffd633, CUR:0xffe68a, HOVER:0x4fc3f7, DROP:0xff9f43, HANDLE:6, DRAG:5, DBL:350, DASH:6, OUT:'#141518', EDGE:0x666666};
const ZOOM = {MIN:0.1, MAX:20, STEP:1.2};
const toArr = (s) => s === '' ? [] : s.split('.').map(Number);
const up = (s) => s === '' ? null : s.includes('.') ? s.slice(0, s.lastIndexOf('.')) : '';
const depth = (s) => s === '' ? 0 : s.split('.').length;
const inside = (s, from) => s === from || s.startsWith(from + '.');
// 面板在場景裡最外層的東西（有 cover／tag 的在自己的 layer 裡）
const topOf = (f) => {const x = f._con ?? f; return x.displayList?.type === 'Layer' ? x.displayList : x;};

export class UiLab extends Scene
{
    constructor() {super('UiLab');}

    create()
    {
        loadData(this);
        GM.w = this.game.config.width;
        GM.h = this.game.config.height;
        Ui.closeAll = () => {};
        this.cameras.main.setBackgroundColor(C.OUT);
        this._bg = 0x202226;
        this._scr = this.add.graphics().setDepth(-1e9);
        this._view = {zoom:1, cx:GM.w/2, cy:GM.h/2, fit:true};
        this._fit();
        this.scale.on('resize', this._onResize, this);
        this.events.once('shutdown', ()=>this.scale.off('resize', this._onResize, this));
        this.game.canvas.addEventListener('mousedown', (e)=>{if(e.button === 1) {e.preventDefault();}});
        this.input.on('wheel', (p, objs, dx, dy)=>this._zoomAt(this._view.zoom * (dy < 0 ? ZOOM.STEP : 1/ZOOM.STEP), p.x, p.y));
        this._g = this.add.graphics().setDepth(1e9);
        this._tag = this.add.text(0, 0, '', {fontSize:'13px', color:'#000', backgroundColor:'#4fc3f7', padding:{x:3, y:1}}).setDepth(1e9).setVisible(false);
        this._P = [];               // 開著的：{kind, id, frame, root, objs:路徑→物件, nodes:路徑→ui.json 節點}，照開啟順序
        this._cur = null;
        this._open = [];
        this._onMsg = (e)=>{if(e.source===window.parent && e.data?.ul) {this._recv(e.data);}};
        addEventListener('message', this._onMsg);
        this.events.once('shutdown', ()=>removeEventListener('message', this._onMsg));
        this.input.mouse?.disableContextMenu();
        this.input.on('pointerdown', this._down, this);
        this.input.on('pointermove', this._move, this);
        this.input.on('pointerup', this._up, this);
        this.input.on('pointerupoutside', this._up, this);
        this.input.on('gameout', ()=>{this._hover = null; this._draw();});
        if(import.meta.env.DEV) {window.__ul = this;}
        this._send({ul:'ready'});
        this._send({ul:'view', ...this._view});
    }

    // 目前面板（測試、舊程式用）
    get _frame() {return this._cur?.frame ?? null;}
    get _objs() {return this._cur?.objs ?? new Map();}
    get _nodes() {return this._cur?.nodes ?? new Map();}
    get _id() {return this._cur?.id ?? null;}
    get _kind() {return this._cur?.kind ?? null;}

    _send(m) {window.parent?.postMessage(m, '*');}

    _recv(m)
    {
        switch(m.ul)
        {
            case 'load':
                DB.setUi(m.ui);
                if(m.local) {Local._local = m.local;}
                Object.assign(this, {_open:m.open ?? [], _curId:m.cur ?? null, _sel:m.sel ? m.sel.join('.') : null, _ownerId:m.owner ?? null});
                this._build();
                break;
            case 'select': this._sel = m.path ? m.path.join('.') : null; this._draw(); break;
            case 'cur': this._curId = m.id; this._setCur(this._P.find(e => e.id === m.id) ?? null); this._sel = m.path ? m.path.join('.') : null; this._draw(); break;
            case 'bg': this._bg = Phaser.Display.Color.HexStringToColor(m.color).color; this._drawScr(); break;
            case 'lang': this._lang(m.code); break;
            case 'zoom': this._zoomAt(m.z, this.scale.width/2, this.scale.height/2); break;
            case 'fit': this._fit(); break;
            case 'view': if(m.fit) {this._fit();} else {Object.assign(this._view, {zoom:m.zoom, cx:m.cx, cy:m.cy, fit:false}); this._applyView();} break;
        }
    }

    // ---------- 鏡頭 ----------
    _applyView()
    {
        const v = this._view, cam = this.cameras.main;
        cam.setZoom(v.zoom).centerOn(v.cx, v.cy);
        this._drawScr();
        if(this._g) {this._draw();}
        this._send({ul:'view', ...v});
    }

    _fit()
    {
        const {width:w, height:h} = this.scale;
        Object.assign(this._view, {zoom:Phaser.Math.Clamp(Math.min(w/GM.w, h/GM.h), ZOOM.MIN, ZOOM.MAX), cx:GM.w/2, cy:GM.h/2, fit:true});
        this._applyView();
    }

    // (sx, sy)＝縮放中心的螢幕座標（畫布 px）：那個世界點留在原地
    _zoomAt(z, sx, sy)
    {
        const v = this._view, {width:w, height:h} = this.scale;
        z = Phaser.Math.Clamp(z, ZOOM.MIN, ZOOM.MAX);
        const wx = v.cx + (sx - w/2)/v.zoom, wy = v.cy + (sy - h/2)/v.zoom;
        Object.assign(v, {zoom:z, cx:wx - (sx - w/2)/z, cy:wy - (sy - h/2)/z, fit:false});
        this._applyView();
    }

    // CameraManager 自己會改鏡頭大小；沒動過鏡頭＝重新符合，動過＝畫面中心那一點不動
    _onResize(size)
    {
        this.cameras.main.setSize(size.width, size.height);
        if(this._view.fit) {this._fit();} else {this._applyView();}
    }

    _drawScr()
    {
        const z = this._view.zoom;
        this._scr.clear().fillStyle(this._bg, 1).fillRect(0, 0, GM.w, GM.h)
            .lineStyle(1/z, C.EDGE, 1).strokeRect(-0.5/z, -0.5/z, GM.w + 1/z, GM.h + 1/z);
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

    _destroyFrame(f)
    {
        const layer = f._con?.displayList ?? f.displayList;
        f._con?.destroy();
        f.destroy();
        if(layer?.type === 'Layer') {layer.destroy();}
    }

    _clear()
    {
        for(const e of this._P) {this._destroyFrame(e.frame);}
        this._P = [];
        this._cur = null;
        this._hover = null;
    }

    async _build()
    {
        const token = this._token = (this._token ?? 0) + 1;
        this._clear();
        const real = [];
        if(this._ownerId && this._open.some(o => o.cls)) {Ui.reset(); Ui._list = stubList();}
        for(const o of this._open)
        {
            const def = o.kind === 'template' ? DB.uiTemplate(o.id) : DB.ui(o.id);
            if(!def) {continue;}
            let f = null, root = null;
            try
            {
                if(o.kind === 'template')
                {
                    f = root = new LabFrame(this, {x:GM.w/2, y:GM.h/2});
                    const row = buildTemplate(f, this, o.id);
                    if(row) {f.add(row, row._uiExt); root = row;}
                }
                else if(this._ownerId && o.cls)
                {
                    const {default: Cls} = await import(/* @vite-ignore */ `/${o.cls}`);
                    if(token !== this._token) {return;}
                    const owner = this._ownerOf(this._ownerId);
                    if(!owner) {throw new Error(`role.json 沒有 ${this._ownerId}`);}
                    f = root = new Cls(this);
                    f.show(owner);
                    real.push(o.id);
                }
                else
                {
                    f = root = new LabFrame(this, {ui:o.id});
                    for(const list of f.$type('list')) {f.fillList(list, Array.from({length:LIST_ROWS}, (_, i)=>i));}
                }
                f.layout();
                for(const x of [f, ...f.getAllChildren(), ...(f._con?.list ?? [])]) {x.disableInteractive?.();}
                const e = {kind:o.kind, id:o.id, frame:f, root, objs:new Map(), nodes:new Map()};
                this._index(e, def);
                this._P.push(e);
            }
            catch(err)
            {
                if(f) {this._destroyFrame(f);}
                this._send({ul:'error', msg:`${o.id} 建不出來：${err.message}`});
            }
        }
        if(token !== this._token) {return;}
        this._setCur(this._P.find(e => e.id === this._curId) ?? null);
        this._send({ul:'built', real});
        this._draw();
    }

    // 目前面板拉到最上層，其他照開啟順序
    _setCur(e)
    {
        this._cur = e;
        const order = this._P.filter(x => x !== e).concat(e ? [e] : []);
        order.forEach((x, i) => topOf(x.frame).setDepth(i));
    }

    // 由上往下（目前面板最上面，其他後開的在上面）
    _stack() {return [...(this._cur ? [this._cur] : []), ...this._P.filter(x => x !== this._cur).reverse()];}

    // list 填的樣板列不算（它們的 _uiNode 是樣板的節點）
    _index(e, def)
    {
        const paths = new Map();
        const walk = (n, p) => {const k = p.join('.'); paths.set(n, k); e.nodes.set(k, n); (n.children ?? []).forEach((c, i) => walk(c, [...p, i]));};
        walk(def, []);
        e.objs.set('', e.root);
        for(const o of e.frame.getAllChildren())
        {
            if(o === e.root || !o._uiNode) {continue;}
            const p = paths.get(o._uiNode);
            if(p !== undefined && !e.objs.has(p)) {e.objs.set(p, o);}
        }
    }

    // ---------- 命中 ----------
    _bounds(p, e = this._cur) {const o = e?.objs.get(p); return o ? o.getBounds() : null;}

    _isBox(p)
    {
        if(p === '' && this._kind !== 'template') {return true;}
        return !!SCHEMA[this._nodes.get(p)?.type]?.kids;
    }

    // e 裡點到的最深的節點（同深度取後面的）；skip＝這個路徑跟底下的不算
    _hitIn(e, x, y, skip = null)
    {
        let best = null;
        if(!e) {return best;}
        for(const [p, o] of e.objs)
        {
            if(skip !== null && inside(p, skip)) {continue;}
            if(!o.visible) {continue;}
            if(!o.getBounds().contains(x, y)) {continue;}
            if(best === null || depth(p) >= depth(best)) {best = p;}
        }
        return best;
    }

    _hit(x, y, skip = null) {return this._hitIn(this._cur, x, y, skip);}

    // 所有開著的面板，上面的優先：{e, path}
    _hitAny(x, y)
    {
        for(const e of this._stack())
        {
            const path = this._hitIn(e, x, y);
            if(path !== null) {return {e, path};}
        }
        return null;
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
        const r = C.HANDLE / this._view.zoom;
        const near = (ax, ay) => Math.abs(x - ax) <= r && Math.abs(y - ay) <= r;
        if(near(b.right, b.bottom)) {return 'rb';}
        if(near(b.right, b.centerY)) {return 'r';}
        if(near(b.centerX, b.bottom)) {return 'b';}
        return null;
    }

    // 拖曳放下的地方（只在目前面板裡）：指著的最深節點往上找到容器，照它的方向用子節點中心算插在第幾個前面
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

    // 點到別的面板＝切成目前（選取清掉，呼叫端再設）
    _switch(h)
    {
        if(!h || h.e === this._cur) {return;}
        this._curId = h.e.id;
        this._setCur(h.e);
        this._sel = null;
    }

    // ---------- 滑鼠 ----------
    _down(p)
    {
        if(p.middleButtonDown())
        {
            this._pan = {x:p.x, y:p.y, cx:this._view.cx, cy:this._view.cy};
            this.game.canvas.style.cursor = 'grabbing';
            return;
        }
        const x = p.worldX, y = p.worldY, near = C.DRAG / this._view.zoom;
        if(p.rightButtonDown())
        {
            const h = this._hitAny(x, y);
            if(h) {this._switch(h); this._sel = h.path; this._draw(); this._send({ul:'menu', id:h.e.id, path:toArr(h.path), x:p.event.clientX, y:p.event.clientY});}
            return;
        }
        const now = p.downTime ?? performance.now();
        if(this._last && now - this._last.t < C.DBL && Math.hypot(x - this._last.x, y - this._last.y) < near)
        {
            this._last = null;
            const h = this._hitAny(x, y);
            if(h) {this._switch(h); this._send({ul:'dbl', id:h.e.id, path:toArr(h.path)});}
            return;
        }
        this._last = {t:now, x, y};
        const hd = this._handle(x, y);
        if(hd)
        {
            const b = this._bounds(this._sel);
            this._rs = {path:this._sel, edge:hd, b, x0:x, y0:y, w:b.width, h:b.height};
            return;
        }
        const h = this._hitAny(x, y);
        if(!h) {return;}
        this._switch(h);
        let path = h.path;
        if(p.event.altKey && this._sel !== null) {path = up(this._sel) ?? this._sel;}
        this._sel = path;
        this._press = {path, x0:x, y0:y};
        this._send({ul:'pick', id:this._cur.id, path:toArr(path)});
        this._draw();
    }

    _move(p)
    {
        if(this._pan)
        {
            const d = this._pan, z = this._view.zoom;
            Object.assign(this._view, {cx:d.cx - (p.x - d.x)/z, cy:d.cy - (p.y - d.y)/z, fit:false});
            this._applyView();
            return;
        }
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
            if(!this._drag && d.path !== '' && Math.hypot(x - d.x0, y - d.y0) > C.DRAG / this._view.zoom) {this._drag = {from:d.path};}
            if(this._drag) {this._drag.at = this._dropAt(x, y, this._drag.from);}
        }
        else {this._hover = this._hitAny(x, y);}
        this._draw();
    }

    _up()
    {
        if(this._pan)
        {
            this._pan = null;
            this.game.canvas.style.cursor = '';
            return;
        }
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
    _label(p, e = this._cur)
    {
        const n = e?.nodes.get(p);
        if(!n) {return '';}
        const t = p === '' && e.kind !== 'template' ? `面板 ${e.id}` : n.type;
        return n.id ? `${t} #${n.id}` : t;
    }

    _draw()
    {
        const g = this._g, k = 1 / this._view.zoom;
        g.clear();
        this._tag.setVisible(false).setScale(k);
        const rect = (b, color, w = 2) => g.lineStyle(w*k, color, 1).strokeRect(b.x - k, b.y - k, b.width + 2*k, b.height + 2*k);
        const tag = (p, b, color, e) => {
            this._tag.setText(this._label(p, e)).setBackgroundColor(`#${color.toString(16).padStart(6, '0')}`);
            this._tag.setPosition(b.x, b.y - this._tag.displayHeight - 2*k).setVisible(true);
        };
        const cb = this._bounds('');
        if(cb) {this._dash(cb.x - 4*k, cb.y - 4*k, cb.width + 8*k, cb.height + 8*k, k);}
        const hv = this._hover;
        const hvSel = hv && hv.e === this._cur && hv.path === this._sel;
        if(hv && !hvSel && !this._drag && !this._rs)
        {
            const b = this._bounds(hv.path, hv.e);
            if(b) {rect(b, C.HOVER, 1); tag(hv.path, b, C.HOVER, hv.e);}
        }
        const sb = this._sel != null && this._bounds(this._sel);
        if(sb)
        {
            rect(sb, C.SEL);
            if(!hv || hvSel || this._drag || this._rs) {tag(this._sel, sb, C.SEL);}
            if(this._resizable(this._sel))
            {
                const r = this._rs;
                const w = r ? r.w : sb.width, h = r ? r.h : sb.height;
                if(r) {g.lineStyle(k, C.SEL, 1).strokeRect(sb.x, sb.y, w, h);}
                const pts = [[sb.x + w, sb.y + h / 2], [sb.x + w / 2, sb.y + h], [sb.x + w, sb.y + h]];
                for(const [x, y] of pts) {g.fillStyle(0xffffff, 1).fillRect(x - 4*k, y - 4*k, 8*k, 8*k).lineStyle(k, 0x000000, 1).strokeRect(x - 4*k, y - 4*k, 8*k, 8*k);}
            }
        }
        const at = this._drag?.at;
        if(at)
        {
            rect(at.box, C.DROP, 1);
            g.lineStyle(4*k, C.DROP, 1).lineBetween(...at.line);
        }
    }

    // 目前面板的淡黃虛線外框
    _dash(x, y, w, h, k)
    {
        const g = this._g, d = C.DASH * k;
        g.lineStyle(k, C.CUR, 0.8);
        const seg = (x0, y0, x1, y1) => {
            const len = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / len, dy = (y1 - y0) / len;
            for(let s = 0; s < len; s += 2 * d) {const e = Math.min(s + d, len); g.lineBetween(x0 + dx*s, y0 + dy*s, x0 + dx*e, y0 + dy*e);}
        };
        seg(x, y, x + w, y); seg(x + w, y, x + w, y + h); seg(x + w, y + h, x, y + h); seg(x, y + h, x, y);
    }
}
