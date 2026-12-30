// ui.json 節點型別的規格（純資料，遊戲／檢查／編輯器共用；建物件的 make 在 src/ui/uitypes.js）
// kids＝可以有 children；ext＝加進父 Sizer 的預設參數；params＝型別自己的欄位；des＝一句說明（元件庫、表單）；init＝新增時的起手值（沒寫＝只有 type）
// 參數型別：num／str／enum（values）／space（UI.SPACE 名字或物件）／bg（UI.BG 名字）／lab（local.json key）／text（原文）／template／cat（GM.CAT 名字用 | 連）／json
// space：keys＝這個元件吃的 key（表單一個一格）、def＝沒寫的 key 用的值（物件或 (節點)=>物件；有寫的疊上去）、kdes＝每個 key 的說明
// 每個參數的 des＝一句說明（只給介面分頁 hover 欄位名看，遊戲不讀）
const SIDES = ['left', 'right', 'top', 'bottom'];
const SIDE_DES = {left:'左內距（框到內容）', right:'右內距（框到內容）', top:'上內距（框到內容）', bottom:'下內距（框到內容）'};
const SP = (keys, def = {}, des, kdes = {}) => ({type:'space', keys, def, des, kdes:{...SIDE_DES, ...kdes}});
const SIDES5 = {left:5, right:5, top:5, bottom:5};
const ITEM_DES = {item:'子節點之間的間距'};
const W = (def, des = '寬；沒寫＝元件預設或照內容撐開') => ({type:'num', def, des});
const H = (def, des = '高；沒寫＝元件預設或照內容撐開') => ({type:'num', def, des});
const SIZE = {width:W(), height:H()};
const TEXT_SIZE = {width:W(undefined, '固定寬度，文字超出時換行'), height:H(undefined, '固定高度，文字放不下時縮小字級')};
const BG = (des = '背景樣式（UI.BG 名字），沒寫＝沒背景') => ({type:'bg', des});
const CLICK = (des = '點了呼叫的面板方法名') => ({type:'str', des});
const ORIENT = {type:'enum', values:['x', 'y'], def:'x', des:'子節點排列方向：x＝橫排、y＝直排'};
const PANEL = {orientation:ORIENT, space:SP([...SIDES, 'item'], {}, '內距＋子節點間距', ITEM_DES), bg:BG(), ...SIZE};
const TEXT = {lab:{type:'lab', des:'顯示文字：local.json 的 key（跟 text 擇一）'}, text:{type:'text', des:'顯示文字：原文，會翻譯（跟 lab 擇一）'}};
const SLIDER = {type:'enum', values:['show', 'auto'], def:'show', des:'捲軸：show＝一直顯示、auto＝捲不動就藏起來'};

export const SCHEMA =
{
    panel:   {kids:true, params:PANEL, des:'容器，子節點照方向排', init:{orientation:'x', bg:'BORDER', width:60, height:40, children:[]}},
    overlap: {kids:true, params:{width:W(240, '固定寬度'), height:H(160, '固定高度'), bg:BG()},
              des:'自由定位，子節點從左上角偏移，可重疊', init:{width:240, height:160, bg:'BORDER', children:[]}},
    list:    {params:{...PANEL, item:{type:'template', des:'每一列用的樣板'}}, des:'程式照樣板一列一列填', init:{orientation:'y', bg:'BORDER', width:60, height:40}},
    custom:  {params:{...SIZE, orientation:ORIENT}, des:'空位，內容由程式放', init:{width:60, height:40}},
    text:    {params:{...TEXT, ...TEXT_SIZE, tone:{type:'enum', values:['title', 'head', 'sub'], des:'字的層級：title＝面板標題、head＝小節標題（金色粗體）、sub＝補充說明（小、灰褐）；沒寫＝內文'},
                fontSize:{type:'num', des:'字級；沒寫＝照 tone／遊戲預設字級'}, color:{type:'str', des:'字色（CSS 色碼，如 #fff）'},
                wrapWidth:{type:'num', des:'超過這個寬度就逐字換行'},
                wrap:{type:'enum', values:['fill'], des:'fill＝跟著父層給的寬度換行、不撐寬（要配 expand）'}, images:{type:'json', des:'BBCode [img] 用到的圖'}}, des:'文字（BBCode）', init:{text:'文字'}},
    rect:    {params:{...SIZE, bg:BG()}, des:'色塊／框', init:{width:50, height:50, bg:'SLOT'}},
    top:     {params:TEXT, ext:{padding:{left:0, right:0}, expand:true, key:'top'}, des:'標題列＋關閉鈕', init:{text:'標題'}},
    storage: {params:{column:{type:'num', def:4, des:'欄數'}, row:{type:'num', def:4, des:'列數'}, slotSize:{type:'num', des:'每格大小'}, bg:BG()}, des:'道具格子（背包、倉庫）'},
    equip:   {params:{slot:{type:'num', des:'裝備欄編號'}, cat:{type:'cat', des:'能放哪些道具分類'}, size:{type:'num', des:'格子邊長；沒寫＝一般格子大小'}}, des:'裝備格', init:{cat:'WEAPON'}},
    doll:    {params:{width:W(undefined, '寬；沒寫＝一般格子大小'), height:H(undefined, '高；沒寫＝一般格子大小'), bg:BG()}, des:'角色紙娃娃', init:{bg:'SLOT'}},
    pic:     {params:{width:W(undefined, '寬；沒寫＝頭像大小'), height:H(undefined, '高；沒寫＝頭像大小'), bg:BG()}, des:'圖片框（頭像）', init:{bg:'SLOT'}},
    button:  {params:{...TEXT, ...TEXT_SIZE, icon:{type:'str', des:'圖示：texture key 或文字'}, fontSize:{type:'num', des:'字級（文字跟文字圖示）；沒寫＝遊戲預設字級'}, click:CLICK(),
                style:{type:'enum', values:['def', 'itm', 'option', 'check', 'fold', 'drop'], def:'def',
                       des:'外觀：def＝圓角底、itm＝道具列（hover 才有底）、option＝選單列、check＝前面 ☐☑、fold＝後面 ▸▾、drop＝下拉'},
                bg:BG(), on:{type:'enum', values:['up', 'down'], def:'up', des:'up＝放開才觸發、down＝按下就觸發'}}, des:'按鈕，click＝呼叫面板方法', init:{text:'按鈕'}},
    spacer:  {params:{}, ext:{proportion:1, minWidth:0, minHeight:0}, des:'彈性空白，把兩邊推開'},
    slider:  {params:{width:W(100, '寬')}, ext:{expand:true}, des:'滑桿'},
    tabs:    {kids:true, des:'分頁鈕＋內容頁；children＝頁（id 對分頁鈕的 name，切分頁只顯示那一頁）', init:{tabs:[{text:'一', name:'a'}, {text:'二', name:'b'}], width:100, height:100}, params:{
                tabs:{type:'json', des:'分頁鈕清單 [{text、lab 或 icon, name}]'},
                side:{type:'enum', values:['top', 'left', 'right', 'bottom'], def:'top', des:'分頁鈕放哪一邊'}, click:CLICK('點分頁鈕時呼叫的面板方法名'),
                width:W(50, '內容頁的寬'), height:H(100, '內容頁的高'), bg:BG('內容頁的背景（UI.BG 名字），選中的分頁鈕照抄'),
                space:SP([...SIDES, 'item'], (n) => n.page === 'sizer' ? {} : SIDES5, '內容頁的內距＋子節點間距', ITEM_DES),
                tabSpace:SP([...SIDES, 'item', 'gap', 'offset'], {left:10, right:10, top:10, bottom:10, item:10, gap:0, offset:0}, '分頁鈕那一圈的外框',
                            {left:'外框左內距', right:'外框右內距', top:'外框上內距', bottom:'外框下內距',
                             item:'分頁鈕之間的間距', gap:'分頁鈕跟內容頁的距離', offset:'第一顆分頁鈕離邊的距離'}),
                slider:SLIDER,
                page:{type:'enum', values:['scroll', 'sizer'], def:'scroll', des:'內容頁：scroll＝可以捲、sizer＝一般容器'},
                fill:{type:'enum', values:['no', 'yes'], def:'no', des:'yes＝內容頁撐滿 tabs 剩下的空間'},
             }, ext:{expand:true, key:'tags'}},
    progress:{params:{...SIZE, color:{type:'str', des:'進度條顏色（GM.COLOR 名字）；沒寫＝EXP 綠'},
                trail:{type:'enum', values:['no', 'yes'], def:'no', des:'yes＝血條：變少時留殘影慢慢追上、低於 30% 緩緩閃爍'}}, des:'進度條', init:{width:100, height:10}},
    abslot:  {params:{slot:{type:'num', des:'快捷格編號'}, size:{type:'num', def:50, des:'格子邊長'}}, des:'技能快捷格'},
    scroll:  {des:'可捲動的區塊', init:{width:100, height:100, bg:'BORDER'}, params:{
                width:W(50), height:H(100), bg:BG(), space:SP([...SIDES, 'item'], SIDES5, '內容的內距＋子節點間距', ITEM_DES),
                slider:SLIDER,
                scrollMode:{type:'enum', values:['y', 'x', 'both'], def:'y', des:'y＝直捲、x＝橫捲、both＝兩個方向都能捲（沒有捲軸）'},
                content:{type:'enum', values:['sizer', 'container'], def:'sizer', des:'sizer＝子節點自動排、container＝程式自己擺位置'},
             }, ext:{expand:true}},
    matgrid: {params:{column:{type:'num', def:3, des:'欄數'}, row:{type:'num', def:3, des:'列數'}, size:{type:'num', def:80, des:'格子邊長'}, bg:BG(),
                space:SP([...SIDES, 'column', 'row'], {...SIDES5, column:5, row:5}, '內距＋格子間距', {column:'格子之間的左右間距', row:'格子之間的上下間距'})}, ext:{key:'grid'}, des:'製作材料格子'},
    craftslot:{params:{slot:{type:'enum', values:['output', 'fuel'], def:'output', des:'output＝成品格、fuel＝燃料格'}, size:{type:'num', def:80, des:'格子邊長'}}, des:'製作的成品／燃料格'},
    fix:     {params:{width:W(undefined, '寬度，超過就換行'), lineAlign:{type:'enum', values:['left', 'center', 'right', 'justify'], def:'left', des:'每一行怎麼對齊'},
                space:SP([...SIDES, 'item', 'line'], {}, '內距＋間距', {item:'同一行裡的間距', line:'行與行之間的間距'}), bg:BG()}, des:'自動換行排列（效果列）', init:{width:100, bg:'BORDER'}},
};

// 元件庫的分組（介面分頁的元件 tag、新增節點下拉）
export const GROUPS = [
    ['版面', ['panel', 'overlap', 'list', 'custom', 'scroll', 'fix', 'spacer', 'tabs']],
    ['基本', ['text', 'button', 'rect', 'pic', 'top', 'slider', 'progress']],
    ['遊戲', ['storage', 'equip', 'doll', 'abslot', 'matgrid', 'craftslot']],
];

// 新節點：type＋起手值（複本）
export const newNode = (type) => ({type, ...structuredClone(SCHEMA[type]?.init ?? {})});

// 節點上加進父 Sizer 用的欄位（padding 同 space 寫法）
export const EXT_KEYS = ['align', 'expand', 'proportion', 'padding', 'offsetX', 'offsetY'];
export const PADDING = SP(SIDES, {}, '自己外圍的留白', {left:'左邊留白', right:'右邊留白', top:'上面留白', bottom:'下面留白'});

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
export const ROOT = {anchor:{type:'anchor', des:'貼齊畫面的位置，同時是面板的原點'}, x:{type:'num', des:'從 anchor 再往右偏移'}, y:{type:'num', des:'從 anchor 再往下偏移'},
                     ...PANEL, bg:{type:'rootbg', des:'面板底：面板預設底＝可互動，或 UI.BG 名字'}, cover:{type:'cover', des:'遮罩：蓋住面板後面的畫面'}};

// 節點加進父 Sizer 用的欄位（介面分頁「在父層裡怎麼排」）
export const EXT = {
    align:{type:'enum', values:ALIGNS, des:'在父層那一格裡怎麼對齊'},
    expand:{type:'bool', des:'在父層的交叉方向撐滿'},
    proportion:{type:'num', des:'分父層剩餘空間的比例，0＝不分'},
    padding:PADDING,
    offsetX:{type:'num', des:'排好之後再往右位移（不影響其他元件）'},
    offsetY:{type:'num', des:'排好之後再往下位移（不影響其他元件）'},
};

export const COVER_DEF = {alpha:0, touchClose:true};

export const ANCHORS = ['left', 'center', 'right'].flatMap(h => ['top', 'center', 'bottom'].map(v => `${h}-${v}`));
