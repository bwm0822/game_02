// UI 皮膚(深色木頭皮革＋黃銅細邊)的九宮格圖：textures/ui/skin-*.png，src/ui/skin.js 用(邊寬、中間重複或拉伸寫在那裡)
// 調顏色／粗細改這裡重跑：node scripts/uiskin.mjs，之後跑 node scripts/textures.js；換成手繪圖＝同檔名、同尺寸、同邊寬蓋掉(蓋掉後別再跑這支)
import sharp from 'sharp'
import fs from 'fs'

const OUT = 'public/assets/textures/ui/';
fs.mkdirSync(OUT, {recursive:true});

const hex = (h)=>[h>>16 & 255, h>>8 & 255, h & 255];
const mix = (a, b, t)=>a.map((v, i)=>v + (b[i]-v)*t);
const mul = (c, k)=>c.map(v=>Math.max(0, Math.min(255, v*k)));
const hash = (x, y)=>{const s = Math.sin(x*127.1 + y*311.7 + 7.3)*43758.5453; return s - Math.floor(s);};
// 週期 P 的平滑雜訊(可無縫重複)
const noise = (x, y, cx, cy, P)=>{
    const nx = P/cx, ny = P/cy, u = x/cx, v = y/cy, i = Math.floor(u), j = Math.floor(v);
    const s = (t)=>t*t*(3-2*t), fu = s(u-i), fv = s(v-j), m = (a, n)=>((a%n)+n)%n;
    const h = (a, b)=>hash(m(a, nx)+cx*31, m(b, ny)+cy*17);
    return (h(i,j)*(1-fu)+h(i+1,j)*fu)*(1-fv) + (h(i,j+1)*(1-fu)+h(i+1,j+1)*fu)*fv;
};

const C = {line:hex(0x120a06), brassD:hex(0x6d4c20), brass:hex(0xb08439), brassL:hex(0xf0cf86),
    wood:hex(0x4a2e1e), leather:hex(0x3a2519), slot:hex(0x1d130d), btn:hex(0x5a3a25)};

async function png(name, W, H, f)
{
    const buf = Buffer.alloc(W*H*4);
    for(let y=0; y<H; y++) for(let x=0; x<W; x++)
    {
        const c = f(x, y);
        if(c) {buf.set([c[0], c[1], c[2], c[3] ?? 255].map(v=>Math.round(v)), (y*W+x)*4);}
    }
    await sharp(buf, {raw:{width:W, height:H, channels:4}}).png().toFile(`${OUT}skin-${name}.png`);
}
const edge = (x, y, W, H)=>Math.min(x, y, W-1-x, H-1-y);
const upper = (x, y, W, H)=>Math.min(x, y) <= Math.min(W-1-x, H-1-y);     // 左上半＝受光
const chamfer = (x, y, W, H)=>Math.min(x, W-1-x) + Math.min(y, H-1-y);    // 離角落多遠(切角用)

// 面板 112：邊 24、中間 64 可重複。深框木條 → 黃銅線 → 皮革底
const P = 112;
await png('panel', P, P, (x, y)=>{
    const e = edge(x, y, P, P), lit = upper(x, y, P, P), k = chamfer(x, y, P, P);
    if(k<3) {return null;}
    const grain = noise(x, y, 32, 2, 64)*0.6 + noise(x, y, 16, 1, 64)*0.4;
    const pore = noise(x, y, 4, 4, 64)*0.5 + noise(x, y, 2, 2, 64)*0.5;
    // 四角鉚釘
    const cx = Math.min(x, P-1-x), cy = Math.min(y, P-1-y);
    const dx = (x<P/2 ? cx : -cx) - (x<P/2 ? 9 : -9), dy = (y<P/2 ? cy : -cy) - (y<P/2 ? 9 : -9), d = Math.hypot(dx, dy);
    if(e===0 || k===3) {return C.line;}
    if(d<4.6)
    {
        if(d>3.6) {return C.line;}
        const s = (-dx-dy)/6;
        return s>0.45 ? C.brassL : mix(C.brassD, C.brass, Math.max(0, Math.min(1, 0.55+s)));
    }
    if(e===1) {return lit ? C.brass : C.brassD;}
    if(e<7) {return mul(C.wood, (lit ? 1.18 : 0.86)*(0.86 + 0.28*grain));}
    if(e===7) {return C.line;}
    if(e===8) {return lit ? C.brassD : C.brass;}
    const shade = e<18 ? 0.72 + 0.28*(e-9)/9 : 1;
    return mul(C.leather, shade*(0.9 + 0.2*pore));
});

// 凹槽類：外暗線、上緣內陰影、下緣反光
const sunk = (S, base, rim, glow=0)=>(x, y)=>{
    const e = edge(x, y, S, S), lit = upper(x, y, S, S);
    if(chamfer(x, y, S, S)<2) {return null;}
    if(e===0) {return C.line;}
    if(e===1) {return lit ? mul(rim, 0.72) : rim;}
    if(e===2) {return mul(base, 0.45);}
    const t = Math.max(0, 1 - (Math.min(x, y)-3)/6);
    const g = glow ? glow*Math.max(0, 1 - (e-3)/7) : 0;
    return mix(mul(base, 1 - 0.45*t), C.brassL, g);
};
const S = 48, rim = hex(0x7a5a2c);
// 道具格 80：暖灰褐底＋中間微光
const lit80 = (base, rim, g)=>{const f = sunk(80, base, rim); return (x, y)=>{
    const c = f(x, y); if(!c || edge(x, y, 80, 80)<3) {return c;}
    const d = Math.hypot(x-39.5, y-39.5)/40;
    return mix(c, hex(0xd9bf98), g*Math.pow(Math.max(0, 1-d), 1.3));
};};
await png('slot', 80, 80, lit80(hex(0x5c4c3e), rim, 0.42));
await png('slot-over', 80, 80, lit80(hex(0x7a6449), C.brassL, 0.5));
await png('slot-drag', 80, 80, lit80(hex(0x4d6540), hex(0x9cc070), 0.35));
await png('slot-bad', 80, 80, lit80(hex(0x70382f), hex(0xc4604a), 0.3));
await png('slot-off', 80, 80, lit80(hex(0x35291f), hex(0x4a3a27), 0.08));
// 選中的格子(快捷欄選了技能、製作清單選了配方)
await png('slot-sel', 80, 80, lit80(hex(0x6e4a2a), hex(0xffd35c), 0.6));
await png('page', S, S, sunk(S, hex(0x2b1b12), rim));
await png('inset', S, S, sunk(S, C.slot, hex(0x5b4322)));

// 只有框(透明底)：一條暗黃銅線＋內側淡陰影
await png('frame', S, S, (x, y)=>{
    const e = edge(x, y, S, S);
    if(chamfer(x, y, S, S)<2) {return null;}
    return e===0 ? [...C.line, 200] : e===1 ? hex(0x7a5a2c) : [0, 0, 0, e===2 ? 110 : 45];
});

// 小彈窗(資訊框、右鍵選單、訊息)：黃銅線＋皮革底，沒有木框跟鉚釘
await png('popup', S, S, (x, y)=>{
    const e = edge(x, y, S, S), lit = upper(x, y, S, S), k = chamfer(x, y, S, S);
    if(k<2) {return null;}
    if(e===0 || k===2) {return C.line;}
    if(e===1) {return lit ? C.brass : C.brassD;}
    if(e===2) {return C.line;}
    return mul(hex(0x2b1b12), e<8 ? 0.75 + 0.05*(e-3) : 1);
});

// 按鈕：凸起
const raised = (base, r1, r2)=>(x, y)=>{
    const W = 40, e = edge(x, y, W, W), lit = upper(x, y, W, W), k = chamfer(x, y, W, W);
    if(k<3) {return null;}
    if(e===0 || k===3) {return C.line;}
    if(e===1 || k===4) {return lit ? r1 : r2;}
    if(e===2) {return lit ? mul(base, 1.5) : mul(base, 0.6);}
    return mul(base, 1.14 - 0.34*y/W);
};
await png('btn', 40, 40, raised(C.btn, C.brass, C.brassD));
await png('btn-over', 40, 40, raised(hex(0x80552f), C.brassL, C.brass));

// 血條外框(中間透明，上半亮、下半暗)
await png('bar', 32, 24, (x, y)=>{
    const e = edge(x, y, 32, 24);
    if(chamfer(x, y, 32, 24)<2) {return null;}
    if(e===0) {return C.line;}
    if(e===1) {return y<12 ? C.brass : C.brassD;}
    if(e===2) {return [...C.line, 230];}
    return y<9 ? [255, 235, 210, 60-(y-3)*5] : y>14 ? [0, 0, 0, (y-14)*14] : [0, 0, 0, 0];
});
console.log(`已產生 ${OUT}skin-*.png`);
