// ui.json 節點型別的規格（純資料，遊戲／檢查／編輯器共用；建物件的 make 在 src/ui/uitypes.js）
// kids＝可以有 children；ext＝加進父 Sizer 的預設參數；params＝型別自己的欄位
// 參數型別：num／str／enum（values）／space（UI.SPACE 名字或物件）／bg（UI.BG 名字）／lab（local.json key）／text（原文）／template／cat（GM.CAT 名字用 | 連）／json
const SIZE = {width:{type:'num'}, height:{type:'num'}};
const PANEL = {orientation:{type:'enum', values:['x', 'y'], def:'x'}, space:{type:'space'}, bg:{type:'bg'}, ...SIZE};
const TEXT = {lab:{type:'lab'}, text:{type:'text'}};

export const SCHEMA =
{
    panel:   {kids:true, params:PANEL},
    list:    {params:{...PANEL, item:{type:'template'}}},
    custom:  {params:{...SIZE, orientation:PANEL.orientation}},
    text:    {params:{...TEXT, fontSize:{type:'num'}, color:{type:'str'}, wrapWidth:{type:'num'}, images:{type:'json'}}},
    rect:    {params:{...SIZE, bg:{type:'bg'}}},
    top:     {params:TEXT, ext:{padding:{left:0, right:0}, expand:true, key:'top'}},
    storage: {params:{column:{type:'num', def:4}, row:{type:'num', def:4}, slotSize:{type:'num'}, bg:{type:'bg'}}},
    equip:   {params:{slot:{type:'num'}, cat:{type:'cat'}, size:{type:'num'}}},
    doll:    {params:{...SIZE, bg:{type:'bg'}}},
    pic:     {params:{...SIZE, bg:{type:'bg'}}},
    button:  {params:{...TEXT, icon:{type:'str'}, click:{type:'str'}, style:{type:'enum', values:['def', 'itm', 'option', 'check', 'fold', 'drop'], def:'def'}, bg:{type:'bg'}, on:{type:'enum', values:['up', 'down'], def:'up'}}},
    spacer:  {params:{}, ext:{proportion:1, minWidth:0, minHeight:0}},
    slider:  {params:{width:{type:'num', def:100}}, ext:{expand:true}},
    tabs:    {params:{
                tabs:{type:'json'}, side:{type:'enum', values:['top', 'left', 'right', 'bottom'], def:'top'}, click:{type:'str'},
                width:{type:'num', def:50}, height:{type:'num', def:100}, bg:{type:'bg'}, space:{type:'space'},
                slider:{type:'enum', values:['show', 'auto'], def:'show'},
                page:{type:'enum', values:['scroll', 'sizer'], def:'scroll'}, fill:{type:'enum', values:['no', 'yes'], def:'no'},
             }, ext:{expand:true, key:'tags'}},
    progress:{params:{...SIZE, color:{type:'str'}}},
    abslot:  {params:{slot:{type:'num'}, size:{type:'num', def:50}}},
    scroll:  {params:{
                width:{type:'num', def:50}, height:{type:'num', def:100}, bg:{type:'bg'}, space:{type:'space'},
                slider:{type:'enum', values:['show', 'auto'], def:'show'},
                scrollMode:{type:'enum', values:['y', 'x', 'both'], def:'y'}, content:{type:'enum', values:['sizer', 'container'], def:'sizer'},
             }, ext:{expand:true}},
    matgrid: {params:{column:{type:'num', def:3}, row:{type:'num', def:3}, size:{type:'num', def:80}, bg:{type:'bg'}, space:{type:'space'}, change:{type:'str'}}, ext:{key:'grid'}},
    output:  {params:{size:{type:'num', def:80}, change:{type:'str'}}},
    fix:     {params:{width:{type:'num'}, lineAlign:{type:'enum', values:['left', 'center', 'right', 'justify'], def:'left'}, space:{type:'space'}, bg:{type:'bg'}}},
};

// 節點上加進父 Sizer 用的欄位（padding 同 space 寫法）
export const EXT_KEYS = ['align', 'expand', 'proportion', 'padding', 'offsetX', 'offsetY'];

export const ALIGNS = ['center', 'left', 'right', 'top', 'bottom', 'left-top', 'left-center', 'left-bottom', 'center-top', 'center-bottom', 'right-top', 'right-center', 'right-bottom'];

// 面板根節點的欄位；cover＝遮罩（true＝全預設、物件只寫跟 COVER_DEF 不同的）
export const ROOT = {anchor:{type:'anchor'}, x:{type:'num'}, y:{type:'num'}, ...PANEL, bg:{type:'rootbg'}, cover:{type:'cover'}};

export const COVER_DEF = {alpha:0, touchClose:true};

export const ANCHORS = ['left', 'center', 'right'].flatMap(h => ['top', 'center', 'bottom'].map(v => `${h}-${v}`));
