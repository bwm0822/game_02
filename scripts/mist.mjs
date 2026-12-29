// 程式產生的霧圖(textures/fx/)：fx-mist＝白色霧團(粒子用，顏色靠 tint)、fx-poison-ground＝毒霧的地面底色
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
