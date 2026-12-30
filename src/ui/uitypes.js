import {Space} from 'phaser3-rex-plugins/templates/ui/ui-components.js'
import {GM, UI} from '../core/setting.js'
import * as ui from './uicomponents.js'
import {EquipSlot, Doll, AbilitySlot, CraftSlot} from './uiclass.js'
import {FUEL_SLOT, OUTPUT_SLOT} from '../systems/manufacture.js'
import {TYPES} from './uibuild.js'
import {SCHEMA} from '../data/uischema.js'

// ui.json 型別怎麼建物件：make(scene, node, R)；規格（kids／ext／params）在 src/data/uischema.js
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const cat = s => String(s ?? '').split('|').reduce((a, k) => a | (GM.CAT[k.trim()] ?? 0), 0);
const panel = (s, n, R) => ui.uPanel(s, clean({orientation:n.orientation, space:R.space(n), bg:R.bg(n.bg), width:n.width, height:n.height}));

function overlap(scene, n, R)
{
    const defaults = SCHEMA.overlap.init;
    const box = scene.rexUI.add.overlapSizer({width:n.width ?? defaults.width, height:n.height ?? defaults.height});
    if(n.bg) {ui.uBg.call(box, scene, R.bg(n.bg));}
    // 子元件可以超出外框，不參與父容器的最小尺寸計算。
    box.getChildrenWidth = () => 0;
    box.getChildrenHeight = () => 0;
    box._addKid = (child, ext) => {
        const node = child._uiNode;
        box.add(child, {align:node.align ?? 'left-top', expand:node.expand ?? false,
                        padding:ext.padding ?? 0, offsetX:node.offsetX, offsetY:node.offsetY});
    };
    return box;
}

function fitText(text, width, height, wrapWidth)
{
    if(!text || (!width && !height)) {return;}
    if(width) {text.setWrapWidth(Math.min(width, wrapWidth || width)).setWrapMode('char');}
    text.setFixedSize(width ?? 0, height ?? 0);
    if(!height) {return;}

    const maxSize = parseFloat(text.style.fontSize);
    const fits = () => text.canvasText.linesHeight <= height && (!width || text.canvasText.linesWidth <= width);
    const fit = () => {
        if(parseFloat(text.style.fontSize) !== maxSize) {text.setFontSize(maxSize);}
        if(fits()) {return;}
        let low = 1, high = Math.floor(maxSize);
        while(low < high)
        {
            const size = Math.ceil((low + high) / 2);
            text.setFontSize(size);
            if(fits()) {low = size;}
            else {high = size - 1;}
        }
        text.setFontSize(low);
    };
    const setText = text.setText.bind(text);
    text.setText = value => {
        const before = text.text;
        setText(value);
        if(before !== text.text) {fit();}
        return text;
    };
    fit();
}

function sizeButton(btn, n)
{
    if(!n.width && !n.height) {return;}
    const space = btn.space;
    if(n.width) {space.left = space.right = Math.min(space.left, Math.floor(n.width / 4));}
    if(n.height) {space.top = space.bottom = Math.min(space.top, Math.floor(n.height / 4));}
    const {left, right, top, bottom} = space;
    let width = n.width && Math.max(1, n.width - left - right);
    const height = n.height && Math.max(1, n.height - top - bottom);
    const icon = btn._icon;
    if(icon)
    {
        const iconLimit = width ? width / (btn._text ? 2 : 1) : Infinity;
        const scale = Math.min(1, iconLimit / icon.displayWidth, (height ?? Infinity) / icon.displayHeight);
        if(scale < 1) {btn.setChildScale(icon, icon.scaleX * scale, icon.scaleY * scale);}
        if(width && btn._text)
        {
            space.item = Math.min(space.item, Math.floor(width / 4));
            width = Math.max(1, width - icon.displayWidth - space.item);
        }
        else if(width) {space.left += (width - icon.displayWidth) / 2;}
    }
    btn._text?.setHAlign('center').setVAlign('center');
    fitText(btn._text, width, height);
}

const MAKE =
{
    panel,
    overlap,
    list: panel,
    custom: (s, n) => ui.uPanel(s, clean({orientation:n.orientation, width:n.width ?? 0, height:n.height ?? 0})),
    text: (s, n, R) => {
        const text = ui.uBbc(s, clean({text:R.text(n) ?? '', tone:n.tone, fontSize:n.fontSize, color:n.color, wrapWidth:n.wrapWidth, images:R.images(n.images)}));
        fitText(text, n.width, n.height, n.wrapWidth);
        if(n.wrap === 'fill') {s.rexUI.wrapExpandText(text);}
        return text;
    },
    rect: (s, n, R) => ui.uRect(s, clean({width:n.width, height:n.height, ...R.bg(n.bg)})),
    top: (s, n, R) => ui.uTop(s, {text:R.text(n), onclose:() => R.frame.close()}),
    storage: (s, n, R) => ui.uStorage(s, clean({column:n.column, row:n.row, slotSize:n.slotSize, bg:R.bg(n.bg)})),
    equip: (s, n) => {const S = n.size ?? GM.SLOT_SIZE; return new EquipSlot(s, S, S, n.slot, {cat:cat(n.cat)});},
    doll: (s, n, R) => new Doll(s, n.width ?? GM.SLOT_SIZE, n.height ?? GM.SLOT_SIZE, clean({bg:R.bg(n.bg)})),
    pic: (s, n, R) => new ui.Pic(s, n.width ?? GM.PORTRAITS_W, n.height ?? GM.PORTRAITS_H, clean({bg:R.bg(n.bg)})),
    // 沒 icon 也沒字＝空字（程式之後 setText 才有東西可換）
    button: (s, n, R) => {
        const bg = R.bg(n.bg);
        const cb = n.click ? (btn) => R.click(n.click, btn) : undefined;
        const btn = ui.uButton(s, clean({text:R.text(n) ?? (n.icon ? undefined : ''), icon:n.icon, fontSize:n.fontSize, style:n.style,
                                        width:n.width, height:n.height, bg, cBG:bg?.color, aBG:bg?.alpha,
                                        [n.on === 'down' ? 'ondown' : 'onclick']:cb}));
        sizeButton(btn, n);
        return btn;
    },
    spacer: (s) => new Space(s),
    slider: (s, n) => ui.uSlider(s, clean({width:n.width})),
    tabs: (s, n, R) => {
        const side = n.side ?? 'top';
        const t = R.space(n, 'tabSpace'), vert = side === 'left' || side === 'right';
        const gap = side === 'left' || side === 'top' ? [t.gap, 0] : [0, t.gap];
        const names = (n.tabs ?? []).map(b => b.name);
        const tabs = ui.uTabs(s, {
            space: {left:t.left, right:t.right, top:t.top, bottom:t.bottom, [`${side}Button`]:t.item, [`${side}ButtonsOffset`]:t.offset, [vert ? 'column' : 'row']:gap},
            [side]: (n.tabs ?? []).map(({lab, ...b}) => lab ? {...b, text:lab.lab()} : b),
            onclick: (btn) => {tabs.showPage(btn.name); n.click && R.click(n.click, btn);},
            createpanel: () => n.page === 'sizer'
                ? ui.uPanel(s, clean({orientation:'y', width:n.width, height:n.height, bg:R.bg(n.bg), space:R.space(n)}))
                : ui.uScroll(s, clean({width:n.width, height:n.height, bg:R.bg(n.bg), space:R.space(n),
                                       hideUnscrollableSlider:n.slider === 'auto' || undefined})),
            fill: n.fill === 'yes',
            sel: R.bg(n.bg) ?? {},
        });
        const init = tabs.init;
        tabs.init = (group = side) => init(group);
        // children＝頁（id 對 tabs 的 name）：切分頁只顯示那一頁；沒有 children＝內容頁由程式放
        const box = tabs.getElement('panel'), pages = [];
        tabs._addKid = (k, ext) => {box.add(k, ext); pages.push(k);};
        tabs._kidsDone = () => {if(pages.length) {tabs.pickPage(names[0], false);}};
        tabs.showPage = (name) => {
            for(const p of pages) {p._uiNode?.id === name ? p.show() : p.hide();}
        };
        // fire＝照點分頁鈕（呼叫 click）；false＝只換顯示＋鈕畫成選中（預覽用）
        tabs.pickPage = (name, fire = true) => {
            const i = names.indexOf(name);
            if(i < 0) {return;}
            if(fire) {tabs.emitButtonClick(side, i); return;}
            tabs.mark(tabs.getElement(`${side}Buttons`)?.[i]);
            tabs.showPage(name);
        };
        return tabs;
    },
    progress: (s, n) => ui.uProgress(s, clean({width:n.width, height:n.height, barColor:GM.COLOR[n.color], trail:n.trail === 'yes' || undefined})),
    scroll: (s, n, R) => ui.uScroll(s, clean({width:n.width, height:n.height, bg:R.bg(n.bg), space:R.space(n),
                                              hideUnscrollableSlider:n.slider === 'auto' || undefined,
                                              scrollMode:{x:1, both:2}[n.scrollMode],
                                              style:n.content === 'container' ? UI.SCROLL.CON : undefined})),
    matgrid: (s, n, R) => {
        const S = n.size ?? 80;
        return ui.uGrid(s, clean({column:n.column, row:n.row, bg:R.bg(n.bg), space:R.space(n),
                                  addItem:(i) => new CraftSlot(s, S, S, i)}));
    },
    craftslot: (s, n) => {const S = n.size ?? 80; return new CraftSlot(s, S, S, n.slot === 'fuel' ? FUEL_SLOT : OUTPUT_SLOT);},
    fix: (s, n, R) => ui.uFix(s, clean({width:n.width, align:n.lineAlign, space:R.space(n), bg:R.bg(n.bg)})),
    abslot: (s, n) => {const S = n.size ?? GM.ABSLOT_SIZE; return new AbilitySlot(s, S, S, n.slot);},
};

for(const [t, spec] of Object.entries(SCHEMA)) {TYPES[t] = {...spec, make:MAKE[t]};}
