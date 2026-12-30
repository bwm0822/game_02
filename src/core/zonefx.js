import FxCell from './fxcell.js'
import {playParticle} from './particle.js'
import {setSpot, setFlicker} from './spotlight.js'
import {GM} from './setting.js'
import Vortex from './vortex.js'
import FireWall from './firewall.js'

//--------------------------------------------------
// 類別 : 區域特效的外觀(ZoneView 跟特效工具的預覽共用)
// 功能 :
//  fx＝fx.json 的一筆；每格一個 FxCell(沒 img 就只有粒子)＋整片粒子
//  fx.zone(選填)：
//   ground   : true＝格子圖貼地(角色腳下)，沒寫＝該格 y+1(蓋過站在同一格的角色)
//   rows     : true＝粒子一排一個 emitter、各排各的 depth(人泡在裡面)、跟著 spawn 的先後漫開；
//              沒寫＝spawn 完才開整片一個 emitter、畫在最上層
//   lit      : true＝格子圖跟粒子吃 Light2D(場景沒開光照就照原色)
//   particle : 出場時在中心噴一次
//   light    : {r, color, i, flicker, n}＝整片一盞燈；n＝沿著長邊排幾盞(各抖各的)
//   vortex   : {img, n, arcs, period, h, flat, fogImg, fog}＝罩住整片的直立漩渦＋底部白霧(core/vortex.js)，經過牆和樹也照轉
//   fire     : {h, front, speed, px, colors, particle}＝連成一片的高火牆(core/firewall.js)，有它就不畫格子圖(img 只當清單的圖示)；particle＝熄滅時每格冒的煙
//   mark     : {img, glow, dur}＝結束後空地上留的痕跡(ZoneView 放，這裡不管)
//   sfx      : {in, loop, vol}＝出場的音效＋持續的循環(ZoneView 放，這裡不管)
//   fade     : 0～1，fade()(剩最後 1 回合)時整片淡到幾成
//  defs＝{particle, burst, tick, smoke}：particle.json 的一筆，呼叫端查好(這裡不 import DB)
//--------------------------------------------------

const GROUND_DEPTH = 0.3;   // 同 misc/effs.js 的 GroundMark：地面圖層上面、角色下面
const BODY_UP = 16;         // 身體中心離站的那格中心多高
const GROW_MS = 600, FADE_MS = 600, END_MS = 1000, SMOKE_MS = 250;
const mean = (v, def)=>typeof v==='number' ? v : v && 'min' in v ? (v.min+v.max)/2 : def;

export default class ZoneFx
{
    // cells＝[{gx, gy, x, y}](x、y 是格子中心的世界座標)；rect＝整片的 {x, y, w, h}(x、y 是中心)
    constructor(scene, fx, {cells, rect, defs={}})
    {
        this.scene = scene;
        this.zone = fx?.zone ?? {};
        this.lit = !!this.zone.lit && !!scene.lights?.active;
        this.cells = cells;
        this.rect = rect;
        this.defs = defs;
        this.parts = [];        // 持續噴的(整片一個，或一排一個)
        this.lights = [];
        this.fire = this.zone.fire && cells.length ? new FireWall(scene, this.zone.fire, cells) : null;
        this.vortex = null;
        this.dead = false;
        const {jitter=0} = fx?.cell ?? {};
        const jit = ()=>Phaser.Math.FloatBetween(-jitter, jitter);
        cells.forEach(c=>{
            c.fx = fx?.img && !this.zone.fire ? new FxCell(scene, null, fx.img, fx, {x:c.x+jit(), y:c.y+jit(), size:GM.TILE_W, lit:this.lit}) : null;
            c.fx?.holder.setDepth(this.zone.ground ? GROUND_DEPTH : c.y+1);
        });
    }

    get light() {return this.lights[0] ?? null;}

    _after(ms) {return new Promise(res=>{this.scene.tweens.addCounter({from:0, to:1, duration:Math.max(1, ms), onComplete:res});});}

    _to(targets, props, duration) {return new Promise(res=>{this.scene.tweens.add({targets, ...props, duration, onComplete:res});});}

    // delays＝每格的先後(zoneDelays)
    async spawn(delays)
    {
        const {particle} = this.defs;
        this._addLight();
        this._burst();
        const v = this.zone.vortex, grow = [];
        if(v && this.cells.length)
        {
            this.vortex = new Vortex(this.scene, v, {rect:this.rect, tex:v.img, rowH:GM.TILE_H, lit:this.lit});
            grow.push(this.vortex.start());
        }
        if(this.fire) {grow.push(this.fire.start(delays));}
        const rows = new Map();
        grow.push(...this.cells.map((c,i)=>c.fx?.spawn(delays[i])));
        if(this.zone.rows && particle)
        {
            grow.push(...this.cells.map((c,i)=>this._after(delays[i]).then(()=>{if(!this.dead && !this.ended) {this._open(rows, c);}})));
        }
        await Promise.all(grow);
        if(this.dead || this.ended || this.zone.rows || !particle || !this.cells.length) {return;}
        const r = this.rect;
        this.parts.push(playParticle(this.scene, particle, {x:r.x, y:r.y, area:{source:this._source(()=>this.cells, r), cells:this.cells.length}}));
    }

    // 發射範圍：從 cells() 隨機挑一格、格子內隨機一點(相對發射點 o)，沒生成的格子(牆、桌子)不冒
    _source(cells, o)
    {
        return {getRandomPoint:(p)=>{
            const c = Phaser.Utils.Array.GetRandom(cells());
            p.x = c.x - o.x + (Math.random()-0.5)*GM.TILE_W;
            p.y = c.y - o.y + (Math.random()-0.5)*GM.TILE_H;
            return p;
        }};
    }

    _burst()
    {
        const c = this.cells.find(c=>c.gx===0 && c.gy===0) ?? this.cells[0];
        if(c) {playParticle(this.scene, this.defs.burst, {x:c.x, y:c.y, depth:c.y+1.5, lit:this.lit});}
    }

    // 這一格開始冒：所屬那排沒有 emitter 就建一個，quantity＝已經開的格數；先補半數，不用等一輪 lifespan 才變濃
    _open(rows, c)
    {
        const def = this.defs.particle, per = mean(def.quantity, 1);
        let row = rows.get(c.gy);
        if(!row)
        {
            const o = {x:this.rect.x, y:c.y}, r = row = {cells:[], only:null};
            row.part = playParticle(this.scene, def, {...o, area:{source:this._source(()=>r.only ? [r.only] : r.cells, o)}, depth:c.y+1, lit:this.lit});
            this.parts.push(row.part);
            rows.set(c.gy, row);
        }
        row.cells.push(c);
        const em = row.part.emitter;
        if(!em) {return;}
        em.setQuantity(per*row.cells.length);
        row.only = c;
        em.emitParticle(Math.ceil(per*mean(def.lifespan, 1000)/Math.max(1, mean(def.frequency, 100))/2));
        row.only = null;
    }

    _addLight()
    {
        const l = this.zone.light, {x, y, w, h} = this.rect;
        if(!l || !this.scene.lights?.active) {return;}
        const color = Phaser.Display.Color.HexStringToColor(l.color ?? '#ffffff').color;
        const n = l.n ?? 1, wide = w>=h;
        this.lights = Array.from({length:n}, (_, i)=>{
            const d = n>1 ? (i/(n-1) - 0.5)*(wide ? w-GM.TILE_W : h-GM.TILE_H) : 0;
            return setFlicker(setSpot(this.scene.lights.addLight(x + (wide ? d : 0), y + (wide ? 0 : d), l.r ?? 120, color, 0)), l.flicker);
        });
        this._dim(1, GROW_MS);
    }

    _dim(k, ms)
    {
        this.scene.tweens.killTweensOf(this.lights);
        return Promise.all(this.lights.map(l=>this._to(l, {intensity:(this.zone.light.i ?? GM.LIGHT)*k}, ms)));
    }

    // 那一格跳一下；分排、漩渦的粒子排在那一格的角色前面，其他照舊在最上層；漩渦、火牆的噴在角色身上(不是腳下)
    tick(c)
    {
        c.fx?.tick();
        this.fire?.lick(c);
        return playParticle(this.scene, this.defs.tick, {x:c.x, y:this.vortex || this.fire ? c.y-BODY_UP : c.y, depth:this.zone.rows || this.vortex ? c.y+1.5 : undefined});
    }

    _emitters() {return this.parts.map(p=>p.emitter).filter(Boolean);}

    // 快結束了
    fade()
    {
        const k = this.zone.fade;
        if(k===undefined || this.dead || this.ended) {return;}
        const pics = this.cells.map(c=>c.fx?.pic).filter(Boolean);   // 動 pic 不動 holder：holder 的 alpha 是 end 的
        for(const o of [...this._emitters(), ...pics]) {this._to(o, {alpha:o.alpha*k}, FADE_MS);}
        this.vortex?.weaken(k, FADE_MS);
        this.fire?.weaken(k, FADE_MS);
        if(this.light) {this._dim(k, FADE_MS);}
    }

    // 停止冒；分排的殘霧淡掉才算完，不分排的照舊只等格子
    end()
    {
        this.ended = true;
        const {tweens} = this.scene;
        const wait = this.cells.map(c=>c.fx?.end());
        this.parts.forEach(p=>p.stop());
        if(this.zone.rows)
        {
            for(const em of this._emitters()) {tweens.killTweensOf(em); wait.push(this._to(em, {alpha:0}, END_MS));}
        }
        if(this.vortex) {wait.push(this.vortex.end());}
        if(this.fire) {wait.push(this.fire.end(), this._after(SMOKE_MS).then(()=>this._smoke()));}
        if(this.light) {wait.push(this._dim(0, END_MS));}
        return Promise.all(wait);
    }

    // 每格冒一團煙；煙自己飄完，不用等
    _smoke()
    {
        if(this.dead) {return;}
        this.cells.forEach(c=>playParticle(this.scene, this.defs.smoke, {x:c.x, y:c.y, depth:c.y+1.5, lit:!!this.scene.lights?.active}));
    }

    destroy()
    {
        if(this.dead) {return;}
        this.dead = true;
        const {tweens, lights} = this.scene;
        this.cells.forEach(c=>c.fx?.destroy());
        this._emitters().forEach(em=>tweens?.killTweensOf(em));
        this.parts.forEach(p=>p.stop(true));
        this.vortex?.destroy();
        this.fire?.destroy();
        tweens?.killTweensOf(this.lights);
        this.lights.forEach(l=>lights?.removeLight(l));
        this.lights = [];
    }
}
