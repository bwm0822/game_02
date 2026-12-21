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
//   路徑段 't'＝進 list 的樣板（list 填出來的列都對到同一個樣板節點，見 _index）
//   這裡 → {ul:'ready'}、{ul:'built', real:[id]}、{ul:'error', msg}、{ul:'info', msg}（狀態列）、
//          {ul:'pick', id, path}（點選；點到別的面板＝切成目前；Alt＝選中的上一層）、{ul:'menu', id, path, x, y}（右鍵，iframe 裡的 client 座標）、
//          load 帶 lib:true＝元件預覽（open 是一個假樣板＝試玩節點；list 照樣板填列、選取釘在根、不能拖／右鍵／放元件）
//          {ul:'move', from, to, index}（目前面板裡拖到容器 to 的第 index 個前面）、{ul:'add', type, to, index}（元件庫拖進來，位置同 move）、{ul:'size', path, size:{width?,height?}}（拉把手）、{ul:'dbl', id, path}（雙擊）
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
// 路徑段 't'＝進 list 的樣板（'2.t'＝第 2 個子節點那個 list 的樣板根、'2.t.0'＝樣板根的第 0 個子節點）
const TPL = 't';
const LIB_MIME = 'application/x-uinode';
const toArr = (s) => s === '' ? [] : s.split('.').map(x => x === TPL ? x : Number(x));
const up = (s) => s === '' ? null : s.includes('.') ? s.slice(0, s.lastIndexOf('.')) : '';
const depth = (s) => s === '' ? 0 : s.split('.').length;
const inside = (s, from) => s === from || s.startsWith(from + '.');
const join = (...a) => a.filter(x => x !== '').join('.');
// 節點在哪一份資料（面板＝''、某個 list 的樣板＝到最後一個 't' 為止）；拖曳不能跨
// rexUI 的父 Sizer（getParentSizer 只有 Sizer 有，文字／圖片沒有）
const parentSizer = (o) => {let p = o.rexContainer?.parent; while(p && !p.isRexSizer) {p = p.rexContainer?.parent;} return p ?? null;};
const docKey =(s) => {const a = s === '' ? [] : s.split('.'), i = a.lastIndexOf(TPL); return i < 0 ? '' : a.slice(0, i + 1).join('.');};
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
        this._selI = 0;             // 選中的是第幾個物件（樣板列：點到的那一列畫實線＋把手，其他列虛線）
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
        this._libDnd();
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
                Object.assign(this, {_open:m.open ?? [], _curId:m.cur ?? null, _sel:m.sel ? m.sel.join('.') : null, _ownerId:m.owner ?? null, _peek:!!m.lib});
                this._build();
                break;
            case 'select': this._pickFromTab(m.path); break;
            case 'cur': this._curId = m.id; this._setCur(this._P.find(e => e.id === m.id) ?? null); this._pickFromTab(m.path); break;
            case 'bg': this._bg = Phaser.Display.Color.HexStringToColor(m.color).color; this._drawScr(); break;
            case 'lang': this._lang(m.code); break;
            case 'zoom': this._zoomAt(m.z, this.scale.width/2, this.scale.height/2); break;
            case 'fit': this._fit(); break;
            case 'view': if(m.fit) {this._fit();} else {Object.assign(this._view, {zoom:m.zoom, cx:m.cx, cy:m.cy, fit:false}); this._applyView();} break;
        }
    }

    // 分頁選的（節點樹／表單）：換了路徑＝框第一列；樣板裡的節點但 list 沒有列＝提示
    _pickFromTab(arr)
    {
        const path = arr ? arr.join('.') : null;
        if(path !== this._sel) {this._selI = 0;}
        this._sel = path;
        if(path !== null && docKey(path) !== '' && this._cur && !this._cur.all.has(path)) {this._send({ul:'info', msg:'這個 list 沒有列，畫面上框不到'});}
        this._draw();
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
        this._pageAt = null;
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
                    if(this._peek) {for(const o of f.getAllChildren().filter(x => x._uiNode?.type === 'list')) {f.fillList(o, Array.from({length:LIST_ROWS}, (_, i)=>i));}}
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
                const e = {kind:o.kind, id:o.id, frame:f, root, objs:new Map(), all:new Map(), nodes:new Map()};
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

    // objs＝路徑→第一個物件、all＝路徑→所有物件（list 填的樣板列一個節點有好幾個，照列的順序）
    // 樣板列的路徑＝list 的路徑＋'t'＋樣板裡的路徑（往上找最近的樣板根，它的父 Sizer 就是 list）
    _index(e, def)
    {
        const pathMap = (d) => {
            const m = new Map();
            const walk = (n, p) => {m.set(n, p.join('.')); (n.children ?? []).forEach((c, i) => walk(c, [...p, i]));};
            walk(d, []);
            return m;
        };
        const own = pathMap(def), tpls = DB.uiTemplates(), tplOf = new Map(), tplPaths = {};
        for(const [id, n] of Object.entries(tpls)) {tplOf.set(n, id);}
        const memo = new Map([[e.root, '']]);
        const pathOf = (o) => {
            if(memo.has(o)) {return memo.get(o);}
            memo.set(o, null);
            let r = null;
            const n = o._uiNode;
            if(own.has(n)) {r = own.get(n);}
            else if(n)
            {
                let row = o;
                while(row && !tplOf.has(row._uiNode)) {row = parentSizer(row);}
                const list = row && parentSizer(row), lp = list ? pathOf(list) : null;
                const id = row && tplOf.get(row._uiNode);
                const tp = id && (tplPaths[id] ??= pathMap(tpls[id])).get(n);
                if(lp !== null && tp !== undefined) {r = join(lp, TPL, tp);}
            }
            memo.set(o, r);
            return r;
        };
        e.objs.set('', e.root);
        e.all.set('', [e.root]);
        for(const o of e.frame.getAllChildren())
        {
            if(o === e.root || !o._uiNode) {continue;}
            const p = pathOf(o);
            if(p === null) {continue;}
            if(!e.objs.has(p)) {e.objs.set(p, o);}
            e.all.set(p, [...(e.all.get(p) ?? []), o]);
            if(!e.nodes.has(p)) {e.nodes.set(p, o._uiNode);}
        }
        for(const [n, p] of own) {e.nodes.set(p, n);}
    }

    // ---------- 命中 ----------
    // i＝第幾個物件（樣板列的第幾列）；沒有那一列＝第一個
    _bounds(p, e = this._cur, i = 0) {const o = e?.all.get(p)?.[i] ?? e?.objs.get(p); return o ? o.getBounds() : null;}

    _isBox(p)
    {
        if(p === '' && this._kind !== 'template') {return true;}
        return !!SCHEMA[this._nodes.get(p)?.type]?.kids;
    }

    // e 裡點到的最深的節點（同深度取後面的）：{path, i}（i＝第幾個物件）；skip＝這個路徑跟底下的不算
    _hitAt(e, x, y, skip = null)
    {
        let best = null;
        if(!e) {return best;}
        for(const [p, list] of e.all)
        {
            if(skip !== null && inside(p, skip)) {continue;}
            list.forEach((o, i) => {
                if(!o.visible || !o.getBounds().contains(x, y)) {return;}
                if(best === null || depth(p) >= depth(best.path)) {best = {path:p, i};}
            });
        }
        return best;
    }

    _hitIn(e, x, y, skip = null) {return this._hitAt(e, x, y, skip)?.path ?? null;}

    _hit(x, y, skip = null) {return this._hitIn(this._cur, x, y, skip);}

    // 所有開著的面板，上面的優先：{e, path, i}
    _hitAny(x, y)
    {
        for(const e of this._stack())
        {
            const h = this._hitAt(e, x, y);
            if(h) {return {e, ...h};}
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
        const b = this._bounds(this._sel, this._cur, this._selI);
        if(!b) {return null;}
        const r = C.HANDLE / this._view.zoom;
        const near = (ax, ay) => Math.abs(x - ax) <= r && Math.abs(y - ay) <= r;
        if(near(b.right, b.bottom)) {return 'rb';}
        if(near(b.right, b.centerY)) {return 'r';}
        if(near(b.centerX, b.bottom)) {return 'b';}
        return null;
    }

    // 拖曳放下的地方（只在目前面板裡）：指著的最深節點往上找到容器，照它的方向用子節點中心算插在第幾個前面
    // 只在 from 那份資料裡（面板／同一個 list 的樣板），樣板列＝在指著的那一列裡算；from＝null（元件庫拖進來）＝指著的那份
    _dropAt(x, y, from)
    {
        const h = this._hitAt(this._cur, x, y, from), key = from === null ? (h ? docKey(h.path) : '') : docKey(from);
        let c = h?.path ?? null;
        while(c !== null && (!this._isBox(c) || docKey(c) !== key)) {c = up(c);}
        if(c === null) {return null;}
        const i = docKey(h.path) === key ? h.i : 0;
        const n = this._nodes.get(c), cb = this._bounds(c, this._cur, i);
        if(n.type === 'overlap')
        {
            const sameParent = from !== null && up(from) === c;
            const child = sameParent ? this._nodes.get(from) : null;
            const dx = sameParent ? (child.offsetX ?? 0) + x - this._press.x0 : x - cb.left;
            const dy = sameParent ? (child.offsetY ?? 0) + y - this._press.y0 : y - cb.top;
            const offset = {offsetX:Math.round(dx), offsetY:Math.round(dy)};
            const index = sameParent ? toArr(from).at(-1) : (n.children ?? []).length;
            return {to:c, index, offset, box:cb, point:{x,y}};
        }
        const vert = n.type === 'tabs' || (n.orientation ?? 'x') === 'y';
        const kids = (n.children ?? []).map((_, k) => join(c, `${k}`)).filter(k => k !== from && this._objs.get(k)?.visible);
        let index = (n.children ?? []).length, before = null;
        for(const k of kids)
        {
            const b = this._bounds(k, this._cur, i);
            if((vert ? y < b.centerY : x < b.centerX)) {index = toArr(k).at(-1); before = b; break;}
        }
        let line;
        if(before) {line = vert ? [before.left, before.top - 2, before.right, before.top - 2] : [before.left - 2, before.top, before.left - 2, before.bottom];}
        else if(kids.length)
        {
            const b = this._bounds(kids.at(-1), this._cur, i);
            line = vert ? [b.left, b.bottom + 2, b.right, b.bottom + 2] : [b.right + 2, b.top, b.right + 2, b.bottom];
        }
        else {line = vert ? [cb.left, cb.centerY, cb.right, cb.centerY] : [cb.centerX, cb.top, cb.centerX, cb.bottom];}
        return {to:c, index, line, box:cb};
    }

    // ---------- 元件庫拖進來（分頁的 HTML 拖放，dataTransfer 帶 LIB_MIME） ----------
    _libPoint(e)
    {
        const r = this.game.canvas.getBoundingClientRect();
        return this.cameras.main.getWorldPoint((e.clientX - r.left) * this.scale.width / r.width, (e.clientY - r.top) * this.scale.height / r.height);
    }

    // 回傳放得下的地方（null＝不能放：狀態列提示一次）
    _libOver(x, y)
    {
        const at = this._peek ? null : this._dropAt(x, y, null);
        if(!at && this._lib?.at !== null) {this._send({ul:'info', msg:this._peek ? '元件預覽中不能放：先離開預覽（Esc）' : this._cur ? '這裡不能放：拖到目前面板裡' : '先打開一個面板或樣板'});}
        this._lib = {at};
        this._draw();
        return at;
    }

    _libDrop(type, x, y)
    {
        const at = this._peek ? null : this._dropAt(x, y, null);
        this._lib = null;
        this._draw();
        if(at && type) {this._send({ul:'add', type, to:toArr(at.to), index:at.index, offset:at.offset});}
        return !!at;
    }

    _libLeave() {if(this._lib) {this._lib = null; this._draw();}}

    _libDnd()
    {
        const cv = this.game.canvas, ok = (e) => e.dataTransfer?.types.includes(LIB_MIME);
        cv.addEventListener('dragover', (e) => {
            if(!ok(e)) {return;}
            const p = this._libPoint(e);
            if(this._libOver(p.x, p.y)) {e.preventDefault(); e.dataTransfer.dropEffect = 'copy';}
        });
        cv.addEventListener('dragleave', () => this._libLeave());
        cv.addEventListener('drop', (e) => {
            if(!ok(e)) {return;}
            e.preventDefault();
            const p = this._libPoint(e);
            this._libDrop(e.dataTransfer.getData(LIB_MIME), p.x, p.y);
        });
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
            if(this._peek) {return;}
            const h = this._hitAny(x, y);
            if(h) {this._switch(h); this._sel = h.path; this._selI = h.i; this._draw(); this._send({ul:'menu', id:h.e.id, path:toArr(h.path), x:p.event.clientX, y:p.event.clientY});}
            return;
        }
        const now = p.downTime ?? performance.now();
        if(this._last && now - this._last.t < C.DBL && Math.hypot(x - this._last.x, y - this._last.y) < near)
        {
            this._last = null;
            const h = this._hitAny(x, y);
            if(h) {this._switch(h); this._selI = h.i; this._send({ul:'dbl', id:h.e.id, path:this._peek ? [] : toArr(h.path)});}
            return;
        }
        this._last = {t:now, x, y};
        const hd = this._handle(x, y);
        if(hd)
        {
            const b = this._bounds(this._sel, this._cur, this._selI);
            this._rs = {path:this._sel, edge:hd, b, x0:x, y0:y, w:b.width, h:b.height};
            return;
        }
        const h = this._hitAny(x, y);
        if(!h) {return;}
        // 元件預覽：畫面上就它一個，選取釘在根、不能拖
        if(this._peek) {this._sel = ''; this._selI = 0; this._draw(); return;}
        this._switch(h);
        let path = h.path;
        if(p.event.altKey && this._sel !== null) {path = up(this._sel) ?? this._sel;}
        else {this._selI = h.i;}
        if(docKey(path) === '') {this._selI = 0;}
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
            if(!this._drag && d.path !== '' && docKey(d.path) !== d.path && Math.hypot(x - d.x0, y - d.y0) > C.DRAG / this._view.zoom) {this._drag = {from:d.path};}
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
            this._send({ul:'move', from:toArr(from), to:toArr(at.to), index:at.index, offset:at.offset});
        }
        this._rs = this._press = this._drag = null;
        this._draw();
    }

    // ---------- 畫 ----------
    _label(p, e = this._cur)
    {
        const n = e?.nodes.get(p);
        if(!n) {return '';}
        const tpl = p !== '' && docKey(p) === p ? `⧉ ${e.nodes.get(up(p))?.item ?? '?'} ` : '';
        const t = p === '' && e.kind !== 'template' ? `面板 ${e.id}` : tpl + n.type;
        return n.id ? `${t} #${n.id}` : t;
    }

    // 選中的節點在 tabs 的某一頁裡＝切到那一頁（只換顯示＋鈕畫成選中，不呼叫面板的 click：帶入角色時面板填資料會碰到 lab 沒有的遊戲狀態）
    _showPage()
    {
        const e = this._cur, s = this._sel;
        if(this._pageAt?.e === e && this._pageAt?.s === s) {return;}
        this._pageAt = {e, s};
        if(!e || !s) {return;}
        const a = s.split('.');
        let changed = false;
        for(let i = 0; i < a.length; i++)
        {
            const parent = a.slice(0, i).join('.'), n = e.nodes.get(parent);
            if(n?.type !== 'tabs' || a[i] === TPL) {continue;}
            const page = n.children?.[Number(a[i])], tabs = e.objs.get(parent);
            const obj = e.objs.get(a.slice(0, i + 1).join('.'));
            if(!page?.id || !tabs?.pickPage || obj?.visible) {continue;}
            tabs.pickPage(page.id, false);
            changed = true;
        }
        if(changed) {e.frame.layout();}
    }

    _draw()
    {
        this._showPage();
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
            const b = this._bounds(hv.path, hv.e, hv.i);
            if(b) {rect(b, C.HOVER, 1); tag(hv.path, b, C.HOVER, hv.e);}
        }
        const all = this._sel != null ? this._cur?.all.get(this._sel) ?? [] : [];
        const si = this._selI < all.length ? this._selI : 0;
        all.forEach((o, i) => {
            if(i === si) {return;}
            const b = o.getBounds();
            this._dash(b.x - k, b.y - k, b.width + 2*k, b.height + 2*k, k, C.SEL, 0.6);
        });
        const sb = this._sel != null && this._bounds(this._sel, this._cur, si);
        // 沒大小的（空容器、spacer）：畫一個淡黃虛線小框標位置
        if(sb && (sb.width < 1 || sb.height < 1)) {this._dash(sb.centerX - 8, sb.centerY - 8, 16, 16, k, C.SEL, 0.8);}
        else if(sb)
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
        const at = (this._drag ?? this._lib)?.at;
        if(at)
        {
            rect(at.box, C.DROP, 1);
            if(at.point) {g.fillStyle(C.DROP, 1).fillCircle(at.point.x, at.point.y, 4*k);}
            else {g.lineStyle(4*k, C.DROP, 1).lineBetween(...at.line);}
        }
    }

    // 虛線框：預設＝目前面板的淡黃外框；樣板的其他列也用它
    _dash(x, y, w, h, k, color = C.CUR, alpha = 0.8)
    {
        const g = this._g, d = C.DASH * k;
        g.lineStyle(k, color, alpha);
        const seg = (x0, y0, x1, y1) => {
            const len = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / len, dy = (y1 - y0) / len;
            for(let s = 0; s < len; s += 2 * d) {const e = Math.min(s + d, len); g.lineBetween(x0 + dx*s, y0 + dy*s, x0 + dx*e, y0 + dy*e);}
        };
        seg(x, y, x + w, y); seg(x + w, y, x + w, y + h); seg(x + w, y + h, x, y + h); seg(x, y + h, x, y);
    }
}
