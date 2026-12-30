//--------------------------------------------------
// 類別 : 隕石(技能的 meteor，com_action.js 用；一個場景一份，燈、聲音、震動的上限大家共用)
// 功能 :
//  cast(root, cfg)  : 施法者頭上衝出一道火光，接著放落下的呼嘯
//  fall({...})      : 火球包著石頭斜斜落下、落點的影子＋紅光越近越大，砸到地上才 resolve
//  boom(...)        : 炸開＝火球往上翻、冷成煙，加碎石、塵土環、閃光、震動、悶爆；演到一半就 resolve(剩下的自己播完)
//  火由 pipeline 'Meteor' 即時算，色階、像素格同火牆(core/firewall.js)，不吃光照
//  cfg＝{launch, light(閃光半徑是大小的幾倍), shake(最大那顆的強度), sfxIn, sfxHit(一個或多個輪流)}
//--------------------------------------------------
import {GM} from './setting.js'
import {FIRE_DEF} from './firewall.js'
import {playParticle, particleTexture} from './particle.js'
import AudioManager from '../manager/audio.js'

const PIPE = 'Meteor';
const BIG = 88;                             // 這麼大算最大顆(震動、聲音照比例)
const ROCK = 0.36;                          // 石頭寬＝大小的幾倍
const SPEED = 350;                          // 落下 px/s
const PX = FIRE_DEF.px;
const SHADOW_DEPTH = 0.35;                  // 隕石坑(0.3)上面、角色下面
const DUST_DEPTH = 0.4;
const LIGHTS = 4, LIGHT_MS = 400, LIGHT_I = 1.4;
const SOUNDS = 4;
const SHAKE_MS = 120;
const BOOM_MS = 850, SETTLE_MS = 450;
const DUST_N = 11, DUST_MS = 620, DUST_FLAT = 0.5;
const LAUNCH_MS = 420, LAUNCH_WAIT = 200, LAUNCH_UP = 420;

const FRAG = `
#define SHADER_NAME METEOR_FS
precision highp float;
uniform vec2 uSize;
uniform vec2 uAt;
uniform vec2 uDir;
uniform float uR;
uniform float uLen;
uniform float uTime;
uniform float uSeed;
uniform float uBoom;
uniform float uPx;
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

vec3 ramp (float v) {return v < 0.14 ? uPal[0] : v < 0.38 ? uPal[1] : v < 0.68 ? uPal[2] : v < 1.0 ? uPal[3] : uPal[4];}

/* 飛行：頭是圓的，火往後拉長、越後面越晃越破 */
vec4 flight (vec2 d)
{
    float a = -dot(d, uDir), b = d.x * uDir.y - d.y * uDir.x, u = clamp(a / uLen, 0.0, 1.0);
    b += (noise(vec2(a / (uR * 1.1) - uTime * 7.0, uSeed)) - 0.5) * uR * 1.5 * u;
    float wid = uR * mix(1.0, 0.18, pow(u, 0.8));
    float q = a > 0.0 ? abs(b) / wid : length(vec2(a, b)) / uR;
    float cut = noise(vec2(b / (uR * 0.32) + uSeed, a / (uR * 0.85) - uTime * 9.0)) * 0.6 + noise(vec2(b / (uR * 0.17), a / (uR * 0.4) - uTime * 13.0 + uSeed)) * 0.4;
    float v = 1.0 - q - (cut - 0.35) * (0.35 + 1.5 * u) - u * 0.25;
    if (v < 0.0 || a > uLen) {return vec4(0.0);}
    v = v * 1.35 + 0.12 - u * 0.3;
    float k = v < 0.14 ? 0.7 : 0.95;
    return vec4(ramp(v) * k, k);
}

/* 炸開：一團往上翻的火，邊緣被雜訊咬成一坨一坨，從外面開始破掉、冷成煙 */
vec4 boom (vec2 d)
{
    float k = uBoom, r = uR * (0.4 + 0.6 * (1.0 - pow(1.0 - k, 4.0)));
    d.y += r * 0.45 + uR * 0.5 * k * k;
    if (d.y > 0.0) {d.y *= 1.55;}
    float s = uR / 40.0;
    float n1 = noise(vec2(d.x / (12.0 * s) + uSeed, d.y / (12.0 * s) + k * 2.2)), n2 = noise(vec2(d.x / (5.0 * s) - uSeed, d.y / (5.0 * s) + k * 4.0));
    float v = 1.0 - length(d) / r - (n1 - 0.5) * 0.75 - (n2 - 0.5) * 0.3;
    v -= smoothstep(0.3, 1.0, k) * (0.15 + n2 * 0.55 + n1 * 0.55);
    if (v < 0.0) {return vec4(0.0);}
    float heat = v * 1.7 + 0.5 - k * 1.75 + (n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.45;
    if (k < 0.07) {heat += 0.9;}
    if (heat > 0.0) {float a = heat < 0.14 ? 0.8 : 0.96; return vec4(ramp(heat) * a, a);}
    float a = 0.62 * (1.0 - smoothstep(0.55, 1.0, k));
    return vec4((n2 > 0.5 ? vec3(0.36, 0.33, 0.31) : vec3(0.25, 0.22, 0.21)) * a, a);
}

void main ()
{
    vec2 d = (floor(outTexCoord * uSize / uPx) + 0.5) * uPx - uAt;
    vec4 c = uBoom < 0.0 ? flight(d) : boom(d);
    if (c.a <= 0.0) {discard;}
    gl_FragColor = c;
}
`;

const PAL = new Float32Array(FIRE_DEF.colors.flatMap(h=>[1, 3, 5].map(i=>parseInt(h.slice(i, i+2), 16)/255)));

class MeteorPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline
{
    constructor(game) {super({game, fragShader:FRAG});}

    // 每片火的數字不一樣：先把上一片畫掉才換
    onBind(im)
    {
        const f = im?.meteor;
        if(!f) {return;}
        this.flush();
        this.set2f('uSize', f.w, f.h);
        this.set2f('uAt', f.ax, f.ay);
        this.set2f('uDir', f.dx, f.dy);
        this.set1f('uR', f.r);
        this.set1f('uLen', f.len);
        this.set1f('uTime', f.own.t);
        this.set1f('uSeed', f.seed);
        this.set1f('uBoom', f.boom);
        this.set1f('uPx', PX);
        this.set3fv('uPal', PAL);
    }
}

export function installMeteor(game)
{
    const pm = game.renderer?.pipelines;
    if(pm && !pm.has(PIPE)) {pm.add(PIPE, new MeteorPipeline(game));}
}

const all = new WeakMap();

export default class Meteors
{
    static of(scene)
    {
        if(!all.has(scene)) {all.set(scene, new Meteors(scene));}
        return all.get(scene);
    }

    constructor(scene)
    {
        this.scene = scene;
        this.t = Math.random()*50;
        this.lights = [];           // 亮著的，舊的在前
        this.sounds = [];
        this.shook = {until:0, power:0};
        installMeteor(scene.game);
        const update = (time, dt)=>{this.t += Math.min(dt, 50)/1000*scene.tweens.timeScale;};
        scene.events.on('update', update);
        // 圖跟 tween 場景自己清；燈、聲音要自己收
        scene.events.once('shutdown', ()=>{
            scene.events.off('update', update);
            all.delete(scene);
            this.lights.forEach(l=>scene.lights?.removeLight(l));
            this.sounds.forEach(s=>s.stop());
            this.whistle?.stop();
        });
    }

    _tween(targets, props, duration, ease='Linear') {return new Promise(res=>{this.scene.tweens.add({targets, ...props, duration, ease, onComplete:res});});}

    // w×h 的畫布，(ax, ay)＝火球中心／炸點在畫布裡的位置，圖的 x、y 就是那一點
    _flame(x, y, {w, h, ax, ay, dx=0, dy=1, r, len=1, boom=-1})
    {
        const im = this.scene.add.image(x, y, '__WHITE').setDisplaySize(w, h).setOrigin(ax/w, ay/h).setDepth(Infinity);
        im.meteor = {own:this, w, h, ax, ay, dx, dy, r, len, boom, seed:Math.random()*200};
        return im.setPipeline(PIPE);
    }

    // 往 (dx, dy) 飛的火球：畫布剛好裝得下頭跟尾巴
    _comet(x, y, dx, dy, r, len)
    {
        const pad = r*1.5, fit = (d)=>{const tail = -d*len; return [Math.max(0, -tail) + pad, Math.max(0, tail) + pad];};
        const even = (v)=>Math.ceil(v/PX)*PX;
        const [l, rt] = fit(dx).map(even), [u, b] = fit(dy).map(even);
        return this._flame(x, y, {w:l+rt, h:u+b, ax:l, ay:u, dx, dy, r, len});
    }

    async cast(root, cfg)
    {
        if(cfg.launch)
        {
            const {x, y} = root.pos, im = this._comet(x, y-24, 0, -1, 9, 60);
            this._tween(im, {y:y-24-LAUNCH_UP}, LAUNCH_MS, 'Quad.In').then(()=>im.destroy());
            await this._tween({k:0}, {k:1}, LAUNCH_WAIT);
        }
        if(cfg.sfxIn) {this.whistle = AudioManager.startSfx(cfg.sfxIn, this.scene, {vol:0.7});}
    }

    async fall({from, to, size, img})
    {
        const {scene} = this, len = Math.hypot(to.x-from.x, to.y-from.y) || 1, [dx, dy] = [(to.x-from.x)/len, (to.y-from.y)/len];
        const ms = len/SPEED*1000;
        const parts = [this._comet(from.x, from.y, dx, dy, size*0.27, size*1.5)];
        if(img)
        {
            const rock = scene.add.image(from.x, from.y, ...img.split(':')).setDepth(Infinity);
            rock.setScale(size*ROCK/rock.width).setAngle(Math.random()*360);
            scene.tweens.add({targets:rock, angle:rock.angle + (Math.random()<0.5 ? -160 : 160), duration:ms});
            parts.push(rock);
        }

        const {key} = particleTexture(scene, 'p-soft');
        const spot = (tint, k)=>{
            const im = scene.add.image(to.x, to.y, key).setTint(tint).setAlpha(0).setDepth(SHADOW_DEPTH);
            return im.setDisplaySize(size*k*0.3, size*k*0.15);
        };
        const glow = spot(0xff4a1a, 1.5).setBlendMode(Phaser.BlendModes.ADD), shade = spot(0x000000, 1);
        const grow = (im, k, alpha)=>scene.tweens.add({targets:im, alpha, displayWidth:size*k, displayHeight:size*k*0.5, duration:ms, ease:'Quad.In'});
        grow(glow, 1.5, 0.55);
        grow(shade, 1, 0.85);

        await this._tween(parts, {x:to.x, y:to.y}, ms);
        [...parts, glow, shade].forEach(o=>o.destroy());
    }

    // land：'ground'＝空地(碎石、塵土)、'water'＝水面(漣漪)、'solid'＝屋頂、樹、牆(只有火，畫在最上面才看得到)
    boom({x, y}, size, land, cfg, debris)
    {
        const {scene} = this, r = Math.ceil(size*0.6), k = size/BIG;
        const w = Math.ceil(r*2.8/PX)*PX, h = Math.ceil(r*3.4/PX)*PX, ay = Math.round(h*0.78/PX)*PX;
        const im = this._flame(x, y, {w, h, ax:w/2, ay, r, boom:0}).setDepth(land==='solid' ? Infinity : y+1.5);
        this._tween(im.meteor, {boom:1}, BOOM_MS).then(()=>im.destroy());

        if(land==='water') {scene.waterSurf?.ripple(x, y, GM.RIPPLE.BIG);}
        if(land==='ground')
        {
            this._dust(x, y, size);
            playParticle(scene, debris, {x, y, depth:y+1.6, lit:!!scene.lights?.active});
        }
        this._flash(x, y, size*(cfg.light ?? 0));
        this._shake((cfg.shake ?? 0)*Phaser.Math.Clamp(k, 0.5, 1));
        this._sound(cfg.sfxHit, k);
        return this._tween({k:0}, {k:1}, SETTLE_MS);
    }

    // 貼地的塵土往外推：一團一團的土，大小、快慢不一，不是完整的圈
    _dust(x, y, size)
    {
        const {scene} = this, lit = !!scene.lights?.active, a0 = Math.random()*Math.PI*2;
        for(let i=0; i<DUST_N; i++)
        {
            if(Math.random()<0.15) {continue;}
            const a = a0 + (i + Math.random()*0.7)/DUST_N*Math.PI*2, far = size*Phaser.Math.FloatBetween(0.6, 0.9);
            const at = (d)=>({x:x + Math.cos(a)*d, y:y + Math.sin(a)*d*DUST_FLAT});
            const p = at(size*0.2), q = at(far), wid = size*Phaser.Math.FloatBetween(0.4, 0.7);
            const im = scene.add.image(p.x, p.y, 'fx-mist').setTint(0x86613f).setAngle(Math.random()*360).setDepth(DUST_DEPTH);
            im.setDisplaySize(wid*0.5, wid*0.5);
            if(lit) {im.setPipeline('Light2D');}
            this._tween(im, {...q, displayWidth:wid, displayHeight:wid, alpha:0}, DUST_MS*Phaser.Math.FloatBetween(0.75, 1), 'Quad.Out').then(()=>im.destroy());
        }
    }

    // 同時最多 LIGHTS 盞，滿了搬最舊的那盞
    _flash(x, y, r)
    {
        const {lights, tweens} = this.scene;
        if(!lights?.active || r<=0) {return;}
        let l;
        if(this.lights.length>=LIGHTS)
        {
            l = this.lights.shift();
            tweens.killTweensOf(l);
            Object.assign(l, {x, y, radius:r, intensity:LIGHT_I});
        }
        else
        {
            l = lights.addLight(x, y, r, 0xff9a3c, LIGHT_I);
            l.spot = l.flicker = null;      // 池子會重用舊燈
        }
        this.lights.push(l);
        this._tween(l, {intensity:0}, LIGHT_MS, 'Quad.In').then(()=>{
            this.lights = this.lights.filter(o=>o!==l);
            lights.removeLight(l);
        });
    }

    // 前一下還沒震完：比它強才蓋過去，不疊加
    _shake(power)
    {
        const now = this.scene.time.now, s = this.shook;
        if(power<=0 || (now<s.until && s.power>=power)) {return;}
        this.shook = {until:now+SHAKE_MS, power};
        this.scene.cameras.main.shake(SHAKE_MS, power, true);
    }

    _sound(keys, k)
    {
        const key = Phaser.Utils.Array.GetRandom([keys].flat().filter(Boolean));
        if(!key) {return;}
        this.sounds = this.sounds.filter(s=>s.on);
        if(this.sounds.length>=SOUNDS) {this.sounds.shift().stop();}
        const s = AudioManager.startSfx(key, this.scene, {vol:Phaser.Math.Clamp(k, 0.45, 1), rate:Phaser.Math.FloatBetween(0.92, 1.08)*(1.25-0.3*Math.min(1, k))});
        if(s) {this.sounds.push(s);}
    }
}
