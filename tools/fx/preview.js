// Phaser 預覽：直接跑遊戲的 FxCell／attachCell／bodyTween（src/core/fxcell.js），角色照角色編輯器的合成規則（partsOf）畫成一張貼圖當 view.shape
// root(角色位置＝錨點) → view(在錨點) → shape(在支點)，跟 RoleView 一樣，cell.align／body 的支點才會跟遊戲一致
// 區域特效（技能 zoneFx 引用的）不放角色，外觀跑遊戲的 ZoneFx（src/core/zonefx.js），照 ZoneView 排 w×h 格，spawn 先後用 zoneDelays，tick 隨機挑一格（遊戲是角色站的那格）
import Phaser from 'phaser';
import BBCodeTextPlugin from 'phaser3-rex-plugins/plugins/bbcodetext-plugin.js';
import {attachCell, bodyTween, zoneDelays, cellPos} from '../../src/core/fxcell.js';
import ZoneFx from '../../src/core/zonefx.js';
import {playParticle, BUILTIN} from '../../src/core/particle.js';
import {GM} from '../../src/core/setting.js';
import {zoneCells} from '../../src/data/zonecells.js';
import * as IC from '../common/icons.js';
import {h} from '../common/dom.js';
import {roleCanvas, addRole, imgTexture, stageSize, resizeStage, panelWidth} from '../common/pvstage.js';
import {resizeRight} from '../common/splitter.js';

const W = 160, H = 140, ZOOM = 2;
const P = {role: null, auto: true, speed: 1};
try {P.role = localStorage.getItem('tools.fx.role');} catch {}

const st = {
    el: null, scene: null, ready: null,
    root: null, view: null, base: null,
    fx: null, key: null, roleKey: null, run: 0,
    zone: null,             // 區域特效的格數 {w, h, by}；null 是效果特效
    zfx: null,              // 區域：上身中的 ZoneFx
    zfxs: new Set(),        // 還沒收掉的 ZoneFx（解除後 end 還在播的也算）
    sel: null,              // 角色下拉
    cur: null,              // 常駐中的 {cell, body, part}（沒 img 的 cell 是 null）
    flashes: new Set(),     // flash 型、正在播的 cell
    imgs: new Map(),        // fx.img → 載進 Phaser 的貼圖 key（emoji 不用）
    pdefs: {},              // particle／tickParticle／burst（zone.particle） → particle.json 那筆（img 換成貼圖 key）
    bursts: new Set(),      // 播出去還沒銷毀的粒子（常駐、tick 都算，區域的在 ZoneFx）
    ext: null,
};

const sleep = (ms) => new Promise(res => setTimeout(res, ms / P.speed));

function createGame()
{
    let done;
    st.ready = new Promise(res => {done = res;});
    const box = h('div', {class: 'stage'});
    // AUTO（WebGL）：粒子的 tint／ADD 跟遊戲一樣
    st.game = new Phaser.Game({
        type: Phaser.AUTO, width: W, height: H, zoom: ZOOM, pixelArt: true, parent: box,
        backgroundColor: '#1b1c1f', banner: false, audio: {noAudio: true},
        plugins: {global: [{key: 'rexBBCodeTextPlugin', plugin: BBCodeTextPlugin, start: true}]},
        scene: {create() {st.scene = this; fit(); done();}},
    });
    return box;
}

// 欄寬（st.pw）→ 畫布尺寸：世界座標不動（角色／區域還是在 W/2 附近），畫布變大＝看到更多；高度留給下面的控制列
function fit()
{
    if (!st.scene || !st.el || !st.pw) return;
    const view = st.el.isConnected && document.getElementById('view');
    const maxH = view ? view.clientHeight - (st.el.offsetHeight - st.game.scale.height * ZOOM) - 40 : Infinity;
    const [gw, gh] = stageSize(st.el, st.pw, W, H, ZOOM, maxH);
    if (resizeStage(st.game, gw, gh)) layout();
}

async function buildRole()
{
    const {scene} = st, r = st.ext.roles[P.role];
    stop();
    st.root?.destroy();
    st.root = null;
    if (!r) return;
    // 連續呼叫時（換特效／換角色）只留最後一次，不然 await 期間會各建一份、key 撞名
    const seq = st.buildSeq = (st.buildSeq ?? 0) + 1;
    const cv = await roleCanvas(r, st.ext.items, st.ext.parts);
    if (seq !== st.buildSeq) return;
    const key = `role-${P.role}-${seq}`;
    scene.textures.addCanvas(key, cv);
    Object.assign(st, addRole(scene, r, key, W / 2, H - 24, 4000), {roleKey: P.role});
}

// 圖（不是 emoji）切成一張貼圖給 Pic 用
const imgKey = (img) => imgTexture(st.scene, img, st.imgs, 'fximg');

// 整張 spritesheet（漩渦的雪點／雪煙、冰柱、碎冰）
async function sheetKey(key)
{
    const s = IC.SHEETS[key], id = `sheet:${key}`;
    if (!s || st.imgs.has(id)) return st.imgs.get(id);
    const fr = await IC.frameOf(`${key}:0`);
    if (!fr) return undefined;
    if (!st.scene.textures.exists(id)) st.scene.textures.addSpriteSheet(id, fr.img, {frameWidth: s.fw, frameHeight: s.fh, margin: s.margin, spacing: s.space});
    st.imgs.set(id, id);
    return id;
}

// 粒子條目：textures 的圖切成貼圖（內建形狀、emoji 交給 particle.js）
async function particleDef(id)
{
    const def = id && st.ext.particles?.[id];
    if (!def) return null;
    const img = def.img && !BUILTIN.includes(def.img) && IC.resolve(def.img).url ? await imgKey(def.img) : def.img;
    return {...structuredClone(def), img};
}

// ---------- 播放（跟 com_disp 的 _fxOn／_fxTick／_fxOff／_fxFlash、ZoneView 一樣） ----------
const isFlash = () => !!st.fx?.cell?.flash;

// 所有播出去的粒子都記著（解除後還在飄的也算），stop() 才清得掉
function track(p)
{
    if (!p) return p;
    st.bursts.add(p);
    p.done.then(() => st.bursts.delete(p));
    return p;
}

const burst = (def, opts) => track(def && playParticle(st.scene, def, opts));
const onRole = (def) => {const {x, y} = cellPos(st.root, st.fx); return burst(def, {target: st.root, ox: x, oy: y});};

function flash()
{
    const cell = attachCell(st.scene, st.root, {...st.fx, idle: null});
    st.flashes.add(cell);
    return cell.spawn().then(() => cell.tick()).then(() => cell.end()).then(() => {st.flashes.delete(cell); cell.destroy();});
}

function zoneOn()
{
    if (st.zfx) return;
    const {w: cw, h: ch} = st.zone, [tw, th] = [GM.TILE_W, GM.TILE_H];
    const xs = -Math.floor(cw / 2), ys = -Math.floor(ch / 2);
    const cells = zoneCells(cw, ch).map(([x, y]) => ({gx: x, gy: y, x: W / 2 + x * tw, y: H / 2 + y * th}));
    // near：施法者當作站在區域左邊兩格
    const src = {x: W / 2 + (xs - 2) * tw, y: H / 2};
    const {stagger = 0, from = 'center'} = st.fx.spawn ?? {};
    const delays = zoneDelays(cells, stagger, from, c => Phaser.Math.Distance.Between(src.x, src.y, c.x, c.y));
    st.zfx = new ZoneFx(st.scene, st.fx, {
        cells, rect: {x: W / 2 + (2 * xs + cw - 1) / 2 * tw, y: H / 2 + (2 * ys + ch - 1) / 2 * th, w: cw * tw, h: ch * th},
        defs: {particle: st.pdefs.particle, burst: st.pdefs.burst, smoke: st.pdefs.smoke},
    });
    st.zfxs.add(st.zfx);
    st.zfx.spawn(delays);
}

function zoneOff()
{
    const z = st.zfx;
    st.zfx = null;
    z.end().then(() => {
        // 不分排的粒子留著自己飄完
        if (st.zfxs.delete(z)) {z.parts.filter(() => !z.zone.rows).forEach(track); z.parts = z.zone.rows ? z.parts : []; z.destroy();}
    });
}

// 區域不放角色，鏡頭縮到整片放得下
function layout()
{
    const cam = st.scene.cameras.main, z = st.zone;
    st.root?.setVisible(!z);
    cam.setZoom(z ? Math.min(1, (cam.width - 8) / (z.w * GM.TILE_W), (cam.height - 8) / (z.h * GM.TILE_H)) : 1).centerOn(W / 2, H / 2);
    if (st.sel) st.sel.disabled = !!z;
}

function on()
{
    if (st.zone) {if (st.fx) zoneOn(); return;}
    if (!st.fx || !st.root || st.cur) return;
    const part = onRole(st.pdefs.particle);
    if (isFlash())
    {
        if (st.fx.img) flash();
        if (part) st.cur = {cell: null, body: null, part};
        return;
    }
    const cell = st.fx.img ? attachCell(st.scene, st.root, st.fx, {burst: st.pdefs.ice}) : null;
    cell?.spawn();
    const body = st.fx.body ? bodyTween(st.scene, st.view, cell?.holder, st.fx.body) : null;
    st.cur = {cell, body, part};
}

function tick()
{
    if (st.zfx)
    {
        st.zfx.defs.tick = st.pdefs.tickParticle;
        track(st.zfx.tick(Phaser.Utils.Array.GetRandom(st.zfx.cells)));
        return;
    }
    if (!st.root || !st.fx) return;
    st.cur?.cell?.tick();
    if (isFlash() && st.fx.img) flash();
    const {x, y} = cellPos(st.root, st.fx);
    burst(st.pdefs.tickParticle, {target: st.root, ox: x, oy: y});
}

function resetBody(body)
{
    if (!body) return;
    body.tween.stop();
    st.view.shape.setAngle(0).setPosition(st.base.x, st.base.y);
}

function off()
{
    if (st.zfx) return zoneOff();
    const c = st.cur;
    if (!c) return;
    st.cur = null;
    c.cell?.end().then(() => c.cell.destroy());
    c.part?.stop();
    resetBody(c.body);
}

// 立刻清掉所有特效，不播 end
function stop()
{
    st.run++;
    if (st.cur) {st.cur.cell?.destroy(); st.cur.part?.stop(true); resetBody(st.cur.body); st.cur = null;}
    for (const c of st.flashes) c.destroy();
    st.flashes.clear();
    st.zfxs.forEach(z => z.destroy());
    st.zfxs.clear();
    st.zfx = null;
    for (const p of st.bursts) p.stop(true);
    st.bursts.clear();
}

// 上身 → 每秒 tick 一次共 3 次 → 解除 → 停一下再來（時間跟著速度倍率）
async function loop(run)
{
    while (run === st.run)
    {
        on();
        for (let i = 0; i < 3; i++)
        {
            await sleep(1000);
            if (run !== st.run) return;
            tick();
            if (i === 1) st.zfx?.fade();
        }
        await sleep(1000);
        if (run !== st.run) return;
        off();
        await sleep(1000);
    }
}

function replay()
{
    stop();
    if (!st.scene) return;
    layout();
    if (!st.fx || (!st.zone && !st.root)) return;
    st.scene.tweens.timeScale = P.speed;
    if (P.auto) loop(st.run);
    else on();
}

// 被打（冰封的冰抖一下、掉碎冰；其他特效沒反應）
const hit = () => st.cur?.cell?.hit?.();

const manual = (fn) => () => {if (P.auto) {P.auto = false; syncCtl();} st.run++; fn();};

function syncCtl()
{
    const auto = st.el?.querySelector('input[data-auto]');
    if (auto) auto.checked = P.auto;
}

function controls(roles)
{
    const sel = st.sel = h('select', {title: '套在哪個角色上（區域特效不用）', onchange: async e => {
        P.role = e.target.value;
        try {localStorage.setItem('tools.fx.role', P.role);} catch {}
        await buildRole();
        replay();
    }}, Object.entries(roles).map(([id, r]) => h('option', {value: id, selected: id === P.role}, `${id}　${r.lab ?? ''}`)));
    return h('div', {class: 'opts'},
        sel,
        h('span', {class: 'grow'}),
        h('button', {type: 'button', title: 'spawn → idle（閃一下的特效：spawn → tick → end）', onclick: manual(on)}, '上身'),
        h('button', {type: 'button', title: 'tick（DOT/HOT 扣血那一下）', onclick: manual(tick)}, 'tick'),
        h('button', {type: 'button', title: '被打那一下（只有冰封有反應）', onclick: manual(hit)}, '被打'),
        h('button', {type: 'button', title: '區域：剩最後 1 回合（zone.fade）', onclick: manual(() => st.zfx?.fade())}, '快結束'),
        h('button', {type: 'button', title: 'end', onclick: manual(off)}, '解除'),
        h('button', {type: 'button', onclick: replay}, '重播'),
        h('label', null, h('input', {type: 'checkbox', checked: P.auto, dataset: {auto: ''}, onchange: e => {P.auto = e.target.checked; replay();}}), '自動循環'),
        h('select', {title: '速度', onchange: e => {P.speed = +e.target.value; replay();}},
            [1, 0.5, 0.25].map(s => h('option', {value: s, selected: s === P.speed}, `${s}×`))));
}

// 每次重繪呼叫；預覽元素只建一次（搬進新的表單裡，Phaser 畫布不重建），fx 或角色變了才重播
// zone：區域特效的格數 {w, h, by}，效果特效給 null
export function previewEl(id, fx, ext, zone = null)
{
    st.ext = ext;
    if (!P.role || !ext.roles[P.role]) P.role = Object.keys(ext.roles).find(k => ext.roles[k].kind === 'monster') ?? Object.keys(ext.roles)[0] ?? null;
    if (!st.el)
    {
        st.el = h('div', {class: 'pv'}, createGame(), controls(ext.roles), h('div', {class: 'zinfo dim'}));
        resizeRight(st.el, panelWidth(W, ZOOM), w => {st.pw = w; fit();});
    }
    requestAnimationFrame(fit);
    st.el.querySelector('.zinfo').textContent = zone ? `區域 ${zone.w}×${zone.h}（照 ${zone.by} 的 zoneW×zoneH）` : '';
    const key = JSON.stringify([id, fx, zone, fx && [ext.particles?.[fx.particle], ext.particles?.[fx.tickParticle], ext.particles?.[fx.zone?.particle], ext.particles?.[fx.ice?.particle], ext.particles?.[fx.zone?.fire?.particle]]]);
    if (key !== st.key)
    {
        st.key = key;
        st.ready.then(async () => {
            if (st.roleKey !== P.role) await buildRole();
            const img = fx?.img && await imgKey(fx.img);
            const [particle, tickParticle, zoneBurst, iceBurst, smoke] = fx ? await Promise.all([fx.particle, fx.tickParticle, fx.zone?.particle, fx.ice?.particle, fx.zone?.fire?.particle].map(particleDef)) : [];
            const vortex = fx?.zone?.vortex, vimg = vortex && await sheetKey(vortex.img), fogImg = vortex?.fogImg && await imgKey(vortex.fogImg);
            const ice = fx?.ice, iceTex = ice && await Promise.all([sheetKey(ice.img), sheetKey(ice.bits), IC.resolve(ice.ring).url ? imgKey(ice.ring) : undefined]);
            if (key !== st.key) return;
            st.pdefs = {particle, tickParticle, burst: zoneBurst, ice: iceBurst, smoke};
            st.fx = fx && {...structuredClone(fx), img};
            if (vortex) {if (vimg) Object.assign(st.fx.zone.vortex, {img: vimg, fogImg}); else delete st.fx.zone.vortex;}
            if (ice) {if (iceTex.every(Boolean)) Object.assign(st.fx.ice, {img: iceTex[0], bits: iceTex[1], ring: iceTex[2]}); else delete st.fx.ice;}
            st.zone = zone;
            replay();
        });
    }
    return st.el;
}

export const PV = {st, P, on, tick, hit, off, replay, stop};
