import sharp from 'sharp'
import fs from 'fs'
import path from 'path'
import {LAND, WATER_ART, WATER_MASKS, maskOf, waterTile} from '../extensions/waterlayout.mjs'
import {stringify, eolOf} from '../tools/common/tiledjson.js'

const {size:T, pad, cols, panels}=WATER_ART;
const STEP=T+pad*2;
const R=12, INSET=4;

export function shoreProfile(mask, x, y)
{
    const rx=T-x, ry=T-y;
    const corners=[[LAND.N,LAND.W,LAND.NW,x,y,1],[LAND.N,LAND.E,LAND.NE,rx,y,1],
        [LAND.S,LAND.E,LAND.SE,rx,ry,-1],[LAND.S,LAND.W,LAND.SW,x,ry,-1]];
    const sides=new Map([[LAND.N,{d:y-INSET,n:1}],[LAND.E,{d:rx-INSET,n:0}],
        [LAND.S,{d:ry-INSET,n:0}],[LAND.W,{d:x-INSET,n:0}]].filter(([b])=>mask&b));
    let best={d:Infinity,n:0};
    const put=p=>{if(p.d<best.d) {best=p;}};
    const convex=R+INSET, concave=R-INSET;
    const arc=(lx,ly,cx,cy,sign,outer)=>{
        const h=Math.hypot(lx-cx,ly-cy);
        return {d:outer?R-h:h-R,n:h?Math.max(0,sign*(outer?cy-ly:ly-cy)/h):0};
    };
    for(const [a,b,c,lx,ly,sign] of corners)
    {
        const horizontal=!!(mask&a), vertical=!!(mask&b), diagonal=!!(mask&c);
        if(horizontal&&vertical)
        {
            if(lx<convex&&ly<convex) {put(arc(lx,ly,convex,convex,sign,true));}
        }
        else if(horizontal&&!diagonal&&lx<concave)
        {
            sides.set(a,arc(lx,ly,concave,-concave,sign,false));
        }
        else if(vertical&&!diagonal&&ly<concave)
        {
            sides.set(b,arc(lx,ly,-concave,concave,sign,false));
        }
        else if(!horizontal&&!vertical&&diagonal)
        {
            put(arc(lx,ly,-concave,-concave,sign,false));
        }
    }
    for(const p of sides.values()) {put(p);}
    return best;
}

const byte=n=>Math.max(0,Math.min(255,Math.round(n)));
const raw=png=>sharp(png).ensureAlpha().raw().toBuffer();
const png=pixels=>sharp(pixels,{raw:{width:T,height:T,channels:4}}).png().toBuffer();

export async function waterArt(waterPng, dirtPng)
{
    const [water,dirt]=await Promise.all([raw(waterPng),raw(dirtPng)]);
    const rows=Math.ceil(WATER_MASKS.length/cols), width=cols*panels*STEP, height=rows*STEP;
    const atlas=Buffer.alloc(width*height*4), tiles={};
    const copy=(pixels,col,row)=>{
        for(let y=-pad;y<T+pad;y++) for(let x=-pad;x<T+pad;x++)
        {
            const sx=Math.max(0,Math.min(T-1,x)), sy=Math.max(0,Math.min(T-1,y));
            pixels.copy(atlas,((row*STEP+y+pad)*width+col*STEP+x+pad)*4,(sy*T+sx)*4,(sy*T+sx)*4+4);
        }
    };
    for(const [i,mask] of WATER_MASKS.entries())
    {
        const preview=Buffer.from(water), shore=Buffer.alloc(T*T*4), clearance=Buffer.alloc(T*T*4);
        for(let y=0;y<T;y++) for(let x=0;x<T;x++)
        {
            const off=(y*T+x)*4, {d:edge,n}=shoreProfile(mask,x+0.5,y+0.5);
            clearance[off+3]=255;
            preview[off+3]=byte(255*(edge+0.5));
            if(!preview[off+3]) {continue;}
            if(edge>0) {clearance[off]=Math.max(1,Math.min(255,Math.floor(edge-3*n)));}
            const bank=4.2+4.5*n;
            let alpha=0, rgb=[0,0,0];
            if(edge<bank)
            {
                const tone=edge<1.1?0.48:edge<bank-1.4?1.24:0.58;
                const highlights=edge>=1.1&&edge<bank-1.4?[16,9,2]:[0,0,0];
                rgb=[0,1,2].map(c=>byte(dirt[off+c]*tone+highlights[c]));
                alpha=255;
            }
            else if(edge<bank+1.5+2*n)
            {
                rgb=[26,48,36];alpha=byte(130*(1-(edge-bank)/(1.5+2*n)));
            }
            for(let c=0;c<3;c++)
            {
                shore[off+c]=rgb[c];
                preview[off+c]=byte(preview[off+c]*(1-alpha/255)+rgb[c]*alpha/255);
            }
            shore[off+3]=alpha;
        }
        const col=i%cols, row=Math.floor(i/cols);
        copy(preview,col,row);copy(shore,col+cols,row);copy(clearance,col+cols*2,row);
        tiles[waterTile(mask)]=await png(preview);
    }
    const image=await sharp(atlas,{raw:{width,height,channels:4}}).png().toBuffer();
    return {tiles,image};
}

// 舊水格及新水格都保留原本的圖層、座標，只換圖塊編號。
export function convertWaterMaps(root='public/assets/maps')
{
    const world=JSON.parse(fs.readFileSync(path.join(root,'main.world'),'utf8'));
    for(const {fileName} of world.maps)
    {
        const file=path.join(root,fileName), raw=fs.readFileSync(file,'utf8'), map=JSON.parse(raw);
        const town=map.tilesets.find(t=>t.source?.endsWith('/town-tiles.tsj'));
        if(!town) {continue;}
        const gids=new Set();
        for(const set of map.tilesets)
        {
            const ts=set.source?JSON.parse(fs.readFileSync(path.resolve(path.dirname(file),set.source),'utf8')):set;
            for(const tile of ts.tiles??[]) {if(tile.properties?.some(p=>p.name==='water'&&p.value===true)) {gids.add(set.firstgid+tile.id);}}
        }
        const layers=map.layers.filter(l=>l.type==='tilelayer').map(layer=>{
            if(layer.encoding!=='base64'||layer.compression) {throw new Error(`${fileName}：不支援的圖層格式 ${layer.name}`);}
            return {layer,data:Buffer.from(layer.data,'base64')};
        });
        const wet=new Set(), cells=[];
        for(const {layer,data} of layers) for(let i=0;i<data.length/4;i++)
        {
            if(!gids.has(data.readUInt32LE(i*4)&0x0fffffff)) {continue;}
            const x=i%layer.width+(layer.x??0),y=Math.floor(i/layer.width)+(layer.y??0);
            wet.add(`${x},${y}`);cells.push({data,i,x,y});
        }
        const has=k=>{const [x,y]=k.split(',').map(Number);return wet.has(k)||x<0||y<0||x>=map.width||y>=map.height;};
        let changed=0;
        for(const {data,i,x,y} of cells)
        {
            const next=town.firstgid+waterTile(maskOf(has,x,y));
            if(data.readUInt32LE(i*4)===next) {continue;}
            data.writeUInt32LE(next,i*4);changed++;
        }
        if(changed)
        {
            for(const {layer,data} of layers) {layer.data=data.toString('base64');}
            fs.writeFileSync(file,stringify(map,eolOf(raw)));
            console.log(`${fileName}：${changed} 格水域圖塊`);
        }
    }
}
