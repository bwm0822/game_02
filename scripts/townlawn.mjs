import fs from 'fs'
import path from 'node:path'
import {resolveObject,placeObject,footprint} from '../src/data/navgrid.js'
import {stringify,eolOf} from '../tools/common/tiledjson.js'
import {MAT,isGround,isRoad,roadMask,alignedTile} from '../extensions/terrainlayout.mjs'

export function applyHousePaving(fileName,mapX,mapY)
{
    const raw=fs.readFileSync(fileName,'utf8'),map=JSON.parse(raw);
    const town=map.tilesets.find(t=>t.source?.endsWith('/town-tiles.tsj'));
    if(!town) {return 0;}
    const buildingId=/^(house|inn|cabin|hut|shed)-/;
    const buildings=map.layers.filter(l=>l.type==='objectgroup').flatMap(l=>l.objects).filter(o=>{
        return buildingId.test(path.basename(o.template??''))||buildingId.test(o.properties?.find(p=>p.name==='prefab')?.value??'');
    }).map(o=>{
        const tpl=o.template?JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileName),o.template),'utf8')):null;
        return resolveObject(o,tpl);
    }).filter(o=>o.gid&&buildingId.test(o.props.prefab??''));
    if(!buildings.length) {return 0;}
    const layer=map.layers.find(l=>l.name==='map'&&l.encoding==='base64'&&!l.compression);
    if(!layer) {return 0;}
    const data=Buffer.from(layer.data,'base64');
    const prefabs=JSON.parse(fs.readFileSync(new URL('../public/assets/json/prefab.json',import.meta.url),'utf8'));
    const bounds=buildings.flatMap(o=>{
        const {posG,grid}=placeObject({...o,pf:prefabs[o.props.prefab]});
        return grid.w&&grid.h?[footprint(posG,grid,map.tilewidth,map.tileheight)]:[];
    });
    const corners=new Set();
    for(const b of bounds)
    {
        for(let y=b.y0;y<=b.y1+1;y++) for(let x=b.x0;x<=b.x1+1;x++) {corners.add(`${x},${y}`);}
    }
    const pavingMask=(x,y)=> (corners.has(`${x},${y}`)?1:0)|(corners.has(`${x+1},${y}`)?2:0)
        |(corners.has(`${x+1},${y+1}`)?4:0)|(corners.has(`${x},${y+1}`)?8:0);
    let overlay=map.layers.find(l=>l.name==='map-1');
    if(!overlay&&bounds.length)
    {
        overlay={...layer,id:map.nextlayerid++,name:'map-1',data:Buffer.alloc(data.length).toString('base64')};
        map.layers.splice(map.layers.indexOf(layer)+1,0,overlay);
    }
    if(overlay&&(overlay.encoding!=='base64'||overlay.compression)) {throw new Error(`${fileName}：map-1 編碼不支援`);}
    const overlayData=overlay?Buffer.from(overlay.data,'base64'):null;
    let changed=0;
    for(let i=0;i<data.length/4;i++)
    {
        const gid=data.readUInt32LE(i*4),tile=gid&0x1fffffff;
        if(!isGround(tile-town.firstgid)) {continue;}
        const x=i%layer.width,y=Math.floor(i/layer.width),wx=mapX+x,wy=mapY+y;
        const planned=pavingMask(x,y);
        if(overlayData&&planned)
        {
            const over=overlayData.readUInt32LE(i*4)&0x1fffffff,localOver=over-town.firstgid;
            const existing=isRoad(localOver)?15:roadMask(localOver);
            const paintable=!over||existing||(localOver>=MAT.track&&localOver<MAT.shore);
            const mask=planned|existing;
            const stone=town.firstgid+alignedTile(mask===15?MAT.road:MAT.roadEdge+mask-1,wx,wy);
            if(paintable&&mask!==existing) {overlayData.writeUInt32LE(stone,i*4); changed++;}
        }
    }
    layer.data=data.toString('base64');
    if(overlay) {overlay.data=overlayData.toString('base64');}
    const out=stringify(map,eolOf(raw));
    if(out!==raw) {fs.writeFileSync(fileName,out);}
    return changed;
}
