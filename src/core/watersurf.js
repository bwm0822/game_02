import {GM} from './setting.js'
import {lightFrag, SpotLightPipeline} from './spotlight.js'
import {WATER_ART} from '../../extensions/waterlayout.mjs'

//--------------------------------------------------
// 會動的水面(docs/fishing.md「水流動」)：水岸圖塊使用 pipeline 'Water'＝Light2D＋自己畫水
//  水的顏色＝水圖塊照世界座標鋪滿(扭動、順流漂、漣漪推開)＋淡亮紋，岸邊的疊層蓋在上面，最後照樣吃光
//  WaterSurf 一個場景一份(scene.waterSurf)：每格的流向＋數字存成一張「一格一像素」的貼圖，線性取樣＝格子之間自己漸變
//  順流漂用兩份錯開半個週期的圖淡入淡出；週期取 兩個圖塊長÷流速，直的河兩份剛好對齊、看不出交替
//--------------------------------------------------
export const WATER_PIPE = 'Water';
const DEF = {speed:12, wave:1.5, shine:0.15};
const MAX_V = 96, MAX_WAVE = 8;      // 貼圖一個 byte 裝得下的最大流速 px/s、扭動 px
const MAX = {speed:MAX_V, wave:MAX_WAVE, shine:1};
const TILE_UNIT=2, MAP_UNIT=3, SHALLOW_UNIT=4, DEPTH_UNIT=5;   // 0、1 是 Light2D 的貼圖跟法線圖
const R = GM.RIPPLE;

const HEAD = `
uniform sampler2D uTile;
uniform sampler2D uFlow;
uniform sampler2D uShallow;
uniform sampler2D uDepth;
uniform vec2 uMapPx;
uniform float uTilePx;
uniform float uTime;
uniform float uPeriod;
uniform int uRipCount;
uniform vec4 uRip[${R.MAX}]; /* x, y, 進度 0～1, 大小 */
varying vec2 outWorld;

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

/* 亮紋：兩層雜訊往不同方向飄，值在中間的地方連成細線 */
float glint (vec2 p)
{
    float n = noise(p / vec2(26.0, 17.0) + vec2(uTime * 0.13, uTime * 0.07)) * 0.6
            + noise(p / vec2(15.0, 11.0) - vec2(uTime * 0.09, uTime * 0.15)) * 0.4;
    return smoothstep(0.82, 1.0, 1.0 - abs(n - 0.5) * 2.0);
}

vec4 surface (vec2 p, float shine)
{
    return vec4(texture2D(uTile, p / uTilePx).rgb, glint(p) * shine);
}

vec4 waterTexel (vec2 uv)
{
    vec4 base = texture2D(uMainSampler, uv);
    vec4 shore = texture2D(uMainSampler, uv + vec2(1.0 / ${WATER_ART.panels}.0, 0.0));
    vec4 m = texture2D(uFlow, outWorld / uMapPx);
    vec2 vel = (m.rg * 255.0 - 128.0) / 127.0 * ${MAX_V}.0;
    vec2 p = outWorld;

    p += m.b * ${MAX_WAVE}.0 * vec2(sin(outWorld.y * 0.13 + uTime * 1.5) + 0.6 * sin(outWorld.x * 0.07 + outWorld.y * 0.05 - uTime * 1.1),
                                    0.8 * sin(outWorld.x * 0.11 + uTime * 1.2) + 0.5 * sin(outWorld.y * 0.06 - outWorld.x * 0.04 + uTime * 0.8));

    float glow = 0.0;
    for (int i = 0; i < ${R.MAX}; ++i)
    {
        if (i >= uRipCount) {break;}
        vec4 r = uRip[i];
        vec2 d = (outWorld - r.xy) * vec2(1.0, 1.4);
        float len = length(d), off = (len - r.w * r.z) / 2.2;
        float ring = exp(-off * off) * (1.0 - r.z);
        p -= d / max(len, 1.0) * ring * 5.0;
        glow += ring;
    }

    vec2 bedP = p;
    float shallow = texture2D(uDepth, outWorld / uMapPx).r;
    vec4 s;
    if (dot(vel, vel) < 0.5) {s = surface(p, m.a);}
    else
    {
        float a = fract(uTime / uPeriod), b = fract(a + 0.5);
        s = mix(surface(p - vel * (b - 0.5) * uPeriod, m.a), surface(p - vel * (a - 0.5) * uPeriod, m.a), 1.0 - abs(2.0 * a - 1.0));
    }
    vec3 bed = texture2D(uShallow, bedP / uTilePx).rgb;
    vec3 rgb = mix(s.rgb, bed, shallow);
    rgb = mix(rgb, vec3(1.0), clamp(s.a * mix(1.0, 0.6, shallow) + glow * 0.8, 0.0, 0.85));
    return vec4((rgb * (1.0 - shore.a) + shore.rgb) * base.a, base.a);
}
`;

// outWorld＝這個像素的世界座標；uView＝(畫布左上角的世界座標, 1/zoom)
const VERT = `
#define SHADER_NAME WATER_VS
precision highp float;
uniform mat4 uProjectionMatrix;
uniform vec4 uView;
attribute vec2 inPosition;
attribute vec2 inTexCoord;
attribute float inTexId;
attribute float inTintEffect;
attribute vec4 inTint;
varying vec2 outTexCoord;
varying float outTexId;
varying float outTintEffect;
varying vec4 outTint;
varying vec2 outWorld;
void main ()
{
    gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0);
    outTexCoord = inTexCoord;
    outTexId = inTexId;
    outTint = inTint;
    outTintEffect = inTintEffect;
    outWorld = uView.xy + inPosition * uView.z;
}
`;

class WaterPipeline extends SpotLightPipeline
{
    constructor(game)
    {
        super(game, {vertShader:VERT, fragShader:lightFrag({name:'WATER_FS', precision:'highp', head:HEAD, texel:'waterTexel(outTexCoord)'})});
    }

    onRender(scene, camera)
    {
        const surf = scene.waterSurf;
        if(!surf?.map) {return;}
        this._surf = surf;
        super.onRender(scene, camera);
        const v = camera.worldView, z = 1/camera.zoom;
        this.set1i('uTile', TILE_UNIT);
        this.set1i('uFlow', MAP_UNIT);
        this.set1i('uShallow',SHALLOW_UNIT);
        this.set1i('uDepth',DEPTH_UNIT);
        this.set4f('uView', v.x - camera.x*z, v.y - camera.y*z, z, 0);
        this.set2f('uMapPx', surf.w, surf.h);
        this.set1f('uTilePx', surf.tileSize);
        this.set1f('uTime', this.game.loop.time / 1000);
        this.set1f('uPeriod', surf.period);
        this.set1i('uRipCount', surf.ripples.length);
        this.set4fv('uRip', surf.ripData());
    }

    // 只有 0、1 號貼圖歸 Phaser 管，水圖塊跟流向圖自己綁
    onBeforeFlush()
    {
        const surf = this._surf, gl = this.gl;
        if(!surf?.map) {return;}
        for(const [unit,tex] of [[TILE_UNIT,surf.tile],[MAP_UNIT,surf.map],[SHALLOW_UNIT,surf.shallow],[DEPTH_UNIT,surf.depthMap]])
        {
            gl.activeTexture(gl.TEXTURE0+unit);
            gl.bindTexture(gl.TEXTURE_2D,tex.webGLTexture);
        }
        gl.activeTexture(gl.TEXTURE0);
    }
}

function waterTexture(scene,key,frame,size)
{
    if(!scene.textures.exists(key))
    {
        const tex=scene.textures.createCanvas(key,size,size);
        tex.getContext().drawImage(frame.source.image,frame.cutX,frame.cutY,frame.cutWidth,frame.cutHeight,0,0,size,size);
        tex.refresh();
    }
    return scene.textures.get(key).source[0].glTexture;
}

// 以水格到陸地的格距決定可見水底的程度；地圖外不當作岸。
function shallowPixels(wet,cols,rows)
{
    const dist=new Uint8Array(wet.length).fill(255),queue=new Int32Array(wet.length);
    let head=0,tail=0;
    for(let i=0;i<wet.length;i++) {if(!wet[i]) {dist[i]=0;queue[tail++]=i;}}
    const visit=(x,y,d)=>{
        if(x<0||y<0||x>=cols||y>=rows) {return;}
        const i=y*cols+x;
        if(dist[i]!==255) {return;}
        dist[i]=d;queue[tail++]=i;
    };
    while(head<tail)
    {
        const i=queue[head++],d=dist[i]+1,x=i%cols,y=Math.floor(i/cols);
        if(d>4) {continue;}
        visit(x-1,y,d);visit(x+1,y,d);visit(x,y-1,d);visit(x,y+1,d);
    }
    const shade=[255,235,155,68,18],px=new Uint8Array(wet.length*4);
    for(let i=0;i<wet.length;i++) {px[i*4]=shade[dist[i]]??0;px[i*4+3]=255;}
    return px;
}

export class WaterSurf
{
    static DEF = DEF;
    static over = {};       // 除錯指令 water 暫時蓋掉的數字(只在記憶體)
    static tune(k, v) {if(k) {this.over[k] = v;} else {this.over = {};}}

    // map＝Phaser 的 tilemap，frame＝水圖塊
    constructor(scene,map,frame,shallowFrame)
    {
        Object.assign(this, {scene, cols:map.width, rows:map.height, tw:map.tileWidth, th:map.tileHeight, w:map.widthInPixels, h:map.heightInPixels});
        this._cells = [];
        this._rips = [];
        this._flow = new Map();
        this.tileSize = frame.cutWidth;
        this.tile=waterTexture(scene,'_water_tile',frame,this.tileSize);
        this.shallow=waterTexture(scene,'_water_shallow',shallowFrame,this.tileSize);
        this.period = 4;
        scene.waterSurf = this;
        scene.events.on('update', this._update, this);
    }

    destroy()
    {
        this.scene.events.off('update', this._update, this);
        this.scene.waterSurf = null;
        this._drop();
    }

    _drop()
    {
        if(this.map) {this.scene.renderer.deleteTexture(this.map);this.map=null;}
        if(this.depthMap) {this.scene.renderer.deleteTexture(this.depthMap);this.depthMap=null;}
    }

    // cells＝[{key, id, name, dir:[x,y]|null, speed?, wave?, shine?}]；id＝哪一片水、name＝給人看的名字
    setCells(cells)
    {
        this._cells = cells;
        this.refresh();
    }

    // 一格真正用的數字；raw＝不管除錯指令蓋掉的
    _look(c, raw)
    {
        return Object.fromEntries(Object.keys(DEF).map(k=>[k, Math.min((raw ? undefined : WaterSurf.over[k]) ?? c[k] ?? DEF[k], MAX[k])]));
    }

    // 每片水目前的數字，離 (x, y) 近的在前：[{name, dist 幾格, flows 會不會流, now:{speed, wave, shine}, raw:{…}}]
    info(x, y)
    {
        const out = new Map();
        for(const c of this._cells)
        {
            const [tx, ty] = c.key.split(',').map(Number);
            const dist = Math.hypot((tx + 0.5)*this.tw - x, (ty + 0.5)*this.th - y) / this.tw;
            const e = out.get(c.id) ?? {name:c.name, dist, flows:false, now:this._look(c), raw:this._look(c, true)};
            e.dist = Math.min(e.dist, dist);
            e.flows ||= !!c.dir;
            out.set(c.id, e);
        }
        return [...out.values()].sort((a, b)=>a.dist - b.dist);
    }

    refresh()
    {
        const {cols, rows} = this, sum = new Float32Array(cols*rows*4), n = new Uint8Array(cols*rows), wet = new Uint8Array(cols*rows);
        const put = (x, y, v)=>{
            if(x < 0 || y < 0 || x >= cols || y >= rows) {return;}
            const i = y*cols + x;
            v.forEach((e, j)=>{sum[i*4+j] += e;});
            n[i]++;
        };
        this._flow.clear();
        let top = 0;
        const list = this._cells.map(c=>{
            const look = this._look(c), [x, y] = c.key.split(',').map(Number);
            const v = c.dir ? c.dir.map(e=>e*look.speed) : [0, 0];
            if(c.dir) {top = Math.max(top, look.speed); this._flow.set(c.key, v);}
            const val = [...v, look.wave, look.shine];
            wet[y*cols + x] = 1;
            put(x, y, val);
            return {x, y, val};
        });
        // 岸邊的地借旁邊水的值：不然線性取樣靠岸會混到 0
        for(const {x, y, val} of list)
        {
            for(let dy=-1; dy<=1; dy++) for(let dx=-1; dx<=1; dx++) {if((dx || dy) && !wet[(y+dy)*cols + x+dx]) {put(x+dx, y+dy, val);}}
        }
        const px = new Uint8Array(cols*rows*4), byte = (v)=>Math.max(0, Math.min(255, Math.round(v)));
        for(let i=0; i<n.length; i++)
        {
            const k = n[i] || 1, s = (j)=>sum[i*4+j]/k;
            px[i*4] = byte(128 + s(0)/MAX_V*127);
            px[i*4+1] = byte(128 + s(1)/MAX_V*127);
            px[i*4+2] = byte(s(2)/MAX_WAVE*255);
            px[i*4+3] = byte(s(3)*255);
        }
        this.period = top > 0 ? this.tileSize*2/top : 4;
        const {renderer} = this.scene, gl = renderer.gl;
        if(!gl) {return;}
        this._drop();
        this.map = renderer.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, px, cols, rows, false);
        this.depthMap=renderer.createTexture2D(0,gl.LINEAR,gl.LINEAR,gl.CLAMP_TO_EDGE,gl.CLAMP_TO_EDGE,gl.RGBA,shallowPixels(wet,cols,rows),cols,rows,false);
    }

    // 世界座標那格的流速 px/s
    flowAt(x, y) {return this._flow.get(`${Math.floor(x/this.tw)},${Math.floor(y/this.th)}`) ?? [0, 0];}

    ripple(x, y, size)
    {
        this._rips.push({x, y, size, age:0});
        if(this._rips.length > R.MAX) {this._rips.shift();}
    }

    get ripples() {return this._rips;}

    _update(time, dt)
    {
        if(!this._rips.length) {return;}
        for(const r of this._rips)
        {
            const [vx, vy] = this.flowAt(r.x, r.y);
            r.x += vx*dt/1000;
            r.y += vy*dt/1000;
            r.age += dt/R.MS;
        }
        this._rips = this._rips.filter(r=>r.age < 1);
    }

    ripData()
    {
        const out = this._buf ??= new Float32Array(R.MAX*4);
        this._rips.forEach((r, i)=>out.set([r.x, r.y, r.age, r.size], i*4));
        return out;
    }
}

// postBoot 呼叫，要在 installSpotLight 之後
export function installWaterSurf(game)
{
    const pm = game.renderer?.pipelines;
    if(pm) {pm.add(WATER_PIPE, new WaterPipeline(game));}
}
