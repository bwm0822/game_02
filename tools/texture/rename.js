// 圖片改名（只改檔名、留在原資料夾）：圖片分頁、場景分頁選圖器右鍵共用（docs/texture-tool.md「改名」）
// 資料 json／scenes.json／Tiled 地圖、template、tsj 的引用照字串位置原地換（其他位元組不動）；src/ 只列不改；沒有 undo＝改回原名
import * as FS from '../common/fs.js';
import * as SH from '../common/shell.js';
import {$, h, ask} from '../common/dom.js';
import {listTextures, eachDataFile, imgStrings, keyOf, scan} from './scan.js';

const nameOf = (p) => p.slice(p.lastIndexOf('/') + 1);
const extOf = (p) => p.slice(p.lastIndexOf('.'));

// .tbd／minimap 不能改；prefabs/ 底下直接放的 prefab-<id>.png 是 Tiled 縮圖（tiled.js 管）
export const canRename = (e) => !e.tbd && !e.path.startsWith('textures/minimap/') && !(e.dir === 'textures/prefabs' && /^prefab-/i.test(e.key));

// keys：現有的 texture key（不含 .tbd）
export function nameError(name, from, keys)
{
    if (!name) return '檔名不能空白';
    if (/[\\/:*?"<>|\s]/.test(name)) return '檔名不能有空白或 \\ / : * ? " < > |';
    if (/^prefab-/i.test(name)) return 'prefab- 開頭是 Tiled 縮圖專用的';
    if (/^p-/i.test(name)) return 'p- 開頭是粒子內建形狀專用的';
    if (name === from) return '';
    if (name.toLowerCase() === from.toLowerCase()) return '只差大小寫不支援';
    const hit = keys.find(k => k.toLowerCase() === name.toLowerCase());
    return hit ? `textures 已經有 ${hit}（texture key 不能撞名）` : '';
}

// JSON 文字裡每個字串值的位置：JSON.stringify(at) → [start, end)（含引號），at 的陣列索引是數字
export function stringSpans(text)
{
    const out = new Map();
    let i = 0;
    const ws = () => {while (/\s/.test(text[i] ?? '')) i++;};
    const str = () => {
        const s = i++;
        while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
        return [s, ++i];
    };
    const val = (at) => {
        ws();
        const c = text[i];
        if (c === '{' || c === '[')
        {
            i++; ws();
            const end = c === '{' ? '}' : ']';
            if (text[i] === end) return void i++;
            for (let n = 0; ; n++)
            {
                ws();
                if (c === '{')
                {
                    const [s, e] = str();
                    ws(); i++;
                    val([...at, JSON.parse(text.slice(s, e))]);
                }
                else val([...at, n]);
                ws();
                if (text[i++] === end) return;
            }
        }
        if (c === '"') return void out.set(JSON.stringify(at), str());
        while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    };
    val([]);
    return out;
}

// changes：[[at, 新字串]]；只換那幾個字串，排版不動（Tiled 的路徑寫成 \/，原本有就照寫）
export function replaceStrings(text, changes)
{
    const spans = stringSpans(text);
    const list = changes.map(([at, v]) => [spans.get(JSON.stringify(at)), v]).filter(([s]) => s).sort((a, b) => b[0][0] - a[0][0]);
    for (const [[s, e], v] of list)
    {
        const raw = JSON.stringify(v);
        text = text.slice(0, s) + (text.slice(s, e).includes('\\/') ? raw.replace(/\//g, '\\/') : raw) + text.slice(e);
    }
    return text;
}

// 一個檔裡要換的字串：[[at, 新值]]
function changesIn(data, opt, e, to)
{
    const ext = extOf(e.path), file = nameOf(e.path), out = [];
    for (const s of imgStrings(data, opt))
    {
        if (s.path) {if (s.path === e.path) out.push([s.at, s.v.slice(0, s.v.length - file.length) + to + ext]);}
        else if (keyOf(s.v) === e.key) out.push([s.at, to + s.v.slice(e.key.length)]);
    }
    // tsj 的 name 要等於圖的 key（scripts/textures.js 檢查）
    if (opt.base && data.name === e.key && out.some(([at]) => at.length === 1 && at[0] === 'image')) out.push([['name'], to]);
    return out;
}

const assetsOf = async (root) => FS.tryDir(await FS.tryDir(root, 'public'), 'assets');

// e：listTextures() 的一筆；refs：scan() 的結果（沒給自己掃，只拿 src 的）
// 回傳 {edits: [{label, dir, name, before, after, hits}], src: [文字]}
export async function planRename(root, e, to, refs = null)
{
    const assets = await assetsOf(root), edits = [];
    const one = async (dir, fh, label, opt) => {
        const before = await (await fh.getFile()).text();
        let data;
        try {data = JSON.parse(before);} catch {return;}
        const ch = changesIn(data, opt, e, to);
        if (ch.length) edits.push({label, dir, name: fh.name, before, after: replaceStrings(before, ch), hits: ch.map(([at]) => `${label}：${at.join('.')}`)});
    };
    await eachDataFile(assets, async (fh, label, opt) => {
        const i = label.lastIndexOf('/');
        await one(await FS.resolveDir(assets, i < 0 ? 'json' : label.slice(0, i)), fh, label, opt);
    });
    const tools = await FS.tryDir(root, 'tools'), sc = tools && await FS.tryFile(tools, 'scenes.json');
    if (sc) await one(tools, sc, 'scenes.json', {});
    refs ??= await scan(root);
    const src = (refs.uses.get(e.key) ?? []).map(l => l.text).filter(t => t.startsWith('src/'));
    return {edits, src};
}

// 照 plan 改：先檢查撞名 → 搬檔（png＋_sheet／_atlas.json；atlas 的 meta.image 一起換）→ 寫 json；中途失敗全部還原再 throw
// 回傳改了的檔（label＝廣播用的名字）
export async function applyRename(root, e, to, plan)
{
    const assets = await assetsOf(root);
    const keys = (await listTextures(assets)).filter(x => !x.tbd).map(x => x.key);
    const err = nameError(to, e.key, keys);
    if (err) throw new Error(err);
    const dir = await FS.resolveDir(assets, e.dir);
    const pairs = [[nameOf(e.path), to + extOf(e.path)], ...e.metas.map(m => [m, to + m.slice(e.key.length)])];
    for (const [, n] of pairs) if (await FS.tryFile(dir, n)) throw new Error(`${e.dir}/${n} 已經存在`);
    const orig = [];
    for (const [n] of pairs) orig.push(new Blob([await (await (await dir.getFileHandle(n)).getFile()).arrayBuffer()]));

    const made = [], removed = [], written = [];
    try
    {
        for (const [i, [from, n]] of pairs.entries())
        {
            let blob = orig[i];
            if (from.endsWith('_atlas.json'))
            {
                const text = await blob.text();
                const j = JSON.parse(text);
                if (j.meta?.image === pairs[0][0]) blob = new Blob([replaceStrings(text, [[['meta', 'image'], pairs[0][1]]])]);
            }
            await FS.writeFile(dir, n, blob);
            made.push(n);
        }
        for (const [from] of pairs) {await dir.removeEntry(from); removed.push(from);}
        for (const ed of plan.edits)
        {
            if (await FS.readText(ed.dir, ed.name) !== ed.before) throw new Error(`${ed.label} 在別處改過了，請重新改名`);
            await FS.writeFile(ed.dir, ed.name, new Blob([ed.after]));
            written.push(ed);
        }
    }
    catch (x)
    {
        for (const ed of written) await FS.writeFile(ed.dir, ed.name, new Blob([ed.before])).catch(() => {});
        for (const [i, [from]] of pairs.entries()) if (removed.includes(from)) await FS.writeFile(dir, from, orig[i]).catch(() => {});
        for (const n of made) await dir.removeEntry(n).catch(() => {});
        throw x;
    }
    return plan.edits.map(ed => ed.label);
}

// 問新名字（頁面上的 #dlgAsk）：列出 plan（planRename 的結果）會一起改的、src 要手動改的；回傳新名字｜null
// keys：現有的 texture key（不含 .tbd）
export async function askName(e, plan, keys)
{
    const list = (rows) => h('ul', {style: 'font-size: 13px; padding-left: 16px; margin: 4px 0; max-width: 560px; word-break: break-all'},
        rows.slice(0, 20).map(t => h('li', null, t)), rows.length > 20 && h('li', {class: 'dim'}, `…還有 ${rows.length - 20} 處`));
    const inp = h('input', {size: 28, value: e.key, dataset: {k: 'texName'}}), err = h('div', {style: 'color: #f88; min-height: 1.4em'});
    const hits = plan.edits.flatMap(x => x.hits);
    const kind = e.metas.some(m => m.endsWith('_sheet.json')) ? 'sheet' : e.metas.some(m => m.endsWith('_atlas.json')) ? 'atlas' : '';
    const p = ask(`改名 ${e.key}`, [
        h('div', {class: 'dim'}, `改檔名＝改 texture key${kind ? `（整張 ${kind}，格子編號不動）` : ''}；沒有 undo（改回原名）`),
        h('label', null, '檔名 ', inp, extOf(e.path)), err,
        h('div', {class: 'title'}, `會一起改（${hits.length} 處）`), hits.length ? list(hits) : h('div', {class: 'dim'}, '（沒有）'),
        plan.src.length > 0 && [h('div', {class: 'title warn'}, `要手動改（src，${plan.src.length} 處）`), list(plan.src)],
        plan.edits.some(x => x.label.endsWith('.tsj')) && h('div', {class: 'warn'}, '⚠ 有 tileset 用這張圖：會改 tsj 的 image（name 跟著改）'),
    ], [['ok', '確定'], ['cancel', '取消']]);
    const ok = $('dlgAsk').querySelector('.buttons button[value=ok]');
    const check = () => {const v = inp.value.trim(); err.textContent = nameError(v, e.key, keys); ok.disabled = !!err.textContent || v === e.key;};
    inp.oninput = check;
    check();
    inp.select();
    return await p === 'ok' ? inp.value.trim() : null;
}

// 改完：廣播改過的檔、重產 textures.json（失敗回傳原因）
export async function afterRename(files)
{
    for (const f of files) SH.notifySaved(f);
    try
    {
        const r = await (await fetch('/__tools/textures', {method: 'POST'})).json();
        if (!r.ok) return `圖片清單沒更新：${r.errors.join('；')}`;
        SH.notifySaved('textures.json');
    }
    catch (x) {return `圖片清單沒更新：${x.message}`;}
    return '';
}
