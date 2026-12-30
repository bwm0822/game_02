import {playParticle} from './particle.js'

//--------------------------------------------------
// 類別 : 冰封(fx.json 的 ice，效果特效的一種外觀)
// 功能 :
//  霜圈 → 停一拍 → 冰柱一根根竄出，前後兩排把人整個包住；解除時炸碎
//  介面跟 FxCell 一樣(spawn/startIdle/tick/end/destroy)，attachCell 看到 cfg.ice 就建這個；另有 hit()＝被打時抖一下、掉碎冰
//  後排＋霜圈插在 root 的 view 後面、前排緊接在 view 前面，之後才加的傷害數字、頭上的圖示都在冰前面
//  高度照 view.bodyBox(角色看得到的範圍，工具預覽沒有＝view.rect)，寬度＝佔格(view.gridBox)，冰柱跟霜圈都不超出去；越寬越多根
//  ice＝{img, bits, ring, alpha, tint, glint, particle}：
//   img  : 冰柱 spritesheet，圖是不透明的、底邊貼齊格子下緣；前 TALL 格是高的(包人)，其他是矮的(兩側腳邊)
//   bits : 碎冰 spritesheet；ring：霜圈單張圖
//   alpha: 前排疊起來多實(邊緣、亮面照比例實一點，見 glass())
//   tint : 身體染的顏色；glint：幾 ms 閃一次反光；particle：竄出、炸碎那一下的粒子(呼叫端查好的定義從 defs.burst 傳進來)
//--------------------------------------------------

const TALL = 3;
const OVER = 12;            // 冰柱比人高多少 px
const STEP = 13;            // 前排高的冰柱幾 px 一根(再密就疊太多層，人看不清楚)
const LAYERS = 1.35;        // 一排冰柱的總寬是佔格的幾倍＝平均疊幾層：ice.alpha 是疊完的樣子，單根要薄一點
const LOW_W = 11;           // 矮冰柱寬
const RING_MS = 180, HOLD_MS = 120, RISE_MS = 130, RISE_SPREAD = 90;
const TINT_AT = 0.35;       // 霜圈那段過幾成才開始染色，先讓受傷的閃白看得到
const EDGE = 2;             // 離透明處幾個圖片像素以內算邊緣
const EDGE_K = 1.45, HI_K = 1.05, HI_LUM = 240;     // 邊緣、亮面多實＝ice.alpha 的幾倍
const SHARD_MS = 650, GRAVITY = 420, CHIPS = 5;

const rnd = (a, b)=>a + Math.random()*(b-a);
const pick = (list)=>list[Math.floor(Math.random()*list.length)];

const hex = (c)=>typeof c==='string' ? parseInt(c.replace('#', ''), 16) : c;
const mix = (c, t)=>[16, 8, 0].reduce((o, s)=>o | Math.round(255 + (((c>>s)&255) - 255)*t)<<s, 0);

const framesOf = (tex)=>tex.getFrameNames().map(Number).sort((a, b)=>a-b);

// 每格的圖從格子中線往左右最多多寬(圖片像素)：照不透明的像素量，換圖不用改程式
const HALVES = new WeakMap();
function halves(tex)
{
    const src = tex.source[0].image;
    if(HALVES.has(src)) {return HALVES.get(src);}
    const out = {};
    for(const n of framesOf(tex))
    {
        const {cutX, cutY, cutWidth:w, cutHeight:h} = tex.get(n), cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const c = cv.getContext('2d', {willReadFrequently:true});
        c.drawImage(src, cutX, cutY, w, h, 0, 0, w, h);
        const p = c.getImageData(0, 0, w, h).data;
        let m = 1;
        for(let i=0; i<w*h; i++) {if(p[i*4+3] > 40) {const x = i%w; m = Math.max(m, x+1 - w/2, w/2 - x);}}
        out[n] = m;
    }
    HALVES.set(src, out);
    return out;
}

// 前排用的玻璃版：中間 alpha、邊緣跟亮面比較實，輪廓才不會糊掉；每種 alpha 只算一次
function glass(scene, img, alpha)
{
    const key = `${img}@glass${alpha}`;
    if(scene.textures.exists(key)) {return key;}
    const inner = 1 - Math.pow(1-alpha, 1/LAYERS), rim = Math.min(1, alpha*EDGE_K), hi = Math.min(1, alpha*HI_K);
    const src = scene.textures.get(img), names = framesOf(src), f0 = src.get(names[0]);
    const [w, h] = [f0.cutWidth, f0.cutHeight];
    const tex = scene.textures.createCanvas(key, w*names.length, h), c = tex.context;
    names.forEach((n, i)=>{const f = src.get(n); c.drawImage(f.source.image, f.cutX, f.cutY, w, h, i*w, 0, w, h);});
    const d = c.getImageData(0, 0, w*names.length, h), p = d.data, a0 = p.slice();
    const solid = (n, x, y)=>y>=h || (x>=0 && x<w && y>=0 && a0[(y*w*names.length + n*w + x)*4 + 3] > 40);   // 底邊插在地裡，不算邊緣
    for(let n=0; n<names.length; n++)
    {
        for(let y=0; y<h; y++)
        {
            for(let x=0; x<w; x++)
            {
                const o = (y*w*names.length + n*w + x)*4;
                if(!a0[o+3]) {continue;}
                const edge = !solid(n, x-EDGE, y) || !solid(n, x+EDGE, y) || !solid(n, x, y-EDGE);
                const k = edge ? rim : (a0[o]+a0[o+1]+a0[o+2])/3 >= HI_LUM ? hi : inner;
                p[o+3] = a0[o+3]*k;
            }
        }
    }
    c.putImageData(d, 0, 0);
    names.forEach((n, i)=>tex.add(n, 0, i*w, 0, w, h));
    tex.refresh();
    return key;
}

export default class IceCage
{
    constructor(scene, root, cfg, {burst=null}={})
    {
        this.scene = scene;
        this.root = root;
        this.view = root.view;
        this.ice = cfg.ice;
        this.burst = burst;
        this.formed = false;
        this.tws = new Set();
        this._layout();
        this.front.once('destroy', ()=>this._halt());
    }

    _layout()
    {
        const {scene, root, view, ice} = this, r = view.bodyBox ?? view.rect, g = view.gridBox;
        const cx = this.cx = (view.x ?? 0) + g.x + g.w/2, by = this.by = (view.y ?? 0) + r.y + r.h;
        const w = g.w, h = this.h = r.h + OVER;
        this.w = w;
        this.back = scene.add.container(0, 0);
        this.front = scene.add.container(0, 0);
        root.addAt(this.back, root.getIndex(view));
        root.addAt(this.front, root.getIndex(view) + 1);

        this.ring = scene.add.image(cx, by - 2, ice.ring).setVisible(false);
        this.ringScale = w/this.ring.width;
        this.back.add(this.ring);

        const tex = scene.textures.get(ice.img), half = halves(tex), tall = framesOf(tex).slice(0, TALL), low = framesOf(tex).slice(TALL);
        const clear = glass(scene, ice.img, ice.alpha ?? 0.35);
        this.spikes = [];
        // u：−1 貼左緣 ～ 1 貼右緣；wide＝畫出來多寬
        const add = (box, tex, frame, u, wide, y, high, angle, delay)=>{
            const x = cx + u*(w - wide)/2, im = scene.add.image(x, y, tex, frame).setOrigin(0.5, 1).setAngle(angle).setVisible(false);
            const sy = high/im.height;
            im.setScale(wide/2/half[frame], sy);
            box.add(im);
            this.spikes.push({im, sy, delay, front:box===this.front});
        };
        // 高的一排：兩端先竄、往中間收，尖端往內靠；越靠中間越晚加(疊在上面)
        const row = (box, tex, n, y, k, off)=>{
            const us = Array.from({length:n}, (_, i)=>n>1 ? i/(n-1)*2 - 1 : 0).sort((a, b)=>Math.abs(b)-Math.abs(a));
            us.forEach((u, i)=>add(box, tex, tall[(i+off)%tall.length], u, w/n*LAYERS, y + 3*(1 - u*u)*(box===this.front ? 1 : -1),
                h*k*(1 - 0.06*Math.abs(u))*rnd(0.97, 1.03), -u*1.5, (1 - Math.abs(u))*RISE_SPREAD));
        };
        const n = Math.max(3, Math.round(w/STEP));
        row(this.back, ice.img, n+1, by - 5, 1.12, 1);
        row(this.front, clear, n, by + 2, 1.06, 0);
        if(low.length)
        {
            for(const s of [-1, 1])
            {
                add(this.back, ice.img, low[0], s, LOW_W, by - 3, h*0.45, 0, 20);
                add(this.front, clear, low[1] ?? low[0], s, LOW_W, by + 4, h*0.26, 0, 40);
            }
        }
    }

    // 被 _halt() 停掉也會 resolve，等它的人才不會卡住
    _tw(cfg)
    {
        return new Promise(resolve=>{
            const tw = this.scene.tweens.add({...cfg, onComplete:()=>{this.tws.delete(tw); resolve(true);}, onStop:()=>resolve(false)});
            this.tws.add(tw);
        });
    }

    _halt()
    {
        this.dead = true;
        this.timer?.remove();
        this.timer = null;
        const tws = [...this.tws];
        this.tws.clear();
        tws.forEach(tw=>tw.stop());
    }

    // 遊戲＝RoleView.tintBase(會跟受傷閃白、死亡變灰搭配)，工具預覽的 view 只有一張合成圖
    _tint(t)
    {
        const c = t>0 ? mix(hex(this.ice.tint ?? '#6fb4ec'), t) : null;
        if(this.view.tintBase) {this.view.tintBase(c); return;}
        const sp = this.view.shape;
        if(sp?.setTint) {c===null ? sp.clearTint() : sp.setTint(c);}
    }

    async spawn()
    {
        const {ring, ringScale:s} = this;
        ring.setVisible(true).setScale(0).setAlpha(1);
        this._tw({targets:ring, scale:s, duration:RING_MS, ease:'Quad.Out'});
        const p = {t:0};
        if(!await this._tw({targets:p, t:1, duration:RING_MS+HOLD_MS, onUpdate:()=>{if(p.t>TINT_AT) {this._tint((p.t-TINT_AT)/(1-TINT_AT));}}})) {return;}
        this._puff();
        const ok = await Promise.all(this.spikes.map(({im, sy, delay})=>{
            im.scaleY = 0;
            return this._tw({targets:im, scaleY:sy, delay, duration:RISE_MS, ease:'Back.Out', onUpdate:()=>im.setVisible(true)});
        }));
        if(ok.every(Boolean)) {this.startIdle();}      // 竄到一半就被解除＝false
    }

    // 直接凍好(讀檔、竄出之後)
    startIdle()
    {
        this.formed = true;
        this._tint(1);
        this.ring.setVisible(true).setScale(this.ringScale).setAlpha(1);
        this.spikes.forEach(({im, sy})=>{im.setVisible(true).scaleY = sy;});
        const ms = this.ice.glint ?? 2200;
        if(!this.timer && ms>0) {this.timer = this.scene.time.addEvent({delay:ms, loop:true, callback:()=>this.tick()});}
    }

    // 反光：前排由左到右亮一下
    async tick()
    {
        if(!this.formed || this.dead || this.shining) {return;}
        this.shining = true;
        const list = this.spikes.filter(s=>s.front).sort((a, b)=>a.im.x-b.im.x);
        await Promise.all(list.map(async ({im}, i)=>{
            const g = this.scene.add.image(im.x, im.y, this.ice.img, im.frame.name).setOrigin(0.5, 1).setAngle(im.angle)
                            .setScale(im.scaleX, im.scaleY).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
            this.front.add(g);
            await this._tw({targets:g, alpha:0.55, duration:130, delay:i*55, yoyo:true, ease:'Sine.Out'});
            g.destroy();
        }));
        this.shining = false;
    }

    // 被打：抖一下、掉幾片碎冰；冰不會破
    hit()
    {
        if(!this.formed || this.dead) {return;}
        this.shake?.stop();
        const boxes = [this.back, this.front], p = {t:0};
        this.shake = this.scene.tweens.add({targets:p, t:1, duration:180,
            onUpdate:()=>boxes.forEach(b=>{if(b.active) {b.x = Math.sin(p.t*Math.PI*5)*2*(1-p.t);}}),
            onComplete:()=>boxes.forEach(b=>{b.x = 0;}), onStop:()=>boxes.forEach(b=>{b.x = 0;})});
        this._shards(CHIPS, 0.6);
    }

    // 解除：身體馬上恢復，冰閃白一下整組炸碎；還沒凍好就結束(當場打死)＝霜圈淡掉
    async end()
    {
        const was = this.formed;
        this._halt();
        this.dead = false;
        this.formed = false;
        this._tint(0);
        const ims = this.spikes.map(s=>s.im);
        if(was)
        {
            this._shards(Math.min(36, this.spikes.length*2), 1);
            this._puff();
            ims.forEach(im=>im.setTintFill(0xffffff));
            await this._tw({targets:ims, alpha:0, duration:90});
        }
        if(!this.front.active) {return;}
        await this._tw({targets:[this.ring, ...ims], alpha:0, duration:200});
    }

    destroy()
    {
        this.shake?.stop();
        if(!this.dead) {this._halt();}
        if(this.formed) {this.formed = false; this._tint(0);}
        this.back.destroy();
        this.front.destroy();
    }

    _world(x, y) {return this.root.getWorldTransformMatrix().transformPoint(x, y);}
    get _depth() {return (this.root.outerDepth ?? this.root.depth) + 1;}

    _puff()
    {
        const p = this._world(this.cx, this.by - this.h/2);
        playParticle(this.scene, this.burst, {x:p.x, y:p.y});
    }

    // 碎冰放在場景裡(不掛在 root 上，人倒了、冰收掉了照樣飛完)：往外噴、落到腳邊的地上停住淡掉
    _shards(n, power)
    {
        const {scene, ice} = this, frames = framesOf(scene.textures.get(ice.bits)), depth = this._depth;
        const floor = this._world(this.cx, this.by).y;
        const list = Array.from({length:n}, ()=>{
            const u = rnd(-1, 1), p = this._world(this.cx + u*this.w/2, this.by - rnd(0.1, 1)*this.h);
            const im = scene.add.image(p.x, p.y, ice.bits, pick(frames)).setScale(rnd(0.3, 0.75)*(power<1 ? 0.7 : 1)).setDepth(depth);
            return {im, x:p.x, y:p.y, vx:(u*70 + rnd(-35, 35))*power, vy:-rnd(20, 130)*power, spin:rnd(-540, 540), floor:floor + rnd(-5, 7)};
        });
        const p = {t:0};
        scene.tweens.add({targets:p, t:1, duration:SHARD_MS,
            onUpdate:()=>{
                const s = p.t*SHARD_MS/1000;
                for(const k of list)
                {
                    if(!k.im.active) {continue;}
                    const y = k.y + k.vy*s + GRAVITY*s*s/2;
                    if(!k.down) {k.im.setPosition(k.x + k.vx*s, Math.min(y, k.floor)).setAngle(k.spin*s); k.down = y>=k.floor;}
                    k.im.setAlpha(Math.min(1, (1 - p.t)/0.35));
                }
            },
            onComplete:()=>list.forEach(k=>k.im.destroy())});
    }
}
