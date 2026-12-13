// ui.json 檢查（src/data/uicheck.js，純 node）：node scripts/test/uicheck.mjs
import {checkUi, scanUiSrc} from '../../src/data/uicheck.js'
import {extract} from '../../src/data/langdata.js'

let failed = 0;
const eq = (msg, a, b) => {
    const ok = JSON.stringify(a) === JSON.stringify(b);
    if (!ok) failed++;
    console.log(ok ? `  ✔ ${msg}` : `  ✘ ${msg}（實際 ${JSON.stringify(a)}，預期 ${JSON.stringify(b)}）`);
};
console.log('▶ uicheck');

const src = scanUiSrc({
    'src/ui/a.js': `// {ui:'nope'} 註解不算\nclass A { static need = ['gold', 'bag']; constructor(s){super(s, {ui:'a'});} }`,
    'src/ui/b.js': `super(s, {ui: "ghost"})`,
});
eq('掃 src：ui id 跟 need', src, {uses:{a:['src/ui/a.js'], ghost:['src/ui/b.js']}, need:{a:['gold', 'bag']}, cover:{}, tpl:{}});

const src3 = scanUiSrc({'src/ui/t.js': `super(s, {ui:'t'}); this.tpl('row'); this.tpl("lost"); // this.tpl('cmt')`});
const tp = checkUi({panels: {t: {}}, templates: {row: {type: 'text'}, idle: {type: 'text'}}}, {src: src3});
eq('tpl()：程式用的樣板不算沒人用、樣板不存在報錯', tp.map(x => `${x.level} ${x.where} ${x.msg}`), [
    'warn templates.idle 沒有 list 用這個樣板',
    'error src/ui/t.js ui.json 沒有樣板 lost（tpl()）',
]);

const src2 = scanUiSrc({'src/ui/c.js': `super(s, {ui:'c', cover:{alpha:0.5}})`, 'src/ui/d.js': `// cover: true\nsuper(s, {ui:'d'})`});
const cov = checkUi({panels: {
    c: {cover: {alpha: 0.5, touchClose: false}, children: [{type: 'panel', cover: true}]},
    d: {cover: true},
    e: {cover: {alpha: 2, color: 1}},
    f: {cover: 'dim'},
}, templates: {}}, {src: {...src2, uses: {...src2.uses, e: ['x'], f: ['x']}}});
eq('cover 檢查', cov.map(x => `${x.where}${x.path.length ? ' ' + x.path.join('.') : ''} ${x.msg}`), [
    'panels.c 0 cover 只能寫在面板根節點',
    'panels.c 程式還寫了 cover（會被忽略，改寫在 ui.json）：src/ui/c.js',
    'panels.e cover：不認識的欄位 color',
    'panels.f cover：要是 true 或物件',
]);
eq('alpha 超出範圍', checkUi({panels: {g: {cover: {alpha: 2}}}, templates: {}}, {src: {uses: {g: ['x']}, need: {}}}).map(x => x.msg), ['cover：alpha 要是 0～1']);

const ui = {
    panels: {
        a: {anchor:'right-top', space:'FRAME', bg:true, children:[
            {type:'top', lab:'nokey'},
            {type:'panel', space:{$:'LRTB_5', item:5}, align:'left', children:[
                {type:'text', id:'gold'},
                {type:'text', id:'gold'},
                {type:'equip', cat:'HELMET|WAT'},
            ]},
            {type:'rect', bg:'NOPE', children:[]},
            {type:'list', id:'ls', item:'missing'},
            {type:'custom'},
            {type:'zzz'},
            {type:'panel', space:'NOSPACE', padding:'LRTB_5', align:'middle', foo:1},
        ]},
        b: {anchor:'up', children:[]},
    },
    templates: {row:{type:'panel', children:[]}},
};
const issues = checkUi(ui, {src, local:{bag:{lab:'背包'}}});
const got = issues.map(x => `${x.level} ${x.where}${x.path.length ? ' ' + x.path.join('.') : ''} ${x.msg}`);
eq('每種問題都抓到', got, [
    'warn panels.a 0 local.json 沒有 nokey',
    'error panels.a 1.1 id 重複：gold',
    'error panels.a 1.2 cat：GM.CAT 沒有 WAT',
    'error panels.a 2 rect 不能有 children',
    'error panels.a 2 bg：UI.BG 沒有 NOPE',
    'error panels.a 3 item：樣板 missing 不存在',
    'warn panels.a 4 custom 沒寫 width／height',
    'error panels.a 5 不認識的 type：zzz',
    'error panels.a 6 space：UI.SPACE 沒有 NOSPACE',
    'error panels.a 6 align 只能是 center／left／right／top／bottom／left-top／left-center／left-bottom／center-top／center-bottom／right-top／right-center／right-bottom',
    'warn panels.a 6 不認識的欄位 foo',
    'error panels.a 程式需要的 id 不見了：bag',
    'error panels.b anchor：anchor 只能是 left-top／left-center／left-bottom／center-top／center-center／center-bottom／right-top／right-center／right-bottom',
    "warn panels.b 沒有面板 class 用它（{ui:'b'}）",
    'warn templates.row 沒有 list 用這個樣板',
    'error src/ui/b.js ui.json 沒有面板 ghost',
]);

const sp = (n) => checkUi({panels: {s: {children: [n]}}, templates: {}}, {src: {uses: {s: ['x']}, need: {}}}).map(x => `${x.level} ${x.msg}`);
eq('space：不認得的 key 警告、名字帶來的不算、$ 可以是數字', [
    sp({type: 'panel', space: {item: 5, itme: 3}}),
    sp({type: 'panel', space: 'LRTBIL.p5'}),
    sp({type: 'panel', space: {$: 5, item: 2}}),
    sp({type: 'tabs', tabSpace: {gap: 4, offset: 2}}),
    sp({type: 'panel', padding: {left: 2, item: 1}}),
    sp({type: 'panel', space: {left: 'x'}}),
    sp({type: 'panel', space: {$: 'NOPE'}}),
], [['warn space：這個元件不認得 itme'], [], [], [], ['warn padding：這個元件不認得 item'], ['error space：left 要是數字'], ['error space：UI.SPACE 沒有 NOPE']]);

eq('tabs 的頁：沒 id、id 對不到分頁鈕、分頁鈕沒有頁都報錯；沒 children 不查', [
    sp({type: 'tabs', tabs: [{text: 'a', name: 'a'}, {text: 'b', name: 'b'}], children: [{type: 'panel', id: 'a'}, {type: 'panel', id: 'b'}]}),
    sp({type: 'tabs', tabs: [{text: 'a', name: 'a'}, {text: 'b', name: 'b'}], children: [{type: 'panel'}, {type: 'panel', id: 'x'}]}),
    sp({type: 'tabs', tabs: [{text: 'a', name: 'a'}]}),
], [[], ['error tabs 的頁要寫 id（對分頁鈕的 name）', 'error 沒有 name 是 x 的分頁鈕', 'error 分頁鈕沒有對應的頁：a、b'], []]);

const ex = extract({local: {}, dialog: {}, story: {nodes: {}, storylets: [], threads: {}},
    ui: {panels: {p: {children: [{type: 'text', text: '原文一'}, {type: 'top', lab: 'bag'}, {type: 'panel', children: [{type: 'text', text: '原文二'}]}]}},
         templates: {row: {type: 'text', text: '列'}}}});
eq('翻譯抽取 ui.json 的 text（lab 不算）', ex, [{ctx: 'uipanel.p', src: '原文一'}, {ctx: 'uipanel.p', src: '原文二'}, {ctx: 'uitpl.row', src: '列'}]);

console.log(failed ? `✘ uicheck：${failed} 個失敗` : '✔ uicheck：全部通過');
process.exitCode = failed ? 1 : 0;
