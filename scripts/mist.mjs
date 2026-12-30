// 程式產生的霧、雪、焦痕圖(textures/fx/)：fx-scorch／fx-scorch-glow＝火牆燒過的焦痕、餘燼、fx-vortex-bits＝漩渦的 小雪點／大雪點／雪煙／雪煙(48×48 四格，照 fx-vortex-bits_sheet.json)、
// fx-mist＝白色霧團(粒子用，顏色靠 tint)、fx-poison-ground＝毒霧的地面底色
// fx-meteor-rock＝從 fx-meteor.png 切出來、不帶火的石頭(流星雨)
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

// alpha(x, y)＝像素中心的不透明度 0～1；顏色也可以是 (x, y)=>[r,g,b]
async function draw(name, S, rgb, alpha)
{
    const buf = Buffer.alloc(S*S*4);
    for(let y=0; y<S; y++)
    {
        for(let x=0; x<S; x++) {buf.set([...(typeof rgb==='function' ? rgb(x+0.5, y+0.5) : rgb), Math.round(clamp(alpha(x+0.5, y+0.5))*255)], (y*S+x)*4);}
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

// 火牆的焦痕：拼法同毒霧的底色，邊緣被雜訊咬得不整齊；餘燼只有零星幾點
{
    const at = (v)=>Math.floor(v/1.5)*1.5+0.75;
    const burnt = (x, y)=>side(x)*side(y)*clamp(0.1 + 1.6*fbm(at(x)/5+40, at(y)/5+40));
    await draw('fx-scorch', 48, (x, y)=>{const k = fbm(at(x)/3+9, at(y)/3+9); return [30+22*k, 22+15*k, 18+10*k];}, (x, y)=>Math.round(0.8*burnt(at(x), at(y))*6)/6);
    await draw('fx-scorch-glow', 48, (x, y)=>hash(at(x)+3, at(y))>0.5 ? [255,150,50] : [235,80,20], (x, y)=>{
        const h = hash(at(x), at(y)+11);
        return burnt(at(x), at(y))>0.4 && h>0.9 ? 0.55+0.45*hash(at(x)+7, at(y)) : 0;
    });
}

// 漩渦的四格：小雪點 2px、大雪點 3px 十字、兩團雪煙(2px 一格、濃淡分 4 階，跟像素弧線搭)
{
    const S = 48, N = 4, buf = Buffer.alloc(S*N*S*4);
    const smoke = (o)=>(x, y)=>{
        const [bx, by] = [Math.floor(x/2)*2+1, Math.floor(y/2)*2+1];
        const d = Math.hypot(bx/23, by/15) + 0.7*(fbm(bx/9+o, by/9+o) - 0.5);
        return Math.round(smooth(clamp((1-d)*1.5))*4)/4*0.8;
    };
    const cells = [
        [(x, y)=>Math.abs(x)<1 && Math.abs(y)<1 ? 1 : 0, [255,255,255]],
        [(x, y)=>{const [a, b] = [Math.abs(Math.floor(x)), Math.abs(Math.floor(y))]; return a+b===0 ? 1 : a+b===1 ? 0.75 : 0;}, [240,250,255]],
        [smoke(80), [222,234,248]],
        [smoke(120), [222,234,248]],
    ];
    cells.forEach(([f, rgb], n)=>{
        for(let y=0; y<S; y++)
        {
            for(let x=0; x<S; x++) {buf.set([...rgb, Math.round(clamp(f(x+0.5-S/2, y+0.5-S/2))*255)], (y*S*N+n*S+x)*4);}
        }
    });
    await sharp(buf, {raw:{width:S*N, height:S, channels:4}}).png().toFile(`${OUT}fx-vortex-bits.png`);
    console.log('fx-vortex-bits.png');
}

// 隕石：從石頭中間往外填，碰到黃色的火就停，裁到剛好
{
    const {data, info:{width:W}} = await sharp(`${OUT}fx-meteor.png`).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const seen = new Set(), todo = [[42, 83]];
    while(todo.length)
    {
        const [x, y] = todo.pop(), i = y*W + x;
        if(seen.has(i) || data[i*4+1]>140 || data[i*4+3]<200) {continue;}
        seen.add(i);
        todo.push([x+1, y], [x-1, y], [x, y+1], [x, y-1]);
    }
    const xs = [...seen].map(i=>i%W), ys = [...seen].map(i=>Math.floor(i/W));
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)], [w, h] = [Math.max(...xs)-x0+1, Math.max(...ys)-y0+1];
    const buf = Buffer.alloc(w*h*4);
    for(const i of seen) {buf.set(data.subarray(i*4, i*4+4), ((Math.floor(i/W)-y0)*w + i%W-x0)*4);}
    await sharp(buf, {raw:{width:w, height:h, channels:4}}).png().toFile(`${OUT}fx-meteor-rock.png`);
    console.log(`fx-meteor-rock.png ${w}x${h}`);
}
