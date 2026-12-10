// public/assets/json/ui.json：每次改都現讀硬碟 → 改 → 寫回，回傳前後全文給 undo（同場景分頁的 store.js）
import * as FS from '../common/fs.js';
import * as SH from '../common/shell.js';

export const FILE = 'ui.json';
const EMPTY = {panels: {}, templates: {}};
let root = null;

const jsonDir = async (create = false) => {
    let d = root;
    for (const seg of ['public', 'assets', 'json'])
    {
        d = create ? await d.getDirectoryHandle(seg, {create: true}) : await FS.tryDir(d, seg);
        if (!d) return null;
    }
    return d;
};

// 短的節點（沒有 children、一行放得下）排成一行，其他照 2 格縮排
const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
    : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')}}`
    : JSON.stringify(v);
function fmt(v, ind = '')
{
    if (!v || typeof v !== 'object') return JSON.stringify(v);
    const one = inline(v);
    if (one.length + ind.length <= 110 && !(v.children?.length)) return one;
    const sub = ind + '  ';
    if (Array.isArray(v)) return v.length ? `[\n${v.map(x => sub + fmt(x, sub)).join(',\n')}\n${ind}]` : '[]';
    const e = Object.entries(v);
    return e.length ? `{\n${e.map(([k, x]) => `${sub}${JSON.stringify(k)}: ${fmt(x, sub)}`).join(',\n')}\n${ind}}` : '{}';
}
export const serialize = (data) => fmt(data) + '\n';

export async function load(r)
{
    root = r;
    return read();
}

async function readText()
{
    const dir = await jsonDir();
    const fh = dir && await FS.tryFile(dir, FILE);
    return fh ? await (await fh.getFile()).text() : serialize(EMPTY);
}

export async function read()
{
    const ui = JSON.parse(await readText());
    ui.panels ??= {};
    ui.templates ??= {};
    return ui;
}

async function write(text)
{
    await FS.writeFile(await jsonDir(true), FILE, new Blob([text]));
    SH.notifySaved(FILE);
}

// fn(ui) 改；回傳 false 或 throw＝不寫；寫了回傳 {before, after, data}，沒變回傳 null
export async function edit(fn)
{
    const before = await readText();
    const data = JSON.parse(before);
    data.panels ??= {};
    data.templates ??= {};
    if (fn(data) === false) return null;
    const after = serialize(data);
    if (after === before) return null;
    await write(after);
    return {before, after, data};
}

// undo／redo：back＝true 回到 before；硬碟現在要等於另一邊（不然是別處改過，不蓋）
export async function restore(step, back)
{
    if (await readText() !== (back ? step.after : step.before)) throw new Error(`${FILE} 之後在別處改過了，不能復原這一步`);
    const text = back ? step.before : step.after;
    await write(text);
    return JSON.parse(text);
}

// 讀 src/ui/*.js 的文字（檢查 static need／{ui:'id'} 用）
export async function srcFiles()
{
    const dir = await FS.tryDir(await FS.tryDir(root, 'src'), 'ui');
    const out = {};
    if (!dir) return out;
    for await (const h of dir.values()) if (h.kind === 'file' && h.name.endsWith('.js')) out[`src/ui/${h.name}`] = await (await h.getFile()).text();
    return out;
}

export async function readJson(name)
{
    const dir = await jsonDir();
    const fh = dir && await FS.tryFile(dir, name);
    try {return fh ? JSON.parse(await (await fh.getFile()).text()) : {};}
    catch {return {};}
}
