//--------------------------------------------------
// 類別 : 旋轉的雪暴(fx.json 的 zone.vortex，ZoneFx 用)
// 功能 :
//  雪點／風痕／雪花繞著範圍中心轉：每片記著地面上的角度＋半徑(0～1，1＝範圍邊緣)＋離地高度，畫在 地面位置 − 高度
//  一排(一格高)一個 container、depth＝那排格子中心 y+1，轉到哪一排就搬進哪個 container：轉到角色後面被擋住、轉到前面蓋過角色
//  cfg(都選填)：img(spritesheet，格子順序 雪點、風痕、雪花)／n 穩定時的雪點數／period 外圈轉一圈 ms／flat 上下壓扁／h 最高離地 px／gust 揚起時再多幾倍
//  gust＝揚起程度 0～1(出場、有人受傷時衝到 1 再退)；weak＝快結束時剩幾成
//--------------------------------------------------

const DOT = 0, WIND = 1, FLAKE = 2;
const ARC_R = 60;           // 風痕圖畫的是半徑 60 的弧，縮成 r/60 剛好貼著半徑 r 的圓
const WIND_N = 0.2, FLAKE_N = 0.12;    // 風痕、雪花＝雪點數的幾成
const GROW_MS = 600, HOLD_MS = 400, SETTLE_MS = 700;   // 出場：從中心捲開 → 撐著 → 退到穩定
const GUST_MS = 120, GUST_OUT_MS = 420;
const SCATTER = 70;         // 結束時往外甩幾 px

const rnd = (a, b)=>a + Math.random()*(b-a);

export default class Vortex
{
    // rect＝{x, y, w, h}(x、y 是中心)；tex＝spritesheet 的貼圖 key；rowH＝一排多高
    constructor(scene, cfg, {rect, tex, rowH, lit=false})
    {
        const {n=110, period=2600, flat=0.85, h=44, gust=0.8} = cfg;
        Object.assign(this, {scene, rect, rowH, period, h, more:gust});
        this.rx = rect.w/2;
        this.ry = rect.h/2*flat;
        this.st = {grow:0, gust:1, weak:1, out:0};
        this.half = Math.max(0, Math.round((rect.h/rowH - 1)/2));
        this.rows = Array.from({length:this.half*2+1}, (_, i)=>scene.add.container(0, 0).setDepth(rect.y + (i-this.half)*rowH + 1));
        this.ps = [];
        // 揚起時多出來的那幾片平常藏著
        [[DOT, n], [WIND, n*WIND_N], [FLAKE, n*FLAKE_N]].forEach(([kind, base])=>{
            const max = Math.ceil(base*(1+gust));
            for(let i=0; i<max; i++) {this.ps.push(this._make(kind, i, base, tex, lit));}
        });
        this._update = (t, dt)=>this._tick(Math.min(dt, 50)*scene.tweens.timeScale);
        this._shutdown = ()=>this.destroy();
        scene.events.on('update', this._update);
        scene.events.once('shutdown', this._shutdown);
    }

    _make(kind, i, base, tex, lit)
    {
        const im = this.scene.make.image({key:tex, frame:kind, add:false}).setVisible(false);
        if(lit) {im.setPipeline('Light2D');}
        const p = {kind, i, base, im, row:-1};
        this._born(p);
        p.t = Math.random()*p.life;     // 錯開，不要一起出現一起消失
        return p;
    }

    _born(p)
    {
        p.on = p.i < p.base*(1 + this.more*this.st.gust)*this.st.weak;
        p.t = 0;
        p.life = p.kind===WIND ? rnd(500, 900) : rnd(1100, 2200);
        p.a = Math.random()*Math.PI*2;
        p.r = p.kind===WIND ? rnd(0.3, 1) : Math.sqrt(rnd(0.01, 1));    // 開根號＝面積均勻，不會都擠在中心
        p.z = rnd(p.kind===WIND ? 4 : 0, this.h);
        p.spin = rnd(-0.004, 0.004);
        p.size = p.kind===DOT ? rnd(0.5, 1) : p.kind===FLAKE ? rnd(0.5, 0.9) : 1;
        p.alpha = p.kind===WIND ? rnd(0.45, 0.8) : rnd(0.7, 1);
        p.im.setAlpha(0).setVisible(false);
    }

    _tick(dt)
    {
        const {grow, gust, weak, out} = this.st;
        const speed = Math.PI*2/this.period*(1 + 1.4*gust)*(0.4 + 0.6*weak)*(1 - 0.6*out);
        for(const p of this.ps)
        {
            p.t += dt;
            if(p.t>=p.life)
            {
                if(out>0) {p.on = false; p.im.setVisible(false); continue;}     // 收尾中不補新的
                this._born(p);
            }
            p.a += speed*(1.5 - 0.5*p.r)*dt;    // 裡面轉得比外面快
            if(!p.on) {continue;}
            const r = p.r*grow, cos = Math.cos(p.a), sin = Math.sin(p.a), {im} = p;
            const gx = cos*(r*this.rx + out*SCATTER), gy = sin*(r*this.ry + out*SCATTER*this.ry/this.rx);
            im.setPosition(this.rect.x + gx, this.rect.y + gy - p.z*grow*(1-out));
            const k = p.t/p.life;
            im.setAlpha(p.alpha*Math.min(1, k*5, (1-k)*4)*(1-out)).setVisible(true);
            if(p.kind===WIND)
            {
                im.setRotation(Math.atan2(cos*this.ry, -sin*this.rx)).setScale(Math.max(0.05, r*this.rx/ARC_R));
            }
            else {im.setScale(p.size); if(p.kind===FLAKE) {im.rotation += p.spin*dt;}}
            const row = Math.min(this.half*2, Math.max(0, Math.round(gy/this.rowH) + this.half));
            if(row!==p.row) {this.rows[row].add(im); p.row = row;}
        }
    }

    _tween(props, duration, ease='Sine.Out') {return new Promise(res=>{this.scene.tweens.add({targets:this.st, ...props, duration, ease, onComplete:res});});}

    // 從中心捲開、又濃又快，之後自己退到穩定(不用等)
    start()
    {
        this._tween({grow:1}, GROW_MS);
        this.scene.tweens.add({targets:this.st, gust:0, delay:HOLD_MS, duration:SETTLE_MS, ease:'Sine.InOut'});
    }

    // 有人受傷：揚一下；同一回合打到好幾個人只揚一次
    gust()
    {
        if(this.dead || this.st.out>0 || this._gusting) {return;}
        this._gusting = true;
        const st = this.st, from = st.gust;
        this.scene.tweens.addCounter({from, to:1, duration:GUST_MS, onUpdate:tw=>{st.gust = Math.max(st.gust, tw.getValue());},
            onComplete:()=>{
                if(this.dead) {return;}
                this.ps.forEach(p=>{if(!p.on) {this._born(p); p.t = 0;}});      // 藏著的馬上補出來，不等各自一輪
                this.scene.tweens.add({targets:st, gust:0, duration:GUST_OUT_MS, ease:'Sine.In', onComplete:()=>{this._gusting = false;}});
            }});
    }

    weaken(k, ms) {this._tween({weak:k}, ms);}

    // 往外甩開、落下、淡掉
    end(ms) {return this._tween({out:1}, ms, 'Quad.Out');}

    destroy()
    {
        if(this.dead) {return;}
        this.dead = true;
        this.scene.events.off('update', this._update);
        this.scene.events.off('shutdown', this._shutdown);
        this.scene.tweens?.killTweensOf(this.st);
        this.ps.forEach(p=>p.im.destroy());
        this.rows.forEach(c=>c.destroy());
        this.ps = [];
        this.rows = [];
    }
}
