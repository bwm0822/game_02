//--------------------------------------------------
// 類別 : 高火牆(fx.json 的 zone.fire，ZoneFx 用)
// 功能 :
//  火焰由 pipeline 'Fire' 即時算：雜訊往上竄、色階壓成 5 色、對齊像素格；不吃光照(晚上也最亮)
//  一排格子裡連在一起的算一段(牆、桌子擋住就斷開、斷口收尖)，每段前後兩片：
//   後排(高)排在站那格的人後面，前排(矮)蓋住人的腿，人像泡在火裡
//  每格自己的火力 g(出場竄高、燒到人竄高，超過 1 同時變亮)，一段裡線性內插，看不出格子
//  cfg(都選填)：h 後排高 px／front 前排高 px／speed 往上竄多快(倍)／px 一個像素塊多大／colors 5 色，外圈到焰心
//--------------------------------------------------
import {GM} from './setting.js'

export const FIRE_PIPE = 'Fire';
export const FIRE_DEF = {h:56, front:22, speed:1, px:2, colors:['#a81c0c', '#e8420e', '#ff8a1c', '#ffc93a', '#fff3b0']};

const MAX = 16;                         // 一段最多幾格，再長就切開
const PAD = 8;                          // 火舌左右可以超出格子多少
const ROOM = 1.75;                      // 畫布比火焰高幾倍(竄高、飄起來的火舌)
const BACK_Y = 10, FRONT_Y = 17;         // 兩排的火腳離格子中心多低(角色腳底是 16)
const BACK_DEPTH = -(GM.TILE_H/2+1);    // 角色的 depth＝站的位置 −半格(view.js)
const GROW = 1.3, UP_MS = 150, SETTLE_MS = 160;
const LICK = 0.55, LICK_MS = 200;       // 燒到人：竄高多少、單程多久
const OUT_MS = 550;

const FRAG = `
#define SHADER_NAME FIRE_FS
precision highp float;
uniform sampler2D uMainSampler;
uniform vec2 uSize;
uniform float uH;
uniform float uTime;
uniform float uSeed;
uniform float uPx;
uniform float uLevel;
uniform float uPad;
uniform int uCount;
uniform float uGrow[${MAX}];
uniform vec3 uPal[5];
varying vec2 outTexCoord;

float hash (vec2 p)
{
    p = fract(p * vec2(0.1031, 0.1030));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x);
}

float noise (vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float power (float x)
{
    float c = clamp((x - uPad) / ${GM.TILE_W}.0 - 0.5, 0.0, float(uCount) - 1.0), sum = 0.0;
    for (int i = 0; i < ${MAX}; ++i)
    {
        if (i >= uCount) {break;}
        sum += uGrow[i] * max(0.0, 1.0 - abs(c - float(i)));
    }
    return sum;
}

void main ()
{
    vec2 p = (floor(vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uSize / uPx) + 0.5) * uPx;
    float g = power(p.x), h = uH * g * uLevel;
    if (h < 1.0) {discard;}
    float u = p.y / h, s = p.x + uSeed;

    /* 越上面晃得越開；兩端收尖 */
    float x = s + (noise(vec2(s / 13.0, p.y / 17.0 - uTime * 2.6)) - 0.5) * 16.0 * min(u, 1.0);
    float side = min(p.x, uSize.x - p.x) + (noise(vec2(p.y / 9.0 - uTime * 3.0, uSeed)) - 0.5) * 6.0;
    float ends = smoothstep(0.0, uPad + 5.0, side);

    /* 火腳不切齊：高低不平，兩端往上收成圓角 */
    if (p.y < (1.0 - ends) * 9.0 + (noise(vec2(s / 5.0, uTime * 1.2)) - 0.35) * 5.0) {discard;}

    /* 火舌的高低＋往上竄的缺口 */
    float top = 0.42 + 0.4 * noise(vec2(x / 10.0, uTime * 1.5)) + 0.34 * noise(vec2(x / 4.5, uTime * 2.4 + 7.0));
    float cut = noise(vec2(x / 6.0, p.y / 12.0 - uTime * 4.2)) * 0.6 + noise(vec2(x / 3.0, p.y / 6.0 - uTime * 6.0)) * 0.4;
    float v = top * (0.25 + 0.75 * ends) - u - (cut - 0.4) * 0.7 * smoothstep(0.05, 0.7, u) - (1.0 - ends) * 0.12;
    if (v < 0.0) {discard;}
    v = v * 1.5 + max(0.0, g - 1.0) * 0.35 + (cut - 0.5) * 0.18;

    vec3 rgb = v < 0.14 ? uPal[0] : v < 0.38 ? uPal[1] : v < 0.68 ? uPal[2] : v < 1.0 ? uPal[3] : uPal[4];
    float a = v < 0.14 ? 0.7 : 0.94;
    gl_FragColor = vec4(rgb * a, a);
}
`;

class FirePipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline
{
    constructor(game) {super({game, fragShader:FRAG});}

    // 每片火的數字不一樣：先把上一片畫掉才換
    onBind(im)
    {
        const f = im?.fire;
        if(!f) {return;}
        this.flush();
        this.set2f('uSize', f.w, f.hei);
        this.set1f('uH', f.h);
        this.set1f('uTime', f.wall.t);
        this.set1f('uSeed', f.seed);
        this.set1f('uPx', f.wall.cfg.px);
        this.set1f('uLevel', f.wall.st.level);
        this.set1f('uPad', PAD);
        this.set1i('uCount', f.cells.length);
        f.cells.forEach((c, i)=>{f.grow[i] = c.g;});
        this.set1fv('uGrow', f.grow);
        this.set3fv('uPal', f.wall.pal);
    }
}

// postBoot 先裝好(編 shader 要時間，不要等到第一次放才編)；特效工具沒裝就建火牆時裝
export function installFire(game)
{
    const pm = game.renderer?.pipelines;
    if(pm && !pm.has(FIRE_PIPE)) {pm.add(FIRE_PIPE, new FirePipeline(game));}
    return !!pm;
}

// 一排裡連在一起的格子＝一段
export function fireRuns(cells)
{
    const out = [];
    for(const c of [...cells].sort((a, b)=>a.gy-b.gy || a.gx-b.gx))
    {
        const run = out.at(-1), last = run?.at(-1);
        if(last && last.gy===c.gy && last.gx+1===c.gx && run.length<MAX) {run.push(c);}
        else {out.push([c]);}
    }
    return out;
}

export default class FireWall
{
    // cells＝[{gx, gy, x, y}](x、y 是格子中心)
    constructor(scene, cfg, cells)
    {
        this.scene = scene;
        this.cfg = {...FIRE_DEF, ...cfg};
        this.st = {level:1};
        this.t = Math.random()*50;
        this.cells = cells.map(c=>({...c, g:0}));
        const cols = FIRE_DEF.colors.map((d, i)=>Phaser.Display.Color.HexStringToColor(this.cfg.colors[i] ?? d));
        this.pal = new Float32Array(cols.flatMap(c=>[c.redGL, c.greenGL, c.blueGL]));
        this.sheets = [];
        if(installFire(scene.game))
        {
            for(const run of fireRuns(this.cells))
            {
                this._sheet(run, 'back', this.cfg.h, BACK_Y, BACK_DEPTH);
                this._sheet(run, 'front', this.cfg.front, FRONT_Y, 1);
            }
        }
        this._update = (time, dt)=>{this.t += Math.min(dt, 50)/1000*scene.tweens.timeScale*this.cfg.speed;};
        this._shutdown = ()=>this.destroy();
        scene.events.on('update', this._update);
        scene.events.once('shutdown', this._shutdown);
    }

    _sheet(run, side, h, dy, dz)
    {
        const {px} = this.cfg, c = run[0], w = run.length*GM.TILE_W + PAD*2, hei = Math.ceil(h*ROOM/px)*px;
        const im = this.scene.add.image(c.x - GM.TILE_W/2 - PAD, c.y + dy, '__WHITE').setOrigin(0, 1).setDisplaySize(w, hei).setDepth(c.y + dz);
        im.setPipeline(FIRE_PIPE);
        im.fire = {wall:this, side, w, h, hei, seed:Math.random()*200, cells:run, grow:new Float32Array(MAX)};
        this.sheets.push(im);
    }

    _tween(targets, props, duration, ease, more) {return new Promise(res=>{this.scene.tweens.add({targets, ...props, duration, ease, ...more, onComplete:res});});}

    // 每格先衝過頭再落回來
    start(delays)
    {
        return Promise.all(this.cells.map(async (c, i)=>{
            await this._tween(c, {g:GROW}, UP_MS, 'Quad.Out', {delay:delays[i] ?? 0});
            if(!this.dead) {await this._tween(c, {g:1}, SETTLE_MS, 'Sine.InOut');}
        }));
    }

    // 燒到人：那一格竄高
    lick({gx, gy})
    {
        const c = this.cells.find(c=>c.gx===gx && c.gy===gy);
        if(!c || c.hot) {return;}
        c.hot = true;
        this._tween(c, {g:1+LICK}, LICK_MS, 'Quad.Out', {yoyo:true}).then(()=>{c.hot = false;});
    }

    weaken(k, ms) {this._tween(this.st, {level:k}, ms, 'Sine.InOut');}

    // 縮進地面
    end()
    {
        this.scene.tweens.killTweensOf(this.st);
        return this._tween(this.st, {level:0}, OUT_MS, 'Quad.In');
    }

    destroy()
    {
        if(this.dead) {return;}
        this.dead = true;
        const {events, tweens} = this.scene;
        events.off('update', this._update);
        events.off('shutdown', this._shutdown);
        tweens?.killTweensOf([this.st, ...this.cells]);
        this.sheets.forEach(im=>im.destroy());
        this.sheets = [];
    }
}
