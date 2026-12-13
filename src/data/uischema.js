// ui.json 節點型別的規格（純資料，遊戲／檢查／編輯器共用；建物件的 make 在 src/ui/uitypes.js）
// kids＝可以有 children；ext＝加進父 Sizer 的預設參數；params＝型別自己的欄位；des＝一句說明（元件庫、表單）；init＝新增時的起手值（沒寫＝只有 type）
// 參數型別：num／str／enum（values）／space（UI.SPACE 名字或物件）／bg（UI.BG 名字）／lab（local.json key）／text（原文）／template／cat（GM.CAT 名字用 | 連）／json
// space：keys＝這個元件吃的 key（表單一個一格）、def＝沒寫的 key 用的值（物件或 (節點)=>物件；有寫的疊上去）
const SIDES = ['left', 'right', 'top', 'bottom'];
const SP = (keys, def = {}) => ({type:'space', keys, def});
const SIDES5 = {left:5, right:5, top:5, bottom:5};
const SIZE = {width:{type:'num'}, height:{type:'num'}};
const PANEL = {orientation:{type:'enum', values:['x', 'y'], def:'x'}, space:SP([...SIDES, 'item']), bg:{type:'bg'}, ...SIZE};
const TEXT = {lab:{type:'lab'}, text:{type:'text'}};

export const SCHEMA =
{
    panel:   {kids:true, params:PANEL, des:'容器，子節點照方向排', init:{orientation:'x', bg:'BORDER', width:60, height:40, children:[]}},
    list:    {params:{...PANEL, item:{type:'template'}}, des:'程式照樣板一列一列填', init:{orientation:'y', bg:'BORDER', width:60, height:40}},
    custom:  {params:{...SIZE, orientation:PANEL.orientation}, des:'空位，內容由程式放', init:{width:60, height:40}},
    text:    {params:{...TEXT, fontSize:{type:'num'}, color:{type:'str'}, wrapWidth:{type:'num'}, images:{type:'json'}}, des:'文字（BBCode）', init:{text:'文字'}},
    rect:    {params:{...SIZE, bg:{type:'bg'}}, des:'色塊／框', init:{width:50, height:50, bg:'SLOT'}},
    top:     {params:TEXT, ext:{padding:{left:0, right:0}, expand:true, key:'top'}, des:'標題列＋關閉鈕', init:{text:'標題'}},
    storage: {params:{column:{type:'num', def:4}, row:{type:'num', def:4}, slotSize:{type:'num'}, bg:{type:'bg'}}, des:'道具格子（背包、倉庫）'},
    equip:   {params:{slot:{type:'num'}, cat:{type:'cat'}, size:{type:'num'}}, des:'裝備格', init:{cat:'WEAPON'}},
    doll:    {params:{...SIZE, bg:{type:'bg'}}, des:'角色紙娃娃', init:{bg:'SLOT'}},
    pic:     {params:{...SIZE, bg:{type:'bg'}}, des:'圖片框（頭像）', init:{bg:'SLOT'}},
    button:  {params:{...TEXT, icon:{type:'str'}, click:{type:'str'}, style:{type:'enum', values:['def', 'itm', 'option', 'check', 'fold', 'drop'], def:'def'}, bg:{type:'bg'}, on:{type:'enum', values:['up', 'down'], def:'up'}}, des:'按鈕，click＝呼叫面板方法', init:{text:'按鈕'}},
    spacer:  {params:{}, ext:{proportion:1, minWidth:0, minHeight:0}, des:'彈性空白，把兩邊推開'},
    slider:  {params:{width:{type:'num', def:100}}, ext:{expand:true}, des:'滑桿'},
    tabs:    {des:'分頁鈕＋內容頁', init:{tabs:[{text:'一', name:'a'}, {text:'二', name:'b'}], width:100, height:100}, params:{
                tabs:{type:'json'}, side:{type:'enum', values:['top', 'left', 'right', 'bottom'], def:'top'}, click:{type:'str'},
                width:{type:'num', def:50}, height:{type:'num', def:100}, bg:{type:'bg'},
                space:SP([...SIDES, 'item'], (n) => n.page === 'sizer' ? {} : SIDES5),
                tabSpace:SP([...SIDES, 'item', 'gap', 'offset'], {left:10, right:10, top:10, bottom:10, item:10, gap:0, offset:0}),
                slider:{type:'enum', values:['show', 'auto'], def:'show'},
                page:{type:'enum', values:['scroll', 'sizer'], def:'scroll'}, fill:{type:'enum', values:['no', 'yes'], def:'no'},
             }, ext:{expand:true, key:'tags'}},
    progress:{params:{...SIZE, color:{type:'str'}}, des:'進度條', init:{width:100, height:10}},
    abslot:  {params:{slot:{type:'num'}, size:{type:'num', def:50}}, des:'技能快捷格'},
    scroll:  {des:'可捲動的區塊', init:{width:100, height:100, bg:'BORDER'}, params:{
                width:{type:'num', def:50}, height:{type:'num', def:100}, bg:{type:'bg'}, space:SP([...SIDES, 'item'], SIDES5),
                slider:{type:'enum', values:['show', 'auto'], def:'show'},
                scrollMode:{type:'enum', values:['y', 'x', 'both'], def:'y'}, content:{type:'enum', values:['sizer', 'container'], def:'sizer'},
             }, ext:{expand:true}},
    matgrid: {params:{column:{type:'num', def:3}, row:{type:'num', def:3}, size:{type:'num', def:80}, bg:{type:'bg'}, space:SP([...SIDES, 'column', 'row'], {...SIDES5, column:5, row:5}), change:{type:'str'}}, ext:{key:'grid'}, des:'製作材料格子'},
    output:  {params:{size:{type:'num', def:80}, change:{type:'str'}}, des:'製作成品格'},
    fix:     {params:{width:{type:'num'}, lineAlign:{type:'enum', values:['left', 'center', 'right', 'justify'], def:'left'}, space:SP([...SIDES, 'item', 'line']), bg:{type:'bg'}}, des:'自動換行排列（效果列）', init:{width:100, bg:'BORDER'}},
};

// 元件庫的分組（介面分頁的元件 tag、新增節點下拉）
export const GROUPS = [
    ['版面', ['panel', 'list', 'custom', 'scroll', 'fix', 'spacer', 'tabs']],
    ['基本', ['text', 'button', 'rect', 'pic', 'top', 'slider', 'progress']],
    ['遊戲', ['storage', 'equip', 'doll', 'abslot', 'matgrid', 'output']],
];

// 新節點：type＋起手值（複本）
export const newNode = (type) => ({type, ...structuredClone(SCHEMA[type]?.init ?? {})});

// 節點上加進父 Sizer 用的欄位（padding 同 space 寫法）
export const EXT_KEYS = ['align', 'expand', 'proportion', 'padding', 'offsetX', 'offsetY'];
export const PADDING = SP(SIDES);

export const spaceDef = (spec, n) => (typeof spec?.def === 'function' ? spec.def(n) : spec?.def) ?? {};

// space 寫的值 → 物件（names＝UI.SPACE；名字可帶 .；數字＝四邊；{$:名字或數字, …}＝底再蓋）；名字查不到＝undefined（onMiss(名字)）
export function spaceOwn(v, names, onMiss)
{
    if(v === undefined) {return undefined;}
    if(typeof v === 'number') {return {left:v, right:v, top:v, bottom:v};}
    if(typeof v === 'string')
    {
        const s = String(v).split('.').reduce((o, k) => o?.[k], names);
        if(!s || typeof s !== 'object') {onMiss?.(v); return undefined;}
        return {...s};
    }
    if(typeof v !== 'object' || Array.isArray(v)) {return undefined;}
    const {$, ...rest} = v;
    return $ === undefined ? rest : {...spaceOwn($, names, onMiss), ...rest};
}

// 疊在預設值上；沒寫（或名字查不到）＝預設值，預設值是空的＝undefined
export function resolveSpace(v, def, names, onMiss)
{
    const own = spaceOwn(v, names, onMiss);
    const out = {...def, ...own};
    return own || Object.keys(out).length ? out : undefined;
}

export const ALIGNS = ['center', 'left', 'right', 'top', 'bottom', 'left-top', 'left-center', 'left-bottom', 'center-top', 'center-bottom', 'right-top', 'right-center', 'right-bottom'];

// 面板根節點的欄位；cover＝遮罩（true＝全預設、物件只寫跟 COVER_DEF 不同的）
export const ROOT = {anchor:{type:'anchor'}, x:{type:'num'}, y:{type:'num'}, ...PANEL, bg:{type:'rootbg'}, cover:{type:'cover'}};

export const COVER_DEF = {alpha:0, touchClose:true};

export const ANCHORS = ['left', 'center', 'right'].flatMap(h => ['top', 'center', 'bottom'].map(v => `${h}-${v}`));
