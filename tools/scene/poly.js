// 手繪多邊形的互動（編輯圖片的切割、prefab 的 hover 外框共用）：S.P＝{pts:[{x,y}…], closed, cursor, vert, edge}｜null、S.err 錯誤字串
// 點一下加頂點、點第一點或雙擊閉合；閉合後拖頂點、點邊插點；指著頂點 Del 刪點、Backspace（沒閉合時 Del 也一樣）退一點／解開閉合
// 座標由呼叫端換好（raw）；place(p, from, e)＝新頂點吸附（Shift 格線／Ctrl 45°／整數）；snap()／commit(before) 是呼叫端的 undo

// Ctrl：從 from 出發的方向鎖在 45° 的倍數（游標投影到那條線上）
export function snap45(from, p)
{
    const dx = p.x - from.x, dy = p.y - from.y, a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
    const c = Math.cos(a), s = Math.sin(a), t = dx * c + dy * s;
    return {x: from.x + t * c, y: from.y + t * s};
}
export const toInt = (p) => ({x: Math.round(p.x), y: Math.round(p.y)});

export function polyTool({S, tol, place, snap, commit})
{
    let drag = null;
    const nearFirst = (p) => S.P.pts.length >= 3 && Math.hypot(S.P.pts[0].x - p.x, S.P.pts[0].y - p.y) < tol();
    const vertexAt = (p) => S.P.pts.findIndex(v => Math.hypot(v.x - p.x, v.y - p.y) < tol());
    const edgeAt = (p) => {
        const n = S.P.pts.length;
        let best = null;
        for (let i = 0; i < n; i++)
        {
            const a = S.P.pts[i], b = S.P.pts[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
            const t = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
            const q = {x: a.x + t * dx, y: a.y + t * dy}, d = Math.hypot(p.x - q.x, p.y - q.y);
            if (d < tol() && (!best || d < best.d)) best = {i, q, d};
        }
        return best;
    };

    return {
        drawing: () => !!S.P && !S.P.closed,
        dragging: () => !!drag,
        pts: () => S.P.pts.map(p => [p.x, p.y]),
        down(p, e)
        {
            const P = S.P;
            if (!P) {commit(); const q = place(p, null, e); S.P = {pts: [q], closed: false, cursor: q};}
            else if (!P.closed)
            {
                commit();
                if ((e.detail >= 2 && P.pts.length >= 3) || nearFirst(p)) P.closed = true;
                else P.pts.push(place(p, P.pts.at(-1), e));
            }
            else
            {
                const i = vertexAt(p);
                if (i >= 0) drag = {i, before: snap()};
                else
                {
                    const hit = edgeAt(p);
                    if (hit)
                    {
                        commit();
                        P.pts.splice(hit.i + 1, 0, toInt(hit.q));
                        P.edge = null;
                        drag = {i: hit.i + 1};
                    }
                }
            }
        },
        // 回傳要不要重畫
        move(p, e)
        {
            const P = S.P;
            if (!P) return false;
            if (drag)
            {
                if (drag.before) {commit(drag.before); drag.before = null;}
                const n = P.pts.length, q = place(p, P.pts[(drag.i - 1 + n) % n], e);
                if (q.x === P.pts[drag.i].x && q.y === P.pts[drag.i].y) return false;
                P.pts[drag.i] = q;
            }
            else if (!P.closed) {P.cursor = place(p, P.pts.at(-1), e); const v = vertexAt(p); P.vert = v >= 0 ? v : null;}
            else {const v = vertexAt(p); P.vert = v >= 0 ? v : null; P.edge = v < 0 ? edgeAt(p)?.i ?? null : null;}
            return true;
        },
        up() {drag = null;},
        // Delete／Backspace；回傳有沒有處理（要重畫）
        key(e)
        {
            const P = S.P;
            if (!P || (e.key !== 'Delete' && e.key !== 'Backspace')) return false;
            if (P.vert != null)
            {
                e.preventDefault();
                if (P.closed && P.pts.length <= 3) {S.err = '多邊形最少要 3 點'; return true;}
                commit();
                P.pts.splice(P.vert, 1);
                P.vert = null;
                if (!P.pts.length) S.P = null;
                return true;
            }
            if (e.key === 'Backspace' || !P.closed)
            {
                e.preventDefault();
                commit();
                if (P.closed) P.closed = false;
                else if (P.pts.length > 1) P.pts.pop();
                else S.P = null;
                return true;
            }
            return false;
        },
        // 畫在呼叫端已經轉好的座標系（K＝倍率）
        paint(g, K, color = '#4af')
        {
            const P = S.P;
            if (!P) return;
            g.strokeStyle = color;
            g.lineWidth = 1.5 / K;
            g.beginPath();
            [...P.pts, ...(!P.closed && P.cursor ? [P.cursor] : [])].forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
            if (P.closed) g.closePath();
            g.stroke();
            if (P.closed && P.edge != null)
            {
                const a = P.pts[P.edge], b = P.pts[(P.edge + 1) % P.pts.length];
                g.lineWidth = 3 / K;
                g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
            }
            g.lineWidth = 1 / K;
            g.fillStyle = '#fff';
            g.strokeStyle = '#000';
            P.pts.forEach((p, i) => {
                const r = (i === P.vert || (i === 0 && !P.closed && P.cursor && nearFirst(P.cursor)) ? 5 : 3) / K;
                g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
                g.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
            });
        },
    };
}
