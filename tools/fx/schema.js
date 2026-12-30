// fx.json = {id: {img, cell, spawn, idle, tick, end, body}}，遊戲 DB.fx(id)，查不到就不顯示；兩種：
//   效果特效：id 就是 ability／item effects 的 id，掛在角色身上（src/components/com_disp.js 的 _fxOn/_fxTick/_fxFlash）
//   區域特效：技能的 zoneFx 指的 id，每格一個（src/components/view.js 的 ZoneView，HazardZone 用）
// 單格動畫：src/core/fxcell.js（FxCell、attachCell、bodyTween、zoneDelays）

import {EASE} from '../../src/core/pose.js';

export const CELL = {
    size:  {type: 'num', label: '大小', hint: 'px，沒填是 30'},
    scale: {type: 'range', label: '縮放', hint: '數字，或 min, max 每次隨機'},
    alpha: {type: 'num', label: '透明度'},
    align: {type: 'enum', label: '基準', options: ['', 'top', 'center', 'bottom'], names: {'': '（腳底）', top: '頭頂', center: '中間', bottom: '腳底'}},
    ox:    {type: 'num', label: '偏移 x'},
    oy:    {type: 'num', label: '偏移 y'},
    flash: {type: 'bool', label: '閃一下', hint: '不常駐，只在 tick（DOT/HOT 扣血）時播 spawn→tick→end', zone: false},
    flipX: {type: 'flip', label: '翻面'},
    jitter: {type: 'num', label: '抖動', hint: '每格隨機偏移 ±px', zone: true},
};
// zone: true 只給區域特效（技能 zoneFx 引用的），false 只給效果特效，沒寫兩種都有
export const forKind = (def, zone) => def.zone === undefined || def.zone === zone;

export const STAGES = [
    {k: 'spawn', label: '出現', hint: '效果上身時播一次'},
    {k: 'idle', label: '待機', hint: '出現後一直循環（randDelay：隨機延遲上限，錯開多個特效）'},
    {k: 'tick', label: '跳一下', hint: '每回合 DOT/HOT 扣血、控制效果刷新時'},
    {k: 'end', label: '消失', hint: '效果結束時'},
    {k: 'body', label: '身體', hint: '套在角色身上（view.shape），只支援 angle，以腳底為支點轉', zone: false},
];

// tween 的時間參數；屬性（PROPS）以外、這裡也沒有的 key 放「其他」JSON
export const TIME = {
    duration:  {type: 'num', label: '時長', hint: 'ms'},
    ease:      {type: 'ease', label: '曲線'},
    delay:     {type: 'num', label: '延遲'},
    yoyo:      {type: 'bool', label: '來回'},
    repeat:    {type: 'num', label: '重複', hint: '-1 無限'},
    randDelay: {type: 'num', label: '隨機延遲', only: ['idle']},
    stagger:   {type: 'num', label: '逐格間隔', hint: 'ms', only: ['spawn'], zone: true},
    from:      {type: 'enum', label: '從哪開始', only: ['spawn'], zone: true, options: ['', 'center', 'near', 'random'],
                names: {'': '（中心）', center: '中心往外', near: '離施法者近的', random: '隨機'}},
};
export const timeKeys = (stage, zone) => Object.keys(TIME).filter(k => (!TIME[k].only || TIME[k].only.includes(stage)) && forKind(TIME[k], zone));

// 屬性 → 新增時的預設值；值的寫法：數字、相對字串 "+=4"／"-=4"、{from, to}
export const PROPS = {scale: 1, scaleX: 1, scaleY: 1, alpha: 1, x: '+=0', y: '+=0', angle: 0};
export const propsOf = (stage) => stage === 'body' ? ['angle'] : Object.keys(PROPS);

export const EASES = Object.keys(EASE);

// 值的寫法：num 數字、rel 相對字串、ft {from, to}、raw 其他（JSON 直接改）
export function valMode(v)
{
    if (typeof v === 'number') return 'num';
    if (typeof v === 'string' && /^[+-]=-?[\d.]+$/.test(v)) return 'rel';
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k => k === 'from' || k === 'to') && 'to' in v) return 'ft';
    return 'raw';
}

// particle：效果期間持續噴（區域＝整片一個 emitter）；tickParticle：每次 tick 噴一次（區域＝那一格）；都是 particle.json 的 id
export const PARTICLES = {
    particle: {label: '粒子', hint: '效果期間持續噴（區域：整片，條目寫每格的量），結束時停'},
    tickParticle: {label: 'tick 粒子', hint: '每次 tick（扣血那一下）噴一次'},
};

// 區域的整片設定 fx.zone（src/core/zonefx.js）；light 是 {r, color, i, flicker}
export const ZONE = {
    ground: {type: 'bool', label: '圖貼地', hint: '格子圖畫在角色腳下（沒勾＝蓋過站在同一格的角色）'},
    rows:   {type: 'bool', label: '粒子分排', hint: '一排一排排前後，人泡在裡面；跟著出現的先後漫開'},
    lit:    {type: 'bool', label: '吃光照', hint: '跟著場景變暗（這裡的預覽沒有光照，看不出來）'},
    fade:   {type: 'num', label: '快結束', hint: '剩最後 1 回合時淡到幾成（0～1）'},
};
// 直立的風雪漩渦 zone.vortex（src/core/vortex.js）
export const VORTEX = {
    n:      {type: 'num', label: '漩渦雪量', hint: '雪點數，沒填是 110'},
    arcs:   {type: 'num', label: '弧線數', hint: '一直有幾條在輪（含淡入淡出的），沒填是 18'},
    period: {type: 'num', label: '轉一圈', hint: 'ms，沒填是 800'},
    h:      {type: 'num', label: '柱高', hint: 'px，沒填是 90'},
    flat:   {type: 'num', label: '壓扁', hint: '圈圈的高是寬的幾成，0.7＝45 度俯視、越小越像從側面看，沒填是 0.7'},
    fog:    {type: 'num', label: '底部霧量', hint: '霧團數，沒填是 225、0＝沒有霧'},
};
// 高火牆 zone.fire（src/core/firewall.js）；particle 是 particle.json 的 id
export const FIRE = {
    h:      {type: 'num', label: '後排火高', hint: 'px，人背後那排，沒填是 56'},
    front:  {type: 'num', label: '前排火高', hint: 'px，蓋住人腿的那排，沒填是 22'},
    speed:  {type: 'num', label: '竄動速度', hint: '倍率，沒填是 1'},
    px:     {type: 'num', label: '像素塊', hint: 'px，越大顆粒越粗，沒填是 2'},
    colors: {type: 'colors', label: '火的顏色', hint: '5 個 #rrggbb，外圈到焰心，用逗號隔開'},
    particle: {type: 'particle', label: '熄滅的煙', hint: '到期時每格噴一次'},
};
// 結束後的痕跡 zone.mark（ZoneView 放；預覽不放）
export const ZMARK = {
    img:  {type: 'text', label: '痕跡的圖', hint: '單張圖的 key，結束後留在空地上'},
    glow: {type: 'text', label: '痕跡的餘燼', hint: '單張圖的 key，只疊第 1 回合'},
    dur:  {type: 'num', label: '痕跡留幾回合', hint: '沒填是 5'},
};
// 區域的音效 zone.sfx（ZoneView 放；預覽不放）
export const ZSFX = {
    in:   {type: 'text', label: '出場音效', hint: 'audios/sfx/ 的檔名，出場響一聲'},
    loop: {type: 'text', label: '循環音效', hint: '持續到結束，快結束時照 zone.fade 變小聲'},
    vol:  {type: 'num', label: '循環音量', hint: '0～1，沒填是 0.35'},
};
// 冰封 ice（src/core/icecage.js）：img／bits 是 spritesheet、ring 單張圖、particle 是 particle.json 的 id
export const ICE = {
    img:   {type: 'text', label: '冰柱的圖', hint: 'spritesheet 的 key，前 3 格高的（包人）、後 2 格矮的（兩側），圖不透明、底邊貼齊格子下緣', sheet: true},
    bits:  {type: 'text', label: '碎冰的圖', hint: 'spritesheet 的 key', sheet: true},
    ring:  {type: 'text', label: '霜圈的圖', hint: '單張圖的 key'},
    alpha: {type: 'num', label: '前排多實', hint: '0～1，越小越透，沒填是 0.35（輪廓線和亮面跟著變）'},
    tint:  {type: 'text', label: '身體顏色', hint: '#rrggbb，沒填是 #6fb4ec'},
    glint: {type: 'num', label: '反光間隔', hint: 'ms，沒填是 2200、0＝不閃'},
    particle: {type: 'text', label: '爆發粒子', hint: 'particle.json 的 id，竄出和炸碎時噴'},
};
export const ZLIGHT = {
    r:     {type: 'num', label: '光半徑', hint: 'px，沒填是 120'},
    i:     {type: 'num', label: '光強度', hint: '沒填是 1'},
    color: {type: 'text', label: '光顏色', hint: '#rrggbb'},
    n:     {type: 'num', label: '光幾盞', hint: '沿著長邊排開，沒填是 1'},
};

export const TOP = new Set(['img', 'cell', 'zone', 'ice', ...Object.keys(PARTICLES), ...STAGES.map(s => s.k)]);

export const TABS = [{label: '全部', cols: ['img', '#kind', 'cell.size', 'cell.align', 'cell.flash', '#stages', '#refs']}];

export const template = () => ({
    img: '✨',
    cell: {size: 20, align: 'center'},
    spawn: {scale: {from: 0, to: 1}, duration: 200, ease: 'Back.Out'},
    idle: {scale: {from: 0.9, to: 1.1}, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.InOut', randDelay: 400},
    tick: {scale: {from: 1, to: 1.4}, duration: 150, yoyo: true, ease: 'Quad.Out'},
    end: {alpha: 0, scale: 0.3, duration: 300, ease: 'Quad.In'},
});
