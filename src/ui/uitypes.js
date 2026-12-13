import {Space} from 'phaser3-rex-plugins/templates/ui/ui-components.js'
import {GM, UI} from '../core/setting.js'
import * as ui from './uicomponents.js'
import {EquipSlot, Doll, AbilitySlot, MatSlot, OutputSlot} from './uiclass.js'
import {TYPES} from './uibuild.js'
import {SCHEMA} from '../data/uischema.js'

// ui.json 型別怎麼建物件：make(scene, node, R)；規格（kids／ext／params）在 src/data/uischema.js
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const cat = s => String(s ?? '').split('|').reduce((a, k) => a | (GM.CAT[k.trim()] ?? 0), 0);
const panel = (s, n, R) => ui.uPanel(s, clean({orientation:n.orientation, space:R.space(n), bg:R.bg(n.bg), width:n.width, height:n.height}));

const MAKE =
{
    panel,
    list: panel,
    custom: (s, n) => ui.uPanel(s, clean({orientation:n.orientation, width:n.width ?? 0, height:n.height ?? 0})),
    text: (s, n, R) => ui.uBbc(s, clean({text:R.text(n) ?? '', fontSize:n.fontSize, color:n.color, wrapWidth:n.wrapWidth, images:R.images(n.images)})),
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
        return ui.uButton(s, clean({text:R.text(n) ?? (n.icon ? undefined : ''), icon:n.icon, fontSize:n.fontSize, style:n.style,
                                    bg, cBG:bg?.color, aBG:bg?.alpha,
                                    [n.on === 'down' ? 'ondown' : 'onclick']:cb}));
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
    progress: (s, n) => ui.uProgress(s, clean({width:n.width, height:n.height, barColor:GM.COLOR[n.color]})),
    scroll: (s, n, R) => ui.uScroll(s, clean({width:n.width, height:n.height, bg:R.bg(n.bg), space:R.space(n),
                                              hideUnscrollableSlider:n.slider === 'auto' || undefined,
                                              scrollMode:{x:1, both:2}[n.scrollMode],
                                              style:n.content === 'container' ? UI.SCROLL.CON : undefined})),
    matgrid: (s, n, R) => {
        const S = n.size ?? 80, onset = n.change ? (...a) => R.click(n.change, ...a) : undefined;
        return ui.uGrid(s, clean({column:n.column, row:n.row, bg:R.bg(n.bg), space:R.space(n),
                                  addItem:(i) => new MatSlot(s, S, S, i, {onset})}));
    },
    output: (s, n, R) => {const S = n.size ?? 80; return new OutputSlot(s, S, S, {onset:n.change ? (...a) => R.click(n.change, ...a) : undefined});},
    fix: (s, n, R) => ui.uFix(s, clean({width:n.width, align:n.lineAlign, space:R.space(n), bg:R.bg(n.bg)})),
    abslot: (s, n) => {const S = n.size ?? 50; return new AbilitySlot(s, S, S, n.slot);},
};

for(const [t, spec] of Object.entries(SCHEMA)) {TYPES[t] = {...spec, make:MAKE[t]};}
