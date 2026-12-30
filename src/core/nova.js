//--------------------------------------------------
// 類別 : 往外掃的火浪(技能的 nova，com_action.js 用；放一次建一個，播完自己清掉)
// 功能 :
//  charge(ms) : 施法者身體泛紅、火光越來越亮，配吸氣聲
//  blast(...) : 一圈立著的火從腳下掃到 w×h 的邊緣；掃到邊緣就 resolve，餘火自己熄
//  reach(pt)  : 等火浪掃到 pt
//  burn(tiles): 那幾格竄起火柱，前後夾住人(借火牆 core/firewall.js)
//  火由 pipeline 'Nova' 即時算，色階、像素格同火牆，不吃光照。每 STEP px 一排，各排照火腳的位置排深度，
//  所以人後面的火被人擋住、人前面的火蓋住人
//  cfg＝{h, ms, pillar(火柱多高), particle(火柱散開), blast(爆開那一下), light(光的半徑), shake, sfxIn, sfxHit, vol}
//--------------------------------------------------
import {GM} from './setting.js'
import FireWall, {FIRE_DEF} from './firewall.js'
import {particleTexture} from './particle.js'
import AudioManager from '../manager/audio.js'

const PIPE = 'Nova';
const DEF = {h:46, ms:520, pillar:84, light:190, shake:0.005, vol:0.8};
const MAX = 16;                     // 一排最多幾格
const PX = FIRE_DEF.px, PAD = 8, ROOM = 1.6, STEP = 8;
const REACH = 1.12;                 // 火浪停在邊緣外一點點，四個角才掃得到
const FOOT = 16;                    // 角色腳底比格子中心低多少；角色 depth＝站的位置 −半格(view.js)
const MIN_DEPTH = 0.45;             // 地圖最上緣的火腳算出來會小於地面圖層
const DIE_MS = 320, SHAKE_MS = 150, LIGHT_I = 1.5, BODY_UP = 8;
const PILLAR_MS = 260, PILLAR_OUT = 600;
const TINT = [255, 128, 84];

const FRAG = `
#define SHADER_NAME NOVA_FS
precision highp float;
uniform vec2 uSize;
uniform vec2 uHalf;
uniform float uY;
uniform float uH;
uniform float uR;
uniform float uLevel;
uniform float uTime;
uniform float uSeed;
uniform float uRow;
uniform float uPx;
uniform int uCount;
uniform float uOpen[${MAX}];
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

float open (float x)
{
    float c = clamp(floor((x + uHalf.x) / ${GM.TILE_W}.0), 0.0, float(uCount) - 1.0);
    for (int i = 0; i < ${MAX}; ++i) {if (float(i) == c) {return uOpen[i];}}
    return 0.0;
}

void main ()
{
    vec2 p = (floor(vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uSize / uPx) + 0.5) * uPx;
    float x0 = p.x - uSize.x * 0.5;
    if (open(x0) < 0.5) {discard;}

    /* 離中心多遠(圓角方形，邊緣＝1)；前緣晃得不整齊 */
    vec2 q = abs(vec2(x0, uY)) / uHalf;
    q *= q;
    float d = pow(dot(q, q), 0.25) + (noise(vec2(x0 / 12.0 + uSeed, uY / 12.0 + uTime)) - 0.5) * 0.18;
    float b = uR - d;
    if (b < 0.0 || d > 1.03) {discard;}

    /* 前緣最高，後面拖一小段矮的餘火 */
    float lump = 0.6 + 0.8 * noise(vec2(x0 / 17.0 - uSeed, uY / 17.0));
    float g = smoothstep(0.0, 0.05, b) * max(1.0 - smoothstep(0.08, 0.24, b), 0.42 * (1.0 - smoothstep(0.22, 0.6, b)));
    float h = uH * g * lump * uLevel;
    if (h < 6.0) {discard;}

    float u = p.y / h, s = x0 + uRow;
    float x = s + (noise(vec2(s / 13.0, p.y / 17.0 - uTime * 2.6)) - 0.5) * 14.0 * min(u, 1.0);
    if (p.y < (noise(vec2(s / 5.0, uTime * 1.2)) - 0.35) * 6.0) {discard;}
    float top = 0.42 + 0.4 * noise(vec2(x / 10.0, uTime * 1.5)) + 0.34 * noise(vec2(x / 4.5, uTime * 2.4 + 7.0));
    float cut = noise(vec2(x / 6.0, p.y / 12.0 - uTime * 4.2)) * 0.6 + noise(vec2(x / 3.0, p.y / 6.0 - uTime * 6.0)) * 0.4;
    float v = top - u - (cut - 0.4) * 0.7 * smoothstep(0.05, 0.7, u);
    if (v < 0.0) {discard;}
    v = v * (0.6 + 0.9 * g) + (cut - 0.5) * 0.18;

    vec3 rgb = v < 0.14 ? uPal[0] : v < 0.38 ? uPal[1] : v < 0.68 ? uPal[2] : v < 1.0 ? uPal[3] : uPal[4];
    float a = v < 0.14 ? 0.7 : 0.94;
    gl_FragColor = vec4(rgb * a, a);
}
`;

const PAL = new Float32Array(FIRE_DEF.colors.flatMap(h=>[1, 3, 5].map(i=>parseInt(h.slice(i, i+2), 16)/255)));

class NovaPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline
{
    constructor(game) {super({game, fragShader:FRAG});}

    // 每排的數字不一樣：先把上一排畫掉才換
    onBind(im)
    {
        const f = im?.nova;
        if(!f) {return;}
        this.flush();
        const {own} = f;
        this.set2f('uSize', f.w, f.h);
        this.set2f('uHalf', own.hw, own.hh);
        this.set1f('uY', f.y);
        this.set1f('uH', own.cfg.h);
        this.set1f('uR', own.radius);
        this.set1f('uLevel', own.st.level);
        this.set1f('uTime', own.t);
        this.set1f('uSeed', own.seed);
        this.set1f('uRow', f.seed);
        this.set1f('uPx', PX);
        this.set1i('uCount', f.count);
        this.set1fv('uOpen', f.open);
        this.set3fv('uPal', PAL);
    }
}

export function installNova(game)
{
    const pm = game.renderer?.pipelines;
    if(pm && !pm.has(PIPE)) {pm.add(PIPE, new NovaPipeline(game));}
    return !!pm;
}

export default class Nova
{
    constructor(scene, root, cfg)
    {
        this.scene = scene;
        this.root = root;
        this.cfg = {...DEF, ...cfg};
        this.x = root.pos.x;
        this.y = root.pos.y;
        this.t = Math.random()*50;
        this.seed = Math.random()*100;
        this.st = {k:0, level:1};
        this.rows = [];
        this.walls = new Set();
        this.sounds = [];
        this._update = (time, dt)=>{this.t += Math.min(dt, 50)/1000*scene.tweens.timeScale;};
        this._shutdown = ()=>this.destroy();
        scene.events.on('update', this._update);
        scene.events.once('shutdown', this._shutdown);
    }

    // 0～REACH：一開始衝得快，越外面越慢
    get radius() {return REACH*(1-(1-this.st.k)**2);}

    _tween(targets, props, duration, ease='Linear', more) {return new Promise(res=>{this.scene.tweens.add({targets, ...props, duration, ease, ...more, onComplete:res});});}
    _wait(ms) {return this._tween({k:0}, {k:1}, ms);}
    _sound(key)
    {
        const s = key && AudioManager.startSfx(key, this.scene, {vol:this.cfg.vol});
        if(s) {this.sounds.push(s);}
    }

    async charge(ms=300)
    {
        const {scene, root, cfg} = this, view = root.view;
        this._sound(cfg.sfxIn);
        if(scene.lights?.active)
        {
            this.light = scene.lights.addLight(this.x, this.y-BODY_UP, cfg.light*0.4, 0xff7a34, 0);
            this.light.spot = this.light.flicker = null;        // 池子會重用舊燈
            this._tween(this.light, {intensity:LIGHT_I*0.7}, ms, 'Quad.In');
        }
        this.glow = scene.add.image(this.x, this.y-BODY_UP, particleTexture(scene, 'p-soft').key)
            .setTint(0xff5a1e).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(this.y+1).setDisplaySize(84, 84);
        this._tween(this.glow, {alpha:0.7, displayWidth:44, displayHeight:52}, ms, 'Quad.In');
        const p = {k:0};
        this.tinted = !!view?.tintBase;
        await this._tween(p, {k:1}, ms, 'Quad.In', {onUpdate:()=>{
            if(this.tinted) {view.tintBase(TINT.reduce((c, v)=>(c<<8) | Math.round(255-(255-v)*p.k), 0));}
        }});
    }

    _cool()
    {
        this.glow?.destroy();
        this.glow = null;
        if(this.tinted) {this.root.view?.tintBase?.(null);}
        this.tinted = false;
    }

    // 範圍 w×h 格；open(ox, oy)＝離中心 (ox, oy) 格的地方燒不燒得到
    async blast(w, h, open)
    {
        const {scene, cfg} = this;
        this._cool();
        [this.hw, this.hh] = [w*GM.TILE_W/2, h*GM.TILE_H/2];
        if(installNova(scene.game)) {this._build(w, h, open);}
        this._sound(cfg.sfxHit);
        if(cfg.shake>0) {scene.cameras.main.shake(SHAKE_MS, cfg.shake);}
        if(this.light)
        {
            scene.tweens.killTweensOf(this.light);
            Object.assign(this.light, {intensity:LIGHT_I, radius:cfg.light*0.5});
            this._tween(this.light, {radius:cfg.light}, cfg.ms, 'Quad.Out');
            this._tween(this.light, {intensity:0}, DIE_MS+PILLAR_MS, 'Quad.In', {delay:cfg.ms*0.6});
        }
        this._end(this._tween(this.st, {level:0}, DIE_MS, 'Quad.In', {delay:cfg.ms*0.85}));
        await this._tween(this.st, {k:1}, cfg.ms);
    }

    _build(w, h, open)
    {
        const wid = w*GM.TILE_W+PAD*2, hei = Math.ceil(this.cfg.h*ROOM/PX)*PX, n = Math.min(w, MAX);
        const cells = Array.from({length:h}, (_, j)=>Float32Array.from({length:MAX}, (_, i)=>i<n && open(i-Math.floor(w/2), j-Math.floor(h/2)) ? 1 : 0));
        for(let y=-this.hh+STEP; y<=this.hh; y+=STEP)
        {
            const foot = this.y+y;
            const im = this.scene.add.image(this.x, foot, '__WHITE').setOrigin(0.5, 1).setDisplaySize(wid, hei)
                .setDepth(Math.max(MIN_DEPTH, foot-FOOT-GM.TILE_H/2+0.1));
            im.nova = {own:this, y, w:wid, h:hei, count:n, open:cells[Math.min(h-1, Math.floor((y+this.hh-1)/GM.TILE_H))], seed:Math.random()*200};
            this.rows.push(im.setPipeline(PIPE));
        }
    }

    // 火浪、火柱都熄了才清
    async _end(wave)
    {
        await wave;
        this.rows.forEach(o=>o.destroy());
        this.rows = [];
        this.waved = true;
        this._done();
    }

    _done() {if(this.waved && !this.walls.size) {this._wait(PILLAR_MS).then(()=>!this.walls.size && this.destroy(true));}}

    // 火浪掃到 (x, y) 要多久
    delayTo({x, y})
    {
        const q = [(x-this.x)/this.hw, (y-this.y)/this.hh], d = Math.min(1, (q[0]**4+q[1]**4)**0.25/REACH);
        return (1-Math.sqrt(1-d))*this.cfg.ms;
    }

    reach(pt) {return this._wait(this.delayTo(pt));}

    // tiles＝[{gx, gy, x, y}](格子中心)
    async burn(tiles)
    {
        if(this.dead) {return;}
        const {pillar} = this.cfg, wall = new FireWall(this.scene, {h:pillar, front:Math.round(pillar*0.35), speed:1.4}, tiles);
        this.walls.add(wall);
        wall.start([]);
        await this._wait(PILLAR_MS);
        if(!wall.dead) {wall.end();}
        await this._wait(PILLAR_OUT);
        wall.destroy();
        this.walls.delete(wall);
        this._done();
    }

    // natural＝播完：聲音讓它自己放完
    destroy(natural=false)
    {
        if(this.dead) {return;}
        this.dead = true;
        const {scene} = this;
        scene.events.off('update', this._update);
        scene.events.off('shutdown', this._shutdown);
        this.rows.forEach(o=>o.destroy());
        this.walls.forEach(w=>w.destroy());
        this.rows = [];
        this.walls.clear();
        if(natural) {this._cool();}
        if(this.light) {scene.tweens?.killTweensOf(this.light); scene.lights?.removeLight(this.light); this.light = null;}
        if(!natural) {this.sounds.forEach(s=>s.stop());}
    }
}
