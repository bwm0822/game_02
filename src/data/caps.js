// 物件能力（docs/prefab.md「能力 caps」）：Fixture 照能力掛元件，遊戲跟工具共用這份清單＋capsOf()；不 import 元件（工具也讀）
// act＝需要互動（有任一個＝bb.interactive）；pre＝要在 ItemView 之前掛；lab＝工具顯示
export const CAPS = {
    read:     {act:true, pre:true, lab:'閱讀'},
    bed:      {act:true, lab:'床'},
    storage:  {act:true, lab:'收納'},
    lock:     {act:true, lab:'鎖'},
    door:     {act:true, lab:'門'},
    lamp:     {act:true, lab:'燈'},
    well:     {act:true, lab:'水井'},
    manu:     {act:true, lab:'製作'},
    pickable: {act:true, lab:'可拿取'},
    port:     {act:true, lab:'傳送'},
    node:     {act:true, lab:'出口節點'},
};

// fixture.json 預設組合 ∪ prefab 的 caps ∪ 實例推導（有 text＝read）；照 CAPS 的順序、去重、不認識的丟掉
// type＝預設組合名（Tiled type／device.class／存檔 class），presets＝fixture.json，pf＝prefab.json 那筆，props＝實例資料（Tiled 屬性／bb）
export function capsOf(type, pf, props, presets)
{
    const want = new Set([...(presets?.[type]?.caps ?? []), ...(pf?.caps ?? [])]);
    if(props?.text != null && props.text !== '') {want.add('read');}
    return Object.keys(CAPS).filter(c=>want.has(c));
}

// 遊戲會建成 GameObject 的 Tiled type：fixture.json 的預設組合＋不是 Fixture 的這幾個
export const OTHER_TYPES = ['pickup', 'npc', 'point', 'plant'];
export const objTypes = (presets)=>[...Object.keys(presets ?? {}), ...OTHER_TYPES];
