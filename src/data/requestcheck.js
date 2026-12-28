// org.json／request.json 的靜態檢查（scripts/request.js 用，純函式）；回傳 [{level:'error'|'warn', where, msg}]
// 格式見 docs/guild.md §2
import {condNames} from './storycheck.js'

// need 只能一種：item（交貨）／kill（討伐）／deliver（跑腿）
export const NEED_KINDS = ['item', 'kill', 'deliver'];

export const needKind = (r)=>NEED_KINDS.find(k=>r?.need?.[k]);

const posInt = (v)=>Number.isInteger(v) && v > 0;
const num = (v)=>typeof v === 'number' && Number.isFinite(v);

// story.json 的 spawns 群組名（need.kill 的 @群組）
export function spawnGroups(story)
{
    return new Set(Object.values(story?.lines ?? {}).flatMap(l=>Object.keys(l.spawns ?? {})));
}

export function checkOrgs(orgs, {items={}, roles={}, qualities={}}={})
{
    const out = [];
    const report = (level, where, msg)=>out.push({level, where, msg});
    const KEYS = new Set(['lab', 'staff', 'board', 'active', 'fail', 'ranks']);
    const RKEYS = new Set(['id', 'lab', 'pts', 'gift', 'board', 'active']);
    for(const [id, o] of Object.entries(orgs ?? {}))
    {
        const where = `org.json ${id}`;
        if(!/^[a-z][\w]*$/.test(id)) {report('error', where, 'id 只能用小寫英數字、_（quality 會用 <id>.rank）');}
        if(!o.lab) {report('error', where, '缺 lab（組織名）');}
        if(!o.staff) {report('error', where, '缺 staff（櫃台人員）');}
        else if(!roles[o.staff]) {report('error', where, `staff ${o.staff} 不在 role.json`);}
        for(const k of ['board', 'active']) {if(o[k] !== undefined && !posInt(o[k])) {report('error', where, `${k} 要是正整數（${o[k]}）`);}}
        if(o.fail !== undefined && !(num(o.fail) && o.fail >= 0)) {report('error', where, `fail 要是 ≥0 的數字（${o.fail}）`);}
        for(const q of [`${id}.rank`, `${id}.pts`]) {if(!(q in qualities)) {report('warn', where, `story.json 的 qualities 沒宣告 ${q}（劇情條件用不到）`);}}

        const ranks = o.ranks ?? [];
        if(!ranks.length) {report('error', where, '缺 ranks（至少一級）');}
        const ids = new Set();
        ranks.forEach((r, i)=>{
            const rw = `${where} ranks[${i}]`;
            if(!r.id) {report('error', rw, '缺 id');}
            else if(ids.has(r.id)) {report('error', rw, `id ${r.id} 重複`);}
            ids.add(r.id);
            if(!r.lab) {report('error', rw, '缺 lab（職銜）');}
            if(!(num(r.pts) && r.pts >= 0)) {report('error', rw, `pts 要是 ≥0 的數字（${r.pts}）`);}
            else if(i === 0 && r.pts !== 0) {report('warn', rw, '第一級 pts 不是 0（入會就是第一級）');}
            else if(i > 0 && !(r.pts > ranks[i-1].pts)) {report('error', rw, 'pts 要比上一級大');}
            for(const [gid, n] of Object.entries(r.gift ?? {}))
            {
                if(gid !== 'gold' && !items[gid]) {report('error', rw, `gift ${gid} 不在 item.json`);}
                if(!posInt(n)) {report('error', rw, `gift ${gid} 的數量要是正整數（${n}）`);}
            }
            for(const k of ['board', 'active']) {if(r[k] !== undefined && !posInt(r[k])) {report('error', rw, `${k} 要是正整數（${r[k]}）`);}}
            for(const k of Object.keys(r)) {if(!RKEYS.has(k)) {report('warn', rw, `不認識的欄位 ${k}`);}}
        });
        for(const k of Object.keys(o)) {if(!KEYS.has(k)) {report('warn', where, `不認識的欄位 ${k}`);}}
    }
    return out;
}

export function checkRequests(requests, {orgs={}, items={}, roles={}, qualities={}, groups=new Set()}={})
{
    const out = [];
    const report = (level, where, msg)=>out.push({level, where, msg});
    const KEYS = new Set(['org', 'who', 'rank', 'w', 'days', 'if', 'repeat', 'lab', 'des', 'need', 'reward']);
    const RWKEYS = new Set(['gold', 'pts', 'exp', 'items', 'favor', 'do']);
    const itemMap = (where, what, m)=>{
        const es = Object.entries(m ?? {});
        if(!es.length) {report('error', where, `${what} 是空的`);}
        for(const [id, n] of es)
        {
            if(!items[id]) {report('error', where, `${what} ${id} 不在 item.json`);}
            if(!posInt(n)) {report('error', where, `${what} ${id} 的數量要是正整數（${n}）`);}
        }
    };
    const role = (where, what, id)=>{
        if(!id) {report('error', where, `缺 ${what}`);}
        else if(!roles[id]) {report('error', where, `${what} ${id} 不在 role.json`);}
    };

    for(const [id, r] of Object.entries(requests ?? {}))
    {
        const where = `request.json ${id}`;
        if(!/^[\w-]+$/.test(id)) {report('error', where, 'id 只能用英數字、_、-');}
        const org = orgs[r.org];
        if(!r.org) {report('error', where, '缺 org');}
        else if(!org) {report('error', where, `org ${r.org} 不在 org.json`);}
        role(where, 'who', r.who);
        if(org && r.rank !== undefined && !(org.ranks ?? []).some(k=>k.id === r.rank)) {report('error', where, `rank ${r.rank} 不是 ${r.org} 的等級`);}
        if(r.w !== undefined && !(num(r.w) && r.w > 0)) {report('error', where, `w 要是正數（${r.w}）`);}
        if(!posInt(r.days)) {report('error', where, `days 要是正整數（${r.days}）`);}
        if(r.repeat !== undefined && r.repeat !== false) {report('warn', where, 'repeat 只有寫 false 才有作用');}
        if(!r.lab) {report('error', where, '缺 lab');}

        const kinds = NEED_KINDS.filter(k=>r.need?.[k]);
        if(kinds.length !== 1) {report('error', where, `need 要剛好一種（${NEED_KINDS.join('／')}），現在 ${kinds.join('、') || '沒有'}`);}
        if(r.need?.item) {itemMap(where, 'need.item', r.need.item);}
        if(r.need?.kill)
        {
            const es = Object.entries(r.need.kill);
            if(!es.length) {report('error', where, 'need.kill 是空的');}
            for(const [t, n] of es)
            {
                if(t.startsWith('@')) {if(!groups.has(t.slice(1))) {report('error', where, `need.kill ${t} 不是 story.json spawns 的群組`);}}
                else if(!roles[t]) {report('error', where, `need.kill ${t} 不在 role.json`);}
                if(!posInt(n)) {report('error', where, `need.kill ${t} 的數量要是正整數（${n}）`);}
            }
        }
        if(r.need?.deliver)
        {
            role(where, 'need.deliver.to', r.need.deliver.to);
            itemMap(where, 'need.deliver.items', r.need.deliver.items);
        }
        for(const k of Object.keys(r.need ?? {})) {if(!NEED_KINDS.includes(k)) {report('warn', where, `need 不認識的欄位 ${k}`);}}

        const rw = r.reward ?? {};
        if(!r.reward) {report('warn', where, '沒寫 reward');}
        for(const k of ['gold', 'pts', 'exp', 'favor']) {if(rw[k] !== undefined && !posInt(rw[k])) {report('error', where, `reward.${k} 要是正整數（${rw[k]}）`);}}
        if(rw.items) {itemMap(where, 'reward.items', rw.items);}
        if(rw.do !== undefined && !Array.isArray(rw.do)) {report('error', where, 'reward.do 要是指令陣列');}
        for(const k of Object.keys(rw)) {if(!RWKEYS.has(k)) {report('warn', where, `reward 不認識的欄位 ${k}`);}}

        if(r.if !== undefined)
        {
            for(const name of condNames(r.if))
            {
                if(/^item:/.test(name) || name === 'gold') {continue;}
                if(!(name in qualities) && !qualities[`${name.split('.')[0]}.*`]) {report('error', where, `if 用到 ${name}，story.json 的 qualities 沒宣告`);}
            }
        }
        for(const k of Object.keys(r)) {if(!KEYS.has(k)) {report('warn', where, `不認識的欄位 ${k}`);}}
    }
    return out;
}
