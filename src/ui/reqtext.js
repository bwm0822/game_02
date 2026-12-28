import DB from '../data/db.js'
import Guild from '../systems/guild.js'
import TimeSystem from '../systems/time.js'

// 委託的顯示文字（UiBoard 卡片、任務頁「委託」段共用）；posted＝布告（還沒接），否則照進行中的進度
const _lab = (id)=>DB.item(id)?.lab || id;
export const roleName = (id)=>DB.role(id)?.lab || id;
const _items = (m)=>Object.entries(m).map(([id, n])=>`${_lab(id)} x${n}`).join('、');
const _target = (t)=>t.startsWith('@') ? t.slice(1) : roleName(t);

export function needText(id, posted)
{
    const r = DB.request(id);
    if(posted)
    {
        if(r.need.item) {return _items(r.need.item);}
        if(r.need.kill) {return Object.entries(r.need.kill).map(([t, n])=>`${'board_kill'.lab()} ${_target(t)} x${n}`).join('、');}
        return `${'board_deliver_to'.lab({who:roleName(r.need.deliver.to)})}：${_items(r.need.deliver.items)}`;
    }
    const p = Guild.progress(id);
    if(p.kind === 'deliver')
    {
        const a = Guild.active().find(e=>e.id === id);
        return `${'board_deliver_to'.lab({who:roleName(r.need.deliver.to)})}：${_items(r.need.deliver.items)}`
             + (a?.sent ? `  [color=#80ff80]${'board_delivered'.lab()}[/color]` : '');
    }
    const color = (e)=>e.have >= e.n ? '#80ff80' : '#ffffff';
    const name = (e)=>p.kind === 'kill' ? `${'board_kill'.lab()} ${_target(e.id)}` : _lab(e.id);
    return p.list.map(e=>`${name(e)} [color=${color(e)}]${e.have}/${e.n}[/color]`).join('、');
}

export function rewardText(id)
{
    const r = DB.request(id), rw = r.reward ?? {}, out = [];
    if(rw.gold) {out.push(`${rw.gold} ${'gold'.lab()}`);}
    if(rw.exp) {out.push(`${'exp'.lab()} ${rw.exp}`);}
    if(rw.pts) {out.push(`${'board_pts'.lab()} ${rw.pts}`);}
    if(rw.favor) {out.push(`${roleName(r.need.deliver?.to ?? r.who)} ${'board_favor'.lab()} +${rw.favor}`);}
    if(rw.items) {out.push(_items(rw.items));}
    return out.join('、');
}

export function timeText(id, posted)
{
    if(posted) {return 'board_days'.lab({n:DB.request(id).days});}
    const left = Math.max(0, Guild.deadline(id) - TimeSystem.toTotalMinutes(TimeSystem.time));
    return 'board_left'.lab({d:Math.floor(left / 1440), h:Math.floor(left % 1440 / 60)});
}
