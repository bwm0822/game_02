// 道具／技能／狀態資訊框的分隔線：兩段之間最多一條、頭尾沒有：node scripts/test/info.mjs
import {run} from './harness.mjs'

run('info', async t => {
    await t.newGame();

    const r = await t.eval(async d => {
        const {uDiv} = await import('/src/ui/uicomponents.js');
        const info = d.Ui.get(d.UI.TAG.INFO), owner = d.GM.player;
        const all = [];
        for(const id of d.DB.itemIds())
        {
            const dat = d.DB.item(id), content = {id, count: 1};
            for(const k of ['endurance', 'capacity', 'times']) {if(dat[k] !== undefined) content[k] = 1;}
            all.push([id, d.UI.INFO.SLOT, {dat, content, owner}]);
            all.push([id + '+hint', d.UI.INFO.SLOT, {dat, content, owner, hint: '提示'}]);
        }
        const items = all.length;
        for(const id in d.DB.abilities) {all.push([id, d.UI.INFO.ABILITY.TB, {id, dat: d.DB.ability(id), owner}]);}
        const abilities = all.length - items;

        const isLine = o => typeof o.text !== 'string' && !o.getAllChildren && o.height === 1;     // 屬性列是容器，不是線
        const seq = (type, elm) => {
            info.update(type, elm);
            return info.getElement('items').map(o => isLine(o) ? '-' : typeof o.text === 'string' ? 'T' + o.text : 'P').join('\u0001');
        };
        const split = s => s.split('\u0001');
        const bad = s => {const a = split(s); return a[0] === '-' || a.at(-1) === '-' || a.some((v, i) => v === '-' && a[i + 1] === '-');};
        const fold = s => split(s).filter((v, i, a) => v !== '-' || (i > 0 && a[i - 1] !== '-' && a.slice(i).some(x => x !== '-'))).join('\u0001');

        const now = all.map(([, type, elm]) => seq(type, elm));
        info.div = function() {uDiv.call(this, this.scene);};       // 對照組：每段都直接畫線
        const raw = all.map(([, type, elm]) => seq(type, elm));
        delete info.div;

        const at = id => all.findIndex(a => a[0] === id);
        const lines = id => split(now[at(id)]).filter(v => v === '-').length;
        info.update(d.UI.INFO.ACTIVE.TB, {dat: {id: 'poison'}, layers: [{type: 'dot', tag: 'poison', remaining: 3}]});
        const active = info.getElement('items').map(o => isLine(o) ? '-' : 'T').join('');

        // 欠著線的時候重建：不能帶到下一個內容
        info.div();
        info.update(d.UI.INFO.SLOT, {dat: '說明'});
        const clean = info.getElement('items').length;
        info.hide();
        return {items, abilities, bad: all.filter((_, i) => bad(now[i])).map(a => a[0]).join(), rawBad: raw.filter(bad).length, rawIron: bad(raw[at('ore-iron')]),
                diff: all.filter((_, i) => now[i] !== fold(raw[i])).map(a => a[0]).join(), iron: lines('ore-iron'), active, clean};
    });
    t.check(`有掃到道具跟技能（${r.items}／${r.abilities}）`, r.items > 0 && r.abilities > 0);
    t.eq('沒有相鄰的線、頭尾沒有線', r.bad, '');
    t.check(`對照組（直接畫線）抓得到雙線（${r.rawBad} 個）`, r.rawBad > 0 && r.rawIron);
    t.eq('除了多出來的線，內容跟線的位置都不變', r.diff, '');
    t.eq('鐵礦只有一條', r.iron, 1);
    t.eq('狀態：標題、線、內容', r.active, 'T-T');
    t.eq('欠著的線不會帶到下一個內容', r.clean, 1);
});
