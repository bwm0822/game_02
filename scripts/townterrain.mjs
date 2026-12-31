import sharp from 'sharp'
import {fileURLToPath} from 'node:url'

const T = 32, SIDE = 8, STONE_SIDE = 4;
const random = seed=>()=>{seed = Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296;};
const pixel = (x,y,c,w=1,h=1,opacity=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" opacity="${opacity}"/>`;
const source = new URL('./townterrain-source.png',import.meta.url);
const detail = new URL('./townterrain-detail.png',import.meta.url);
const courtyardSource = new URL('./townterrain-courtyard-water.png',import.meta.url);

async function material(quadrant,size,{file=source,overlap=16,fraction=1}={})
{
    const image=sharp(fileURLToPath(file));
    const {width,height}=await image.metadata(),w=Math.floor(width/2),h=Math.floor(height/2);
    const cropW=Math.floor((w-8)*fraction),cropH=Math.floor((h-8)*fraction);
    const span=size+overlap;
    const data=await image.extract({left:(quadrant%2)*w+Math.floor((w-cropW)/2),top:Math.floor(quadrant/2)*h+Math.floor((h-cropH)/2),width:cropW,height:cropH})
        .resize(span,span,{kernel:'lanczos3'}).removeAlpha().raw().toBuffer();
    const out=Buffer.alloc(size*size*3);
    // 越過材質的四邊時以重疊區混合，讓整張素材能循環銜接。
    for(let y=0;y<size;y++) for(let x=0;x<size;x++)
    {
        const a=Math.min(1,x/overlap), b=Math.min(1,y/overlap);
        const xs=x<overlap?[x,x+size]:[x,x];
        const ys=y<overlap?[y,y+size]:[y,y];
        for(let c=0;c<3;c++)
        {
            const at=(xx,yy)=>data[(yy*span+xx)*3+c];
            out[(y*size+x)*3+c]=Math.round(b*(a*at(xs[0],ys[0])+(1-a)*at(xs[1],ys[0]))+(1-b)*(a*at(xs[0],ys[1])+(1-a)*at(xs[1],ys[1])));
        }
    }
    return out;
}

function matchEdges(base,alt,size)
{
    const out=Buffer.alloc(base.length);
    for(let y=0;y<size;y++) for(let x=0;x<size;x++)
    {
        const sx=x%T,sy=y%T;
        const mix=Math.min(1,Math.min(sx,sy,T-1-sx,T-1-sy)/5);
        for(let c=0;c<3;c++){const i=(y*size+x)*3+c;out[i]=Math.round(base[i]*(1-mix)+alt[i]*mix);}
    }
    return out;
}

async function tiles(data,side)
{
    const size=side*T, result=[];
    for(let y=0;y<side;y++) for(let x=0;x<side;x++)
    {
        const png=await sharp(data,{raw:{width:size,height:size,channels:3}}).extract({left:x*T,top:y*T,width:T,height:T}).png().toBuffer();
        result.push(`<image width="32" height="32" href="data:image/png;base64,${png.toString('base64')}"/>`);
    }
    return result;
}

export async function outdoorArt()
{
    const size=SIDE*T;
    const [g,d,s,f]=await Promise.all([material(0,size),material(1,size),material(2,STONE_SIDE*T),material(3,size)]);
    const [soilPixels,waterPixels,shallowPixels,waterTilePixels,bankPixels,woodPixels]=await Promise.all([
        material(0,T,{file:detail,overlap:8,fraction:0.62}),material(3,128,{file:courtyardSource}),
        material(2,128,{file:courtyardSource}),material(3,T,{file:courtyardSource,overlap:8,fraction:0.3}),material(2,T,{file:detail,overlap:8,fraction:0.40}),
        material(3,T,{file:detail,overlap:8,fraction:0.62}),
    ]);
    const brighten=(pixels,size,shallow=false)=>sharp(pixels,{raw:{width:size,height:size,channels:3}})
        .modulate({brightness:shallow?1.13:1.4,saturation:0.98}).linear(shallow?[0.96,1.04,1.13]:[1,1.02,1.09],[0,0,5]).raw().toBuffer();
    const [brightWater,brightTile,brightShallow]=await Promise.all([brighten(waterPixels,128),brighten(waterTilePixels,T),brighten(shallowPixels,128,true)]);
    const woodVertical=await sharp(woodPixels,{raw:{width:T,height:T,channels:3}}).rotate(90).raw().toBuffer();
    const [[soil],[waterTile],[bank],[woodH],[woodV],waterSurface,waterShallow]=await Promise.all([
        tiles(soilPixels,1),tiles(brightTile,1),tiles(bankPixels,1),tiles(woodPixels,1),tiles(woodVertical,1),
        sharp(brightWater,{raw:{width:128,height:128,channels:3}}).png().toBuffer(),
        sharp(brightShallow,{raw:{width:128,height:128,channels:3}}).png().toBuffer(),
    ]);
    const [grassBase,grassAlt,dirtBase,stone]=await Promise.all([tiles(g,SIDE),tiles(matchEdges(g,f,size),SIDE),tiles(d,SIDE),tiles(s,STONE_SIDE)]);
    const grass=(n=0,flowers=false)=>(flowers?grassAlt:grassBase)[n%grassBase.length];
    const dirt=(n=0)=>dirtBase[n%dirtBase.length];

    function rutOverlay(n,direction,cap='')
    {
        const rnd=random(957+n*263);
        let art='';
        for(const x of [5,26]) for(let y=0;y<T;y++)
        {
            const fade=cap==='start'?y:cap==='end'?T-1-y:T;
            if(fade<7&&rnd()>fade/7) {continue;}
            const offset=y>2&&y<T-3&&rnd()<0.24?1:0;
            art+=pixel(x+offset-1,y,'#654a35',4,1,0.18)+pixel(x+offset,y,'#644630',2,1,0.38+rnd()*0.22);
            if(rnd()<0.4){art+=pixel(x+offset+2,y,'#c69a6e',1,1,0.42);}
        }
        return direction==='h'?`<g transform="rotate(90 16 16)">${art}</g>`:art;
    }
    function singleRut(n,direction,cap='')
    {
        const rnd=random(461+n*509);
        let art='';
        for(let y=0;y<T;y++)
        {
            const fade=cap==='start'?Math.min(1,y/10):cap==='end'?Math.min(1,(T-1-y)/10):1;
            const x=16+Math.round(Math.sin(y*Math.PI/(T-1))*((n%4)-1.5)*2.1);
            art+=pixel(x-3,y,'#6b4e38',7,1,fade*(0.10+rnd()*0.08));
            art+=pixel(x-2,y,'#57402e',5,1,fade*(0.16+rnd()*0.11));
            art+=pixel(x-1,y,'#57402e',3,1,fade*(0.07+rnd()*0.10));
            if(rnd()<0.25){art+=pixel(x+3,y,'#c69a6e',1,1,fade*0.18);}
        }
        return direction==='h'?`<g transform="rotate(90 16 16)">${art}</g>`:art;
    }
    return {grass,dirt,rutOverlay,singleRut,road:stone,grassBase,grassAlt,dirtBase,stone,soil,waterTile,waterSurface,waterShallow,bank,woodH,woodV};
}
