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

export const LOCAL = 'local.json';

async function readText(file = FILE)
{
    const dir = await jsonDir();
    const fh = dir && await FS.tryFile(dir, file);
    return fh ? await (await fh.getFile()).text() : file === FILE ? serialize(EMPTY) : '{}';
}

export async function read()
{
    const ui = JSON.parse(await readText());
    ui.panels ??= {};
    ui.templates ??= {};
    return ui;
}

async function write(text, file = FILE)
{
    await FS.writeFile(await jsonDir(true), file, new Blob([text]));
    SH.notifySaved(file);
}

// fn(資料) 改；回傳 false 或 throw＝不寫；寫了回傳 {file, before, after, data}，沒變回傳 null
// local.json 照文字工具（doc.js）的格式：2 格縮排、結尾換行跟原本一樣
export async function edit(fn, file = FILE)
{
    const before = await readText(file);
    const data = JSON.parse(before);
    if (file === FILE) {data.panels ??= {}; data.templates ??= {};}
    if (fn(data) === false) return null;
    const after = file === FILE ? serialize(data) : JSON.stringify(data, null, 2) + (before.endsWith('\n') ? '\n' : '');
    if (after === before) return null;
    await write(after, file);
    return {file, before, after, data};
}

// undo／redo：back＝true 回到 before；硬碟現在要等於另一邊（不然是別處改過，不蓋）
export async function restore(step, back)
{
    const file = step.file ?? FILE;
    if (await readText(file) !== (back ? step.after : step.before)) throw new Error(`${file} 之後在別處改過了，不能復原這一步`);
    const text = back ? step.before : step.after;
    await write(text, file);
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

// public/assets/lang/*.json 的語言代碼
export async function langs()
{
    const dir = await FS.tryDir(await FS.tryDir(await FS.tryDir(root, 'public'), 'assets'), 'lang');
    const out = [];
    if (!dir) return out;
    for await (const h of dir.values()) if (h.kind === 'file' && h.name.endsWith('.json')) out.push(h.name.slice(0, -5));
    return out.sort();
}

export async function readJson(name)
{
    const dir = await jsonDir();
    const fh = dir && await FS.tryFile(dir, name);
    try {return fh ? JSON.parse(await (await fh.getFile()).text()) : {};}
    catch {return {};}
}
