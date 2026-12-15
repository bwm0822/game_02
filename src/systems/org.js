import Quality from './quality.js'
import DB from '../data/db.js'
import {tr} from '../infra/lang.js'
import {GM} from '../core/setting.js'

//--------------------------------------------------
// 可加入的組織(org.json，docs/guild-plan.md)：入會、點數、升級、職銜
//  狀態全在 quality：<org>.rank＝第幾級(0＝沒入會、1＝ranks[0])、<org>.pts＝累積點數
//  等級只升不降：失敗扣點數不會掉級
//--------------------------------------------------
export default class Org
{
    static ranks(org) {return DB.org(org)?.ranks ?? [];}

    static level(org) {return Number(Quality.get(`${org}.rank`)) || 0;}

    static isMember(org) {return this.level(org) > 0;}

    static pts(org) {return Number(Quality.get(`${org}.pts`)) || 0;}

    // 目前那一級(ranks 的一筆)，沒入會＝null
    static rank(org) {return this.ranks(org)[this.level(org) - 1] ?? null;}

    // 等級 id 是第幾級(1 起算)，查不到＝第 1 級
    static levelOf(org, rankId) {return Math.max(1, this.ranks(org).findIndex(r=>r.id === rankId) + 1);}

    static title(org)
    {
        const r = this.rank(org);
        return r ? tr(`org.${org}`, r.lab) : '';
    }

    // 布告張數／進行中上限：組織的基本值＋已達到的每一級加的
    static _sum(org, key)
    {
        const o = DB.org(org);
        return (o?.[key] ?? 3) + this.ranks(org).slice(0, this.level(org)).reduce((s, r)=>s + (r[key] ?? 0), 0);
    }

    static boardSize(org) {return this._sum(org, 'board');}

    static activeMax(org) {return this._sum(org, 'active');}

    static join(org)
    {
        if(!DB.org(org) || this.isMember(org)) {return false;}
        Quality.set(`${org}.rank`, 1);
        return true;
    }

    // 加減點數(不會小於 0)；加到門檻就升級＋給禮物，回傳這次升到的每一級(ranks 的筆)
    static addPts(org, n)
    {
        if(!this.isMember(org)) {return [];}
        Quality.set(`${org}.pts`, Math.max(0, this.pts(org) + n));
        const ups = [];
        for(let next = this.ranks(org)[this.level(org)]; next && this.pts(org) >= next.pts; next = this.ranks(org)[this.level(org)])
        {
            Quality.set(`${org}.rank`, this.level(org) + 1);
            this._gift(next.gift);
            ups.push(next);
        }
        return ups;
    }

    static _gift(gift)
    {
        const list = Object.entries(gift ?? {}).map(([id, count])=>id === 'gold' ? {type:'gold', count} : {type:'item', id, count});
        if(list.length) {GM.player?.reward?.(list);}
    }

    // 職銜分頁：已加入的組織 [{id, lab, title, pts, next(下一級門檻，沒有＝null)}]
    static members()
    {
        return Object.keys(DB.orgs()).filter(id=>this.isMember(id)).map(id=>({
            id,
            lab: DB.org(id).lab,
            title: this.title(id),
            pts: this.pts(id),
            next: this.ranks(id)[this.level(id)]?.pts ?? null,
        }));
    }
}
