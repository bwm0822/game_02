//--------------------------------------------------
// 類別 : 直立的風雪漩渦(fx.json 的 zone.vortex，ZoneFx 用)
// 功能 :
//  罩住整片的圓柱：像素弧線＋雪點繞著轉、柱頂一圈雪煙、底部一片白霧(毒霧那種蓬鬆霧團，繞著中心慢慢轉)
//  弧線／雪點／雪煙各繞自己的扁圈(圈心在範圍裡前後錯開，整片才會塞滿、哪一排的人都被繞到)，畫在 地面位置 − 高度
//  霧沿著圓角方形轉、鋪滿整片(含四個角落)：地上沒有別的標示，有霧＝會受傷
//  一排(一格高)一組 container＋Graphics、depth＝那排格子中心 y+1，弧線一段段分到各排：轉到人後面被擋住、轉到前面蓋過人
//  弧線不吃光照(永遠亮)；雪點、雪煙、霧照 lit
//  cfg(都選填)：img(spritesheet，格子順序 小雪點、大雪點、雪煙、雪煙)／n 雪點數／arcs 弧線數／period 轉一圈 ms／h 柱高 px／flat 圈圈的高是寬的幾成(0.7＝45 度俯視，越小越像從側面看)／
//   fogImg 霧團的圖／fog 霧團數(0＝沒有)
//--------------------------------------------------

const SMOKE_N = 26;
const DEEP = 0.8;                       // 圓柱的前後是範圍的幾成
const FOG_W = 0.32;                     // 霧的轉速是弧線的幾成(2.5 秒一圈)
const FOG_IN = 0.92;                    // 霧團中心最外到範圍的幾成(霧團自己還有半徑)
const CORNER = 5;                       // 圓角方形的方(2＝圓、越大越方)
const FOG_TINT = [0xffffff, 0xf0f6fc, 0xb4cae2, 0x86a4c6];    // 深淺混著才看得出在轉
const OPEN_MS = 600, OUT_MS = 600;
const THIN = 0.08;                      // 出場時細柱的粗細
const OUT = 0.7;                        // 結束時往外甩到幾倍
const WHITE = [255, 255, 255], BLUE = [104, 190, 255];

const rnd = (a, b)=>a + Math.random()*(b-a);
const clamp = (v)=>Math.min(1, Math.max(0, v));
const mix = (k)=>WHITE.reduce((c, w, i)=>(c<<8) | Math.round(w + (BLUE[i]-w)*k), 0);
const edge = (a)=>(Math.abs(Math.cos(a))**CORNER + Math.abs(Math.sin(a))**CORNER)**(-1/CORNER);     // 圓角方形在角度 a 的半徑

export default class Vortex
{
    // rect＝{x, y, w, h}(x、y 是中心)；tex＝spritesheet 的貼圖 key；rowH＝一排多高
    constructor(scene, cfg, {rect, tex, rowH, lit=false})
    {
        const {n=110, arcs=18, period=800, h=90, flat=0.7, fogImg, fog=225} = cfg;
        Object.assign(this, {scene, rect, rowH, h});
        this.rx = rect.w/2;
        this.ry = Math.max(rect.h/2*DEEP, this.rx*flat);
        this.orbit = this.rx*flat/this.ry;
        this.omega = Math.PI*2/period;
        this.st = {open:0, weak:1, out:0};
        this.half = Math.max(0, Math.round((rect.h/rowH - 1)/2));
        this.rows = Array.from({length:this.half*2+1}, (_, i)=>{
            const depth = rect.y + (i-this.half)*rowH + 1;
            return {box:scene.add.container(0, 0).setDepth(depth), g:scene.add.graphics().setDepth(depth)};
        });
        const make = (kind, i, base)=>{
            const pic = kind==='fog' ? {key:fogImg} : {key:tex, frame:kind==='smoke' ? 2 + i%2 : i%4 ? 0 : 1};
            const im = scene.make.image({...pic, add:false}).setVisible(false);
            if(lit) {im.setPipeline('Light2D');}
            return this._born({kind, i, base, im, row:-1}, true);
        };
        this.ps = [['fog', fogImg ? fog : 0], ['smoke', SMOKE_N], ['snow', n]].flatMap(([kind, len])=>Array.from({length:len}, (_, i)=>make(kind, i, len)));
        this.arcs = Array.from({length:arcs}, (_, i)=>this._arc({i, base:arcs}, true));
        this._update = (t, dt)=>this._tick(Math.min(dt, 50)*scene.tweens.timeScale);
        this._shutdown = ()=>this.destroy();
        scene.events.on('update', this._update);
        scene.events.once('shutdown', this._shutdown);
    }

    // mid＝從壽命中間開始(一開場就有，不要一起出現一起消失)
    _life(p, a, b, mid)
    {
        p.on = p.i < p.base*this.st.weak;
        p.life = rnd(a, b);
        p.t = mid ? Math.random()*p.life : 0;
        p.a = Math.random()*Math.PI*2;
        p.oy = rnd(-1, 1)*(1-this.orbit);
        return p;
    }

    _born(p, mid)
    {
        const {h} = this;
        if(p.kind==='fog') {return this._fog(p, mid);}
        p.smoke = p.kind==='smoke';
        this._life(p, p.smoke ? 1400 : 900, p.smoke ? 2400 : 1800, mid);
        p.r = p.smoke ? rnd(0.2, 0.95) : Math.sqrt(rnd(0.12, 1));
        p.z = p.smoke ? rnd(0.85, 1.1)*h : rnd(0, 0.75)*h;
        p.up = p.smoke ? rnd(4, 10)/1000 : rnd(20, 50)/1000;
        p.w = p.smoke ? rnd(0.25, 0.4) : rnd(0.75, 1.1);
        p.alpha = p.smoke ? rnd(0.35, 0.55) : rnd(0.75, 1);
        p.im.setVisible(false).setScale(p.smoke ? rnd(0.8, 1.2) : 1);
        return p;
    }

    // 濃淡、大小照毒霧的粒子(particle.json 的 poison-mist)
    _fog(p, mid)
    {
        this._life(p, 1500, 2500, mid);
        const [x, y] = [rnd(-1, 1), rnd(-1, 1)];        // 方形裡均勻挑一點再換成角度＋半徑，角落超出的收回圓角
        p.a = Math.atan2(y, x);
        p.r = Math.min(1, Math.hypot(x, y)/edge(p.a));
        p.w = FOG_W*rnd(0.85, 1.15);
        p.rot = Math.random()*Math.PI*2;
        p.alpha = 0.4;
        p.im.setVisible(false).setTint(FOG_TINT[Math.floor(Math.random()*FOG_TINT.length)]);
        return p;
    }

    _drift(p, turn, show)
    {
        const e = edge(p.a), k = p.t/p.life, w = this._wide();
        p.a += turn*p.w*1.24/(e*e);     // 角落掃過的面積大，轉慢一點，整片才一樣濃(1.24＝e² 的平均)
        const r = edge(p.a)*p.r*FOG_IN*w, gy = Math.sin(p.a)*r*this.rect.h/2, row = this._row(gy);
        p.im.setPosition(this.rect.x + Math.cos(p.a)*r*this.rect.w/2, this.rect.y + gy + 2)
            .setRotation(p.rot + p.a).setScale((0.75 + 0.4*k)*Math.min(1, 0.25 + 0.75*w))
            .setAlpha(p.alpha*Math.min(1, k*4, (1-k)*2)*show).setVisible(true);
        if(row!==p.row) {this.rows[row].box.add(p.im); p.row = row;}
    }

    _arc(p, mid)
    {
        this._life(p, 600, 1200, mid);
        p.len = rnd(0.5, 1)*Math.PI;
        p.r = rnd(0.6, 1);
        p.z = rnd(0.08, 0.95)*this.h;
        p.rise = rnd(3, 9);             // 每弧度往上爬幾 px，尾巴比頭低
        p.w = rnd(0.9, 1.2);
        p.big = Math.random()<0.6;
        p.alpha = rnd(0.75, 1);
        return p;
    }

    _wide() {const {open, out} = this.st; return (THIN + (1-THIN)*open)*(1 + OUT*out);}

    // 上面略寬
    _at({r, oy}, a, z)
    {
        const k = this._wide()*(0.92 + 0.2*z/this.h), gy = (oy + Math.sin(a)*r*this.orbit)*k*this.ry;
        return {x:this.rect.x + Math.cos(a)*r*Math.sqrt(1-oy*oy)*k*this.rx, y:this.rect.y + gy - z, row:this._row(gy)};
    }

    _row(gy) {return Math.min(this.half*2, Math.max(0, Math.round(gy/this.rowH) + this.half));}

    _tick(dt)
    {
        const {weak, out} = this.st, turn = this.omega*(0.5 + 0.5*weak)*dt;
        const show = (1-out)*(0.6 + 0.4*weak);
        for(const p of this.ps)
        {
            p.t += dt;
            if(p.t>=p.life) {this._born(p);}
            if(!p.on) {continue;}
            if(p.kind==='fog') {this._drift(p, turn, show); continue;}
            p.a += turn*p.w;
            p.z += p.up*dt;
            const k = p.t/p.life, {x, y, row} = this._at(p, p.a, p.z);
            const top = p.smoke ? 1 : clamp((1.2 - p.z/this.h)*3);
            p.im.setPosition(Math.round(x), Math.round(y)).setAlpha(p.alpha*Math.min(1, k*5, (1-k)*4)*top*show).setVisible(true);
            if(row!==p.row) {this.rows[row].box.add(p.im); p.row = row;}
        }
        this.rows.forEach(r=>r.g.clear());
        for(const p of this.arcs)
        {
            p.t += dt;
            if(p.t>=p.life) {this._arc(p);}
            p.a += turn*p.w;
            p.z += p.rise*turn*0.3;
            if(p.on) {this._drawArc(p, show);}
        }
    }

    // 一格格實心方塊(對齊整數 px)：頭粗亮白、尾細轉藍淡掉；轉到後面比較暗
    _drawArc(p, show)
    {
        const life = p.t/p.life, base = p.alpha*Math.min(1, life*6, (1-life)*4)*show;
        const n = Math.max(2, Math.ceil(p.len*p.r*this.rx*this._wide()/1.2));
        let last;
        for(let j=0; j<=n; j++)
        {
            const k = j/n, a = p.a - k*p.len, z = p.z - k*p.len*p.rise;
            if(z<2) {break;}
            const {x, y, row} = this._at(p, a, z), front = 0.5 + 0.5*Math.sin(a);
            const s = k<0.35 && p.big ? 3 : k<0.75 ? 2 : 1;
            const [px, py] = [Math.round(x/s)*s, Math.round(y/s)*s], key = `${px},${py}`;
            if(key===last) {continue;}
            last = key;
            this.rows[row].g.fillStyle(mix(clamp(Math.max(k*1.1 - 0.15, (1-front)*0.6))), base*(1-k)**0.5*(0.5 + 0.5*front)*clamp((1.12 - z/this.h)*4)).fillRect(px, py, s, s);
        }
    }

    _tween(props, duration, ease) {return new Promise(res=>{this.scene.tweens.add({targets:this.st, ...props, duration, ease, onComplete:res});});}

    // 細柱從中心撐開
    start() {return this._tween({open:1}, OPEN_MS, 'Cubic.Out');}

    weaken(k, ms) {this._tween({weak:k}, ms, 'Linear');}

    // 往外甩散
    end() {return this._tween({out:1}, OUT_MS, 'Quad.Out');}

    destroy()
    {
        if(this.dead) {return;}
        this.dead = true;
        this.scene.events.off('update', this._update);
        this.scene.events.off('shutdown', this._shutdown);
        this.scene.tweens?.killTweensOf(this.st);
        this.ps.forEach(p=>p.im.destroy());
        this.rows.forEach(r=>{r.box.destroy(); r.g.destroy();});
        this.ps = [];
        this.arcs = [];
        this.rows = [];
    }
}
