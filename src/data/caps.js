// 物件能力（docs/prefab.md「能力 caps」）：Fixture 照能力掛元件，遊戲跟工具共用這份清單＋capsOf()；不 import 元件（工具也讀）
// act＝需要互動（有任一個＝bb.interactive）；pre＝要在 ItemView 之前掛；lab＝工具顯示
// props＝這個能力讀的 Tiled 屬性 {名字: 型別}（Tiled 的 class 成員，scripts/tiledtypes.js 產生）：
//   型別＝string/int/float/bool 或 ENUM 的值（下拉）；遊戲預設不是 0/''/false 的寫 [型別, 預設值]
export const ENUM = {prefab:'PrefabId', role:'RoleId', item:'ItemId', map:'MapName', particle:'ParticleId'};

const PORT_PROPS = {map:ENUM.map, entry:'string'};
export const CAPS = {
    read:     {act:true, pre:true, lab:'閱讀'},
    bed:      {act:true, lab:'床', props:{blanket:'string', sleepX:'int', sleepY:'int'}},
    storage:  {act:true, lab:'收納', props:{storage:'string'}},
    lock:     {act:true, lab:'鎖', props:{lock:'string'}},
    door:     {act:true, lab:'門', props:{door_open:'string', door_close:'string'}},
    lamp:     {act:true, lab:'燈', props:{lit:'bool', color:['int', 0xffaa00], radius:['int', 200], lamp_on:'string', lamp_off:'string',
               dir:'float', arc:['float', 360], soft:['float', 0.2], flicker_i:'float', flicker_r:'float', flicker_xy:'float', flicker_hz:'float'}},
    well:     {act:true, lab:'水井'},
    manu:     {act:true, lab:'製作'},
    pickable: {act:true, lab:'可拿取', props:{id:ENUM.item, count:['int', 1], q:'int'}},
    port:     {act:true, lab:'傳送', props:PORT_PROPS},
    node:     {act:true, lab:'出口節點', props:PORT_PROPS},
};

// 量圖片邊的錨點／grid／zone（單張圖道具，docs/anchor.md）
const EDGES = Object.fromEntries(['al', 'ar', 'at', 'ab', 'gl', 'gr', 'gw', 'gt', 'gb', 'gh', 'zl', 'zr', 'zw', 'zt', 'zb', 'zh'].map(k=>[k, 'int']));
// 所有 Fixture 都讀的 Tiled 屬性（text/title＝閱讀，有 text 才有 read 能力）
export const FIXTURE_PROPS = {prefab:ENUM.prefab, look:'string', text:'string', title:'string', particle:ENUM.particle, px:'int', py:'int',
                              weight:['int', 1000], isBlock:'bool', json_pts:'string', respawn:'int', ...EDGES};
// 不是 Fixture 的 type 讀的 Tiled 屬性
export const OTHER_PROPS = {
    pickup: {id:ENUM.item, count:['int', 1], q:'int'},
    npc:    {id:ENUM.role, respawn:'int'},
    point:  {},
    plant:  {id:ENUM.item, respawn:['int', 60], isBlock:'bool'},
};

// 一起出現的共用成員（用到一個就整組列）
const FIXTURE_GROUPS = [['text', 'title'], ['particle', 'px', 'py']];

// type → Tiled class 成員 {名字: [型別, 預設值]}：預設組合＝能力各自的 props（照 CAPS 順序）＋FIXTURE_PROPS
// used＝{type: Set(屬性名)}（地圖／template 裡那個 type 實際寫過的）：有給就只列用到的共用成員（沒列的 Tiled 裡手動加，遊戲照讀）
export function classMembers(presets, used)
{
    const norm = (props)=>Object.fromEntries(Object.entries(props).map(([k, v])=>[k, Array.isArray(v) ? v : [v, undefined]]));
    const pick = (type)=>{
        if(!used) {return FIXTURE_PROPS;}
        const u = new Set(used[type] ?? []);
        FIXTURE_GROUPS.forEach(g=>{if(g.some(k=>u.has(k))) {g.forEach(k=>u.add(k));}});
        return Object.fromEntries(Object.entries(FIXTURE_PROPS).filter(([k])=>u.has(k)));
    };
    const out = {};
    for(const type of Object.keys(presets ?? {}))
    {
        const caps = capsOf(type, null, null, presets);
        out[type] = norm(Object.assign({}, ...caps.map(c=>CAPS[c].props ?? {}), pick(type)));
    }
    for(const [type, props] of Object.entries(OTHER_PROPS)) {out[type] = norm(props);}
    return out;
}

// fixture.json 預設組合 ∪ prefab 的 caps ∪ 實例推導（有 text＝read）；照 CAPS 的順序、去重、不認識的丟掉
// type＝預設組合名（Tiled type／device.class／存檔 class），presets＝fixture.json，pf＝prefab.json 那筆，props＝實例資料（Tiled 屬性／bb）
export function capsOf(type, pf, props, presets)
{
    const want = new Set([...(presets?.[type]?.caps ?? []), ...(pf?.caps ?? [])]);
    if(props?.text != null && props.text !== '') {want.add('read');}
    return Object.keys(CAPS).filter(c=>want.has(c));
}

// 遊戲會建成 GameObject 的 Tiled type：fixture.json 的預設組合＋不是 Fixture 的這幾個
export const OTHER_TYPES = Object.keys(OTHER_PROPS);
export const objTypes = (presets)=>[...Object.keys(presets ?? {}), ...OTHER_TYPES];
