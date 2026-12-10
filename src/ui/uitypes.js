import {GM} from '../core/setting.js'
import * as ui from './uicomponents.js'
import {EquipSlot, Doll} from './uiclass.js'
import {TYPES as REG} from './uibuild.js'

// ui.json 葉子／容器型別表：make(scene, node, R) 建物件；kids＝children 由 build 加進去；
// ext＝加進父 Sizer 的預設參數（節點自己寫的 align／expand… 蓋過）；params 給編輯器長表單、檢查用
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const cat = s => String(s ?? '').split('|').reduce((a, k) => a | (GM.CAT[k.trim()] ?? 0), 0);

const SIZE = {width:{type:'num'}, height:{type:'num'}};
const PANEL = {orientation:{type:'enum', values:['x', 'y'], def:'x'}, space:{type:'space'}, bg:{type:'bg'}, ...SIZE};
const TEXT = {lab:{type:'lab'}, text:{type:'text'}};

export const TYPES =
{
    panel: {
        kids: true,
        params: PANEL,
        make: (s, n, R) => ui.uPanel(s, clean({orientation:n.orientation, space:R.space(n.space), bg:R.bg(n.bg), width:n.width, height:n.height})),
    },
    list: {
        params: {...PANEL, item:{type:'template'}},
        make: (s, n, R) => ui.uPanel(s, clean({orientation:n.orientation, space:R.space(n.space), bg:R.bg(n.bg), width:n.width, height:n.height})),
    },
    custom: {
        params: {...SIZE, orientation:PANEL.orientation},
        make: (s, n) => ui.uPanel(s, clean({orientation:n.orientation, width:n.width ?? 0, height:n.height ?? 0})),
    },
    text: {
        params: {...TEXT, fontSize:{type:'num'}, color:{type:'str'}, wrapWidth:{type:'num'}, images:{type:'json'}},
        make: (s, n, R) => ui.uBbc(s, clean({text:R.text(n) ?? '', fontSize:n.fontSize, color:n.color, wrapWidth:n.wrapWidth, images:R.images(n.images)})),
    },
    rect: {
        params: {...SIZE, bg:{type:'bg'}},
        make: (s, n, R) => ui.uRect(s, clean({width:n.width, height:n.height, ...R.bg(n.bg)})),
    },
    top: {
        params: TEXT,
        ext: {padding:{left:0, right:0}, expand:true, key:'top'},
        make: (s, n, R) => ui.uTop(s, {text:R.text(n), onclose:() => R.frame.close()}),
    },
    storage: {
        params: {column:{type:'num', def:4}, row:{type:'num', def:4}, slotSize:{type:'num'}},
        make: (s, n) => ui.uStorage(s, clean({column:n.column, row:n.row, slotSize:n.slotSize})),
    },
    equip: {
        params: {slot:{type:'num'}, cat:{type:'cat'}, size:{type:'num'}},
        make: (s, n) => {const S = n.size ?? GM.SLOT_SIZE; return new EquipSlot(s, S, S, n.slot, {cat:cat(n.cat)});},
    },
    doll: {
        params: SIZE,
        make: (s, n) => new Doll(s, n.width ?? GM.SLOT_SIZE, n.height ?? GM.SLOT_SIZE),
    },
};

Object.assign(REG, TYPES);
