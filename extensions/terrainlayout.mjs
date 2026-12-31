import {isWaterTile} from './waterlayout.mjs'

export const MAT = {grass:176,dirt:304,road:432,groundEdge:448,roadEdge:1344,track:1568,singleTrack:1584,shore:1600,woodH:1601,woodV:1602};
export const STYLE_PROPERTY = 'townGrassStyles';

const between = (id, start, end)=>id>=start&&id<end;
const mod = (n, div)=>(n%div+div)%div;
export const texIndex = (x,y,n)=>mod(y,n)*n+mod(x,n);
export const blockKey = (x,y)=>`${Math.floor(x/8)},${Math.floor(y/8)}`;

export const isGrass = id=>!isWaterTile(id)&&(between(id,0,7)||between(id,MAT.grass,MAT.dirt));
export const isDirt = id=>!isWaterTile(id)&&(between(id,7,10)||between(id,MAT.dirt,MAT.road));
export const isRoad = id=>!isWaterTile(id)&&(between(id,10,12)||between(id,MAT.road,MAT.groundEdge));
export const groundMask = id=>isWaterTile(id)?0:between(id,17,31)?id-16:between(id,MAT.groundEdge,MAT.roadEdge)?(id-MAT.groundEdge)%14+1:0;
export const roadMask = id=>isWaterTile(id)?0:between(id,33,47)?id-32:between(id,MAT.roadEdge,MAT.track)?(id-MAT.roadEdge)%14+1:0;

export const isGround = id=>isGrass(id)||isDirt(id)||!!groundMask(id);
export const isPaving = id=>isRoad(id)||!!roadMask(id);

export function defaultGrassStyle(x,y)
{
    let hash=Math.imul(Math.floor(x/8)+137,0x9e3779b1)^Math.imul(Math.floor(y/8)+311,0x85ebca6b);
    hash=Math.imul(hash^(hash>>>16),0x7feb352d);
    return ((hash^(hash>>>15))>>>0)%2;
}

export function readStyles(value)
{
    try
    {
        const styles=JSON.parse(value||'{}');
        if(!styles||typeof styles!=='object'||Array.isArray(styles)) {return {};}
        for(const key of Object.keys(styles)) {if(styles[key]!==0&&styles[key]!==1) {delete styles[key];}}
        return styles;
    }
    catch(error) {return {};}
}

export function alignedTile(id,x,y,grassStyle=defaultGrassStyle(x,y))
{
    if(isWaterTile(id)) {return id;}
    const n=texIndex(x,y,8), s=texIndex(x,y,4);
    if(isGrass(id)) {return MAT.grass+grassStyle*64+n;}
    if(isDirt(id)) {return MAT.dirt+n;}
    if(isRoad(id)) {return MAT.road+s;}
    const ground=groundMask(id), road=roadMask(id);
    if(ground) {return MAT.groundEdge+n*14+ground-1;}
    if(road) {return MAT.roadEdge+s*14+road-1;}
    return id;
}
