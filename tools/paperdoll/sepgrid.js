// 分離的名稱表（純函式）：一行＝一列、逗號／Tab 分隔，空的或 - ＝這格不要；塊照底邊分列、照水平中心分欄
// 不照 sepOrder 的上緣分列：同一列的種子袋置中、小芽貼格子底，上緣差很多，底邊才對得齊

export function parseTable(text)
{
    const rows = text.split(/\r?\n/).map(l => l.split(/[,，\t]/).map(s => s.trim()));
    for (const r of rows) while (r.length && !r.at(-1)) r.pop();
    while (rows.length && !rows.at(-1).length) rows.pop();
    while (rows.length && !rows[0].length) rows.shift();
    return rows.map(r => r.map(s => s === '-' ? '' : s));
}

// 切成 k 群：排序後在差距最大的 k-1 個地方切開；回傳每個值的群編號
function cluster(vals, k)
{
    const ord = vals.map((_, i) => i).sort((a, b) => vals[a] - vals[b]);
    const gaps = ord.slice(1).map((i, n) => ({n: n + 1, d: vals[i] - vals[ord[n]]}));
    const cuts = new Set(gaps.sort((a, b) => b.d - a.d || a.n - b.n).slice(0, k - 1).map(g => g.n));
    const out = [];
    let c = 0;
    ord.forEach((i, n) => {
        if (cuts.has(n)) c++;
        out[i] = c;
    });
    return out;
}

// blocks：{x, y, x1, y1}；回傳 names＝Map(塊→名字)（那格剛好一塊才給）、empty／multi＝對不上的格子的名字
export function gridNames(blocks, rows)
{
    const R = rows.length, C = Math.max(0, ...rows.map(r => r.length));
    const res = {names: new Map(), empty: [], multi: []};
    if (!R || !C) return res;
    const ri = cluster(blocks.map(b => b.y1), R), ci = cluster(blocks.map(b => (b.x + b.x1) / 2), C);
    const cells = new Map();
    blocks.forEach((b, i) => {
        const k = ri[i] * C + ci[i];
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(b);
    });
    rows.forEach((row, r) => row.forEach((name, c) => {
        if (!name) return;
        const bs = cells.get(r * C + c) ?? [];
        if (bs.length === 1) res.names.set(bs[0], name);
        else (bs.length ? res.multi : res.empty).push(name);
    }));
    return res;
}
