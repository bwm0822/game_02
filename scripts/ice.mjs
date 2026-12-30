// 冰封的頂替圖(textures/fx/，src/core/icecage.js 用)：fx-ice-spike＝單根冰柱 5 格(前 3 格高、後 2 格矮胖，底邊貼齊格子下緣、不透明)、
// fx-ice-bits＝碎冰 4 格、fx-ice-ring＝腳下的霜圈。之後換成手繪圖：同檔名、同尺寸蓋掉就好(蓋掉後別再跑這支)
// 重跑結果一樣：node scripts/ice.mjs，之後跑 node scripts/textures.js
import sharp from 'sharp'
import fs from 'fs'

const OUT = 'public/assets/textures/fx/';
const PX = 2;       // 一個像素塊畫成 2×2
const C = {line:[30,84,140], dark:[74,152,214], mid:[126,200,243], light:[188,234,255], hi:[250,255,255]};
const hash = (x, y)=>{const s = Math.sin(x*127.1 + y*311.7 + 7.3)*43758.5453; return s - Math.floor(s);};

// cells：每格 (x, y)=>[r,g,b,a]|null，座標是像素塊
async function sheet(name, w, h, cells)
{
    const W = w*PX*cells.length, H = h*PX, buf = Buffer.alloc(W*H*4);
    cells.forEach((f, n)=>{
        for(let y=0; y<h; y++)
        {
            for(let x=0; x<w; x++)
            {
                const c = f(x, y);
                if(!c) {continue;}
                for(let i=0; i<PX*PX; i++) {buf.set([c[0], c[1], c[2], c[3] ?? 255], ((y*PX + Math.floor(i/PX))*W + (n*w+x)*PX + i%PX)*4);}
            }
        }
    });
    await sharp(buf, {raw:{width:W, height:H, channels:4}}).png().toFile(`${OUT}${name}.png`);
    if(cells.length>1) {fs.writeFileSync(`${OUT}${name}_sheet.json`, `{"w": ${w*PX}, "h": ${h*PX}}\n`);}
    console.log(`${name}.png ${W}x${H}`);
}

// 內部上色、外圈描邊
const outlined = (inside, line, color)=>(x, y)=>{
    if(!inside(x, y)) {return null;}
    return [[1,0],[-1,0],[0,-1]].some(([a, b])=>!inside(x+a, y+b)) ? line : color(x, y);
};

// 一根冰柱：總高 H、底寬 W、尖端偏 tip、肩膀(開始收尖)在上面幾成
const spike = ({H, W, tip, sh, ridge})=>{
    const top = 64 - H, at = (y)=>{
        const t = (y - top)/H;
        if(t<0) {return null;}
        const k = t<sh ? t/sh : 1, half = W/2*(k<1 ? k : 1 - 0.12*(t-sh)/(1-sh));
        return {c:16 + tip*(1-k), half, t, k};
    };
    const inside = (x, y)=>{const e = y<64 && at(y); return !!e && Math.abs(x + 0.5 - e.c) <= Math.max(0.5, e.half);};
    const color = (x, y)=>{
        const e = at(y), u = (x + 0.5 - e.c)/Math.max(1, e.half);      // −1 左緣 ～ 1 右緣
        const r = ridge*e.k;
        if(Math.abs(e.k<1 ? y - top - sh*H + 1 : 9) < 1 && u>r) {return C.light;}      // 肩膀的稜線
        if(u < r - 0.45) {return (x + y)%11===0 ? C.hi : C.light;}
        if(u < r) {return hash(x, Math.floor(y/9))>0.86 ? C.light : C.mid;}
        if(u < r + 0.18) {return C.hi;}                     // 中間的亮稜
        return (x - y + 640)%13===0 ? C.mid : C.dark;
    };
    return outlined(inside, C.line, color);
};

await sheet('fx-ice-spike', 32, 64, [
    {H:62, W:19, tip:-1.5, sh:0.26, ridge:0.05},
    {H:60, W:17, tip:2,    sh:0.34, ridge:-0.1},
    {H:61, W:21, tip:0.5,  sh:0.2,  ridge:0.2},
    {H:42, W:17, tip:-2,   sh:0.5,  ridge:0},
    {H:36, W:20, tip:2,    sh:0.55, ridge:0.1},
].map(spike));

// 碎冰：三角、菱形、長片、小塊
const tri = (pts)=>(x, y)=>{
    const s = pts.map(([ax, ay], i)=>{const [bx, by] = pts[(i+1)%pts.length]; return (bx-ax)*(y+0.5-ay) - (by-ay)*(x+0.5-ax);});
    return s.every(v=>v>=0) || s.every(v=>v<=0);
};
const bit = (pts)=>outlined(tri(pts), C.dark, (x, y)=>x + y < 7 ? C.hi : x + y < 9 ? C.light : C.mid);
await sheet('fx-ice-bits', 8, 8, [
    [[1,7],[4,0],[7,6]], [[4,0],[7,4],[4,8],[1,4]], [[0,6],[5,0],[7,2],[3,8]], [[2,2],[6,2],[6,6],[2,6]],
].map(bit));

// 霜圈：扁橢圓，邊緣往外長刺，外濃內淡
await sheet('fx-ice-ring', 48, 24, [(x, y)=>{
    const [u, v] = [(x+0.5-24)/23, (y+0.5-12)/11.5], d = Math.hypot(u, v), a = Math.atan2(v, u);
    const rim = 0.74 + 0.24*Math.pow(Math.abs(Math.cos(a*6.5)), 3) - 0.08*hash(Math.floor(a*9), 3);
    if(d>rim) {return null;}
    if(d>rim-0.13) {return [...C.hi, 235];}
    if(hash(x, y)>0.93) {return [...C.hi, 220];}
    return [...(d>0.35 ? C.light : C.mid), Math.round((150 + 80*d)/20)*20];
}]);
