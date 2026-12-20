// 物件能力（docs/prefab.md「能力 caps」）：usage（usage.json 的 key）決定能力，Fixture 照能力掛元件，遊戲跟工具共用這份清單＋capsOf()；不 import 元件（工具也讀）
// act＝需要互動（有任一個＝bb.interactive）；pre＝要在 ItemView 之前掛；lab＝工具顯示
// props＝這個能力讀的 Tiled 屬性 {名字: 型別}（Tiled 的 class 成員，scripts/tiledtypes.js 產生）：
//   型別＝string/int/float/bool 或 ENUM 的值（下拉）；遊戲預設不是 0/''/false 的寫 [型別, 預設值]
// pf＝只能寫在 prefab 的參數（prefab 最上層，場景分頁屬性區照 usage 列），同 props 格式，另有 PF_TYPE 的型別
// pfAxis＝pf 參數裡相對錨點的座標 {名字: 'x'|'y'}：場景分頁搬錨點時跟著零件一起挪（沒寫的值當預設值，預設沒寫＝0）
// acts＝元件登記的動作 id（GM.*，工具的左鍵動作下拉照它列；改了元件的 _setAct 要一起改，fixture.mjs 會比對）；pfActs＝有 prefab 時元件不登記，動作由 prefab 的 acts 管
// side＝站哪裡施作：'lr'＝只站佔格的左右（動畫才逼真），左右都站不了＝不能做（不退回上下）
// on＝'water'：只能放在水上（船）
export const ENUM = {prefab:'PrefabId', role:'RoleId', item:'ItemId', map:'MapName', particle:'ParticleId', water:'WaterId', flow:'WaterFlow'};
// prefab 參數的特殊型別：toolcat＝item.json 的 cat_sub 之一、yield＝{id: item.json 的 id, count}、json＝整段 JSON
export const PF_TYPE = {toolcat:'toolcat', yield:'yield', json:'json'};

// defAct（左鍵預設動作，prefab＞usage.json＞setting.js 的 ORDER）寫這個＝左鍵只走過去
export const ACT_NONE = 'none';

const PORT_PROPS = {map:ENUM.map, entry:'string'};
export const CAPS = {
    // needLooks＝prefab 要有零件寫這些 look（場景分頁標 ⚠）；pfDes＝pf 參數的說明（場景分頁欄名 hover）
    chop:     {act:true, lab:'砍伐', acts:['chop'], needLooks:['full'], pf:{tool:PF_TYPE.toolcat, hits:['int', 1], drop:PF_TYPE.yield, respawn:['int', 60]},
               pfDes:{tool:'要哪一類工具才能砍（item.json 的 cat_sub）；包包裡有但沒裝備，會自動拿出來用；不填＝空手也能砍',
                      hits:'砍幾下才倒（預設 1）', drop:'倒下時掉在地上的道具＋數量', respawn:'倒下後過幾分鐘（遊戲時間）長回來（預設 60）'}},
    mine:     {act:true, lab:'挖礦', acts:['mine'], needLooks:['full'], pf:{tool:PF_TYPE.toolcat, hits:['int', 1], drop:PF_TYPE.yield, respawn:['int', 60]},
               pfDes:{tool:'要哪一類工具才能挖（item.json 的 cat_sub）；包包裡有但沒裝備，會自動拿出來用；不填＝空手也能挖',
                      hits:'敲幾下才碎（預設 1）', drop:'敲碎時掉在地上的道具＋數量', respawn:'敲碎後過幾分鐘（遊戲時間）長回來（預設 60）'}},
    harvest:  {act:true, lab:'採集', acts:['harvest'], side:'lr', needLooks:['full'], pf:{yield:PF_TYPE.yield, times:['int', 1], respawn:['int', 60]},
               pfDes:{yield:'每摘一次得到的道具＋數量（必填）', times:'長滿時能摘幾次（預設 1），摘完變成 empty', respawn:'摘完後過幾分鐘（遊戲時間）再長滿（預設 60）'}},
    read:     {act:true, pre:true, lab:'閱讀', acts:['read'], props:{text:'string', title:'string'}},
    bed:      {act:true, lab:'床', acts:['rest'], props:{rent:'string'}, pf:{sleepX:'int', sleepY:'int'}, pfAxis:{sleepX:'x', sleepY:'y'},
               pfDes:{sleepX:'睡覺時人的位置 x（相對錨點）', sleepY:'睡覺時人的位置 y（相對錨點）'}},
    storage:  {act:true, lab:'收納', acts:['open'], props:{storage:'string'}},
    lock:     {act:true, lab:'鎖', acts:['lock', 'unlock'], props:{lock:'string'}},
    door:     {act:true, lab:'門', acts:['open_door', 'close_door'], needLooks:['open', 'close']},
    lamp:     {act:true, lab:'燈', acts:['turn_on', 'turn_off'], pfActs:true, props:{lit:'bool', color:['int', 0xffaa00], radius:['int', 200], lamp_on:'string', lamp_off:'string',
               dir:'float', arc:['float', 360], soft:['float', 0.2]}},   // flicker_i/r/xy/hz 不列（光源零件在 prefab 設，要用手動加）
    well:     {act:true, lab:'水井', acts:['drink', 'fill']},
    scoop:    {act:true, lab:'舀水', acts:['fill']},      // 水格(湖泊、河流、挖的水池)：只能裝水
    pool:     {act:true, lab:'養魚池', acts:['fish', 'stock', 'bridge', 'unbridge', 'bury']},      // 一格水(Tiled 畫的湖泊／河流、挖的水池)，相鄰的合成一池(manager/pools.js)
    manu:     {act:true, lab:'製作', acts:['craft']},
    board:    {act:true, lab:'委託板', acts:['board'], pf:{org:'string'}, pfDes:{org:'屬於哪個組織（org.json 的 id）；不填＝org.json 第一個'}},
    farm:     {act:true, lab:'種植', acts:['reap', 'sow', 'water', 'fert'], side:'lr', pf:{cropY:['int', -8]}, pfAxis:{cropY:'y'},
               pfDes:{cropY:'作物圖底邊的 y（相對錨點，預設 -8）'}},
    level:    {act:true, lab:'剷平', acts:['level']},      // 開墾的田(usage tilled)：鋤頭剷掉、整個移除
    // 停在水上的船，玩家坐上去划(docs/boat.md)
    boat:     {act:true, pre:true, lab:'船', acts:['sail'], on:'water', pf:{deck:PF_TYPE.json, lift:['int', 8]},
               pfDes:{deck:'大船的甲板：{"r":[[0,0],[-1,0],…],"l":…,"u":…,"d":…}，每個船頭方向一份站得上去的格子（相對佔格正中央那格），第 0 個一定是 [0,0]＝舵；順序＝格子編號，轉向時人跟著編號走，四個方向要一樣多。不填＝小船（一格、坐上去就能划）',
                      lift:'船上的人抬高幾 px（只有畫面，預設 8）'}},
    pickable: {act:true, lab:'可拿取', acts:['pickup'], props:{id:ENUM.item, count:['int', 1], q:'int'}},
    port:     {act:true, lab:'傳送', acts:['enter'], props:PORT_PROPS},
    node:     {act:true, lab:'出口節點', acts:['enter'], props:PORT_PROPS},
};

// 所有 Fixture 都讀的 Tiled 屬性；text/title 是 read 能力的（只有 usage 有 read 才讀得到）
// 量圖片邊的 al…zh（docs/anchor.md）、json_pts、weight、isBlock 不列：錨點／grid／zone／pts／weight／isBlock 在 prefab 設，舊物件要用就在 Tiled 手動加（遊戲照讀）
export const FIXTURE_PROPS = {prefab:ENUM.prefab, look:'string', particle:ENUM.particle, px:'int', py:'int', respawn:'int'};
// 不是 Fixture 的 type 讀的 Tiled 屬性
export const OTHER_PROPS = {
    pickup: {id:ENUM.item, count:['int', 1], q:'int'},
    npc:    {id:ENUM.role, respawn:'int'},
    point:  {},
    // 湖泊／河流的設定(docs/fishing.md)：不建成物件，點在哪片水上就管哪片；water＝water.json 的範本，其他選填蓋掉範本(數字沒填＝Tiled 灰字 0、不寫進地圖檔＝照範本，自己填的 0 就是 0)
    //  flow＝河往哪邊流出去(沒寫＝湖，不流)；水面的 speed／wave／shine 寫在範本，不列；這片要不一樣就在 Tiled 手動加(遊戲照讀)
    water:  {water:ENUM.water, count:'int', respawn:'int', bury:'bool', flow:ENUM.flow},
};

// 一起出現的共用成員（用到一個就整組列）
const FIXTURE_GROUPS = [['particle', 'px', 'py']];

// type → Tiled class 成員 {名字: [型別, 預設值]}：預設組合＝能力各自的 props（照 CAPS 順序）＋FIXTURE_PROPS
// used＝{type: Set(屬性名)}（地圖／template 裡那個 type 實際寫過的）：有給就只列用到的共用成員（沒列的 Tiled 裡手動加，遊戲照讀）
export function classMembers(usages, used)
{
    const norm = (props)=>Object.fromEntries(Object.entries(props).map(([k, v])=>[k, Array.isArray(v) ? v : [v, undefined]]));
    const pick = (type)=>{
        if(!used) {return FIXTURE_PROPS;}
        const u = new Set(used[type] ?? []);
        FIXTURE_GROUPS.forEach(g=>{if(g.some(k=>u.has(k))) {g.forEach(k=>u.add(k));}});
        return Object.fromEntries(Object.entries(FIXTURE_PROPS).filter(([k])=>u.has(k)));
    };
    const out = {};
    for(const type of Object.keys(usages ?? {}))
    {
        const caps = capsOf(type, usages);
        out[type] = norm(Object.assign({}, ...caps.map(c=>CAPS[c].props ?? {}), pick(type)));
    }
    for(const [type, props] of Object.entries(OTHER_PROPS)) {out[type] = norm(props);}
    return out;
}

// 物件的 usage：有 prefab＝prefab 的 usage（沒寫＝deco），沒有＝type（Tiled type／device.type／存檔 type）
export const usageOf = (type, pf)=>pf ? (pf.usage ?? 'deco') : type;

// usage 的能力＝usage.json 那筆的 caps；照 CAPS 的順序、去重、不認識的丟掉
export function capsOf(usage, usages)
{
    const want = new Set(usages?.[usage]?.caps ?? []);
    return Object.keys(CAPS).filter(c=>want.has(c));
}

// usage 站哪裡施作(CAPS 的 side，第一個有寫的)；null＝佔格四周
export const sideOf = (usage, usages)=>capsOf(usage, usages).map(c=>CAPS[c].side).find(Boolean) ?? null;

// usage 放在哪裡(CAPS 的 on)：'water'＝水上，null＝地上
export const onOf = (usage, usages)=>capsOf(usage, usages).map(c=>CAPS[c].on).find(Boolean) ?? null;

// prefab 能寫的 defAct（不含 ACT_NONE）＝usage 能力的動作＋prefab 自己的 acts
export const defActsOf = (pf, usages)=>[...new Set([...capsOf(usageOf(null, pf ?? {}), usages).filter(c=>!CAPS[c].pfActs).flatMap(c=>CAPS[c].acts ?? []), ...Object.keys(pf?.acts ?? {})])];

// usage 的 prefab 參數 {名字: [型別, 預設值]}（照能力順序合併）
export function pfParams(usage, usages)
{
    const out = {};
    for(const c of capsOf(usage, usages))
        for(const [k, v] of Object.entries(CAPS[c].pf ?? {})) {out[k] = Array.isArray(v) ? v : [v, undefined];}
    return out;
}

// usage 的 prefab 參數說明 {名字: 文字}（同名參數照能力順序，後面的蓋前面）
export function pfDes(usage, usages)
{
    return Object.assign({}, ...capsOf(usage, usages).map(c=>CAPS[c].pfDes ?? {}));
}

// prefab 搬錨點(錨點挪 dx,dy、內容不動)：usage 的座標參數反向挪(沒寫的照預設值算，挪完寫進 pf)
export function shiftPfCoords(pf, dx, dy, usages)
{
    const params = pfParams(usageOf(null, pf), usages);
    for(const c of capsOf(usageOf(null, pf), usages))
        for(const [k, axis] of Object.entries(CAPS[c].pfAxis ?? {}))
        {
            if(!(k in params)) {continue;}
            const d = axis==='x' ? dx : dy;
            if(d) {pf[k] = (pf[k] ?? params[k][1] ?? 0) - d;}
        }
}

// 所有能力的 prefab 參數名（換 usage 時清掉不屬於新 usage 的）
export const PF_KEYS = [...new Set(Object.values(CAPS).flatMap(c=>Object.keys(c.pf ?? {})))];

// 遊戲會建成 GameObject 的 Tiled type：usage.json 的 key＋不是 Fixture 的這幾個
export const OTHER_TYPES = Object.keys(OTHER_PROPS);
export const objTypes = (usages)=>[...Object.keys(usages ?? {}), ...OTHER_TYPES];
