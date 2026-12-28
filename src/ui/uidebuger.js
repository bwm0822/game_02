import UiFrame from './uiframe.js'
import {GM,GS,UI} from '../core/setting.js'
import {DEBUG,DBG} from '../core/debug.js'
import * as ui from './uicomponents.js'
import TimeSystem from '../systems/time.js'
import {T,dlog} from '../core/debug.js'
import Record from '../infra/record.js'
import UiPopup from './uipopup.js'
import Quality from '../systems/quality.js'
import {exec} from '../systems/script.js'
import Story from '../systems/story.js'
import Line from '../systems/line.js'
import DB from '../data/db.js'
import {WaterSurf} from '../core/watersurf.js'
import {LOOKS} from '../data/waterdata.js'
import {bodyOf} from '../data/navgrid.js'
import Guild from '../systems/guild.js'
import Org from '../systems/org.js'
import ScheduleManager from '../manager/schedule.js'
import {Npc} from '../roles/npc.js'


function cmd_get(args)
{
    // [get] [gold/item/set] [id] [count]，set 的 id 是 <系>-<階>，給所有 <部位>-<系>-<階>
    const count = Number(args[3]);
    const rewards = args[1]==='set'
        ? setIds(args[2]).map((id)=>({type:'item',id,count}))
        : [{type:args[1],id:args[2],count}];
    if(rewards.length===0) {this.print(`[color=yellow][沒有套裝 ${args[2]}][/color]\n`); return;}
    GM.player.reward(rewards)
}

function cmd_w(args)
{
    if(args.length < 4)
    {
        this.print('[color=yellow][參數太少][/color]\n')
    }
    else
    {
        let p={x:Number(args[1]),y:Number(args[2])}
        let weight=Number(args[3])
        this.send('setWeight',p,weight)
    }
}

const timeStr = (t)=>`D${t.d} ${String(t.h).padStart(2,'0')}:${String(t.m).padStart(2,'0')}`;

function cmd_t()
{
    this.print(`${timeStr(TimeSystem.time)}\n`);
}

// ff 的參數換成分鐘：30／30m／3h／2d＝時長，HH:MM＝下一個這個時刻(現在就是＝明天)；看不懂＝0
function ffMinutes(arg='')
{
    const hm = /^(\d{1,2}):(\d{2})$/.exec(arg);
    if(hm)
    {
        const h = Number(hm[1]), m = Number(hm[2]);
        if(h > 23 || m > 59) {return 0;}
        const t = TimeSystem.time;
        return (h*60 + m - t.h*60 - t.m + 1440) % 1440 || 1440;
    }
    const d = /^(\d+)([mhd]?)$/.exec(arg);
    return d ? Number(d[1]) * {'':1, m:1, h:60, d:1440}[d[2]] : 0;
}

async function cmd_ff(args)
{
    // ff <30|30m|3h|2d|HH:MM>：時間瞬間往前跳，看時鐘的系統一次補算；畫面上的 NPC 擺到作息該在的位置；回合制的(飢餓、buff、冷卻)不動
    const n = ffMinutes(args[1]);
    if(!(n > 0)) {this.print('[color=yellow]用法: ff <30|30m|3h|2d|HH:MM>[/color]\n'); return false;}
    if(GS.mode === GM.MODE.COMBAT) {this.print('[color=yellow]戰鬥中不能快轉[/color]\n'); return false;}
    const p = GM.player;
    p.stopBusy?.('cancel');
    p.aimCancel?.();
    this.close();
    ScheduleManager.detach();
    await TimeSystem.inc(n);
    this.print(`快轉 ${n} 分鐘 → ${timeStr(TimeSystem.time)}\n`);
    return true;
}

function cmd_wait(args)
{
    // wait <分鐘>：持續動作原地等(左鍵／右鍵／Esc 中斷)
    const m = Number(args[1]);
    if(!(m > 0)) {this.print('[color=yellow]用法: wait <分鐘>[/color]\n'); return;}
    this.close();
    GM.player.idleFor(m);
}

function cmd_craft(args)
{
    // craft <配方 id> [數量] [工作站]：直接開始做(持續動作，點畫面或 Esc 中斷)
    const [, rid, n='1', station] = args;
    if(!DB.recipe(rid)) {this.print('[color=yellow]用法: craft <配方 id> [數量] [工作站][/color]\n'); return;}
    this.print(`夠做 ${GM.player.craftable(rid)} 個\n`);
    if(GM.player.craft(rid, Number(n), station ?? [].concat(DB.recipe(rid).at ?? [])[0])) {this.close();}
}

function cmd_grow(args)
{
    // grow [天數]：玩家附近 2 格內有種東西的種植格直接長 n 天(不用澆水)
    const n = Number(args[1] ?? 1);
    if(!(n > 0)) {this.print('[color=yellow]用法: grow [天數][/color]\n'); return;}
    const p = GM.player;
    const near = p.scene.gos.filter(o=>o.farm && Math.hypot(o.x - p.x, o.y - p.y) <= GM.TILE_W*2.5);
    near.forEach(o=>o.farmGrow(n));
    this.print(`長了 ${near.length} 格\n`);
}

function cmd_till()
{
    // till：玩家上下左右第一個能開墾的格子直接開成田(要有鋤頭)
    const p = GM.player, map = p.scene.map;
    const [tx, ty] = map.worldToTile(p.x, p.y);
    const at = [[0,1],[1,0],[0,-1],[-1,0]].map(([dx,dy])=>map.tileToWorld(tx+dx, ty+dy)).find(pt=>p.canTill(pt));
    if(!at) {this.print('[color=yellow]旁邊沒有能開墾的格子（或沒有鋤頭）[/color]\n'); return;}
    p.till(at);
    this.close();
}

function cmd_dig()
{
    // dig：玩家上下左右第一個能挖的格子挖水池(要有鏟子；持續動作)
    const p = GM.player, map = p.scene.map;
    const [tx, ty] = map.worldToTile(p.x, p.y);
    const at = [[0,1],[1,0],[0,-1],[-1,0]].map(([dx,dy])=>map.tileToWorld(tx+dx, ty+dy)).find(pt=>p.canDig(pt));
    if(!at) {this.print('[color=yellow]旁邊沒有能挖的格子（或沒有鏟子）[/color]\n'); return;}
    this.close();
    p.dig(at);
}

const LOOK_LAB = {speed:'流速', wave:'扭動', shine:'亮紋'};

const waterInfo = ()=>{const p = GM.player; return p?.scene.waterSurf?.info(p.x, p.y) ?? [];}

// 數字欄：最近那片水目前的值，流速看最近會流的
const waterNow = (k)=>(waterInfo().find(w=>k!=='speed' || w.flows)?.now ?? {...WaterSurf.DEF, ...WaterSurf.over})[k];

function cmd_water(args)
{
    // water：列出每片水目前的數字(近的在前)；water speed|wave|shine <數字>：所有水面暫時改用這個數字(不寫檔)；water reset＝照 water.json
    const [, k, v] = args;
    if(!k) {}
    else if(k==='reset') {WaterSurf.tune();}
    else if(LOOKS.includes(k) && Number(v) >= 0 && v) {WaterSurf.tune(k, Number(v));}
    else {this.print('[color=yellow]用法: water，water speed|wave|shine <數字>，water reset[/color]\n'); return;}
    GM.player?.scene.waterSurf?.refresh();
    const list = waterInfo();
    if(!list.length) {this.print('這張地圖沒有水\n');}
    for(const {name, dist, flows, now, raw} of list)
    {
        const vals = LOOKS.map(e=>{
            if(e==='speed' && !flows) {return '不流動';}
            return now[e]===raw[e] ? `${LOOK_LAB[e]} ${now[e]}` : `[color=yellow]${LOOK_LAB[e]} ${now[e]}（原 ${raw[e]}）[/color]`;
        });
        this.print(`${name}（${Math.round(dist)} 格）　${vals.join('　')}\n`);
    }
    this.refreshWater();
}

function cmd_guild(args)
{
    // guild refresh：馬上重抽布告(不管是不是同一天)
    if(args[1] !== 'refresh') {this.print('[color=yellow]用法: guild refresh[/color]\n'); return;}
    Guild.state.day = -1;
    Guild.refresh();
    for(const org of Object.keys(DB.orgs())) {this.print(`${org}：${Guild.board(org).join('、')}\n`);}
}

function cmd_org(args)
{
    // org pts <org> <n>：加(減)組織點數，會照門檻升級、給禮物
    const [, sub, org, n] = args;
    if(sub !== 'pts' || !DB.org(org) || !Number(n)) {this.print('[color=yellow]用法: org pts <組織> <點數>[/color]\n'); return;}
    if(!Org.isMember(org)) {Org.join(org);}
    const ups = Org.addPts(org, Number(n));
    this.print(`${Org.title(org)}　${Org.pts(org)} 點${ups.length ? `（升級 ${ups.map(r=>r.id).join('、')}）` : ''}\n`);
}

// 能用 spawn 叫出來的：有名字的 NPC 存檔跟作息綁 id，不能多一個
const SPAWN_KINDS = ['rogue', 'monster', 'animal', 'boss'];
const spawnIds = ()=>DB.roleIds().filter((id)=>SPAWN_KINDS.includes(DB.role(id).kind));

function cmd_spawn(args)
{
    // spawn <角色> [數量]：在玩家附近 3 格左右叫出敵人(離開地圖就消失)
    const [, id, n='1'] = args;
    if(!spawnIds().includes(id) || !(Number(n) > 0)) {this.print('[color=yellow]用法: spawn <角色> [數量][/color]\n'); return;}
    const p = GM.player, scene = p.scene, map = scene.map;
    const [px, py] = map.worldToTile(p.pos.x, p.pos.y);
    const body = bodyOf(DB.role(id).grid, GM.TILE_W, GM.TILE_H);
    const cells = [];
    for(let dy=-5; dy<=5; dy++) {for(let dx=-5; dx<=5; dx++) {cells.push([dx, dy, Math.abs(Math.max(Math.abs(dx), Math.abs(dy)) - 3)]);}}
    cells.sort((a,b)=>a[2]-b[2]);
    let made = 0;
    for(const [dx, dy] of cells)
    {
        if(made >= Number(n)) {break;}
        const at = map.tileToWorld(px+dx, py+dy);
        if(!map.isStandable(at, body) || !map.los(p.pos, at, {roles:false})) {continue;}
        delete Record.game.roles?.[id];     // 沒有 uid 的角色存檔共用 id，不清掉會讀到上一隻的血量
        new Npc(scene, at.x, at.y).init_runtime(id);
        made++;
    }
    this.print(`叫出 ${made} 個 ${id}\n`);
}

function cmd_heal()
{
    // heal：玩家補滿血、清掉狀態
    const p = GM.player;
    if(!p.isAlive) {return;}
    p.clearEffs();
    p.heal({m:1});
    p.emit(GM.EVT.REFRESH);
}

function cmd_exp(args)
{
    // exp <n>：玩家得到 n 點經驗(會升級)
    const n = Number(args[1]), p = GM.player;
    if(!(n > 0)) {this.print('[color=yellow]用法: exp <經驗>[/color]\n'); return;}
    p.gainExp(n);
    this.print(`✓ ${p.level} 級，剩 ${p.freePts()} 點沒配\n`);
}

function cmd_q(args)
{
    // q                 列出所有存著的 quality
    // q <關鍵字>         列出名稱含關鍵字的 quality
    // q <name>=<v>      設值，也可以 q <name>+<n> / q <name>-<n>（名稱要寫完整，例如 karen.favor+10）
    const arg = args.slice(1).join('');
    const m = arg.match(/^(\S+?)(?:=\S*|[+-]\d+(?:\.\d+)?)$/);
    if(m)
    {
        exec([arg]);
        this.print(`✓ [color=cyan]${m[1]}[/color] = ${Quality.get(m[1])}\n`);
        return;
    }
    const rows = Object.entries(Quality.store).filter(([k])=>k.includes(arg));
    if(arg && rows.length===0) {rows.push([arg, `${Quality.get(arg)} (預設)`]);}
    if(rows.length===0) {this.print('(沒有 quality)\n'); return;}
    rows.forEach(([k,v])=>this.print(`[color=cyan]${k}[/color] = ${v}\n`));
}

function cmd_story(args)
{
    // story <npcId>     列出 who 對得上的對話卡與事件卡，標示成立與否
    if(!args[1]) {this.print('[color=yellow]用法: story <npcId>[/color]\n'); return;}
    this.print(Story.debug(args[1]));
    this.print(Line.debug(args[1]));
}

function cmd_pop(args)
{
    const msg = args.slice(1).join(' ') || '測試訊息';
    UiPopup.push(msg, {duration: 2000, animDuration: 300});
    this.print(`[color=blue]✓ 彈出訊息: ${msg}[/color]\n`);
}

///////////////////////////////////////////////////
// 指令頁的下拉表單：fields 依序產生欄位（dd=下拉選項、否則是輸入框），build 組回指令字串交給 process()
//  - if：欄位顯示條件；fresh：每次重建都重算預設值（目前時間、玩家位置）；def 可以是函式 (目前的表單值)=>預設值
//  - parse：右鍵選單直接丟指令字串進來時，反解析回表單值
///////////////////////////////////////////////////
const CAT_LAB = {HELMET:'頭盔', CHESTPLATE:'護甲', GLOVES:'手套', BOOTS:'靴子', NECKLACE:'項鍊', RING:'戒指', ITEM:'道具',
                 BAG:'背包', EQUIP:'手持', FOOD:'食物', DEVICE:'裝置', WEAPON:'武器'};
const CAT_NAME = Object.fromEntries(Object.entries(GM.CAT).map(([k,v])=>[v, CAT_LAB[k] ? `${k} ${CAT_LAB[k]}` : k]));

const opts = (arr)=>arr.map((o)=>typeof o==='object'?o:{text:String(o),value:o});

const npcOpts = ()=>DB.roleIds().filter((id)=>DB.role(id).kind==='npc').map((id)=>({text:`${id} ${DB.role(id).lab ?? ''}`.trim(),value:id}));

const catOpts = ()=>{
    const cats = [...new Set(DB.itemIds().map((id)=>DB.item(id).cat))];
    return [{text:'全部',value:'all'},
            ...cats.filter((c)=>c!==undefined).map((c)=>({text:CAT_NAME[c],value:c})),
            ...(cats.includes(undefined)?[{text:'其他',value:'other'}]:[]),
            {text:'套裝',value:'set'}];
}

const setIds = (key)=>DB.itemIds().filter((id)=>id.slice(id.indexOf('-')+1)===key);

const itemOpts = (cat)=>cat==='set'
    ? DB.itemIds().filter((id)=>id.startsWith('armor-'))
        .map((id)=>({text:DB.item(id).lab??id,value:id.slice('armor-'.length)}))
    : DB.itemIds()
    .filter((id)=>{
        const c = DB.item(id).cat;
        return cat==='all' || (cat==='other'?c===undefined:c===cat);
    })
    .map((id)=>({text:DB.item(id).lab??id,value:id}));

const qOpts = ()=>[{text:'(全部)',value:''},
                    ...Object.keys(DB.qualities()).filter((k)=>!k.includes('*')).map((k)=>({text:k,value:k}))];

const isNpcQ = (name)=>Quality.decl(name)?.scope==='npc';

const CMDS =
{
    raw:    {text:'手打', usage:'輸入完整指令',
            fields:[{key:'line', get w() {return GM.w/2-150;}}],
            build:(v)=>v.line},

    get:    {text:'取得', usage:'取得金錢／道具',
            fields:[{key:'type', dd:()=>opts([{text:'item 道具',value:'item'},{text:'gold 金錢',value:'gold'}]), w:110},
                    {key:'cat', dd:catOpts, w:220, if:(v)=>v.type==='item'},
                    {key:'id', dd:(v)=>itemOpts(v.cat), w:160, if:(v)=>v.type==='item'},
                    {key:'count', lab:'數量', def:'1'}],
            build:(v)=>v.type==='item'
                ? `get ${v.cat==='set'?'set':'item'} ${v.id} ${v.count}`
                : `get gold - ${v.count}`},

    w:      {text:'格子權重', usage:'設定格子權重（世界座標）',
            fields:[{key:'x', lab:'x', fresh:true, def:()=>String(Math.round(GM.player?.pos.x??0))},
                    {key:'y', lab:'y', fresh:true, def:()=>String(Math.round(GM.player?.pos.y??0))},
                    {key:'weight', lab:'weight', def:'0'}],
            build:(v)=>`w ${v.x} ${v.y} ${v.weight}`},

    t:      {text:'查時間', usage:'查詢時間（往前跳用 ff）',
            fields:[],
            build:()=>'t'},

    ff:     {text:'快轉', usage:'時間快轉（只往前；戰鬥中不行、持續動作會取消）',
            fields:[{key:'mode', dd:()=>opts([{text:'時長',value:'len'},{text:'到時刻',value:'at'}]), w:90},
                    {key:'n', lab:'數量', def:'1', if:(v)=>v.mode==='len'},
                    {key:'unit', dd:()=>opts([{text:'時',value:'h'},{text:'天',value:'d'},{text:'分',value:'m'}]), w:60, if:(v)=>v.mode==='len'},
                    {key:'at', lab:'HH:MM', def:'06:00', if:(v)=>v.mode==='at'}],
            build:(v)=>v.mode==='at' ? `ff ${v.at}` : `ff ${v.n}${v.unit}`},

    wait:   {text:'等待', usage:'原地等（持續動作，點畫面或 Esc 中斷）',
            fields:[{key:'m', lab:'分鐘', def:'30'}],
            build:(v)=>`wait ${v.m}`},

    craft:  {text:'製作', usage:'照配方做東西（不用站在工作站旁；持續動作，點畫面或 Esc 中斷）',
            fields:[{key:'id', dd:()=>Object.keys(DB.recipes()).map((id)=>({text:DB.item(id)?.lab ?? id,value:id})), w:160},
                    {key:'n', lab:'數量', def:'1'}],
            build:(v)=>`craft ${v.id} ${v.n}`},

    grow:   {text:'催熟', usage:'附近 2 格內的種植格直接長幾天（不用澆水）',
            fields:[{key:'n', lab:'天數', def:'1'}],
            build:(v)=>`grow ${v.n}`},

    dig:    {text:'挖水池', usage:'旁邊第一個能挖的格子挖水池（要有鏟子）',
            fields:[],
            build:()=>`dig`},

    till:   {text:'開墾', usage:'旁邊第一個能開墾的格子直接開成田（要有鋤頭）',
            fields:[],
            build:()=>`till`},

    water:  {text:'水面', usage:'查詢／暫時改水面的數字（改的是所有水面，不寫檔）',
            fields:[{key:'k', def:'?', dd:()=>opts([{text:'查詢',value:'?'}, ...LOOKS.map(k=>({text:LOOK_LAB[k],value:k})), {text:'還原',value:'reset'}]), w:90},
                    {key:'n', lab:'數字', fresh:true, def:(v)=>String(waterNow(v.k) ?? ''), if:(v)=>LOOKS.includes(v.k)}],
            build:(v)=>v.k==='?' ? 'water' : v.k==='reset' ? 'water reset' : `water ${v.k} ${v.n}`},

    spawn:  {text:'叫敵人', usage:'在附近叫出敵人（離開地圖就消失）',
            fields:[{key:'id', dd:()=>spawnIds().map((id)=>({text:`${DB.role(id).lab ?? id}（${id}）`,value:id})), w:180},
                    {key:'n', lab:'數量', def:'1'}],
            build:(v)=>`spawn ${v.id} ${v.n}`},

    heal:   {text:'補血', usage:'玩家補滿血、清掉狀態',
            fields:[],
            build:()=>`heal`},

    exp:    {text:'加經驗', usage:'玩家得到經驗（會升級）',
            fields:[{key:'n', lab:'經驗', def:'50'}],
            build:(v)=>`exp ${v.n}`},

    guild:  {text:'換布告', usage:'馬上重抽委託板的布告',
            fields:[],
            build:()=>`guild refresh`},

    org:    {text:'組織點數', usage:'加組織點數（沒入會先入會，照門檻升級＋禮物）',
            fields:[{key:'org', dd:()=>Object.keys(DB.orgs()).map((id)=>({text:DB.org(id).lab ?? id,value:id})), w:140},
                    {key:'n', lab:'點數', def:'50'}],
            build:(v)=>`org pts ${v.org} ${v.n}`},

    q:      {text:'劇情狀態', usage:'查詢／設定 quality',
            fields:[{key:'name', dd:qOpts, w:180},
                    {key:'npc', dd:npcOpts, w:250, if:(v)=>isNpcQ(v.name)},
                    {key:'op', dd:()=>opts([{text:'查詢',value:'?'},'=','+','-']), w:70, if:(v)=>v.name},
                    {key:'val', def:'10', if:(v)=>v.name&&v.op!=='?'}],
            build:(v)=>{
                if(!v.name) {return 'q';}
                const full = isNpcQ(v.name) ? `${v.npc}.${v.name}` : v.name;
                return v.op==='?' ? `q ${full}` : `q ${full}${v.op}${v.val}`;
            }},

    story:  {text:'對話卡', usage:'列出 NPC 的對話卡與事件卡',
            fields:[{key:'npc', dd:npcOpts, w:250}],
            build:(v)=>`story ${v.npc}`,
            parse:(args)=>({npc:args[1]})},

    pop:    {text:'彈出訊息', usage:'測試彈出訊息',
            fields:[{key:'msg', lab:'訊息', def:'測試訊息', w:250}],
            build:(v)=>`pop ${v.msg}`},
}


export default class UiDebuger extends UiFrame
{
    static instance = null;
    constructor(scene)
    {
        const config=
        {
            x: GM.w/2,
            y: GM.h/2,
            // width: GM.w/2,
            height : 400,
            orientation: 'y',
            // space: {left:10,right:10,bottom:10,item:0},
            space:UI.SPACE.FRAME,
            // cover: {interactive:true, alpha:0.5},
        }
        super(scene, config, UI.TAG.DEBUGER);
        UiDebuger.instance = this;
        this._cmd = Object.keys(CMDS)[0];
        this._vals = {};
        this.addBg(scene,{color:GM.COLOR.PRIMARY,...UI.BG.BORDER_DARK})
            .addTop(scene, UI.TAG.DEBUGER)
            .addTabs(scene)
            // .addPage(scene)
            .layout()
            .hide()

        // this.unit_test();

    }

    unit_test()
    {
        this.show();
    }

    addTabs(scene)
    {
        this._tabs = ui.uTabs.call(this, scene, {
                    top: [{text:'指令',name:'cmd'},{text:'設定',name:'setting'}],
                    onclick:(btn)=>{this._tab=btn.name;this.updatePage();},
                    createpanel:()=>{return this.createPage(scene);},
                    sel:{color:GM.COLOR.PRIMARY},
                })
        this._page =  this._tabs.getElement('panel');
        return this;
    }

    createPage(scene)
    {
        const config=
        {
            bg:{color:GM.COLOR.PRIMARY},
            width: GM.w/2,
            height: 310,
            space:{...UI.SPACE.LRTB.p10,item:10},
            ext:{expand:true},
        }
        return ui.uScroll(scene,config);
    }

    updatePage()
    {
        
        if(this._tab==='cmd') {this.page_Cmd();}
        else if(this._tab==='setting') {this.page_Setting();}

        this.layout();
    }

    ///////////////////////////////////////////////////
    // Cmd Page
    ///////////////////////////////////////////////////
    page_Cmd()
    {
        const scene = this.scene;
        this._page.clearAll();
        this._area = this.createArea(scene);
        this._page.addItem(this._area)
                    .addItem(this.createCmdRow(scene));
        this._params = null;
        this.buildParams();
    }

    createCmdRow(scene)
    {
        const p = ui.uPanel(scene,{space:{item:10}});
        ui.uDropdown.call(p, scene, {
                    width: 170,
                    ext: {},
                    options: Object.entries(CMDS).map(([k,d])=>({text:k==='raw' ? d.text : `${k} ${d.text}`,value:k})),
                    onchange: (v)=>{
                        if(v===this._cmd) {return;}
                        this._cmd = v;
                        this.rebuild();
                    }})
                    .setValue(this._cmd);
        this._usage = ui.uBbc.call(p, scene, {text:'', ext:{proportion:1}});
        ui.uButton.call(p, scene, {text:'執行', onclick:()=>this.exec()});
        return p;
    }

    // 下拉的 onchange 是在選單按鈕的點擊事件裡呼叫，延到下一幀再重建，避免在事件中銷毀選單
    rebuild()
    {
        this.scene.time.delayedCall(0, ()=>{if(this._tab==='cmd') {this.buildParams();}});
    }

    // 數字欄換成目前的值(執行後、重開面板)
    refreshWater() {if(this._tab==='cmd' && this._cmd==='water') {this.rebuild();}}

    buildParams()
    {
        const scene = this.scene;
        const def = CMDS[this._cmd];
        const v = this._vals[this._cmd] ??= {};
        def.fields.forEach((f)=>{
            if(f.fresh || !(f.key in v)) {v[f.key] = typeof f.def==='function' ? f.def(v) : (f.def ?? '');}
        });

        if(this._params) {this._page._panel.remove(this._params, true);}
        this._usage.setText(`[color=gray]${def.usage}[/color]`);
        this._inputs = {};
        this._params = ui.uPanel(scene,{space:{item:10}});
        def.fields.forEach((f)=>{
            if(f.if && !f.if(v)) {return;}
            if(f.lab) {ui.uBbc.call(this._params, scene, {text:f.lab});}
            if(f.dd) {this.addDD(f, v);}
            else
            {
                this._inputs[f.key] = ui.uInput.call(this._params, scene, {
                                width: f.w ?? 60,
                                height: 36,
                                btn: false,
                                onenter: (t)=>{v[f.key]=t;}});
                this._inputs[f.key].setValue(v[f.key]);
            }
        });
        this._page.addItem(this._params);
        this.layout();
    }

    addDD(f, v)
    {
        const options = f.dd(v);
        if(!options.some((o)=>o.value===v[f.key])) {v[f.key] = options[0].value;}
        ui.uDropdown.call(this._params, this.scene, {
                    width: f.w ?? 120,
                    ext: {},
                    options: options,
                    onchange: (val)=>{
                        if(val===v[f.key]) {return;}
                        v[f.key] = val;
                        this.rebuild();
                    }})
                    .setValue(v[f.key]);
    }

    exec()
    {
        const v = this._vals[this._cmd];
        Object.entries(this._inputs).forEach(([k,input])=>{v[k]=input.getValue();});
        const cmd = CMDS[this._cmd].build(v).trim();
        if(cmd) {this.process(cmd);}
    }

    print(str)
    {
        this._area.appendText(str);
        this._area.scrollToBottom();
    }

    process(cmd)
    {
        dlog(T.UI)('cmd =',cmd)
        const args = cmd.split(' ');
        this.print(`[color=gray]> ${cmd}[/color]\n`);
        try
        {
            const func = eval(`cmd_${args[0]}`);
            return func.bind(this)(args);
        }
        catch(e)
        {
            this.print('[color=yellow][無效指令!!!][/color]\n')
        }
        // if(func) {func.bind(this)(args);}
        // else {this.print(cmd+'  [color=yellow][無效指令!!!][/color]\n')}
    }

    createArea(scene)
    {
        return scene.rexUI.add.textArea({
                    width: GM.w/2-50,
                    height: 180,
                    background: ui.uRect(scene,{color:GM.COLOR.LIGHT}),
                    text: ui.uBbc(scene),
                    //content: '123\n456\n789\n1111\n777\n888\n999\n111'
                })
    }

    ///////////////////////////////////////////////////
    // Setting Page
    ///////////////////////////////////////////////////
    page_Setting()
    {
        
        const options_mode = Object.entries(DBG.MODE).map(([key, value]) => ({
            text: key,
            value: value
        }));

        const options_tag = Object.entries(T).map(([key, value]) => ({
            text: key,
            value: value
        }));

        const CHK=this.check.bind(this);
        const DD=this.dropdown.bind(this);
        const IN=this.textin.bind(this);


        this._page.clearAll();

        const refresh = ()=>{this.send('dbgRefresh')};
        this.addRow(CHK('除錯', DEBUG, 'enable', refresh),
                    DD('模式', DEBUG, 'mode', options_mode,{multi:true}))
            .addElm(CHK('座標', DEBUG, 'loc', refresh))
            .addElm(CHK('邊框', DEBUG, 'rect', refresh))
            .addElm(CHK('路徑', DEBUG, 'path', refresh))
            // .addRow(CHK('log', DEBUG, 'log'), IN(this.setFilter.bind(this)))
            .addRow(CHK('log', DEBUG, 'log'), 
                    DD('標籤', DEBUG, 'tag', options_tag,{multi:true}),
                    IN(DEBUG,'filter')
                )
    }

    addRow(...options)
    {
        const p = ui.uPanel(this.scene,{space:{item:10}});
        options.forEach((opt)=>{p.add(opt);});
        this._page.addItem(p);
        return this;
    }

    addElm(elm)
    {
        this._page.addItem(elm);
        return this;
    }

    check(name, obj, key, cb)
    {
        return ui.uButton(this.scene, 
                {text:name,style:UI.BTN.CHECK,
                onclick:()=>{ obj[key] = !obj[key]; cb?.(obj[key])}})
                .setValue(obj[key]);
    }

    dropdown(name, obj, key, options, ext)
    {
        const p = ui.uPanel(this.scene,{space:{item:10}});
        ui.uBbc.call(p,this.scene, {text:name});
        ui.uDropdown.call(p,this.scene, 
                    {...ext,
                    options:options,
                    onchange:(v)=>{ obj[key]=v; this.layout();}})
                    .setValue(obj[key]);
        return p;
    }

    textin(obj, key)
    {
        const config =
        {
            width: 200,
            height: 36,
            onenter: (value)=>{obj[key]=value;},
            btn:false,
        }

        const input=ui.uInput(this.scene, config);
        input.setValue(obj[key]);
        return input;
    }
    
    ///////////////////////////////////////////////////

    // cmd：打開後切到指令頁直接執行（右鍵選單的劇情除錯用）
    show(cmd)
    {
        super.show();
        if(cmd)
        {
            const args = cmd.split(' ');
            const parse = CMDS[args[0]]?.parse;
            if(parse) {this._cmd = args[0]; Object.assign(this._vals[args[0]] ??= {}, parse(args));}
            this._tabs.init('top');
            this.process(cmd);
        }
        else if(!this._tab) {this._tabs.init('top');}
        else {this.refreshWater();}
        this.layout();
    }

    close()
    {
        super.close();
        Record.saveDebug();
    }

    static show(cmd) {UiDebuger.instance?.show(cmd);}
}