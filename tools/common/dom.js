export const $ = (id) => document.getElementById(id);

export function h(tag, props, ...kids)
{
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props ?? {}))
    {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') || k === 'value' || k === 'checked') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
    }
    // 0 也跳過：讓 `list.length && …` 可以直接當子節點
    el.append(...kids.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false && c !== 0));
    return el;
}

export const ul = (rows) => h('ul', null, rows.map(r => h('li', null, r)));

export const status = (msg) => {const s = $('status'); if (s) s.textContent = msg;};

// 警告（失敗、被擋下、輸入被退回、做了但要注意、做一半沒做）：彈模態視窗、按「知道了」（Enter／Esc）才關，也寫狀態列；
// 開著時再來的接在同一個視窗往下列。一般訊息（成功、進度、提示、沒東西可做）用 status()。見 docs/tools-shell.md「狀態列與警告」
let warnDlg = null;
export function showWarn(msg)
{
    status(msg);
    // 無頭測試（navigator.webdriver）不彈、記在 window.__warns；要測彈窗本身先設 window.__warnModal = true
    if (navigator.webdriver && !window.__warnModal) {(window.__warns ??= []).push(String(msg)); return;}
    if (!warnDlg)
    {
        const ok = h('button', {type: 'button', dataset: {k: 'warnOk'}, onclick: () => warnDlg.close()}, '知道了');
        warnDlg = document.body.appendChild(h('dialog', {id: 'dlgWarn', style: 'max-width: min(640px, 90vw); min-width: 280px;'},
            h('div', {class: 'title', style: 'font-weight: bold; margin-bottom: 8px'}, '⚠ 警告'),
            h('div', {class: 'body', style: 'display: flex; flex-direction: column; gap: 6px; max-height: 60vh; overflow-y: auto; white-space: pre-wrap; word-break: break-word'}),
            h('div', {class: 'buttons', style: 'display: flex; justify-content: flex-end; margin-top: 10px'}, ok)));
    }
    const body = warnDlg.querySelector('.body');
    if (!warnDlg.open) body.replaceChildren();
    if (body.children.length) body.lastChild.style.borderBottom = '1px solid #555';
    body.append(h('div', {style: 'padding-bottom: 4px'}, String(msg)));
    if (!warnDlg.open) warnDlg.showModal();
    warnDlg.querySelector('button').focus();
}

// 用頁面上的 #dlgAsk；buttons: [[value, 文字], ...]；Esc 關掉回傳 ''
export function ask(title, body, buttons)
{
    const dlg = $('dlgAsk');
    dlg.querySelector('.title').textContent = title;
    dlg.querySelector('.body').replaceChildren(...[body].flat(Infinity).filter(Boolean));
    dlg.querySelector('.buttons').replaceChildren(...buttons.map(([v, t]) => h('button', {value: v}, t)));
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise(res => dlg.addEventListener('close', () => res(dlg.returnValue), {once: true}));
}
