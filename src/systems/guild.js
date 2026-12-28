import DB from '../data/db.js'
import Record from '../infra/record.js'
import Quality from './quality.js'
import TimeSystem from './time.js'
import Org from './org.js'
import {exec, evalCond} from './script.js'
import {needKind} from '../data/requestcheck.js'
import Ui from '../ui/uicommon.js'
import {GM, UI} from '../core/setting.js'
import {T, dlog} from '../core/debug.js'

//--------------------------------------------------
// 組織的委託(request.json，docs/guild.md)：每天早上換布告、接、做、回櫃台回報、過期／放棄失敗
//  存檔 Record.game.guild = {day, board:{<org>:[id]}, active:[{id, at, kills, sent}], done:{id:n}}
//  照時間補算(TimeSystem 每次前進、進地圖 start 都呼叫 refresh)，不靠背景管理員；睡好幾天只換一次布告
//  request.json 拿掉的 id(mod)讀檔時當作不存在
//--------------------------------------------------
const DAY = 1440;
const RESET = 6 * 60;       // 每天 6:00 換布告

const _now = ()=>TimeSystem.toTotalMinutes(TimeSystem.time);
const _day = (t)=>Math.floor((t - RESET) / DAY);
const _popup = (msg)=>Ui.get(UI.TAG.POPUP)?.push(msg);

export default class Guild
{
    static rand = Math.random;      // 測試換掉它來固定抽到的委託

    static get state() {return Record.game.guild ??= {day:null, board:{}, active:[], done:{}};}

    static onTime() {this.refresh();}

    // 過期的判失敗；跨過早上 6:00 就重抽所有組織的布告(進行中的不動)；有換回傳 true
    static refresh()
    {
        this._expire();
        const st = this.state, d = _day(_now());
        if(st.day === d) {return false;}
        st.day = d;
        for(const org of Object.keys(DB.orgs())) {st.board[org] = this._draw(org);}
        dlog(T.STORY)(`[guild] day ${d}`, st.board);
        return true;
    }

    // 照權重不重複抽 boardSize 張：同組織、沒在進行中、repeat:false 做過的不抽、等級夠(沒入會照第一級)、if 成立
    static _draw(org)
    {
        const st = this.state, lv = Math.max(1, Org.level(org));
        const pool = Object.entries(DB.requests()).filter(([id, r])=>r.org === org
            && !st.active.some(a=>a.id === id)
            && !(r.repeat === false && st.done[id])
            && (r.rank === undefined || Org.levelOf(org, r.rank) <= lv)
            && evalCond(r.if));
        const out = [];
        for(let n = Org.boardSize(org); n > 0 && pool.length; n--)
        {
            const total = pool.reduce((s, [, r])=>s + (r.w ?? 1), 0);
            let x = this.rand() * total, i = 0;
            while(i < pool.length - 1 && (x -= pool[i][1].w ?? 1) >= 0) {i++;}
            out.push(pool.splice(i, 1)[0][0]);
        }
        return out;
    }

    static board(org) {return (this.state.board[org] ?? []).filter(id=>DB.request(id));}

    static active(org) {return this.state.active.filter(a=>DB.request(a.id) && (!org || DB.request(a.id).org === org));}

    static _entry(id) {return this.state.active.find(a=>a.id === id && DB.request(id));}

    static deadline(id)
    {
        const a = this._entry(id);
        return a ? a.at + DB.request(id).days * DAY : null;
    }

    // 接受：要入會、在布告上、沒超過進行中上限；跑腿型這時把要送的東西給玩家；成功回傳 null，否則回傳原因(local key)
    static accept(id)
    {
        const r = DB.request(id);
        if(!r) {return '_guild_not_on_board';}
        if(!Org.isMember(r.org)) {return '_guild_not_member';}
        if(!this.board(r.org).includes(id)) {return '_guild_not_on_board';}
        if(this.active(r.org).length >= Org.activeMax(r.org)) {return '_guild_full';}
        const st = this.state;
        st.board[r.org] = st.board[r.org].filter(b=>b !== id);
        st.active.push({id, at:_now(), kills:{}, sent:false});
        const d = r.need.deliver;
        if(d) {GM.player.reward(Object.entries(d.items).map(([iid, count])=>({type:'item', id:iid, count})));}
        return null;
    }

    static _count(id) {return GM.player.queryItem(itm=>itm.id === id).reduce((s, itm)=>s + itm.count, 0);}

    // 進度：{kind, list:[{id, have, n}], ok}；跑腿的 list 是要送的東西(送達前看包包、送達後算滿)
    static progress(id)
    {
        const r = DB.request(id), a = this._entry(id);
        if(!r || !a) {return null;}
        const kind = needKind(r);
        let list;
        if(kind === 'item') {list = Object.entries(r.need.item).map(([iid, n])=>({id:iid, n, have:Math.min(n, this._count(iid))}));}
        else if(kind === 'kill') {list = Object.entries(r.need.kill).map(([t, n])=>({id:t, n, have:Math.min(n, a.kills[t] ?? 0)}));}
        else {list = Object.entries(r.need.deliver.items).map(([iid, n])=>({id:iid, n, have:a.sent ? n : Math.min(n, this._count(iid))}));}
        const ok = kind === 'deliver' ? a.sent : list.every(e=>e.have >= e.n);
        return {kind, list, ok};
    }

    static canSubmit(id) {return !!this.progress(id)?.ok;}

    // 回報(櫃台)：交貨型這時才扣東西；給金幣／道具／好感／點數／經驗＋do 指令；回傳 {ups:升到的等級[]}，做不到回傳原因(local key)
    static submit(id)
    {
        const r = DB.request(id);
        if(!this.canSubmit(id)) {return '_guild_not_ready';}
        if(r.need.item) {for(const [iid, count] of Object.entries(r.need.item)) {GM.player.consumeItem({id:iid, count});}}
        const st = this.state;
        st.active = st.active.filter(a=>a.id !== id);
        st.done[id] = (st.done[id] ?? 0) + 1;
        const rw = r.reward ?? {};
        const list = [...(rw.gold ? [{type:'gold', count:rw.gold}] : []),
                      ...Object.entries(rw.items ?? {}).map(([iid, count])=>({type:'item', id:iid, count}))];
        if(list.length) {GM.player.reward(list);}
        if(rw.favor)
        {
            const who = r.need.deliver?.to ?? r.who;
            Quality.set(`${who}.favor`, Math.min(100, Number(Quality.get(`${who}.favor`)) + rw.favor));
        }
        GM.player.gainExp?.(rw.exp);
        exec(rw.do);
        return {ups: rw.pts ? Org.addPts(r.org, rw.pts) : []};
    }

    static abandon(id)
    {
        const a = this._entry(id);
        if(a) {this._fail(a);}
    }

    // 失敗：收回還在包包裡的跑腿東西＋扣組織點數(org.json 的 fail，預設 5)
    static _fail(a)
    {
        const r = DB.request(a.id), st = this.state;
        st.active = st.active.filter(e=>e !== a);
        const d = r.need.deliver;
        if(d && !a.sent) {for(const [iid, n] of Object.entries(d.items)) {GM.player.consumeItem({id:iid, count:Math.min(n, this._count(iid))});}}
        Org.addPts(r.org, -(DB.org(r.org)?.fail ?? 5));
    }

    static _expire()
    {
        const now = _now();
        for(const a of this.active())
        {
            if(now < this.deadline(a.id)) {continue;}
            this._fail(a);
            _popup('_guild_expired'.lab({req:DB.request(a.id).lab}));
        }
    }

    // 跑腿：跟收件人對話時能送哪些委託(還沒送、東西帶夠)
    static deliverable(npc)
    {
        return this.active().filter(a=>{
            const d = DB.request(a.id).need.deliver;
            return d?.to === npc && !a.sent && Object.entries(d.items).every(([iid, n])=>this._count(iid) >= n);
        }).map(a=>a.id);
    }

    static deliver(id)
    {
        const a = this._entry(id), d = DB.request(id)?.need.deliver;
        if(!a || !d || a.sent) {return false;}
        if(!Object.entries(d.items).every(([iid, n])=>this._count(iid) >= n)) {return false;}
        for(const [iid, count] of Object.entries(d.items)) {GM.player.consumeItem({id:iid, count});}
        a.sent = true;
        return true;
    }

    // 討伐：只算玩家親手殺的(attacker)，id 或 @群組(qid)對得上就 +1
    static onKill(id, group, attacker)
    {
        if(!attacker || attacker !== GM.player) {return;}
        for(const a of this.active())
        {
            const kill = DB.request(a.id).need.kill;
            if(!kill) {continue;}
            for(const t of Object.keys(kill))
            {
                if(t === id || (group && t === `@${group}`)) {a.kills[t] = (a.kills[t] ?? 0) + 1;}
            }
        }
    }
}
