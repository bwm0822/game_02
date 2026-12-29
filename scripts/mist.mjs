// 程式產生的霧、雪圖(textures/fx/)：fx-frost-ground＝暴風雪的地面霜、fx-snow-bits＝漩渦的 雪點／風痕／雪花(64×32 三格，照 fx-snow-bits_sheet.json)、
// fx-mist＝白色霧團(粒子用，顏色靠 tint)、fx-poison-ground＝毒霧的地面底色
// 重跑結果一樣(固定種子)：node scripts/mist.mjs，之後跑 node scripts/textures.js
import sharp from 'sharp'

const OUT = 'public/assets/textures/fx/';
const smooth = (t)=>t*t*(3-2*t);
const clamp = (v)=>Math.min(1, Math.max(0, v));

const hash = (x, y)=>{const s = Math.sin(x*127.1 + y*311.7 + 7.3)*43758.5453; return s - Math.floor(s);};
function noise(x, y)
{
    const [ix, iy] = [Math.floor(x), Math.floor(y)], [u, v] = [smooth(x-ix), smooth(y-iy)];
    const mix = (a, b, t)=>a + (b-a)*t;
    return mix(mix(hash(ix,iy), hash(ix+1,iy), u), mix(hash(ix,iy+1), hash(ix+1,iy+1), u), v);
}
const fbm = (x, y)=>(noise(x,y)*4 + noise(x*2,y*2)*2 + noise(x*4,y*4))/7;

// alpha(x, y)＝像素中心的不透明度 0～1
async function draw(name, S, [r,g,b], alpha)
{
    const buf = Buffer.alloc(S*S*4);
    for(let y=0; y<S; y++)
    {
        for(let x=0; x<S; x++) {buf.set([r, g, b, Math.round(clamp(alpha(x+0.5, y+0.5))*255)], (y*S+x)*4);}
    }
    await sharp(buf, {raw:{width:S, height:S, channels:4}}).png().toFile(`${OUT}${name}.png`);
    console.log(`${name}.png ${S}x${S}`);
}

// 霧團：半徑被雜訊推凹凸，內部再乘一層濃淡
await draw('fx-mist', 64, [255,255,255], (x, y)=>{
    const d = Math.hypot(x-32, y-32)/32;
    const edge = clamp((1 - d - 0.4*fbm(x/11, y/11))/0.45);
    return smooth(edge)*(0.45 + 0.55*clamp((fbm(x/8+20, y/8+20)-0.25)*2));
});

// 地面底色：48px 給 32px 的格子，邊緣 16px 漸層剛好跟鄰格互補，拼起來均勻、只有最外圈是柔的
const side = (v)=>smooth(clamp((24 - Math.abs(v-24))/16));
await draw('fx-poison-ground', 48, [104,168,44], (x, y)=>side(x)*side(y));

// 霜：同一套互補邊緣，裡面撒冰晶紋(雜訊等高線附近亮)
await draw('fx-frost-ground', 48, [214,238,252], (x, y)=>{
    const v = fbm(x/7+40, y/7+40), vein = clamp(1 - Math.abs(v-0.5)/0.05);
    return side(x)*side(y)*(0.62 + 0.38*vein);
});

// 漩渦的三格：雪點(中心)、半徑 60 的弧(頭在右、尾巴淡掉，弧頂在格子中心)、六角雪花
{
    const W = 64, H = 32, R = 60, buf = Buffer.alloc(W*3*H*4);
    const seg = (px, py, ax, ay, bx, by)=>{
        const t = clamp(((px-ax)*(bx-ax)+(py-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2));
        return Math.hypot(px-ax-t*(bx-ax), py-ay-t*(by-ay));
    };
    const arms = Array.from({length:6}, (_, i)=>i*Math.PI/3 + Math.PI/6).flatMap(a=>{
        const at = (r, b=a)=>[Math.cos(b)*r, Math.sin(b)*r], [mx, my] = at(4);
        return [[0, 0, ...at(7)], ...[-0.9, 0.9].map(d=>[mx, my, mx+Math.cos(a+d)*2.6, my+Math.sin(a+d)*2.6])];
    });
    const cells = [
        [(x, y)=>smooth(clamp((3.2 - Math.hypot(x, y))/2)), [255,255,255]],
        [(x, y)=>{
            const a = Math.atan2(x, R-y), k = clamp((a + 0.5)/1);      // k：尾 0 → 頭 1
            if(Math.abs(a) > 0.5) {return 0;}
            const w = 0.4 + 1.5*k;
            return smooth(clamp((w - Math.abs(Math.hypot(x, R-y)-R))/1 + 0.3))*k*clamp((1-k)*8);
        }, [236,247,255]],
        [(x, y)=>clamp(1.2 - Math.min(...arms.map(s=>seg(x, y, ...s)))), [225,244,255]],
    ];
    cells.forEach(([f, rgb], n)=>{
        for(let y=0; y<H; y++)
        {
            for(let x=0; x<W; x++) {buf.set([...rgb, Math.round(clamp(f(x+0.5-W/2, y+0.5-H/2))*255)], (y*W*3+n*W+x)*4);}
        }
    });
    await sharp(buf, {raw:{width:W*3, height:H, channels:4}}).png().toFile(`${OUT}fx-snow-bits.png`);
    console.log('fx-snow-bits.png');
}
