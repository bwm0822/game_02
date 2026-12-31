import {luckRate} from './level.js'

//--------------------------------------------------
// 釣魚拉竿的 bar(docs/fishing.md §1c)：浮標左右來回跑、中間的有效區越縮越小，點的時候浮標在有效區裡＝釣到
//  規則 FishMeter 是純的；FishBar 負責畫(世界座標)、收點擊
//--------------------------------------------------
// item.json fish.bar 沒寫的欄位：zone 有效區起始寬度(整條的幾成)、time 多久縮到 0 ms、sweep 浮標跑一趟 ms、wild 亂度 0～1(速度忽快忽慢)
const DEF = {zone:0.35, time:4000, sweep:850, wild:0.3};
const ZONE_MAX = 0.8;
const GRACE = 250;      // 剛出現時點了不算 ms(點 ❗ 的連點)
export const FLASH = 200;   // 結果停給玩家看多久 ms

const W = 96, H = 10, EDGE = 6;
const COLOR = {frame:0x3a2616, back:0x1c140e, zone:0x58b848, hit:0xa8ff80, miss:0xe04030};

// 魚的 bar＋魚竿倍率(rod.zone)＋幸運
export const barSpec = (bar, rod, luk)=>{
    const s = {...DEF, ...bar};
    return {...s, zone:luckRate(s.zone*(rod?.zone ?? 1), luk, ZONE_MAX)};
};

export class FishMeter
{
    constructor(spec, phase=Math.random()*Math.PI*2)
    {
        Object.assign(this, {spec, phase, t:0, pos:0, dir:1});
    }

    get width() {return this.spec.zone * Math.max(0, 1 - this.t/this.spec.time);}
    get over() {return this.t >= this.spec.time;}
    get inZone() {return !this.over && Math.abs(this.pos - 0.5) <= this.width/2;}

    // 一定跑到底才回頭；亂度只改快慢
    step(ms)
    {
        const {sweep, wild} = this.spec;
        this.t += ms;
        const k = 1 + wild*(0.6*Math.sin(this.t/190 + this.phase) + 0.4*Math.sin(this.t/83 + this.phase*2));
        let p = this.pos + this.dir*k*ms/sweep;
        while(p < 0 || p > 1) {p = p < 0 ? -p : 2 - p; this.dir = -this.dir;}
        this.pos = p;
    }
}

export class FishBar
{
    // at()＝bar 中心的世界座標；result：true 釣到／false 沒中或縮完／null 被中斷
    constructor(scene, spec, at)
    {
        this.scene = scene;
        this.meter = new FishMeter(spec);
        this._at = at;
        this._g = scene.add.graphics().setDepth(Infinity);
        this.result = new Promise((res)=>{this._res = res;});
        this._last = scene.time.now;
        this._draw();
    }

    tick()
    {
        const now = this.scene.time.now;
        if(!this.done)
        {
            this.meter.step(now - this._last);
            if(this.meter.over) {this.end(false);}
        }
        this._last = now;
        this._draw();
    }

    click()
    {
        if(!this.done && this.meter.t >= GRACE) {this.end(this.meter.inZone);}
    }

    end(ok)
    {
        if(this.done) {return;}
        this.done = true;
        this.ok = ok;
        this._res(ok);
        this._draw();
    }

    destroy()
    {
        this.end(null);
        this._g.destroy();
    }

    _draw()
    {
        const {_g:g, meter:m} = this, v = this.scene.cameras.main.worldView, {x, y} = this._at();
        // 貼著畫面邊緣時往裡面擠
        const cx = v.width ? Phaser.Math.Clamp(x, v.x + W/2 + EDGE, v.right - W/2 - EDGE) : x;
        const cy = v.height ? Phaser.Math.Clamp(y, v.y + H/2 + EDGE, v.bottom - H/2 - EDGE) : y;
        const w = m.width*W, px = (m.pos - 0.5)*W;
        g.setPosition(cx, cy).clear()
         .fillStyle(COLOR.frame, 1).fillRoundedRect(-W/2 - 4, -H/2 - 2, W + 8, H + 4, 4)
         .fillStyle(this.done && !this.ok ? COLOR.miss : COLOR.back, 1).fillRect(-W/2, -H/2, W, H);
        if(w > 0) {g.fillStyle(this.ok ? COLOR.hit : COLOR.zone, 1).fillRect(-w/2, -H/2, w, H);}
        g.fillStyle(0xffffff, 1).fillRect(px - 0.5, -H/2 - 2, 1, H + 4)
         .fillCircle(px, 0, 4).fillStyle(0xe03030, 1).fillCircle(px, -1, 3);
    }
}
