import Com from './com.js'
import {GM} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
import Record from '../infra/record.js'
import NavGraph from '../core/navgraph.js'
import {parseAt, patrolTrip, patrolAt} from '../data/schedplan.js'
import Story from '../systems/story.js'
import {T,dlog} from '../core/debug.js'
import DB from '../data/db.js'
const _tag = 'schedule';

// do 是 work.json 的一筆(DB.work)＝要用的 prefab kind：到點後找目的地 range 格內最近的一個(_target)，走過去、op('use')、有 tool 就拿、有 anim 就每 every ms 揮一下

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : schedule
// 功能 : NPC 在玩家所在地圖時，照抽象狀態(Record.game.schedule[id]，由 ScheduleManager 維護)走路線、
//        到達節點時回寫狀態；要穿過 port 到別張圖時把自己移除，交回 ScheduleManager 在背景推進
//--------------------------------------------------
export class COM_Schedule extends Com
{
    get tag() {return _tag;}   // 回傳元件的標籤

    // 每次都從 Record 讀：ScheduleManager 重建狀態時會整個換掉物件
    get st() {return Record.game.schedule?.[this.ctx.bb.id];}

    get now() {return TimeSystem.toTotalMinutes(TimeSystem.time);}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    // at 目的地(格子)沒有物件，給一個只有 getPts 的替身；同一格回傳同一個，bb.go 比較才不會一直換
    _spot(key, at)
    {
        const{scene}=this.ctx;
        this._spots ??= {};
        return this._spots[key] ??= {getPts:()=>[scene.map.tileToWorld(at[0], at[1])], emit(){}};
    }

    _go(key)
    {
        const{scene}=this.ctx;
        if(NavGraph.mapOf(key)!==scene.mapName) {return null;}
        const at = parseAt(NavGraph.nameOf(key));
        if(at) {return this._spot(key, at);}
        const go = scene.named[NavGraph.nameOf(key)];
        if(!go) {console.warn(`[COM_Schedule] ${this.ctx.bb.id} 的作息節點 ${key} 不在地圖上，navgraph.json 可能過期了`);}
        return go;
    }

    // 抵達目的地後的活動：作息有寫 do 就用 do(idle=站著)，沒寫就用目的地物件預設的 act
    _doAct(go)
    {
        const{root,bb}=this.ctx;
        const act = bb.meta.schedule[this.st.i]?.do ?? go.act;
        if(DB.work(act)) {this._doWork(go, act); return;}
        // ENTER 是玩家切換場景用的(COM_Port 會送 'scene')，NPC 過 port 走的是路網，不能觸發
        if(act && act!=='idle' && act!==GM.ENTER) {go.emit(act, root);}
    }

    // 這點沒人(isStandable：角色站著那格 weight≥BLOCK)，或就是自己站的那格
    _free(p)
    {
        const{root,scene}=this.ctx, map = scene.map;
        const [a,b] = map.worldToTile(p.x, p.y), [c,d] = map.worldToTile(root.x, root.y);
        return (a===c && b===d) || map.isStandable(p);
    }

    // 物件某一個互動點的替身：bb.go／_work 用它，尋路、isAt 只認那一點；同物件同一格回傳同一個
    _seat(o, p)
    {
        this._seats ??= new WeakMap();
        if(!this._seats.has(o)) {this._seats.set(o, {});}
        const m = this._seats.get(o), k = this.ctx.scene.map.worldToTile(p.x, p.y).join();
        return m[k] ??= {obj:o, kind:o.kind, get pos() {return o.pos;}, get scene() {return o.scene;}, get act() {return o.act;},
                         getPts:()=>[p], ops:()=>o.ops?.() ?? [], op:(id)=>o.op?.(id), emit:(...a)=>o.emit(...a)};
    }

    // 目的地 range 格內最近、還有空互動點的 kind 類物件(go 本身算在內)，回傳那一點的替身；都滿/沒有＝null
    // go 已經是替身而且那點還空著(或自己站著)就是它
    _target(go, kind)
    {
        if(!go) {return null;}
        if(go.obj) {if(this._free(go.getPts()[0])) {return go;} go = go.obj;}
        const{root,scene}=this.ctx;
        const p = go.pos, r = DB.work(kind).range * GM.TILE_W;
        const dist = (o)=>Math.max(Math.abs(o.pos.x-p.x), Math.abs(o.pos.y-p.y));
        const list = Object.values(scene.gos).filter(o=>o.kind===kind && o!==go && dist(o)<=r).sort((a,b)=>dist(a)-dist(b));
        if(go.kind===kind) {list.unshift(go);}
        const far = (q)=>Math.abs(q.x-root.x) + Math.abs(q.y-root.y);
        for(const o of list)
        {
            const pt = o.getPts(root).filter(q=>this._free(q)).sort((a,b)=>far(a)-far(b))[0];
            if(pt) {return this._seat(o, pt);}
        }
        return null;
    }

    _doWork(go, kind)
    {
        const{root,bb}=this.ctx;
        const t = this._target(go, kind);
        if(!t)
        {
            if(this._noTarget!==go) {this._noTarget = go; dlog(T.WARN)(`[COM_Schedule] ${bb.id} 的 do:${kind} 在 ${DB.work(kind).range} 格內沒有 kind=${kind} 的物件或都滿了`);}
            return;
        }
        if(t!==go) {bb.go = t; root.clearPath?.(); return;}   // 先走過去
        this._startWork(t, kind);
    }

    // prefab 沒有這個操作(或已經是那個狀態)就不做
    _op(t, id) {if(t.ops?.().includes(id)) {t.op(id);}}

    _startWork(t, kind)
    {
        const{root,scene}=this.ctx;
        if(this._work?.target===t) {return;}
        this._stopWork(false);
        const w = DB.work(kind);
        if(w.face!==false) {root.face?.(t.pos);}
        this._op(t, 'use');
        const putDown = w.tool ? root.hold?.(w.tool) : null;
        const timer = (w.anim || w.tool) ? scene.time.addEvent({delay:w.every ?? 1000, loop:true, callback:()=>this._swing()}) : null;
        this._work = {target:t, kind, putDown, timer};
    }

    // 即時揮一下，不綁回合；被別的行為帶走(bb.go 換掉，例如戰鬥)＝停手放下工具，不 unuse，回來再重新開始
    _swing()
    {
        const{root,bb}=this.ctx;
        const w = this._work;
        if(!w) {return;}
        if(!root.scene || !w.target.scene) {w.timer?.remove(); this._work = null; return;}
        if(bb.go!==w.target || bb.sta===GM.ST.DEATH || !root.isAt(w.target)) {this._stopWork(false); return;}
        if(Story.busyWith(root)) {return;}
        const wk = DB.work(w.kind);
        if(!wk.anim) {return;}
        if(wk.face!==false) {root.face?.(w.target.pos);}
        root.anim_play?.(wk.anim, w.target.pos);
    }

    _stopWork(close)
    {
        const w = this._work;
        if(!w) {return;}
        this._work = null;
        w.timer?.remove();
        if(this.ctx.root.scene) {w.putDown?.();}
        if(close && w.target.scene) {this._op(w.target, 'unuse');}
    }

    get _sh() {return this.ctx.bb.meta.schedule[this.st.i];}

    get _patrolling() {return !this.st.path.length && this._sh?.do==='patrol';}

    // 從 from 往 to 走了 taken 步的位置
    _walkPos(from, to, taken)
    {
        const{root,ept}=this.ctx;
        const sp = ept(from);
        if(taken<=0) {return sp;}
        const path = root.getPath?.(sp, to.getPts(root));
        const pts = path?.pts ?? [];
        return pts.length ? pts[Math.min(taken, pts.length)-1] : sp;
    }

    // 巡邏：抵達入口(go)後，依 patrolTrip() 的路點走（模式見 schedplan.js），每個路點停 wait 回合；一次／單向走完停在終點(_pi===pts.length)
    // 實體化時依「抵達入口後經過的時間」推算走到哪；之後被拖住就晚到，不重新推算
    _initPatrol()
    {
        const{root}=this.ctx;
        const st = this.st, sh = this._sh, k = (name)=>`${sh.map}:${name}`;
        this._pi = 0;
        this._wait = 0;
        this._patrolI = st.i;

        const e = Math.max(0, this.now - (st.at ?? this.now));
        const r = patrolAt(sh, e, (a,b)=>NavGraph.cost(k(a), k(b)));
        if(!r) {return;}
        const from = this._go(k(r.a)), to = r.kind==='walk' ? this._go(k(r.b)) : from;
        if(!from || !to) {return;}
        this._pi = r.pi;
        this._wait = r.kind==='wait' ? r.left : 0;
        root.updatePos?.(this._walkPos(from.getPts(root)[0], to, r.kind==='walk' ? r.e : 0));
    }

    async _patrol()
    {
        const{root,bb}=this.ctx;
        const sh = this._sh;
        const {pts, repeat} = patrolTrip(sh);
        if(this._patrolI!==this.st.i) {this._pi = 0; this._wait = 0; this._patrolI = this.st.i;}
        this._key = null;

        if(this._pi>=pts.length) {return;}
        if(this._wait>0) {this._wait--; return;}

        const go = this._go(`${sh.map}:${pts[this._pi]}`);
        if(!go) {return;}
        if(bb.go!==go) {bb.go = go; root.clearPath?.();}

        if(root.isAt(go))
        {
            this._wait = sh.wait ?? 0;
            this._pi = repeat ? (this._pi+1) % pts.length : this._pi+1;
            root.clearPath?.();
        }
        else if(bb.path) {await root.cmd_move();}
        else {root.findPath?.({ent:go});}
    }

    // 實體化時的位置：停留中 → 目的地；移動中 → 從起點(或上次交棒的位置)往下一個節點走了幾步
    _init()
    {
        const{root,ept}=this.ctx;
        const st = this.st;
        const node = this._go(st.node);

        if(!st.path.length)
        {
            if(!node) {return;}
            if(this._patrolling) {this._initPatrol(); return;}
            const kind = DB.work(this._sh?.do) ? this._sh.do : null;
            const t = kind && this._target(node, kind);
            root.updatePos?.(ept((t ?? node).getPts(root)[0]));
            if(t) {this.ctx.bb.go = t; this._key = this.st.node;}
            this._doAct(t ?? node);
            return;
        }

        const next = this._go(st.path[0]);
        if(!next) {return;}
        const sp = ept(st.pos ?? node?.getPts(root)[0] ?? next.getPts(root)[0]);
        const path = root.getPath?.(sp, next.getPts(root));
        const total = path?.pts?.length ?? 0;
        const taken = Math.max(0, Math.min(total, total - (st.eta - this.now)));
        root.updatePos?.(taken===0 ? sp : path.pts[taken-1]);
    }

    async _update()
    {
        const{root,bb}=this.ctx;
        const st = this.st;
        if(!st || st.dead) {return;}
        dlog(T.SCH,root.id)('updateSch', st);

        if(st.path.length && bb.sta===GM.ST.SLEEP) {root.wake?.();}
        if(bb.sta===GM.ST.SLEEP) {return;}
        if(st.path.length) {this._stopWork(true);}      // 要出發了：放下工具、unuse
        if(this._patrolling) {await this._patrol(); return;}

        const key = st.path[0] ?? st.node;
        const kind = !st.path.length && DB.work(this._sh?.do) ? this._sh.do : null;
        if(key!==this._key || !bb.go)       // 其他行為(例如攻擊)會清掉 bb.go
        {
            this._key = key;
            bb.go = this._go(key);
            if(kind) {bb.go = this._target(bb.go, kind) ?? bb.go;}   // 用到一半被打斷：直接回那個物件，不用先繞回目的地
            root.clearPath?.();
        }
        // 要重找路時順便看位子：先到先坐，走到旁邊才發現被坐走(move 停在旁邊、清路徑)＝換一個；之前全滿＝看有沒有空出來
        else if(kind && !bb.path && !root.isAt(bb.go)) {bb.go = this._target(bb.go, kind) ?? this._go(key);}
        if(!bb.go) {return;}

        if(root.isAt(bb.go))
        {
            if(!st.path.length) {this._doAct(bb.go); return;}

            st.node = st.path.shift();
            delete st.pos;
            if(!st.path.length) {st.at = this.now;}
            const next = st.path[0];
            if(next && NavGraph.mapOf(next)!==NavGraph.mapOf(st.node))
            {
                st.eta = this.now + NavGraph.cost(st.node, next);
                root.exit();
            }
        }
        else
        {
            if(bb.path) {await root.cmd_move();}
            else {root.findPath?.({ent:bb.go});}
        }
    }

    _ondead()
    {
        const st = this.st;
        if(st) {st.dead = true;}
        this._stopWork(true);
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        const{bb}=this.ctx;

        // 如果沒有 schedule，就離開
        if(!bb.meta.schedule || !this.st) {return;}

        // 初始化
        this._init();

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.updateSch = this._update.bind(this);
        root.stopSchWork = ()=>this._stopWork(true);

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.ONDEAD, this._ondead.bind(this));
    }

    // 玩家離開地圖時 NPC 還在路上：記下位置跟剩下的步數，交給 ScheduleManager 在背景接著走
    save()
    {
        const{root}=this.ctx;
        const st = this.st;
        if(!st || st.dead || !st.path.length) {return;}
        const next = this._go(st.path[0]);
        if(!next) {return;}
        const path = root.getPath?.(root.pos, next.getPts(root));
        st.pos = root.pos;
        st.eta = this.now + (path?.pts?.length ?? 0);
    }
}
