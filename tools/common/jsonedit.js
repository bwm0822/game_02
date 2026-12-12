// JSON 文字框：透明 textarea 疊在上色的 <pre> 上，打字即時檢查（只把第一個出錯的 token 標紅），右上角 [修正]／[錯誤]
// 寬鬆：裸 key、結尾多餘逗號不算錯，套用時用解析出來的值所以自然變標準 JSON
const WS = /\s+/y;
const STR = /"((?:[^"\\\n]|\\.)*)("?)/y;
const NUM = /-?(?:[eE][+-]|[\w.])*/y;
const NUM_OK = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const WORD = /[A-Za-z_$][\w$]*/y;
const LIT = {true: true, false: false, null: null};
const PAIR = {'{': '}', '[': ']', '"': '"'};

// 修正 = 把 [s, e) 換成 text
const ins = (at, text) => ({s: at, e: at, text, label: `補上 ${text}`});
const rep = (tok, text, label) => ({s: tok.s, e: tok.e, text, label: label ?? `改成 ${text}`});

function badNumFix(tok, t)
{
    const n = Number(t);
    return /^-?[\d.]+(?:[eE][+-]?\d+)?$/.test(t) && Number.isFinite(n) ? rep(tok, String(n)) : rep(tok, `"${t}"`);
}

export function tokenize(src)
{
    const out = [];
    const at = (re, i) => {re.lastIndex = i; return re.exec(src);};
    for (let i = 0, m; i < src.length; i = out.at(-1).e)
    {
        if ((m = at(WS, i))) {i += m[0].length; if (i >= src.length) break;}
        const c = src[i];
        let tok;
        if ('{}[],:'.includes(c)) tok = {t: 'p', v: c, e: i + 1};
        else if (c === '"')
        {
            m = at(STR, i);
            tok = {t: 'str', e: i + m[0].length};
            if (!m[2]) tok = {t: 'bad', e: tok.e, msg: '字串沒有結尾的 "', fix: ins(tok.e, '"')};
            else try {tok.v = JSON.parse(m[0]);} catch {tok = {t: 'bad', e: tok.e, msg: '字串裡有不合法的字元或跳脫'};}
        }
        else if (c === '-' || (c >= '0' && c <= '9') || (c === '.' && /\d/.test(src[i + 1])))
        {
            m = at(NUM, i);
            tok = NUM_OK.test(m[0]) ? {t: 'num', v: Number(m[0]), e: i + m[0].length} : {t: 'bad', e: i + Math.max(1, m[0].length), msg: `不是合法的數字：${m[0]}`, num: m[0]};
        }
        else if ((m = at(WORD, i))) tok = m[0] in LIT ? {t: 'lit', v: LIT[m[0]], e: i + m[0].length} : {t: 'id', v: m[0], e: i + m[0].length};
        else tok = {t: 'bad', e: i + 1, msg: `多了不認識的字元 ${c}`, fix: {s: i, e: i + 1, text: '', label: `刪掉 ${c}`}};
        tok.s = i;
        if (tok.num !== undefined) tok.fix = badNumFix(tok, tok.num);
        out.push(tok);
    }
    return out;
}

// 回傳 {value, err: {tok, msg, line, fix?: {s, e, text, label}} | null, toks}；空白當 {}，最外層要是物件
export function parse(src)
{
    const toks = tokenize(src);
    let i = 0;
    const isP = (tok, c) => tok?.t === 'p' && tok.v === c;
    const fail = (tok, msg, fix) => {throw {tok, msg, fix};};
    const peek = (open) => {
        const tok = toks[i];
        if (!tok) fail(open, `這個 ${open.v} 沒有關起來`, ins(toks.at(-1).e, PAIR[open.v]));
        if (tok.t === 'bad') fail(tok, tok.msg, tok.fix);
        return tok;
    };
    const next = (open) => {const tok = peek(open); i++; return tok;};
    // 值後面接的不是 , 也不是自己的右括號：別種右括號就是少關，其他當作少逗號
    const sep = (open, tok) => {
        const close = PAIR[open.v];
        if (isP(tok, close)) return true;
        if (isP(tok, ',')) return false;
        if (isP(tok, '}') || isP(tok, ']')) fail(tok, `這裡應該是 ${close}`, ins(tok.s, close));
        fail(tok, '前面少了 ,', ins(toks[i - 2].e, ','));
    };
    const value = (open) => {
        const tok = next(open);
        if (isP(tok, '{')) return obj(tok);
        if (isP(tok, '[')) return arr(tok);
        if (tok.t === 'str' || tok.t === 'num' || tok.t === 'lit') return tok.v;
        if (tok.t === 'id') fail(tok, `${tok.v} 不是合法的值（字串要加 "）`, rep(tok, `"${tok.v}"`));
        fail(tok, '這裡應該是值');
    };
    const obj = (open) => {
        const o = {};
        for (;;)
        {
            if (isP(peek(open), '}')) {i++; return o;}
            const key = next(open);
            if (key.t === 'num' || key.t === 'lit') fail(key, 'key 要是字串', rep(key, `"${src.slice(key.s, key.e)}"`));
            if (key.t !== 'str' && key.t !== 'id') fail(key, '這裡應該是 key');
            if (Object.hasOwn(o, key.v)) fail(key, `key 重複：${key.v}`);
            if (!isP(next(open), ':')) fail(toks[i - 1], 'key 後面少了 :', ins(key.e, ':'));
            Object.defineProperty(o, key.v, {value: value(open), enumerable: true, writable: true, configurable: true});
            if (sep(open, next(open))) return o;
        }
    };
    const arr = (open) => {
        const a = [];
        for (;;)
        {
            if (isP(peek(open), ']')) {i++; return a;}
            a.push(value(open));
            if (sep(open, next(open))) return a;
        }
    };
    try
    {
        if (!toks.length) return {value: {}, err: null, toks};
        const v = value(null);
        if (toks[i]) fail(toks[i], '後面多出來的東西');
        if (!isP(toks[0], '{')) fail(toks[0], '要是 { } 物件');
        return {value: v, err: null, toks};
    }
    catch (e)
    {
        if (!e.tok) throw e;
        return {value: undefined, err: {...e, line: src.slice(0, e.tok.s).split('\n').length}, toks};
    }
}

const esc = (s) => s.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]);

function cls(tok, nxt)
{
    if (tok.t === 'fold') return 'fold';
    if (tok.t === 'p') return '{}'.includes(tok.v) ? 'brace' : '[]'.includes(tok.v) ? 'bracket' : 'punc';
    if ((tok.t === 'str' || tok.t === 'id') && nxt?.t === 'p' && nxt.v === ':') return 'key';
    return {str: 'str', num: 'num', lit: 'lit'}[tok.t] ?? '';
}

export function paint(src, toks, errTok)
{
    let html = '', at = 0;
    toks.forEach((tok, j) => {
        const k = tok !== errTok ? `je-${cls(tok, toks[j + 1])}` : tok.t === 'fold' ? 'je-fold je-err' : 'je-err';
        html += esc(src.slice(at, tok.s)) + `<span class="${k}">${esc(src.slice(tok.s, tok.e))}</span>`;
        at = tok.e;
    });
    return html + esc(src.slice(at)) + '\n';
}

// ---------- 打字輔助 ----------
// 游標所在那行，未關的字串從哪開始（-1 = 不在字串裡）；JSON 字串不跨行
function strStart(v, pos)
{
    let q = -1;
    for (let i = v.lastIndexOf('\n', pos - 1) + 1; i < pos; i++)
    {
        if (v[i] === '\\' && q >= 0) i++;
        else if (v[i] === '"') q = q >= 0 ? -1 : i;
    }
    return q;
}

// execCommand 才會進 textarea 自己的復原紀錄
function insert(ta, text, caret)
{
    const s = ta.selectionStart;
    document.execCommand('insertText', false, text);
    if (caret !== undefined) ta.setSelectionRange(s + caret, s + caret);
}

const moveTo = (ta, p) => ta.setSelectionRange(p, p);
const closeable = (c) => !c || /[\s,:}\]]/.test(c);

function indent(ta, out)
{
    const v = ta.value, s = ta.selectionStart, end = ta.selectionEnd;
    if (s === end && !out) return insert(ta, '  ');
    const ls = v.lastIndexOf('\n', s - 1) + 1;
    let le = v.indexOf('\n', end > s && v[end - 1] === '\n' ? end - 1 : end);
    if (le < 0) le = v.length;
    let d0 = 0, total = 0;
    const text = v.slice(ls, le).split('\n').map((l, j) => {
        const d = out ? -Math.min(2, /^ */.exec(l)[0].length) : 2;
        if (j === 0) d0 = d;
        total += d;
        return d > 0 ? '  ' + l : l.slice(-d);
    }).join('\n');
    if (!total) return;
    ta.setSelectionRange(ls, le);
    insert(ta, text);
    ta.setSelectionRange(Math.max(ls, s + d0), s === end ? Math.max(ls, s + d0) : end + total);
}

function onKey(ta, e)
{
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const v = ta.value, s = ta.selectionStart, end = ta.selectionEnd, one = s === end;
    const prev = v[s - 1], next = v[end];
    const qs = strStart(v, s), inStr = qs >= 0;
    const done = () => {e.preventDefault(); return true;};
    let key = e.key;
    if (key === "'")
    {
        // 用 ' 開的字串再打 ' 就是要關掉；其他字串裡的 ' 是內容（it's）
        if (!inStr) key = '"';
        else if (one && next === '"' && ta._sq === qs) return done() && moveTo(ta, s + 1);
        else return;
    }
    switch (key)
    {
        case ':':
        {
            const m = one && !inStr && /(?:^|[{,])\s*([A-Za-z_$][\w$]*)(\s*)$/.exec(v.slice(0, s));
            if (!m) return;
            done();
            ta.setSelectionRange(s - m[1].length - m[2].length, s);
            return insert(ta, `"${m[1]}"${m[2]}:`);
        }
        case '"':
            if (inStr) return one && next === '"' && done() && moveTo(ta, s + 1);
            ta._sq = e.key === "'" ? s : undefined;
            if (!one) return done() && insert(ta, `"${v.slice(s, end)}"`);
            if (closeable(next)) return done() && insert(ta, '""', 1);
            if (e.key === "'") return done() && insert(ta, '"');
            return;
        case '{': case '[':
            if (inStr) return;
            if (!one) return done() && insert(ta, key + v.slice(s, end) + PAIR[key]);
            if (closeable(next)) return done() && insert(ta, key + PAIR[key], 1);
            return;
        case '}': case ']':
            if (!inStr && one && next === key) return done() && moveTo(ta, s + 1);
            return;
        case 'Backspace':
            if (!one || !prev || PAIR[prev] !== next) return;
            done();
            ta.setSelectionRange(s - 1, s + 1);
            return document.execCommand('delete');
        case 'Enter':
        {
            if (e.shiftKey) return;
            done();
            const line = v.slice(v.lastIndexOf('\n', s - 1) + 1, s);
            const ind = /^[ \t]*/.exec(line)[0];
            const open = /([{[])\s*$/.exec(line)?.[1];
            if (open && one && next === PAIR[open]) return insert(ta, `\n${ind}  \n${ind}`, ind.length + 3);
            return insert(ta, `\n${ind}${open ? '  ' : ''}`);
        }
        case 'Tab':
            done();
            return indent(ta, e.shiftKey);
    }
}

// ---------- 摺疊 ----------
// 每個 { [ 配到的範圍＋JSON 路徑（容錯：配不起來的不列）；替身 token（t:'fold'）當一個值，順便寫上它的 path
export function blocks(toks, base = [])
{
    const out = [], st = [];
    const here = () => {const c = st.at(-1); return c ? [...c.path, c.obj ? c.key : c.idx] : base;};
    toks.forEach((t, j) => {
        const c = st.at(-1);
        if (t.t === 'fold') {t.path = here(); return;}
        if (t.t !== 'p')
        {
            if (c?.obj && (t.t === 'str' || t.t === 'id') && toks[j + 1]?.t === 'p' && toks[j + 1].v === ':') c.key = t.v;
            return;
        }
        if (t.v === '{' || t.v === '[') st.push({s: t.s, path: here(), obj: t.v === '{', idx: 0});
        else if (t.v === '}' || t.v === ']') {const o = st.pop(); if (o) out.push({s: o.s, e: t.e, path: o.path});}
        else if (t.v === ',' && c && !c.obj) c.idx++;
    });
    return out;
}

const pk = (path) => JSON.stringify(path);
const isDesc = (k, anc) => anc === '[]' ? k !== '[]' : k.startsWith(anc.slice(0, -1) + ',');
export const phOf = (hid) => `${hid[0]} … ${hid.split('\n').length} 行 ${hid.at(-1)}`;

// 把 set 裡有的（跨行的）區塊換成替身，只換最外層；回傳替身位置（相對 src）
export function foldText(src, base, set)
{
    const bs = blocks(tokenize(src), base).filter(b => set.has(pk(b.path)) && src.slice(b.s, b.e).includes('\n')).sort((x, y) => x.s - y.s);
    const ents = [];
    let out = '', at = 0;
    for (const b of bs)
    {
        if (b.s < at) continue;
        out += src.slice(at, b.s);
        const hid = src.slice(b.s, b.e), ph = phOf(hid);
        ents.push({a: out.length, b: out.length + ph.length, hid, path: b.path});
        out += ph;
        at = b.e;
    }
    return {text: out + src.slice(at), ents};
}

const chev = (pts) => `<svg viewBox="0 0 16 16" width="14" height="14"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>`;
const CHEV_D = chev('3.5,6 8,10.5 12.5,6'), CHEV_R = chev('6,3.5 10.5,8 6,12.5');
const FOLD_KEY = 'tools.json.fold';
const foldAll = () => {try {return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') ?? {};} catch {return {};}};

// ---------- 元件 ----------
// onApply(value)：失焦時沒錯就套用；onDraft(text, msg)：失焦時有錯，呼叫端自己留草稿
// 摺疊：摺起來的區塊在 textarea 裡換成替身（ents），檢查／套用／草稿一律用展開的原文（full()）；
// 摺／展開走 execCommand（可 Ctrl+Z），每次 input 比對前後文字重算替身位置，復原／重做把同一段放回原位就從 bats 救回
export function jsonEdit({text, k, placeholder, onApply, onDraft, maxRows = 30})
{
    const box = document.createElement('div');
    const area = document.createElement('div');
    const gut = document.createElement('div');
    const gin = document.createElement('div');
    const pre = document.createElement('pre');
    const ta = document.createElement('textarea');
    const btn = document.createElement('button');
    box.className = 'je';
    area.className = 'je-area';
    gut.className = 'je-gut';
    pre.className = 'je-hl';
    ta.className = 'je-ta';
    btn.type = 'button';
    ta.dataset.k = k;
    ta.wrap = 'off';
    ta.spellcheck = false;
    ta.placeholder = placeholder ?? '';
    gut.append(gin);
    area.append(gut, pre, ta);
    box.append(area, btn);

    let set = new Set(k !== undefined ? foldAll()[k] ?? [] : []);
    let saved = pk([...set].sort());
    const persist = () => {
        const s = pk([...set].sort());
        if (s === saved || k === undefined) return;
        saved = s;
        const all = foldAll();
        if (set.size) all[k] = [...set]; else delete all[k];
        localStorage.setItem(FOLD_KEY, JSON.stringify(all));
    };
    const init = foldText(text, [], set);
    let ents = init.ents, bats = [], op = null, busy = false, prev = init.text, base = text, last, marks = [];
    ta.value = init.text;

    const full = () => {
        let out = '', at = 0;
        for (const t of ents) {out += ta.value.slice(at, t.a) + t.hid; at = t.b;}
        return out + ta.value.slice(at);
    };
    // 原文位置 → 畫面位置；落在替身裡面＝ent
    const fToD = (x) => {
        let d = 0;
        for (const t of ents)
        {
            const fa = t.a + d, fe = fa + t.hid.length;
            if (x <= fa) break;
            if (x < fe) return {d: t.a, ent: t};
            d += t.hid.length - (t.b - t.a);
        }
        return {d: x - d};
    };
    const entInF = (s, e) => fToD(s).ent ?? fToD(e).ent;
    const dtoks = () => {
        const v = ta.value, out = [];
        let at = 0;
        for (const t of [...ents, {a: v.length, b: v.length}])
        {
            for (const x of tokenize(v.slice(at, t.a))) out.push({...x, s: x.s + at, e: x.e + at});
            if (t.hid) out.push({t: 'fold', s: t.a, e: t.b, ent: t});
            at = t.b;
        }
        return out;
    };
    const cut = (t, s, e) => s === e ? t.a < s && s < t.b : t.a < e && t.b > s;
    const partial = (s, e) => ents.find(t => cut(t, s, e) && !(s <= t.a && t.b <= e));

    // 文字換了：照前後共同的頭尾找出改的那段，碰到的替身整個丟進 bats，後面的平移，再看能不能救回
    const reconcile = () => {
        const o = prev, n = ta.value;
        prev = n;
        const hint = op;
        op = null;
        if (!ents.length && !bats.length) return;
        const lim = Math.min(o.length, n.length);
        let p = 0, q = 0;
        while (p < lim && o[p] === n[p]) p++;
        while (q < lim - p && o[o.length - 1 - q] === n[n.length - 1 - q]) q++;
        if (hint) {p = Math.min(p, hint.s); q = Math.min(q, o.length - hint.e);}
        let oe = o.length - q, ne = n.length - q;
        for (const t of ents) if (cut(t, p, oe))
        {
            if (t.a < p) p = t.a;
            if (t.b > oe) {ne += t.b - oe; oe = t.b;}
        }
        const drop = ents.filter(t => cut(t, p, oe));
        ents = ents.filter(t => !drop.includes(t));
        for (const t of ents) if (t.a >= oe) {t.a += ne - oe; t.b += ne - oe;}
        const skip = bats.length;
        if (drop.length) bats.push({at: p, text: o.slice(p, oe), ents: drop.map(t => ({...t, a: t.a - p, b: t.b - p}))});
        for (let i = skip - 1; i >= 0; i--)
        {
            const bt = bats[i], end = bt.at + bt.text.length;
            if (bt.at > p || end < ne || n.slice(bt.at, end) !== bt.text || ents.some(t => t.a < end && t.b > bt.at)) continue;
            ents.push(...bt.ents.map(t => ({...t, a: t.a + bt.at, b: t.b + bt.at})));
            ents.sort((x, y) => x.a - y.a);
            bats.splice(i, 1);
            break;
        }
        if (bats.length > 100) bats.splice(0, bats.length - 100);
    };

    const replace = (s, e, txt, add) => {
        const top = ta.scrollTop, left = ta.scrollLeft, cs = ta.selectionStart, ce = ta.selectionEnd;
        if (document.activeElement !== ta) ta.focus({preventScroll: true});
        bats.push({at: s, text: txt, ents: add});
        op = {s, e};
        ta.setSelectionRange(s, e);
        busy = true;
        document.execCommand('insertText', false, txt);
        busy = false;
        const map = (x) => x <= s ? x : x >= e ? x + txt.length - (e - s) : s;
        ta.setSelectionRange(map(cs), map(ce));
        ta.scrollTop = top;
        ta.scrollLeft = left;
        sync();
        persist();
    };
    const fold = (s, e, path, deep) => {
        let hid = '', at = s;
        for (const t of ents) if (t.a >= s && t.b <= e) {hid += ta.value.slice(at, t.a) + t.hid; at = t.b;}
        hid += ta.value.slice(at, e);
        set.add(pk(path));
        if (deep) for (const b of blocks(tokenize(hid), path)) if (hid.slice(b.s, b.e).includes('\n')) set.add(pk(b.path));
        const ph = phOf(hid);
        replace(s, e, ph, [{a: 0, b: ph.length, hid, path}]);
    };
    const unfold = (t, deep) => {
        const key = pk(t.path);
        set.delete(key);
        if (deep) for (const x of [...set]) if (isDesc(x, key)) set.delete(x);
        const r = foldText(t.hid, t.path, set);
        replace(t.a, t.b, r.text, r.ents);
    };

    const renderGut = (dt) => {
        const v = ta.value, starts = [0];
        for (let i = 0; i < v.length; i++) if (v[i] === '\n') starts.push(i + 1);
        const lineOf = (x) => {
            let lo = 0, hi = starts.length - 1;
            while (lo < hi) {const m = (lo + hi + 1) >> 1; if (starts[m] <= x) lo = m; else hi = m - 1;}
            return lo;
        };
        const at = new Map();
        for (const b of blocks(dt))
        {
            const l = lineOf(b.s);
            if (l !== lineOf(b.e - 1) && !(at.get(l)?.s < b.s)) at.set(l, b);
        }
        for (const t of dt) if (t.t === 'fold') at.set(lineOf(t.s), t);
        marks = [...at.entries()];
        gin.style.height = `calc(${starts.length} * 1.45em + 48px)`;
        gin.innerHTML = marks.map(([l, m], i) => `<div class="je-gm ${m.ent ? 'shut' : 'open'}" data-i="${i}" style="top: calc(${l} * 1.45em + 5px)" title="${m.ent ? '展開' : '摺疊'}（Alt＝連子孫）">${m.ent ? CHEV_R : CHEV_D}</div>`).join('');
    };

    const reason = () => `第 ${last.err.line} 行：${last.err.msg}`;
    const sync = () => {pre.scrollTop = gut.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft;};
    const refresh = () => {
        last = parse(full());
        const dt = dtoks();
        let errD;
        if (last.err)
        {
            const d = fToD(last.err.tok.s).d;
            errD = dt.find(t => t.s <= d && d < t.e) ?? dt.find(t => t.s >= d);
        }
        pre.innerHTML = paint(ta.value, dt, errD);
        renderGut(dt);
        if (!last.err)
        {
            for (const t of dt) if (t.t === 'fold') t.ent.path = t.path;
            const ps = ents.map(t => pk(t.path));
            set = new Set([...ps, ...[...set].filter(x => ps.some(a => isDesc(x, a)))]);
            persist();
        }
        const fix = last.err?.fix;
        btn.className = fix ? 'je-fix' : 'je-bad';
        btn.classList.toggle('off', !last.err);
        btn.textContent = fix ? '修正' : '錯誤';
        btn.title = !last.err ? '' : fix ? `${fix.label}（${reason()}）` : reason();
        ta.rows = Math.min(maxRows, Math.max(2, ta.value.split('\n').length));
        sync();
    };
    // 只動到替身的一部分＝這次不算、把它展開
    const guard = (e, s, en) => {
        const t = partial(s, en);
        if (!t) return false;
        e.preventDefault();
        unfold(t);
        return true;
    };
    const BACK = /^delete\w*Backward$/, FWD = /^delete\w*Forward$/;
    // 改的那段一定從選取開始：頭尾比對遇到一樣的字（替身旁邊再打一個 [）才不會算到替身裡
    const HINT = /^(insertText|insertLineBreak|insertParagraph|insertFromPaste|delete(?!ByDrag)\w*)$/;
    ta.addEventListener('beforeinput', e => {
        if (busy) return;
        const s = ta.selectionStart, en = ta.selectionEnd;
        op = HINT.test(e.inputType) ? {s, e: en} : null;
        if (e.inputType.startsWith('history') || e.inputType === 'insertCompositionText') return;
        if (s !== en) return guard(e, s, en);
        if (BACK.test(e.inputType)) return guard(e, s - 1, s);
        if (FWD.test(e.inputType)) return guard(e, s, s + 1);
        if (e.inputType.startsWith('insert')) guard(e, s, s);
    });
    ta.addEventListener('input', () => {reconcile(); refresh();});
    ta.addEventListener('scroll', sync);
    ta.addEventListener('keydown', e => {
        if (!(e.ctrlKey || e.altKey || e.metaKey || e.isComposing))
        {
            const s = ta.selectionStart, en = ta.selectionEnd, one = s === en;
            if (e.key === 'Backspace' && (one ? guard(e, s - 1, s) : guard(e, s, en))) return;
            if (e.key === 'Delete' && (one ? guard(e, s, s + 1) : guard(e, s, en))) return;
            if ((e.key.length === 1 || e.key === 'Enter') && guard(e, s, en)) return;
            if (e.key.length === 1 || /^(Enter|Tab|Backspace|Delete)$/.test(e.key)) op = {s, e: en};
        }
        onKey(ta, e);
    });
    ta.addEventListener('change', () => {
        const f = full();
        if (last.err) return onDraft(f, reason());
        if (f === base) return;
        base = f;
        onApply(last.value);
    });
    gut.addEventListener('mousedown', e => e.preventDefault());
    gut.addEventListener('click', e => {
        const m = marks[e.target.closest('[data-i]')?.dataset.i]?.[1];
        if (!m) return;
        if (m.ent) unfold(m.ent, e.altKey);
        else fold(m.s, m.e, m.path, e.altKey);
    });
    // 不讓按鈕搶走焦點，修正才進得了 textarea 的復原紀錄、也不會先觸發 change
    btn.addEventListener('mousedown', e => e.preventDefault());
    btn.addEventListener('click', () => {
        for (let i = 0; i < 50 && last.err?.fix; i++)
        {
            const t = entInF(last.err.fix.s, last.err.fix.e);
            if (!t) break;
            unfold(t);
        }
        const fix = last.err?.fix;
        if (!fix) return;
        ta.focus();
        ta.setSelectionRange(fToD(fix.s).d, fToD(fix.e).d);
        insert(ta, fix.text);
    });
    refresh();
    return box;
}
