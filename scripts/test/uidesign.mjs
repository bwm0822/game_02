import {run} from './harness.mjs';

run('uidesign', async t => {
    await t.page.goto(new URL('tools/#uidesign', t.page.url()).href);
    await t.page.waitForFunction(() => window.__tools && document.querySelector('iframe')?.contentWindow.__uidesign);
    const frame = await (await t.page.$('iframe')).contentFrame();
    await t.page.evaluate(async () => {
        const opfs = await navigator.storage.getDirectory();
        const root = await opfs.getDirectoryHandle('design-test', {create: true});
        const publicDir = await root.getDirectoryHandle('public', {create: true});
        const assets = await publicDir.getDirectoryHandle('assets', {create: true});
        const json = await assets.getDirectoryHandle('json', {create: true});
        const item = await (await json.getFileHandle('item.json', {create: true})).createWritable();
        await item.write('{}'); await item.close();
        await window.__tools.setProject(root);
    });
    await frame.waitForFunction(() => window.__uidesign.S.root);
    const initial = await frame.evaluate(() => {
        const U = window.__uidesign, d = document;
        const jsonDisabled = d.getElementById('showJson').disabled;
        d.getElementById('newSketch').click();
        U.insert('overlap', {x: 100, y: 100});
        let parent = U.entries(U.doc())[0];
        U.insert('button', {x: 130, y: 130}, parent);
        U.insert('note', {x: 400, y: 100});
        const id = U.doc().nodes[0].children[0].id;
        const note = U.doc().nodes[1];
        U.edit(() => {note.end = {x: 150, y: 145, target: id, fx: .5, fy: .5};});
        const before = U.entries(U.doc()).find(e => e.node.id === id).rect;
        U.edit(d => {d.nodes[0].x += 30;});
        const after = U.entries(U.doc()).find(e => e.node.id === id).rect;
        U.undo(-1);
        const undo = U.doc().nodes[0].x === 100;
        U.undo(1);
        U.select(U.doc().nodes[0].id);
        U.copy(); U.paste();
        const copied = U.doc().nodes[2].children[0].id !== id;
        U.undo(-1);
        return {parts: d.querySelectorAll('.part-card').length, nested: before.x === 130 && after.x === 160, undo, copied, jsonDisabled,
            grips: !!d.querySelector('.left-grip') && !!d.querySelector('.right-grip')};
    });
    t.eq('完整十五種零件', initial.parts, 15);
    t.check('容器移動帶動子零件', initial.nested);
    t.check('復原與複製有獨立 ID', initial.undo && initial.copied);
    t.check('左右分隔線存在', initial.grips);
    t.check('沒有草圖時無法開啟 JSON', initial.jsonDisabled);

    const folds = await frame.evaluate(() => {
        const U = window.__uidesign, d = document, panel = U.doc().nodes[0], button = panel.children[0];
        const groups = () => [...d.querySelectorAll('#properties .property-group')];
        const keys = () => groups().map(g => g.dataset.group).join();
        const opened = () => groups().filter(g => g.open).map(g => g.dataset.group).join();
        const section = key => d.querySelector(`#properties [data-group="${key}"]`);
        U.select(null);
        const root = keys() === 'geometry,memo' && !opened() && d.querySelector('#properties > .property-name input')?.value === U.doc().name &&
            d.getElementById('geometrySummary').textContent === '(0,0,1024,768)';
        U.select(panel.id);
        const layout = keys() === 'geometry,appearance,hierarchy,memo' && !opened();
        section('appearance').querySelector('summary').click();
        section('geometry').querySelector('summary').click();
        const multiple = opened() === 'geometry,appearance';
        const name = d.querySelector('#properties > .field input');
        name.value = '測試分類';
        name.dispatchEvent(new Event('change', {bubbles:true}));
        const preserved = opened() === 'geometry,appearance' && U.doc().nodes[0].name === '測試分類';
        U.undo(-1);
        U.select(button.id);
        const selection = keys() === 'geometry,appearance,hierarchy,settings,memo' && !opened() &&
            d.querySelector('#properties > .field input').value === button.name &&
            d.getElementById('geometrySummary').textContent === `(${button.x},${button.y},${button.w},${button.h})`;
        d.getElementById('expandProperties').click();
        const expanded = opened() === keys();
        d.getElementById('collapseProperties').click();
        const collapsed = !opened();
        const canvas = d.getElementById('canvas'), box = canvas.getBoundingClientRect(), sketch = U.doc();
        const r = U.entries(sketch).find(e => e.node.id === button.id).rect;
        canvas.dispatchEvent(new MouseEvent('dblclick', {clientX:box.x+(r.x+r.w/2)*box.width/sketch.width, clientY:box.y+(r.y+r.h/2)*box.height/sketch.height}));
        const textFocus = opened() === 'settings' && section('settings').contains(d.activeElement) && d.activeElement.tagName === 'TEXTAREA';
        U.select(panel.id, true);
        const multi = !groups().length && d.getElementById('expandProperties').disabled && d.getElementById('properties').textContent.includes('複製零件');
        U.select(null);
        return {root, layout, multiple, preserved, selection, expanded, collapsed, textFocus, multi};
    });
    t.check('草圖與零件屬性依適用分類顯示，預設全摺疊', folds.root && folds.layout && folds.selection);
    t.check('可同時展開多組，修改同一零件維持展開狀態', folds.multiple && folds.preserved);
    t.check('全部展開、全部摺疊及多選操作', folds.expanded && folds.collapsed && folds.multi);
    t.check('雙擊文字零件自動展開零件設定並聚焦文字', folds.textFocus);

    const json = await frame.evaluate(async () => {
        const U = window.__uidesign, d = document;
        const dlg = d.getElementById('dlgJson'), field = d.getElementById('jsonText'), show = d.getElementById('showJson');
        const r = U.S.docs.get(U.S.current), expected = JSON.stringify(U.doc(), null, 2) + '\n', index = r.index;
        show.click();
        const visible = dlg.open && field.readOnly && field.value === expected && r.saved === null;
        let copied;
        const writeText = navigator.clipboard.writeText;
        try {
            navigator.clipboard.writeText = async text => {copied = text;};
            d.getElementById('copyJson').click();
            await Promise.resolve();
        } finally {navigator.clipboard.writeText = writeText;}
        const unchanged = r.index === index && r.saved === null && JSON.stringify(U.doc(), null, 2) + '\n' === expected;
        const close = dlg.querySelector('button[autofocus]');
        close.click();
        const closed = !dlg.open;
        U.edit(doc => {doc.memo = '尚未儲存的備註';});
        show.click();
        const refreshed = JSON.parse(field.value).memo === '尚未儲存的備註';
        close.click();
        U.undo(-1);
        return {visible, copied: copied === expected, unchanged, closed, refreshed};
    });
    t.check('唯讀 JSON 顯示整份未儲存草圖，並可複製完整內容', json.visible && json.copied);
    t.check('關閉 JSON 不改資料，重新開啟反映最新草圖', json.unchanged && json.closed && json.refreshed);

    const treeIds = await frame.evaluate(() => {
        const U = window.__uidesign, panel = U.doc().nodes[0], button = panel.children[0];
        return {panel:panel.id, button:button.id, draggable:document.querySelector(`#tree [data-id="${button.id}"]`).draggable};
    });
    t.check('階層樹零件可用瀏覽器原生拖曳', treeIds.draggable);
    const dragRow = async (from, to, ratio = .5) => {
        const source = await (await frame.$(from)).boundingBox(), target = await (await frame.$(to)).boundingBox();
        await t.page.mouse.move(source.x + 50, source.y + source.height / 2);
        await t.page.mouse.down();
        await t.page.mouse.move(target.x + 50, target.y + target.height * ratio, {steps:10});
        await t.page.mouse.move(target.x + 51, target.y + target.height * ratio);
        await t.page.mouse.up();
    };
    const nodeRow = id => `#tree [data-id="${id}"]`;
    await dragRow(nodeRow(treeIds.button), '#tree .item:first-child');
    const rootMove = await frame.evaluate(id => window.__uidesign.doc().nodes.some(n => n.id === id), treeIds.button);
    t.check('滑鼠拖曳階層樹到畫布根層', rootMove);
    await dragRow(nodeRow(treeIds.button), nodeRow(treeIds.panel));
    const childMove = await frame.evaluate(({panel,button}) => window.__uidesign.doc().nodes.find(n => n.id === panel).children.some(n => n.id === button), treeIds);
    t.check('滑鼠拖曳階層樹到零件中間變更父零件', childMove);
    await frame.evaluate(({panel,button}) => {
        const U = window.__uidesign;
        U.undo(-1); U.undo(-1);
        U.select(button);
        U.insert('button', {x: 230, y: 130}, U.entries(U.doc()).find(e => e.node.id === panel));
    }, treeIds);
    const sibling = await frame.evaluate(id => window.__uidesign.doc().nodes.find(n => n.id === id).children.at(-1).id, treeIds.panel);
    await dragRow(nodeRow(treeIds.button), nodeRow(sibling), .9);
    const treeOrder = await frame.evaluate(({panel,button,sibling}) => {
        const U = window.__uidesign, children = U.doc().nodes.find(n => n.id === panel).children;
        const sorted = children.map(n => n.id).join() === [sibling,button].join();
        U.undo(-1); U.undo(-1);
        return sorted;
    }, {...treeIds,sibling});
    t.check('階層樹拖曳到列下緣重新排序且可復原', treeOrder);

    // 實際滑鼠拖動註解端點，綁定到另一個零件並驗證儲存。
    await frame.evaluate(() => {
        const U = window.__uidesign;
        U.select(U.doc().nodes[1].id);
        document.getElementById('snap').checked = false;
    });
    const positions = await frame.evaluate(() => {
        const U = window.__uidesign, d = U.doc(), r = document.getElementById('canvas').getBoundingClientRect();
        const button = U.entries(d).find(e => e.node.type === 'button').rect;
        const convert = (x, y) => ({x: r.x + x * r.width / d.width, y: r.y + y * r.height / d.height});
        return {start: convert(button.x + button.w / 2, button.y + button.h / 2), end: convert(150, 220)};
    });
    const frameRect = await (await t.page.$('iframe')).boundingBox();
    await t.page.mouse.move(frameRect.x + positions.start.x, frameRect.y + positions.start.y);
    await t.page.mouse.down();
    await t.page.mouse.move(frameRect.x + positions.end.x, frameRect.y + positions.end.y, {steps: 5});
    await t.page.mouse.up();
    const saved = await frame.evaluate(async () => {
        const U = window.__uidesign, d = U.doc(), n = d.nodes[1];
        const bound = n.end.target === d.nodes[0].id;
        await U.save();
        await U.exportPNG();
        const dir = await (await U.S.root.getDirectoryHandle('docs')).getDirectoryHandle('ui-design');
        const json = JSON.parse(await (await (await dir.getFileHandle(`${d.id}.json`)).getFile()).text());
        const png = await (await dir.getFileHandle(`${d.id}.png`)).getFile();
        const bitmap = await createImageBitmap(png);
        const cv = document.createElement('canvas');
        cv.width = bitmap.width; cv.height = bitmap.height;
        const g = cv.getContext('2d'); g.drawImage(bitmap, 0, 0);
        const transparent = g.getImageData(0, 0, 1, 1).data[3] === 0;
        const panel = d.nodes[0], fill = g.getImageData(panel.x + 5, panel.y + 5, 1, 1).data, b = U.entries(d).find(e => e.node === panel.children[0]).rect;
        const button = g.getImageData(b.x + 5, b.y + 18, 1, 1).data, corner = g.getImageData(b.x, b.y, 1, 1).data;
        const game = fill.join() === '78,52,46,255' && button.join() === '38,14,4,255' && corner.join() === fill.join();
        const {newPart} = await import('/tools/uidesign/model.js'), {drawPart} = await import('/tools/uidesign/draw.js');
        const text = newPart('text', 0, 0), sample = document.createElement('canvas');
        sample.width = text.w; sample.height = text.h;
        const sg = sample.getContext('2d'); drawPart(sg, text, {x: 0, y: 0, w: text.w, h: text.h});
        const pixels = sg.getImageData(0, 0, text.w, text.h).data;
        let lightText = false;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 180 && pixels[i] > 200) lightText = true;
        const transparentText = pixels[3] === 0 && lightText;
        const original = new Uint8Array(await png.arrayBuffer());
        const annotations = document.getElementById('annotations');
        annotations.click();
        await U.exportPNG();
        const hidden = new Uint8Array(await (await (await dir.getFileHandle(`${d.id}.png`)).getFile()).arrayBuffer());
        annotations.click();
        return {bound, json: json.nodes[1].end.target === d.nodes[0].id, size: [bitmap.width, bitmap.height], transparent, game, transparentText, hidden: original.length !== hidden.length || original.some((v, i) => hidden[i] !== v), warnings: window.__warns || []};
    });
    t.check('拖動指示線端點綁定目標', saved.bound);
    t.check('JSON 儲存註解綁定', saved.json);
    t.eq('PNG 尺寸符合草圖', saved.size.join('×'), '1024×768');
    t.check('PNG 空白背景為透明', saved.transparent);
    t.check('PNG 零件用遊戲配色：Panel 深棕底、按鈕更深且有圓角', saved.game);
    t.check('Text 保持透明底及淺色文字', saved.transparentText);
    t.check('隱藏註解後匯出不同的 PNG', saved.hidden);
    t.eq('沒有警告', saved.warnings.join(), '');
    const styled = await frame.evaluate(async () => {
        const U = window.__uidesign, d = U.doc(), panel = d.nodes[0], r = U.S.docs.get(U.S.current), history = r.index;
        U.select(panel.id);
        document.querySelector('[data-group="appearance"] summary').click();
        const change2 = (label, value) => {
            const input = [...document.querySelectorAll('[data-group="appearance"] .field')].find(el => el.querySelector('span').textContent === label).querySelector('input');
            input.value = value;
            input.dispatchEvent(new Event('change', {bubbles:true}));
        };
        const change = (label, value) => {
            const row = [...document.querySelectorAll('[data-group="appearance"] .field')].find(el => el.querySelector('span').textContent === label);
            const source = row.querySelector('select');
            if (source) {source.value = ''; source.dispatchEvent(new Event('change', {bubbles:true})); return change2(label, value);}
            const input = row.querySelector('input');
            input.value = value;
            input.dispatchEvent(new Event('change', {bubbles:true}));
        };
        change('填色', '#224466');
        change('Alpha', '.5');
        change('邊框厚度', '4');
        change('邊框顏色', '#ff3300');
        change('邊框 Alpha', '.5');
        change('圓角半徑', '12');
        const expected = {color:0x224466, alpha:.5, strokeWidth:4, strokeColor:0xff3300, strokeAlpha:.5, radius:12};
        const matches = bg => Object.entries(expected).every(([k,v]) => bg[k] === v);
        const form = matches(panel.bg) && document.querySelector('[data-group="appearance"]').open;
        await U.exportPNG();
        const dir = await (await U.S.root.getDirectoryHandle('docs')).getDirectoryHandle('ui-design');
        const json = JSON.parse(await (await (await dir.getFileHandle(`${d.id}.json`)).getFile()).text());
        const file = await (await dir.getFileHandle(`${d.id}.png`)).getFile();
        const bitmap = await createImageBitmap(file), canvas = document.createElement('canvas');
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const g = canvas.getContext('2d'); g.drawImage(bitmap,0,0);
        const pixel = (x,y) => g.getImageData(x,y,1,1).data;
        const fill = pixel(panel.x+20,panel.y+panel.h-20);
        const border = pixel(panel.x+50,panel.y+1);
        const corner = pixel(panel.x,panel.y);
        const child = U.entries(d).find(e => e.node === panel.children[0]).rect;
        const childPixel = pixel(child.x+5,child.y+5);
        const png = Math.abs(fill[0]-34)<=1 && Math.abs(fill[1]-68)<=1 && Math.abs(fill[2]-102)<=1 && fill[3]===128 &&
            border[0]>border[2] && border[3]>=190 && border[3]<=193 && corner[3]===0 &&
            childPixel[0]===38 && childPixel[3]===255;
        while (r.index > history) U.undo(-1);
        const {GM} = await import('/src/core/setting.js');
        const {validateSketch, colorHex} = await import('/tools/uidesign/model.js');
        const source = label => document.querySelector(`[aria-label="${label}來源"]`);
        const chooseColor = (label, key) => {
            const select = source(label);
            select.value = key;
            select.dispatchEvent(new Event('change', {bubbles:true}));
        };
        const options = [...source('填色').options];
        const palette = options.length === Object.keys(GM.COLOR).length + 1 && options.at(-1).value === '' &&
            options.slice(0, -1).every(o => Object.hasOwn(GM.COLOR, o.value) && o.text === o.value && !o.style.backgroundColor &&
                o.querySelector('.swatch').style.backgroundColor);
        U.edit(() => {U.doc().nodes[0].bg.strokeWidth = 1;});
        chooseColor('填色', 'PRIMARY');
        chooseColor('邊框顏色', 'WHITE');
        const linked = U.doc().nodes[0].bg.color === 'PRIMARY' && U.doc().nodes[0].bg.strokeColor === 'WHITE' &&
            !source('填色').parentElement.querySelector('input') && !source('邊框顏色').parentElement.querySelector('input');
        await U.exportPNG();
        const linkedJson = JSON.parse(await (await (await dir.getFileHandle(`${d.id}.json`)).getFile()).text());
        const linkedFile = await (await dir.getFileHandle(`${d.id}.png`)).getFile();
        const linkedBitmap = await createImageBitmap(linkedFile);
        g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(linkedBitmap, 0, 0);
        const linkedPanel = validateSketch(linkedJson, `${d.id}.json`).nodes[0];
        const rgb = color => [color >> 16, (color >> 8) & 255, color & 255, 255].join();
        const linkedPNG = pixel(linkedPanel.x+5, linkedPanel.y+5).join() === rgb(GM.COLOR.PRIMARY) &&
            pixel(linkedPanel.x, linkedPanel.y+5).join() === rgb(GM.COLOR.WHITE);
        const linkedSaved = linkedPanel.bg.color === 'PRIMARY' && linkedPanel.bg.strokeColor === 'WHITE';
        const originalColor = GM.COLOR.PRIMARY;
        let synced;
        try {GM.COLOR.PRIMARY = 0x123456; synced = colorHex(linkedPanel.bg.color) === '#123456';}
        finally {GM.COLOR.PRIMARY = originalColor;}
        const closed = source('填色').parentElement.querySelector(':scope > .swatch').style.backgroundColor === 'rgb(78, 52, 46)';
        chooseColor('填色', '');
        const row = source('填色').getBoundingClientRect(), picker = source('填色').parentElement.querySelector('input').getBoundingClientRect();
        const merged = source('填色').selectedOptions[0].text === '自訂 #4e342e' && picker.left >= row.left && picker.right < row.right &&
            picker.top >= row.top && picker.bottom <= row.bottom;
        const custom = U.doc().nodes[0].bg.color === GM.COLOR.PRIMARY && !!source('填色').parentElement.querySelector('input[type="color"]');
        U.undo(-1);
        const linkedUndo = U.doc().nodes[0].bg.color === 'PRIMARY';
        while (r.index > history) U.undo(-1);
        await U.exportPNG();
        return {form, png, saved:matches(json.nodes[0].bg), restored:U.doc().nodes[0].bg.color === 'PRIMARY',
            palette, linked, linkedSaved, linkedPNG, synced, custom, linkedUndo, closed, merged};
    });
    t.check('外觀欄位使用 rexUI bg 設定且儲存 JSON，可復原', styled.form && styled.saved && styled.restored);
    t.check('PNG 正確呈現填色 alpha、邊框 alpha、圓角，子零件保持原樣', styled.png);
    t.check('填色及邊框可選遊戲設定色，顯示色塊並儲存名稱', styled.palette && styled.linked && styled.linkedSaved);
    t.check('顏色下拉收合時前面是色塊，自訂色併成一排', styled.closed && styled.merged);
    t.check('遊戲設定色同步至草圖與 PNG，可切換自訂色並復原', styled.synced && styled.linkedPNG && styled.custom && styled.linkedUndo);
    const pick = '[aria-label="邊框顏色來源"]';
    const opened = want => frame.waitForFunction((q, w) => document.querySelector(q)?.matches(':open') === w, {timeout:3000}, pick, want).then(() => true, () => false);
    await frame.evaluate(() => {
        const U = window.__uidesign;
        U.edit(d => {d.nodes[0].bg.strokeColor = 'DARK';});
        U.select(U.doc().nodes[0].id);
        document.querySelector('[data-group="appearance"]').open = true;
    });
    const before = await frame.evaluate(() => {const n = window.__uidesign.doc().nodes[0]; return [n.x, n.y].join();});
    await (await frame.$(pick)).click();
    const mouseOpen = await opened(true);
    await t.page.keyboard.press('ArrowDown');
    await t.page.keyboard.press('Enter');
    const keyClosed = await opened(false);
    const keyed = await frame.evaluate(() => {const n = window.__uidesign.doc().nodes[0]; return [n.bg.strokeColor, [n.x, n.y].join()];});
    await (await frame.$(pick)).click();
    await opened(true);
    await t.page.keyboard.press('Escape');
    const escClosed = await opened(false);
    const kept = await frame.evaluate(() => window.__uidesign.S.selected.size ?? window.__uidesign.S.selected.length);
    t.eq('顏色下拉可用方向鍵與 Enter 選色，零件不移動', [mouseOpen, keyClosed, ...keyed].join(), [true, true, 'SLOT', before].join());
    t.check('Esc 只關顏色下拉，保留零件選取', escClosed && kept === 1);
    await frame.evaluate(() => {window.__uidesign.undo(-1); window.__uidesign.undo(-1);});
    await frame.waitForFunction(() => !window.parent.document.querySelector('[data-tab="uidesign"]').classList.contains('dirty'));
    const camera = await frame.evaluate(() => {
        const U = window.__uidesign, workspace = document.getElementById('workspace'), canvas = document.getElementById('canvas');
        const r = workspace.getBoundingClientRect(), rect = canvas.getBoundingClientRect();
        const p = {x: r.x + r.width * .65, y: r.y + r.height * .35};
        const world = () => {const c = canvas.getBoundingClientRect(); return [(p.x - c.x) / c.width, (p.y - c.y) / c.height];};
        const before = world(), zoom = U.S.zoom;
        workspace.dispatchEvent(new WheelEvent('wheel', {deltaY: -100, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true}));
        const after = world();
        return {background: getComputedStyle(workspace).backgroundColor === 'rgb(0, 0, 0)' && getComputedStyle(canvas).backgroundColor === 'rgb(48, 50, 54)',
            noScroll: getComputedStyle(workspace).overflow === 'hidden', anchor: U.S.zoom > zoom && before.every((v, i) => Math.abs(v - after[i]) < .002),
            x: r.x + r.width / 2, y: r.y + r.height / 2, cx: U.S.cx, cy: U.S.cy, zoom: U.S.zoom};
    });
    t.check('畫布深灰、外部純黑且隱藏畫布捲軸', camera.background && camera.noScroll);
    t.check('滾輪以游標位置為中心縮放', camera.anchor);
    await t.page.mouse.move(frameRect.x + camera.x, frameRect.y + camera.y);
    await t.page.mouse.down({button: 'middle'});
    await t.page.mouse.move(frameRect.x + camera.x + 35, frameRect.y + camera.y + 20, {steps: 4});
    await t.page.mouse.up({button: 'middle'});
    const panned = await frame.evaluate(({cx, cy, zoom}) => {
        const U = window.__uidesign;
        const moved = Math.abs(U.S.cx - cx + 35 / zoom) < 1 && Math.abs(U.S.cy - cy + 20 / zoom) < 1;
        document.getElementById('zoomOne').click(); const one = U.S.zoom === 1;
        document.getElementById('fit').click(); return moved && one && U.S.fit;
    }, camera);
    t.check('中鍵平移、1:1 與符合畫布', panned);
    const resizeHandles = await frame.evaluate(async () => {
        const U = window.__uidesign, d = U.doc(), panel = d.nodes[0];
        U.select(panel.id);
        document.getElementById('snap').checked = true;
        const {handles} = await import('/tools/uidesign/draw.js');
        const rect = U.entries(d).find(e => e.node === panel).rect, c = document.getElementById('canvas').getBoundingClientRect();
        const points = handles(rect).map(h => ({...h, x: c.x + h.x * c.width / d.width, y: c.y + h.y * c.height / d.height}));
        return {rect, points, history: U.S.docs.get(U.S.current).index};
    });
    t.eq('選取零件有四邊及四角共八個把手', resizeHandles.points.length, 8);
    const results = [];
    const liveGeometry = [];
    for (const handle of resizeHandles.points)
    {
        const x = frameRect.x + handle.x, y = frameRect.y + handle.y;
        await t.page.mouse.move(x, y);
        const cursor = await frame.evaluate(() => document.getElementById('canvas').style.cursor);
        await t.page.mouse.down();
        await t.page.mouse.move(x + handle.sideX * 14, y + handle.sideY * 12, {steps: 4});
        liveGeometry.push(await frame.evaluate(() => {
            const n = window.__uidesign.doc().nodes[0];
            return document.getElementById('geometrySummary').textContent === `(${n.x},${n.y},${n.w},${n.h})`;
        }));
        await t.page.mouse.up();
        const anchored = await frame.evaluate(({rect, handle, history}) => {
            const U = window.__uidesign, n = U.doc().nodes[0];
            const fixedX = handle.sideX < 0 ? n.x + n.w === rect.x + rect.w : n.x === rect.x;
            const fixedY = handle.sideY < 0 ? n.y + n.h === rect.y + rect.h : n.y === rect.y;
            const sizeX = handle.sideX ? n.w > rect.w && n.w % 10 === 0 : n.w === rect.w;
            const sizeY = handle.sideY ? n.h > rect.h && n.h % 10 === 0 : n.h === rect.h;
            if (U.S.docs.get(U.S.current).index > history) U.undo(-1);
            return fixedX && fixedY && sizeX && sizeY;
        }, {rect: resizeHandles.rect, handle, history: resizeHandles.history});
        results.push(anchored && cursor === handle.cursor);
    }
    t.check('八方向把手實際縮放、固定對側邊界及格點吸附', results.every(Boolean), results.join(','));
    t.check('位置與尺寸標題在縮放過程即時更新', liveGeometry.every(Boolean));
    await frame.evaluate(() => {window.__uidesign.edit(d => {Object.assign(d.nodes[0], {type: 'panel', orientation: 'x', space: {left: 0, right: 0, top: 0, bottom: 0, item: 0}});});});
    const nw = resizeHandles.points.find(h => h.sideX === -1 && h.sideY === -1);
    await t.page.mouse.move(frameRect.x + nw.x, frameRect.y + nw.y);
    await t.page.mouse.down();
    await t.page.mouse.move(frameRect.x + nw.x + 180, frameRect.y + nw.y + 140, {steps: 5});
    await t.page.mouse.up();
    const limited = await frame.evaluate(async ({rect, history}) => {
        const U = window.__uidesign, n = U.doc().nodes[0], {minimumSize} = await import('/tools/uidesign/model.js');
        const min = minimumSize(n), fixed = n.x + n.w === rect.x + rect.w && n.y + n.h === rect.y + rect.h && n.w === min.w && n.h === min.h && min.w === 100;
        while (U.S.docs.get(U.S.current).index > history) U.undo(-1);
        return fixed;
    }, {rect: resizeHandles.rect, history: resizeHandles.history});
    t.check('左上角縮至內容最小尺寸時仍固定右下角', limited);
    const group = await frame.evaluate(async () => {
        const U = window.__uidesign, d = U.doc(), {selectionBounds, handles, handleAt} = await import('/tools/uidesign/draw.js');
        U.select(d.nodes[0].id); U.select(d.nodes[1].id, true);
        const bounds = selectionBounds(U.entries(d), U.S.selected), h = handles(bounds)[0], c = document.getElementById('canvas').getBoundingClientRect();
        const tiny = {x:0,y:0,w:44,h:44};
        return {bounds, x: c.x + h.x * c.width / d.width, y: c.y + h.y * c.height / d.height,
            history: U.S.docs.get(U.S.current).index, tiny: !handleAt(tiny, {x:22,y:22}, .35) && !!handleAt(tiny, {x:0,y:0}, .35)};
    });
    t.check('縮小畫布時小零件中心仍可拖曳移動', group.tiny);
    await t.page.mouse.move(frameRect.x + group.x, frameRect.y + group.y);
    await t.page.mouse.down();
    await t.page.mouse.move(frameRect.x + group.x - 16, frameRect.y + group.y - 12, {steps: 4});
    await t.page.mouse.up();
    const grouped = await frame.evaluate(async ({bounds, history}) => {
        const U = window.__uidesign, {selectionBounds} = await import('/tools/uidesign/draw.js');
        const after = selectionBounds(U.entries(U.doc()), U.S.selected);
        const fixed = after.w > bounds.w && after.h > bounds.h && after.x + after.w === bounds.x + bounds.w && after.y + after.h === bounds.y + bounds.h;
        if (U.S.docs.get(U.S.current).index > history) U.undo(-1);
        return fixed;
    }, group);
    t.check('多選縮放同樣固定整組對側邊界', grouped);
    const more = await frame.evaluate(async () => {
        const U = window.__uidesign, d = document;
        const width = id => d.getElementById(id).getBoundingClientRect().width;
        const drag = (side, x0, x1) => {
            const g = d.querySelector(`.${side}-grip`);
            for (const [type, x] of [['pointerdown', x0], ['pointermove', x1], ['pointerup', x1]]) g.dispatchEvent(new PointerEvent(type, {clientX: x, button: 0, pointerId: 1, bubbles: true}));
        };
        const sizes0 = ['left', 'view', 'right'].map(width);
        drag('left', 250, 300);
        const sizes1 = ['left', 'view', 'right'].map(width);
        drag('right', 700, 650);
        const sizes2 = ['left', 'view', 'right'].map(width);
        for (const side of ['left', 'right']) d.querySelector(`.${side}-grip`).dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
        const palette = d.getElementById('palette'), props = d.getElementById('properties'), grip = palette.nextElementSibling;
        const h0 = palette.getBoundingClientRect().height, p0 = props.getBoundingClientRect().height;
        for (const [type, y] of [['pointerdown', 300], ['pointermove', 350], ['pointerup', 350]]) grip.dispatchEvent(new PointerEvent(type, {clientY: y, button: 0, pointerId: 1, bubbles: true}));
        const panes = palette.getBoundingClientRect().height > h0 && props.getBoundingClientRect().height < p0 && !!localStorage.getItem('tools.pane.uidesign.palette');
        grip.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
        U.createSketch();
        const cv = d.getElementById('canvas'), r = cv.getBoundingClientRect();
        const card = [...d.querySelectorAll('.part-card')].find(c => c.textContent === 'Panel');
        const transfer = new DataTransfer();
        card.dispatchEvent(new DragEvent('dragstart', {dataTransfer: transfer, bubbles: true}));
        cv.dispatchEvent(new DragEvent('drop', {dataTransfer: transfer, bubbles: true, clientX: r.x + r.width * .1, clientY: r.y + r.height * .1}));
        const panel = U.doc().nodes[0];
        const dragged = panel?.type === 'panel';
        if (!dragged) return {dragged};
        U.select(null);
        for (const type of ['overlap', 'top', 'storage', 'matgrid', 'slot', 'menu', 'scroll', 'slider', 'tabs', 'button', 'pic', 'text', 'note']) U.insert(type, {x: 400, y: 100});
        const tabs = U.doc().nodes.find(n => n.type === 'tabs');
        const tabParent = U.entries(U.doc()).find(e => e.node.id === tabs.id);
        U.insert('button', {x: 410, y: 140}, tabParent);
        U.edit(() => {tabs.current = 1;});
        U.insert('text', {x: 410, y: 140}, U.entries(U.doc()).find(e => e.node.id === tabs.id));
        const pages = tabs.children.map(n => n.tab).join() === '0,1';
        const visibility = U.entries(U.doc()).filter(e => e.parent?.node.id === tabs.id).map(e => e.active).join() === 'false,true';
        const {IMAGES} = await import('/tools/common/icons.js');
        const key = Object.keys(IMAGES)[0];
        const pic = U.doc().nodes.find(n => n.type === 'pic');
        const slot = U.doc().nodes.find(n => n.type === 'slot');
        const items = U.doc().nodes.find(n => n.type === 'storage');
        U.edit(() => {pic.image = key; slot.image = key;});
        U.select(items.id);
        const frameBox = [...d.querySelectorAll('#properties .field')].find(e => e.textContent.includes('顯示外框')).querySelector('input');
        frameBox.click(); const frameOff = !items.frame;
        for (let i = 0; i < 100 && !U.S.pictures.has(key); i++) await new Promise(r => setTimeout(r, 20));
        const picture = !!U.S.pictures.get(key);
        await U.save();
        return {dragged, left: sizes1[0] > sizes0[0] && sizes1[1] < sizes0[1], right: sizes2[2] > sizes1[2] && sizes2[1] < sizes1[1], panes,
            types: new Set(U.doc().nodes.map(n => n.type)).size, pages, visibility, picture, slot: slot.image === key, frameOff};
    });
    t.check('左欄與中欄可調整', more.left);
    t.check('右欄與中欄可調整', more.right);
    t.check('右欄上下窗格高度可調整並記住', more.panes);
    t.check('從零件庫拖曳到畫布', more.dragged);
    t.eq('Spacer 以外的零件都可以放在根層', more.types, 14);
    t.check('Tag 視窗各頁有獨立子零件', more.pages && more.visibility);
    t.check('Pic 從遊戲素材載入圖片', more.picture);
    t.check('單個物品格可使用素材、物品欄可隱藏外框', more.slot && more.frameOff);
    const matgrid = await frame.evaluate(async () => {
        const U = window.__uidesign, d = U.doc(), n = d.nodes.find(n => n.type === 'matgrid');
        const {handles, selectionLock} = await import('/tools/uidesign/draw.js');
        const size = () => [n.w, n.h, n.width, n.height].join();
        const base = size();
        U.select(n.id);
        const lock = handles({x: 0, y: 0, w: 1, h: 1}, selectionLock(U.entries(d), [n.id])).length;
        const field = (label) => [...document.querySelectorAll('#properties .field')].find(e => e.firstChild.textContent === label)?.querySelector('input');
        const readonly = field('寬度').readOnly && field('高度').readOnly;
        const set = (label, v) => {const e = field(label); e.value = v; e.dispatchEvent(new Event('change', {bubbles: true}));};
        set('欄數', 4); set('列數', 2); set('格子大小', 50); set('左右格距', 10); set('上下格距', 0);
        const changed = size();
        const {validateSketch} = await import('/tools/uidesign/model.js');
        const copy = structuredClone(d);
        validateSketch(copy, `${copy.id}.json`);
        let rejected = false;
        copy.nodes.find(v => v.type === 'matgrid').space.column = -1;
        try {validateSketch(copy, `${copy.id}.json`);} catch {rejected = true;}
        for (let i = 0; i < 5; i++) U.undo(-1);
        const back = U.doc().nodes.find(v => v.type === 'matgrid');
        return {base, lock, readonly, changed, rejected, undone: [back.w, back.h].join()};
    });
    t.eq('物品格組預設 3×3 的大小', matgrid.base, '260,260,260,260');
    t.eq('物品格組改欄列、格子大小、格距＝大小自動算', matgrid.changed, '240,110,240,110');
    t.check('物品格組沒有縮放把手、寬高唯讀', matgrid.lock === 0 && matgrid.readonly);
    t.check('物品格組檢查設定、可復原', matgrid.rejected && matgrid.undone === '260,260');
    const resize = await frame.evaluate(() => {
        const U = window.__uidesign, d = U.doc(), panel = d.nodes[0];
        U.select(panel.id);
        document.getElementById('snap').checked = true;
        const c = document.getElementById('canvas').getBoundingClientRect();
        return {x: c.x + (panel.x + panel.w) * c.width / d.width, y: c.y + (panel.y + panel.h) * c.height / d.height, w: panel.w, h: panel.h};
    });
    await t.page.mouse.move(frameRect.x + resize.x, frameRect.y + resize.y);
    await t.page.mouse.down();
    await t.page.mouse.move(frameRect.x + resize.x + 18, frameRect.y + resize.y + 14, {steps: 4});
    await t.page.mouse.up();
    const preview = await frame.evaluate(({w, h}) => {
        const U = window.__uidesign, d = U.doc(), panel = d.nodes[0];
        const resized = panel.w > w && panel.h > h && panel.w % 10 === 0 && panel.h % 10 === 0;
        const scroll = d.nodes.find(n => n.type === 'scroll');
        U.edit(() => {scroll.x = 650; scroll.y = 300; scroll.width = 220; scroll.height = 160;});
        U.insert('text', {x: 660, y: 610}, U.entries(d).find(e => e.node.id === scroll.id));
        document.getElementById('preview').click();
        const c = document.getElementById('canvas').getBoundingClientRect();
        return {resized, x: c.x + (scroll.x + scroll.w - 7) * c.width / d.width, y: c.y + (scroll.y + scroll.h - 5) * c.height / d.height};
    }, resize);
    t.check('實際拖曳右下把手縮放並吸附格點', preview.resized);
    await t.page.mouse.click(frameRect.x + preview.x, frameRect.y + preview.y);
    const scrolled = await frame.evaluate(async () => {
        const U = window.__uidesign, scroll = U.doc().nodes.find(n => n.type === 'scroll');
        const child = U.entries(U.doc()).find(e => e.parent?.node.id === scroll.id);
        const visible = scroll.scrollY > 0 && child.rect.y < scroll.y;
        await U.save();
        return visible;
    });
    t.check('預覽捲動 Panel 帶動超出範圍的子零件', scrolled);
    const layout = await frame.evaluate(async () => {
        const {newSketch, newPart, validateSketch, layoutSketch, entries, contentBox, scrollMax, reparent} = await import('/tools/uidesign/model.js');
        const {handles, selectionLock} = await import('/tools/uidesign/draw.js');
        const legacy = newSketch('legacy');
        const old = {id:'legacy-panel', name:'Panel', type:'panel', x:0, y:0, w:100, h:100, children:[{id:'legacy-button', name:'Btn', type:'button', x:8, y:8, w:40, h:32, text:'Old'}]};
        legacy.nodes.push(old);
        validateSketch(legacy, `${legacy.id}.json`);
        const migrated = old.orientation === 'x' && old.space.top === 0 && Array.isArray(old.children[0].children) &&
            old.bg.color === 'PRIMARY' && old.children[0].bg.color === 'DARK' && old.width === 100 && old.align === 'center';
        const part = (type, w, h, more = {}) => Object.assign(newPart(type, 0, 0), {width: w, height: h}, more);
        const space = (left, right, top, bottom, item) => ({left, right, top, bottom, item});
        const sketch = (...nodes) => {const d = newSketch(); d.nodes.push(...nodes); layoutSketch(d); return d;};
        const size = n => [n.w, n.h].join('×'), rect = n => [n.x, n.y, n.w, n.h].join();
        const out = {};

        const a = part('button', 100, 40), b = part('button', 60, 30);
        const p = part('panel', 120, 50, {space: space(10, 20, 5, 15, 10), children: [a, b]});
        const d = sketch(p);
        out.grow = size(p) + ' ' + p.width;
        p.children.pop(); layoutSketch(d);
        out.shrink = size(p);
        p.children.push(b); p.orientation = 'y'; layoutSketch(d);
        out.vertical = size(p) + ' ' + rect(b);
        out.free = size(sketch(part('overlap', 120, 50, {children: [a, b]})).nodes[0]);

        // rexUI：300 寬，A 60、B 40＋proportion 1 → 240；A 280 → 撐到 320，B 維持 40
        const x = part('button', 60, 20), y = part('button', 40, 20, {proportion: 1, expand: true});
        const q = part('panel', 300, 50, {children: [x, y]}), qd = sketch(q);
        out.share = [rect(x), rect(y)].join(' ');
        x.width = 280; layoutSketch(qd);
        out.noRoom = [size(q), rect(y)].join(' ');
        x.width = 60; x.proportion = 2; x.align = 'bottom'; layoutSketch(qd);
        out.ratio = [rect(x), rect(y)].join(' ');

        // 只看子零件自己的外框，不管更裡面超出的
        const inside = part('button', 50, 30), wrapper = part('panel', 40, 40, {orientation: 'y', children: [inside]});
        inside.children.push(part('pic', 300, 300)); sketch(wrapper);
        out.nested = size(wrapper);

        const c = part('text', 200, 250, {expand: true}), s = part('scroll', 100, 80, {space: space(10, 20, 0, 0, 8), children: [c, part('button', 50, 30, {proportion: 1})]});
        s.contentHeight = 8; sketch(s);
        out.scroll = [size(s), rect(c), rect(s.children[1]), scrollMax(s)].join(' ');

        const small = part('button', 50, 30, {tab: 0}), big = part('button', 400, 300, {tab: 1});
        const tabs = part('tabs', 260, 150, {children: [small, big]}), td = sketch(tabs);
        const area = () => {const v = contentBox(entries(td)[0]); return [v.x, v.y, v.w, v.h].join();};
        out.tabSmall = size(tabs) + ' ' + area();
        tabs.current = 1; layoutSketch(td); out.tabBig = size(tabs);
        tabs.current = 0; layoutSketch(td); out.tabBack = size(tabs);
        out.sides = ['bottom', 'left', 'right'].map(v => {tabs.side = v; layoutSketch(td); return area();}).join(' ');

        const lock = (type, more, own) => {const k = part('button', 50, 30, more), all = entries(sketch(part(type, 200, 200, {...own, children: [k]}))); return handles({x: 0, y: 0, w: 50, h: 30}, selectionLock(all, [k.id])).length;};
        out.locks = [lock('panel', {}), lock('panel', {expand: true}), lock('panel', {expand: true, proportion: 1}, {orientation: 'y'}), lock('overlap', {expand: true, proportion: 1}), lock('scroll', {proportion: 1})].join();
        const tabDoc = newSketch(), outer = newPart('tabs', 0, 0), inner = newPart('tabs', 400, 0);
        outer.tabs.push('第三頁'); outer.current = 2; inner.current = 1;
        tabDoc.nodes.push(outer, inner);
        reparent(tabDoc, [inner.id], entries(tabDoc)[0]);
        validateSketch(tabDoc, `${tabDoc.id}.json`);
        const nestedPage = inner.tab === 2 && inner.current === 1;
        reparent(tabDoc, [inner.id], null);
        validateSketch(tabDoc, `${tabDoc.id}.json`);
        const rootPage = inner.current === 1 && inner.tab === undefined;
        return {migrated, nestedPage, rootPage, ...out};
    });
    t.check('既有草圖自動補齊排版與子零件欄位', layout.migrated);
    t.eq('水平排列照內容＋內距＋間距撐大，設定值不變', layout.grow, '200×60 120');
    t.eq('內容變少就縮回，不小於設定值', layout.shrink, '130×60');
    t.eq('垂直排列撐高，子零件預設置中', layout.vertical, '130×100 20,50,60,30');
    t.eq('自由排列照設定值，不撐大', layout.free, '120×50');
    t.eq('proportion 分到剩下的整塊、expand 撐滿、沒寫置中', layout.share, '0,15,60,20 60,0,240,50');
    t.eq('沒有剩餘空間時維持原尺寸並撐大父零件', layout.noRoom, '320×50 280,0,40,50');
    t.eq('照 2：1 分配，align 靠下', layout.ratio, '0,30,200,20 200,0,100,50');
    t.eq('只看子零件自己的外框，超出的孫零件不算', layout.nested, '50×40');
    t.eq('可滑動 Panel 撐寬不撐高，直向沒有剩餘空間可分', layout.scroll, '255×80 0,0,200,250 75,258,50,30 208');
    t.eq('Tag 視窗的內容頁扣掉頁籤列', layout.tabSmall, '260×150 0,46,260,104');
    t.eq('Tag 視窗照目前頁撐大', layout.tabBig, '400×346');
    t.eq('切回小的頁縮回設定值', layout.tabBack, '260×150');
    t.eq('頁籤可放下、左、右，內容頁讓出那一邊', layout.sides, '0,0,260,104 92,0,168,150 0,0,168,150');
    t.eq('父零件決定的方向沒有縮放把手', layout.locks, '8,2,0,8,8');
    t.check('Tag 視窗換父層時保留自身頁籤，與所屬頁籤獨立', layout.nestedPage && layout.rootPage);
    const side = await frame.evaluate(async () => {
        const U = window.__uidesign, d = U.doc(), tabs = d.nodes.find(n => n.type === 'tabs'), record = U.S.docs.get(U.S.current), index = record.index;
        const others = d.nodes.filter(n => n !== tabs);
        U.edit(() => {d.nodes.splice(0, d.nodes.length, tabs); tabs.x = 100; tabs.y = 100; tabs.current = 0;});
        if (U.S.preview) document.getElementById('preview').click();
        U.select(tabs.id);
        document.querySelector('[data-group="settings"]').open = true;
        const select = [...document.querySelectorAll('[data-group="settings"] .field')].find(e => e.textContent.includes('頁籤位置')).querySelector('select');
        select.value = 'right'; select.dispatchEvent(new Event('change', {bubbles: true}));
        document.getElementById('preview').click();
        const {tabLayout} = await import('/tools/uidesign/model.js');
        const t = tabLayout(tabs, U.entries(d)[0].rect).tabs[1], c = document.getElementById('canvas').getBoundingClientRect();
        return {index, side: tabs.side, id: tabs.id, others: others.length, x: c.x + (t.x + t.w / 2) * c.width / d.width, y: c.y + (t.y + t.h / 2) * c.height / d.height};
    });
    await t.page.mouse.click(frameRect.x + side.x, frameRect.y + side.y);
    const clicked = await frame.evaluate(({index, id}) => {
        const U = window.__uidesign, page = U.doc().nodes.find(n => n.id === id).current;
        while (U.S.docs.get(U.S.current).index > index) U.undo(-1);
        return page;
    }, side);
    t.check('右欄可改頁籤位置，預覽點右側頁籤切換頁', side.side === 'right' && clicked === 1);
    const labels = await frame.evaluate(async () => {
        const U = window.__uidesign, before = U.S.selected, preview = U.S.preview;
        const spans = () => [...document.querySelectorAll('#properties .field > span')];
        const read = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
        const missing = [], options = {};
        const index = U.S.docs.get(U.S.current).index;
        const tabs = U.entries(U.doc()).find(e => e.node.type === 'tabs');
        U.insert('panel', {x: 0, y: 0}, tabs);
        U.insert('note', {x: 0, y: 0});
        U.edit(d => {Object.assign(d.nodes.at(-1).end, {target: tabs.node.id, fx: .5, fy: .5});});
        // 沒綁定的註解本來就沒有 end.target
        for (const e of U.entries(U.doc()).filter(e => e.node.type !== 'note' || e.node.end.target))
        {
            U.select(e.node.id);
            for (const span of spans())
                if (span.textContent === '父零件' ? span.title : read(e.node, span.title) === undefined) missing.push(`${e.node.type} ${span.textContent}=${span.title}`);
            for (const s of document.querySelectorAll('#properties select')) options[`${e.node.type}.${s.closest('.field').querySelector('span').title}`] = [...s.options].map(o => o.text).join();
        }
        U.select(null);
        const root = spans().map(s => s.title).join();
        while (U.S.docs.get(U.S.current).index > index) U.undo(-1);
        U.S.selected = before; U.S.preview = preview;
        return {missing: missing.join(' | '), options, root};
    });
    t.eq('每個欄位名 hover 的路徑都對得到 JSON，父零件不顯示', labels.missing, '');
    t.eq('草圖屬性 hover 顯示英文', labels.root, 'name,width,height,memo');
    t.eq('排版方向只有 Panel 有，選項為中文＋英文', [labels.options['panel.orientation'], labels.options['scroll.orientation'], labels.options['tabs.orientation'], labels.options['overlap.orientation']].join('/'), '水平 x,垂直 y///');
    t.eq('頁籤位置與滑桿方向選項', labels.options['tabs.side'] + ' ' + labels.options['slider.direction'], '上 top,下 bottom,左 left,右 right 水平 horizontal,垂直 vertical');
    t.eq('文字對齊選項', labels.options['text.textAlign'], '靠左 left,置中 center,靠右 right');
    t.check('對齊選項為中文＋英文，自取的頁籤名稱不加', labels.options['panel.align'].startsWith('置中 center,左 left') && labels.options['panel.tab'] === '頁籤一,頁籤二');
    const parentDrag = await frame.evaluate(() => {
        const U = window.__uidesign, d = U.doc(), button = d.nodes.find(n => n.type === 'button'), slot = d.nodes.find(n => n.type === 'slot');
        U.edit(() => {button.x = 100; button.y = 450; button.width = 180; button.height = 80; slot.x = 400; slot.y = 450; slot.width = slot.height = 80;});
        document.getElementById('preview').click(); U.select(slot.id);
        const r = document.getElementById('canvas').getBoundingClientRect();
        const point = (n) => ({x: r.x + (n.x + n.w / 2) * r.width / d.width, y: r.y + (n.y + n.h / 2) * r.height / d.height});
        return {start: point(slot), target: point(button), slot: slot.id, button: button.id};
    });
    await t.page.mouse.move(frameRect.x + parentDrag.start.x, frameRect.y + parentDrag.start.y);
    await t.page.mouse.down();
    await t.page.mouse.move(frameRect.x + parentDrag.target.x, frameRect.y + parentDrag.target.y, {steps: 6});
    const highlighted = await frame.evaluate(() => {
        const U = window.__uidesign;
        return !!U.S.drop && U.S.gesture.target?.node.type === 'button';
    });
    await t.page.mouse.up();
    const dragOut = await frame.evaluate(({slot, button}) => {
        const U = window.__uidesign, d = U.doc(), entries = U.entries(d);
        const child = entries.find(e => e.node.id === slot), r = document.getElementById('canvas').getBoundingClientRect();
        const point = (x,y) => ({x:r.x+x*r.width/d.width,y:r.y+y*r.height/d.height});
        return {nested: child?.parent?.node.id === button, start: point(child.rect.x+child.rect.w/2, child.rect.y+child.rect.h/2), target: point(900,650)};
    }, parentDrag);
    t.check('直接拖曳將零件放到其他零件下，拖曳中顯示目標', dragOut.nested && highlighted);
    await t.page.mouse.move(frameRect.x + dragOut.start.x, frameRect.y + dragOut.start.y);
    await t.page.mouse.down();
    await t.page.mouse.move(frameRect.x + dragOut.target.x, frameRect.y + dragOut.target.y, {steps: 6});
    await t.page.mouse.up();
    const unnested = await frame.evaluate(({slot, button}) => {
        const U = window.__uidesign, child = U.doc().nodes.find(n => n.id === slot);
        const root = !!child && Math.abs(child.x + child.w / 2 - 900) <= 10 && Math.abs(child.y + child.h / 2 - 650) <= 10;
        U.undo(-1);
        const restored = U.doc().nodes.find(n => n.id === button)?.children.some(n => n.id === slot);
        return root && restored;
    }, parentDrag);
    t.check('拖到畫布空白處回到根層並可復原', unnested);
    await t.page.mouse.move(frameRect.x + dragOut.start.x, frameRect.y + dragOut.start.y);
    await t.page.mouse.down();
    await t.page.keyboard.down('Shift');
    await t.page.mouse.move(frameRect.x + dragOut.target.x, frameRect.y + dragOut.target.y, {steps: 6});
    await t.page.mouse.up();
    await t.page.keyboard.up('Shift');
    const locked = await frame.evaluate(({slot, button}) => {
        const U = window.__uidesign, child = U.entries(U.doc()).find(e => e.node.id === slot);
        const kept = child.parent?.node.id === button && Math.abs(child.rect.x + child.rect.w / 2 - 900) <= 10;
        U.undo(-1);
        return kept;
    }, parentDrag);
    t.check('拖曳中按 Shift 保留父零件及移動位置', locked);
    const nesting = await frame.evaluate(async ({slot, button}) => {
        const U = window.__uidesign, d = U.doc(), parent = d.nodes.find(n => n.id === button), child = parent.children.find(n => n.id === slot);
        if (!child) return false;
        const pic = d.nodes.find(n => n.type === 'pic'), row = id => document.querySelector(`#tree [data-id="${id}"]`);
        const transfer = new DataTransfer();
        row(pic.id).dispatchEvent(new DragEvent('dragstart', {dataTransfer: transfer, bubbles: true}));
        const rect = row(slot).getBoundingClientRect();
        row(slot).dispatchEvent(new DragEvent('drop', {dataTransfer: transfer, bubbles: true, clientY:rect.top + rect.height / 2}));
        const moved = child.children.some(n => n.id === pic.id);
        await U.save();
        return moved;
    }, parentDrag);
    t.check('階層樹拖曳支援任意非註解父零件', nesting);
    const reorder = await frame.evaluate(() => {
        const U = window.__uidesign, d = U.doc();
        U.insert('panel', {x: 80, y: 600});
        const p = d.nodes.at(-1);
        U.edit(() => {p.width = 300; p.height = 100; p.space.item = 10;});
        U.insert('button', {x: 80, y: 600}, U.entries(d).find(e => e.node === p));
        U.insert('button', {x: 80, y: 600}, U.entries(d).find(e => e.node === p));
        const [first, second] = p.children;
        U.edit(() => {first.height = second.height = 70;}); U.select(first.id);
        const r = document.getElementById('canvas').getBoundingClientRect();
        const point = (x,y) => ({x:r.x+x*r.width/d.width,y:r.y+y*r.height/d.height});
        return {start:point(p.x + first.x + first.w/2, p.y+35), end:point(p.x+second.x+second.w-10,p.y+35), first: first.id, second: second.id, parent:p.id};
    });
    await t.page.mouse.move(frameRect.x + reorder.start.x, frameRect.y + reorder.start.y);
    await t.page.mouse.down();
    await t.page.mouse.move(frameRect.x + reorder.end.x, frameRect.y + reorder.end.y, {steps: 5});
    await t.page.mouse.up();
    const reordered = await frame.evaluate(async ({parent, first, second}) => {
        const U = window.__uidesign, p = U.doc().nodes.find(n => n.id === parent);
        const sorted = p.children[0].id === second && p.children[1].id === first && p.children[1].x === p.children[0].w + p.space.item;
        await U.save(); return sorted;
    }, reorder);
    t.check('拖曳自動排列的子零件可重新排序', reordered);
    const grab = await frame.evaluate(() => {
        const U = window.__uidesign, d = U.doc(), index = U.S.docs.get(U.S.current).index;
        U.S.selected = [];
        U.insert('panel', {x: 700, y: 600});
        const outer = d.nodes.at(-1), entry = n => U.entries(U.doc()).find(e => e.node.id === n.id);
        U.edit(() => {outer.width = 100; outer.height = 60;});
        U.insert('panel', {x: 700, y: 600}, entry(outer));
        const a = outer.children[0];
        U.edit(() => {a.width = 100; a.height = 60;});
        U.insert('button', {x: 700, y: 600}, entry(a));
        const fill = a.children[0];
        U.edit(() => {fill.width = 100; fill.height = 60;});
        U.insert('button', {x: 700, y: 600}, entry(outer));
        const b = outer.children[1];
        U.edit(() => {b.width = 100; b.height = 60;});
        U.select(outer.id);
        window.__menus = [];
        addEventListener('contextmenu', e => window.__menus.push(e.defaultPrevented));
        const r = document.getElementById('canvas').getBoundingClientRect();
        const point = (x, y) => ({x: r.x + x * r.width / d.width, y: r.y + y * r.height / d.height});
        return {index, before: U.S.docs.get(U.S.current).index, outer: outer.id, a: a.id, b: b.id, x: outer.x, y: outer.y,
            start: point(outer.x + 50, outer.y + 30), end: point(outer.x + 10, outer.y - 20), right: point(outer.x + 180, outer.y + 30), away: point(1000, 750)};
    });
    const rightDrag = async (from, to) => {
        await t.page.mouse.move(frameRect.x + from.x, frameRect.y + from.y);
        await t.page.mouse.down({button: 'right'});
        await t.page.mouse.move(frameRect.x + to.x, frameRect.y + to.y, {steps: 5});
        const cursor = await frame.evaluate(() => document.getElementById('canvas').style.cursor);
        await t.page.mouse.up({button: 'right'});
        return cursor;
    };
    const grabCursor = await rightDrag(grab.start, grab.end);
    const grabbed = await frame.evaluate(({outer, x, y, before}) => {
        const U = window.__uidesign, r = U.S.docs.get(U.S.current), n = U.doc().nodes.find(n => n.id === outer);
        const moved = [n?.x - x, n?.y - y, n?.children.length, r.index - before, U.S.selected.join() === outer].join();
        U.undo(-1);
        const back = U.doc().nodes.find(n => n.id === outer);
        return {moved, undone: back.x === x && back.y === y, cursor: document.getElementById('canvas').style.cursor};
    }, grab);
    t.eq('右鍵拖曳移動被子零件蓋滿的外框，選取不變、算一步', grabbed.moved, '-40,-50,2,1,true');
    t.check('右鍵拖曳時游標為四向箭頭，放開恢復，可復原', grabCursor === 'move' && grabbed.cursor === '' && grabbed.undone);
    await frame.evaluate(id => window.__uidesign.select(id), grab.a);
    await rightDrag(grab.start, grab.right);
    const grabOrder = await frame.evaluate(({outer, a, b}) => {
        const U = window.__uidesign, sorted = U.doc().nodes.find(n => n.id === outer).children.map(n => n.id).join() === [b, a].join();
        U.undo(-1);
        return sorted;
    }, grab);
    t.check('右鍵拖曳自動排列裡的外框＝換順序', grabOrder);
    await rightDrag(grab.start, grab.away);
    const grabParent = await frame.evaluate(({outer, a}) => {
        const U = window.__uidesign, kept = U.doc().nodes.find(n => n.id === outer).children.some(n => n.id === a);
        U.S.docs.get(U.S.current).index > 0 && U.undo(-1);
        return kept;
    }, grab);
    t.check('右鍵拖到父零件外不換父零件', grabParent);
    const grabNone = await frame.evaluate(({outer}) => {
        const U = window.__uidesign; U.select(outer);
        return U.S.docs.get(U.S.current).index;
    }, grab);
    await rightDrag(grab.away, grab.start);
    await frame.evaluate(() => document.getElementById('preview').click());
    await rightDrag(grab.start, grab.end);
    const grabIdle = await frame.evaluate(async ({index, none}) => {
        const U = window.__uidesign, same = U.S.docs.get(U.S.current).index === none;
        document.getElementById('preview').click();
        while (U.S.docs.get(U.S.current).index > index) U.undo(-1);
        await U.save();
        return {same, menus: window.__menus.length > 0 && window.__menus.every(Boolean)};
    }, {index: grab.index, none: grabNone});
    t.check('在選取範圍外或預覽互動模式按右鍵不移動', grabIdle.same);
    t.check('畫布上不跳瀏覽器右鍵選單', grabIdle.menus);
    const spacer = await frame.evaluate(async () => {
        const {newSketch, newPart, validateSketch, layoutSketch, reparent, entries} = await import('/tools/uidesign/model.js');
        const {render} = await import('/tools/uidesign/draw.js');
        const out = {}, rect = n => [n.x, n.y, n.w, n.h].join();
        const d = newSketch(), panel = newPart('panel', 0, 0), a = newPart('button', 0, 0), b = newPart('button', 0, 0), s = newPart('spacer', 0, 0), s2 = newPart('spacer', 0, 0);
        panel.width = 300; panel.height = 60; panel.bg.alpha = 0;
        panel.children.push(a, s, b); d.nodes.push(panel); layoutSketch(d);
        out.push = [a, s, b].map(rect).join(' ');
        s2.proportion = 2; panel.children.push(s2); layoutSketch(d);
        out.ratio = [s.w, s2.w].join();
        panel.children.pop(); panel.width = 100; layoutSketch(d);
        out.tight = panel.w + ' ' + s.w;
        validateSketch(d, `${d.id}.json`);
        out.clean = !['bg', 'children', 'width', 'expand', 'align'].some(k => k in s);
        const scroll = newPart('scroll', 0, 200), all = () => entries(d);
        d.nodes.push(scroll);
        out.refused = !reparent(d, [s.id], null) && !reparent(d, [s.id], all().find(e => e.node === scroll)) && !reparent(d, [a.id], all().find(e => e.node === s));
        const bad = structuredClone(d); bad.nodes.push(newPart('spacer', 0, 0));
        try {validateSketch(bad, `${bad.id}.json`); out.rejected = false;} catch {out.rejected = true;}
        const only = newSketch(), box = newPart('panel', 0, 0), cv = document.createElement('canvas');
        box.bg.alpha = 0; box.children.push(newPart('spacer', 0, 0)); only.nodes.push(box); layoutSketch(only);
        cv.width = only.width; cv.height = only.height;
        const g = cv.getContext('2d'), ink = opt => {render(g, only, opt); return g.getImageData(0, 0, cv.width, cv.height).data.some(v => v);};
        out.draw = [ink({}), ink({guides: true})].join();
        return out;
    });
    t.eq('Spacer 把兩個子零件推到左右兩端', spacer.push, '0,12,100,36 100,0,100,60 200,12,100,36');
    t.eq('兩個 Spacer 照 1：2 分', spacer.ratio, '33,67');
    t.eq('沒有剩餘空間時 Spacer 是 0，不撐大 Panel', spacer.tight, '200 0');
    t.check('Spacer 只存自己的欄位', spacer.clean);
    t.check('Spacer 不能移到根層／可滑動 Panel，也不能放子零件', spacer.refused && spacer.rejected);
    t.eq('Spacer 只在編輯時畫，PNG 不畫', spacer.draw, 'false,true');
    const spacerUi = await frame.evaluate(async () => {
        const U = window.__uidesign, d = document, r = U.S.docs.get(U.S.current), index = r.index, out = {};
        const card = [...d.querySelectorAll('.part-card')].find(c => c.textContent === 'Spacer');
        const warned = () => (window.__warns ?? []).splice(0).some(v => v.includes('Spacer 只能放在'));
        U.select(null); card.click();
        out.rootBlocked = warned() && r.index === index;
        U.insert('panel', {x: 80, y: 20});
        const p = U.doc().nodes.at(-1), entry = () => U.entries(U.doc()).find(e => e.node.id === p.id);
        U.edit(() => {p.width = 300; p.height = 60;});
        U.insert('button', {x: 80, y: 20}, entry());
        card.click();
        out.sibling = p.children.map(n => n.type).join();
        const id = p.children[1].id;
        d.getElementById('expandProperties').click();
        out.fields = [...d.querySelectorAll('#properties .field > span')].map(s => s.textContent).join();
        out.parents = [...d.querySelectorAll('#properties .field')].find(f => f.textContent.startsWith('父零件')).querySelector('select').options[0].text !== '畫布';
        U.insert('button', {x: 80, y: 20}, entry());
        U.select(id);
        U.copy(); U.paste();
        out.paste = p.children.filter(n => n.type === 'spacer').length === 2;
        U.undo(-1);
        const c = d.getElementById('canvas').getBoundingClientRect(), doc = U.doc();
        const point = (x, y) => ({x: c.x + x * c.width / doc.width, y: c.y + y * c.height / doc.height});
        const e = U.entries(doc).find(e => e.node.id === id).rect;
        return {...out, index, id, panel: p.id, start: point(e.x + e.w / 2, e.y + 10), end: point(1000, 740), left: point(100, e.y + 10), before: r.index};
    });
    t.check('沒選容器時點 Spacer 擋下並提示', spacerUi.rootBlocked);
    t.eq('選中 Panel 裡的按鈕時，Spacer 放進那個 Panel', spacerUi.sibling, 'button,spacer');
    t.eq('Spacer 屬性只有名稱、父零件、比例、備註', spacerUi.fields, '名稱,父零件,分配比例,功能備註');
    t.check('Spacer 的父零件選單沒有畫布，可複製貼上', spacerUi.parents && spacerUi.paste);
    const dragSpacer = async to => {
        await t.page.mouse.move(frameRect.x + spacerUi.start.x, frameRect.y + spacerUi.start.y);
        await t.page.mouse.down();
        await t.page.mouse.move(frameRect.x + to.x, frameRect.y + to.y, {steps: 6});
        await t.page.mouse.up();
        await new Promise(r => setTimeout(r, 50));
    };
    await dragSpacer(spacerUi.end);
    const spacerOut = await frame.evaluate(({panel, before}) => {
        const U = window.__uidesign, warned = (window.__warns ?? []).splice(0).some(v => v.includes('Spacer 只能放在'));
        return warned && U.S.docs.get(U.S.current).index === before && U.entries(U.doc()).find(e => e.node.id === panel).node.children[1].type === 'spacer';
    }, spacerUi);
    t.check('把 Spacer 拖到畫布空白處擋下，留在原位', spacerOut);
    await dragSpacer(spacerUi.left);
    const spacerSort = await frame.evaluate(async ({panel, index}) => {
        const U = window.__uidesign, order = U.entries(U.doc()).find(e => e.node.id === panel).node.children.map(n => n.type).join();
        while (U.S.docs.get(U.S.current).index > index) U.undo(-1);
        await U.save();
        return order;
    }, spacerUi);
    t.eq('在 Panel 裡拖曳 Spacer 可重新排序', spacerSort, 'spacer,button,button');
    await frame.waitForFunction(() => !window.parent.document.querySelector('[data-tab="uidesign"]').classList.contains('dirty'));
    await t.page.reload();
    await t.page.waitForFunction(() => window.__tools && document.querySelector('iframe')?.contentWindow.__uidesign);
    await t.page.evaluate(async () => {
        const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('design-test');
        await window.__tools.setProject(root);
    });
    await t.page.waitForFunction(() => document.querySelector('iframe')?.contentWindow.__uidesign?.S.docs.size === 2);
    t.ok('重開分頁可讀回兩份 JSON 草圖');
});
