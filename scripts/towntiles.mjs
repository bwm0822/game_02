// 城鎮圖塊(地表、室內地板和牆、圍籬和橋)畫成一張：textures/maps/tiles/town-tiles.png＋tilesets/town-tiles.tsj(屬性＋地形筆刷)
// 調顏色／造型改這裡重跑：node scripts/towntiles.mjs，之後跑 node scripts/textures.js；格子編號(列、欄)不要換，地圖存的是編號
// 戶外材質由 townterrain.mjs 讀取原畫，按世界座標拼接。
// --preview <檔名>＝另外拼一張放大的範例圖；--redistribute＝在世界地圖重選同類地表格；--water＝轉換現有水格
import sharp from 'sharp'
import fs from 'fs'
import {outdoorArt} from './townterrain.mjs'
import {waterArt, convertWaterMaps} from './townwater.mjs'
import {WATER_MASKS, waterTile, isWaterTile, maskOf} from '../extensions/waterlayout.mjs'
import {applyHousePaving} from './townlawn.mjs'
import {MAT,STYLE_PROPERTY,alignedTile,blockKey,defaultGrassStyle,groundMask,roadMask,readStyles,isGrass} from '../extensions/terrainlayout.mjs'
import {stringify,eolOf} from '../tools/common/tiledjson.js'

const NAME = 'town-tiles', T = 32, COLS = 16, SS = 8;
const ROWS = Math.ceil((MAT.woodV+1)/COLS);
const PNG = `public/assets/textures/maps/tiles/${NAME}.png`, TSJ = `public/assets/tilesets/${NAME}.tsj`;

const C = {line:'#3a2417', grass:'#626c32', grassD:'#4d5927', grassL:'#a4a650', grassE:'#435025',
    dirt:'#9d6c4d', dirtD:'#80553b', dirtL:'#c09569', dirtE:'#79543a',
    stone:'#958b76', stoneL:'#b3a68c', stoneD:'#7d7769', stoneE:'#514d41', joint:'#78694e',
    soil:'#80553a', soilD:'#65412c', soilL:'#976a49', soilE:'#4d3020',
    water:'#518f96', waterL:'#80b7b5', waterD:'#3b7782',
    floor:'#b98352', floorL:'#c69262', floorD:'#ab7647', floorE:'#8f5f38',
    slab:'#b3aca2', slabL:'#c1bbb1', slabD:'#a69f95', slabE:'#8b847b',
    top:'#553a2b', topL:'#6b4b38', face:'#ecdcba', faceD:'#d0bb91', skirt:'#8a5731', skirtL:'#a66d40',
    wood:'#c07f45', woodL:'#dc9f60', woodD:'#955c30', deck:'#aa7443', deckL:'#b98350', deckD:'#9b683b', deckE:'#74492a',
    glass:'#9fd3dc', glassL:'#c9ebee'};

const rect = (x, y, w, h, f, o='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${o}/>`;
const line = (d, c=C.line, w=1.3, o='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${o.includes('linecap') ? '' : 'stroke-linecap="round"'} stroke-linejoin="round" ${o}/>`;
const fill = (d, c, o='')=>`<path d="${d}" fill="${c}" ${o}/>`;
const dot = (x, y, r, c, ry=r)=>`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${c}"/>`;
const flip = (s)=>`<g transform="translate(${T} 0) scale(-1 1)">${s}</g>`;

//------------------------------------------------------ 地表
const {grass,dirt,rutOverlay,singleRut,road:ROAD,grassBase,grassAlt,dirtBase,stone,soil:furrow,waterTile:waterTexture,waterSurface,waterShallow,bank,woodH,woodV} = await outdoorArt();
// clear＝交界格透明底，疊在別的地面上面那層用
const GROUND = {
    dirt:{base:C.dirt, edge:C.dirtE, art:dirt(0)},
    road:{base:C.joint, edge:C.stoneE, art:ROAD[0], clear:true},
    soil:{base:C.soil, edge:C.soilE, art:furrow, clear:true},
};
const plain = (g, art)=>rect(0, 0, T, T, g.base) + art;

// 四個角 NW1 NE2 SE4 SW8；邊界一律從邊的正中間穿過去，方向跟邊垂直，隔壁才接得平
const CORNER = 'M16 0L16 3L15 5L15 7L13 8L13 10L10 10L10 12L8 13L6 13L5 15L3 15L2 16L0 16', EDGE = 'M32 16L29 16L28 17L25 17L24 19L20 19L19 17L16 17L15 16L11 16L10 14L8 14L7 15L3 15L2 16L0 16';
function shape(mask)
{
    const rot = (k)=>`transform="rotate(${k*90} 16 16)"`;
    const n = [1, 2, 4, 8].filter(b=>mask & b).length, i = [1, 2, 4, 8].findIndex(b=>mask===b || mask===15-b);
    if(n===1) {return [[`${CORNER}V0Z`, CORNER, rot(i)]];}
    if(n===3) {return [[`${CORNER}V32H32V0Z`, CORNER, rot(i)]];}
    if(mask===5 || mask===10) {return [mask===5 ? 0 : 1, mask===5 ? 2 : 3].map(k=>[`${CORNER}V0Z`, CORNER, rot(k)]);}
    return [[`${EDGE}V0H32Z`, EDGE, rot([3, 6, 12, 9].indexOf(mask))]];
}
function blend(g, mask, grassArt=grass(mask), art=g.art??'')
{
    const ps = shape(mask);
    const clip = `<clipPath id="c">${ps.map(([d, , r])=>`<path d="${d}" ${r}/>`).join('')}</clipPath>`;
    const edge = (c, w, o)=>ps.map(([, d, r])=>line(d, c, w, `${o ?? ''} ${r}`)).join('');
    const fringe = g.clear ? '' : `<mask id="fringe">${edge('#fff',3,'opacity="0.8"')}</mask><g mask="url(#fringe)">${grassArt}</g>`;
    return clip + (g.clear?'':grassArt) + `<g clip-path="url(#c)">${plain(g,art)}${edge(g.edge,2,'opacity="0.18"')}</g>` + fringe;
}

const WATER = waterTexture;

//------------------------------------------------------ 室內
const board = (cuts, tone)=>[0, 1, 2, 3].map(i=>rect(0, i*8, T, 8, tone[i]) + rect(0, i*8, T, 0.6, C.floorE) + rect(0, i*8+7.4, T, 0.6, C.floorE)
    + (cuts[i] ? line(`M${cuts[i]} ${i*8+0.6}v6.8`, C.floorE, 1, 'stroke-linecap="butt"') : '') + line(`M${(i*11+5)%20+3} ${i*8+4}h6`, C.floorE, 0.6, 'opacity="0.45"')).join('');
const FLOOR = [
    board([20, 0, 9, 0], [C.floor, C.floorL, C.floor, C.floorD]),
    board([0, 11, 0, 23], [C.floor, C.floorL, C.floor, C.floorD]),
    board([0, 0, 0, 0], [C.floor, C.floorL, C.floor, C.floorD]),
];
const tiles4 = (tone, extra='')=>rect(0, 0, T, T, C.slabE) + [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b], i)=>rect(a*16+0.5, b*16+0.5, 15, 15, tone[i], 'rx="1"')
    + line(`M${a*16+2.5} ${b*16+2}h10`, C.slabL, 0.9)).join('') + extra;
const SLAB = [
    tiles4([C.slab, C.slabD, C.slab, C.slab]),
    tiles4([C.slabD, C.slab, C.slab, C.slab], line('M20 24l3 2l1 3', C.slabE, 0.8)),
    tiles4([C.slab, C.slab, C.slabD, C.slab]),
];

const TOP = 10;     // 牆頂的厚度，底下 22px 是牆面
const topOf = (x, y, w, h)=>rect(x, y, w, h, C.top);
const faceOf = (x, w)=>rect(x, TOP, w, T-TOP, C.face) + rect(x, TOP, w, 2.6, C.faceD) + rect(x, 27, w, 5, C.skirt) + rect(x, 27, w, 1.4, C.skirtL)
    + line(`M${x} ${TOP}h${w}M${x} 31.4h${w}`, C.line, 1.3, 'stroke-linecap="butt"');
const cut = (d)=>line(d, C.line, 1.3, 'stroke-linecap="square"');
const lit = (x, y, w)=>rect(x, y, w, 1.2, C.topL);
const HWALL = topOf(0, 0, T, TOP) + lit(0, 1.2, T) + faceOf(0, T);
const HTOP = cut('M0 0.6H32');
// 有地板的角 → 牆；畫的是缺右邊以外的版本，左右對稱的用 flip
const WALL = {
    4: topOf(16, 0, 16, T) + lit(16, 1.2, 16) + cut('M32 0.6H16.6V32M31.4 10V32'),
    2: topOf(16, 0, 16, TOP) + faceOf(16, 16) + cut('M16.6 0V31.4'),
    6: topOf(16, 0, 16, T) + cut('M16.6 0V32M31.4 0V32'),
    12: HWALL + HTOP,
    14: HWALL + cut('M0 0.6H16.6M31.4 0V31.4'),                                                      // 缺 NW：上面有側牆接下來
    7: topOf(0, 0, T, TOP) + lit(0, 1.2, T) + faceOf(0, 16) + topOf(16, TOP, 16, T-TOP) + cut('M0 0.6H31.4V32M16.6 10V32'),    // 缺 SW：側牆往下
};
WALL[3] = WALL[5] = WALL[10] = WALL[12];
for(const [a, b] of [[8, 4], [1, 2], [9, 6], [13, 14], [11, 7]]) {WALL[a] = flip(WALL[b]);}

// 隔間：直牆在格子中間、跟橫牆接成 T 字(地形筆刷不會挑，自己選)
const JOIN = {
    down:topOf(0, 0, T, TOP) + lit(0, 1.2, T) + faceOf(16, 16) + topOf(0, TOP, 16, T-TOP) + HTOP + cut('M0.6 10V32M16.6 10V32'),      // 橫牆往下接靠左的側牆
    mid:topOf(8, 0, 16, T) + cut('M8.6 0V32M23.4 0V32'),
    midDown:topOf(0, 0, T, TOP) + lit(0, 1.2, T) + faceOf(0, 8) + faceOf(24, 8) + topOf(8, TOP, 16, T-TOP) + HTOP + cut('M8.6 10V32M23.4 10V32'),
    midUp:HWALL + cut('M0 0.6H8.6M23.4 0.6H32'),
};

const WINDOW = rect(6.5, 12.6, 19, 13, C.woodD, `rx="1" stroke="${C.line}" stroke-width="1.3"`) + rect(8.6, 14.6, 14.8, 9, C.glass) + fill('M8.6 21L15 14.6H18.6L9.6 23.6H8.6Z', C.glassL) + line('M16 14.6V23.6M8.6 19H23.4', C.woodD, 1.5);
const post = (x)=>rect(x, TOP, 6, T-TOP, C.skirt) + rect(x+1.2, TOP+1, 1.5, T-TOP-1, C.skirtL) + cut(`M${x} ${TOP}V31.4H${x+6}V${TOP}Z`);
const END = cut('M31.4 0.6V31.4');

//------------------------------------------------------ 圍籬：四邊 N1 E2 S4 W8
const rail = (x, w)=>[10.5, 18.5].map(y=>rect(x, y, w, 4.6, C.wood) + rect(x, y+0.6, w, 1.5, C.woodL) + line(`M${x} ${y}h${w}M${x} ${y+4.6}h${w}`, C.line, 1.2, 'stroke-linecap="butt"')).join('');
const beam = (y, h)=>rect(13.4, y, 5.2, h, C.wood) + rect(14, y, 1.7, h, C.woodL) + line(`M13.4 ${y}v${h}M18.6 ${y}v${h}`, C.line, 1.2, 'stroke-linecap="butt"');
const stake = (x)=>fill(`M${x-5} 6.5V26.5Q${x} 30 ${x+5} 26.5V6.5Z`, C.wood) + fill(`M${x+1.6} 8V28.2Q${x+4} 27.8 ${x+5} 26.5V6.5Z`, C.woodD) + line(`M${x-3} 11V24`, C.woodL, 1.4)
    + line(`M${x-5} 6.5V26.5Q${x} 30 ${x+5} 26.5V6.5`) + `<ellipse cx="${x}" cy="6.3" rx="5" ry="3.2" fill="${C.woodL}" stroke="${C.line}" stroke-width="1.3"/>` + dot(x, 6.3, 1.8, C.wood, 1);
const fence = (m)=>(m & 1 ? beam(0, 8) : '') + (m & 8 ? rail(0, 16) : '') + (m & 2 ? rail(16, 16) : '') + stake(16) + (m & 4 ? beam(13, 19) + cut('M13.4 13H18.6') : '');

const GATE_SHUT = rail(0, 6) + [13.5, 19.7, 25.9].map(x=>rect(x, 8.5, 5.8, 17.5, C.wood) + rect(x+0.8, 9.3, 1.5, 16, C.woodL) + cut(`M${x} 8.5h5.8V26h-5.8Z`)).join('')
    + rect(12, 12, 20, 2.8, C.woodD) + rect(12, 20, 20, 2.8, C.woodD) + line('M12 12H32M12 14.8H32M12 20H32M12 22.8H32', C.line, 0.9, 'stroke-linecap="butt"') + stake(8);
const GATE_OPEN = rail(0, 6) + fill('M12 1.5L17 0.8V19L12 24Z', C.wood) + fill('M14.6 1.2L17 0.8V19L14.6 21.4Z', C.woodD) + cut('M12 1.5L17 0.8V19L12 24Z') + stake(8);

//------------------------------------------------------ 橋：走的方向 h／v，邊條只畫在靠水那側
const deckV = woodH;
const deckH = woodV;
const sideN = rect(0, 0, T, 4.5, C.wood) + rect(0, 1.2, T, 1.3, C.woodL) + line('M0 0.6H32M0 4.6H32', C.line, 1.2, 'stroke-linecap="butt"');
const sideS = rect(0, 24.5, T, 7.5, C.woodD) + rect(0, 24.5, T, 3.6, C.wood) + rect(0, 25.2, T, 1.2, C.woodL) + line('M0 24.5H32M0 31.4H32', C.line, 1.2, 'stroke-linecap="butt"');
const sideW = rect(0, 0, 4.5, T, C.wood) + rect(1.2, 0, 1.3, T, C.woodL) + line('M0.6 0V32M4.6 0V32', C.line, 1.2, 'stroke-linecap="butt"');

//------------------------------------------------------ 格子表：id＝列*16＋欄
const cells = {}, props = {}, prob = {};
const id = (r, c)=>r*COLS + c;
const put = (r, c, svg, p, w)=>{cells[id(r, c)] = svg; if(p) {props[id(r, c)] = p;} if(w!==undefined) {prob[id(r, c)] = w;}};
const TILL = {till:true}, WALLP = {collide:true}, BRIDGE = {bridge:true};
put(0, 12, plain(GROUND.soil, furrow), TILL);
put(0, 13, rect(0, 0, T, T, C.water) + WATER, {block:false, water:true, weight:0});
for(let m=1;m<15;m++) {put(3,m,blend(GROUND.soil,m));}

for(let m=1; m<15; m++) {put(4, m, WALL[m], WALLP);}
put(4, 0, JOIN.down, WALLP);
put(4, 15, flip(JOIN.down), WALLP);
FLOOR.forEach((f, n)=>put(5, n, f, null, [0.5, 0.5, 1][n]));
SLAB.forEach((f, n)=>put(5, 3+n, f, null, [1, 0.15, 0.6][n]));
put(5, 6, HWALL + HTOP + WINDOW, WALLP);
put(5, 7, HWALL + HTOP + post(0.7), WALLP);
put(5, 8, HWALL + HTOP + post(25.3), WALLP);
put(5, 9, HWALL + HTOP + END, WALLP);
put(5, 10, HWALL + HTOP + flip(END), WALLP);
put(5, 11, post(13));
put(5, 12, topOf(0, 0, T, T), WALLP);
[JOIN.mid, JOIN.midDown, JOIN.midUp].forEach((s, n)=>put(5, 13+n, s, WALLP));

for(let m=0; m<16; m++) {put(6, m, fence(m), WALLP);}
put(7, 0, GATE_SHUT, WALLP);
put(7, 1, flip(GATE_SHUT), WALLP);
put(7, 2, GATE_OPEN);
put(7, 3, flip(GATE_OPEN));
[[sideN, sideS], [sideN], [], [sideS]].forEach((s, n)=>put(7, 4+n, deckH + s.join(''), BRIDGE));
[[sideW, flip(sideW)], [sideW], [], [flip(sideW)]].forEach((s, n)=>put(7, 8+n, deckV + s.join(''), BRIDGE));
[[sideW, sideN], [flip(sideW), sideN], [flip(sideW), sideS], [sideW, sideS]].forEach((s, n)=>put(7, 12+n, deckH + s.join(''), BRIDGE));      // 橋轉彎：邊條在 西北／東北／東南／西南

const putId=(i,svg,p,w)=>put(Math.floor(i/COLS),i%COLS,svg,p,w);
[...grassBase,...grassAlt].forEach((s,n)=>putId(MAT.grass+n,s,TILL,0.2));
dirtBase.forEach((s,n)=>putId(MAT.dirt+n,s,TILL,0.2));
stone.forEach((s,n)=>putId(MAT.road+n,s));
for(let n=0;n<64;n++) for(let m=1;m<15;m++) {putId(MAT.groundEdge+n*14+m-1,blend(GROUND.dirt,m,grassBase[n],dirtBase[n]),null,0.05);}
for(let n=0;n<16;n++) for(let m=1;m<15;m++) {putId(MAT.roadEdge+n*14+m-1,blend(GROUND.road,m,'',stone[n]),null,0.1);}
for(let n=0;n<4;n++){putId(MAT.track+n,rutOverlay(n,'v'),TILL);putId(MAT.track+4+n,rutOverlay(n,'h'),TILL);}
putId(MAT.track+8,rutOverlay(4,'v','start'),TILL);
putId(MAT.track+9,rutOverlay(5,'v','end'),TILL);
putId(MAT.track+10,rutOverlay(4,'h','end'),TILL);
putId(MAT.track+11,rutOverlay(5,'h','start'),TILL);
for(let n=0;n<4;n++){putId(MAT.singleTrack+n,singleRut(n,'v'),TILL);putId(MAT.singleTrack+4+n,singleRut(n,'h'),TILL);}
putId(MAT.singleTrack+8,singleRut(4,'v','start'),TILL);
putId(MAT.singleTrack+9,singleRut(5,'v','end'),TILL);
putId(MAT.singleTrack+10,singleRut(4,'h','end'),TILL);
putId(MAT.singleTrack+11,singleRut(5,'h','start'),TILL);
putId(MAT.shore,bank);
putId(MAT.woodH,woodH);
putId(MAT.woodV,woodV);

//------------------------------------------------------ 輸出
const raster = (svg,i)=>{
    const size=i<48||i>=116?T:T*SS;
    return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${T} ${T}">${svg}</svg>`)).resize(T,T,{kernel:'mitchell'}).png().toBuffer();
};
const img = {};
const entries=Object.entries(cells);
for(let start=0;start<entries.length;start+=64) {await Promise.all(entries.slice(start,start+64).map(async([i,svg])=>{img[i]=await raster(svg,Number(i));}));}
const water=await waterArt(img[13],img[MAT.dirt]);
for(const id of Object.keys(water.tiles)) {if(Number(id)!==13&&img[id]) {throw new Error(`水岸圖塊 ${id} 已被佔用`);}}
Object.assign(img,water.tiles);
for(const mask of WATER_MASKS) {props[waterTile(mask)]={block:false,water:true,weight:0};}
const sheet = (w, h, list)=>sharp({create:{width:w*T, height:h*T, channels:4, background:{r:0, g:0, b:0, alpha:0}}})
    .composite(list.map(([i, x, y])=>({input:img[i], left:x*T, top:y*T})));
await sheet(COLS, ROWS, Object.keys(img).map(i=>[i, i%COLS, Math.floor(i/COLS)])).png().toFile(PNG);
await fs.promises.writeFile('public/assets/textures/others/town-water-surface.png',waterSurface);
await fs.promises.writeFile('public/assets/textures/others/town-water-shallow.png',waterShallow);
await fs.promises.writeFile('public/assets/textures/others/town-water-cells.png',water.image);
for(const [name,tile] of [['field-01',12],['field-tilled',12],['pool-dug',13]])
{
    await fs.promises.writeFile(`public/assets/textures/prefabs/prefab-${name}.png`,img[tile]);
}

const corner = (m, a, b)=>[0, m & 2 ? b : a, 0, m & 4 ? b : a, 0, m & 8 ? b : a, 0, m & 1 ? b : a];
const edge4 = (m)=>[m & 1 ? 1 : 0, 0, m & 2 ? 1 : 0, 0, m & 4 ? 1 : 0, 0, m & 8 ? 1 : 0, 0];
const range = (r, a, b)=>Array.from({length:b-a+1}, (_, i)=>id(r, a+i));
const span=(start,end)=>Array.from({length:end-start},(_,i)=>start+i);
const grasses=span(MAT.grass,MAT.dirt);
const dirts=span(MAT.dirt,MAT.dirt+64);
const roads=span(MAT.road,MAT.groundEdge);
const color = (name, c, tile)=>({color:c, name, probability:1, tile});
const wang = (name, type, tile, colors, list)=>({colors, name, tile, type, wangtiles:list.map(([tileid, wangid])=>({tileid, wangid})).sort((a, b)=>a.tileid - b.tileid)});
const solid = (ids, c)=>ids.map(i=>[i, corner(15, 0, c)]);
const mids = (r, a, b)=>range(r, 1, 14).map((i, n)=>[i, corner(n+1, a, b)]);
const over = (name, c, r, ids, lab=name)=>wang(name, 'corner', ids[0], [color(lab, c, ids[0])], [...mids(r, 0, 1), ...solid(ids, 1)]);
const room = (name, c, ids)=>over(name, c, 4, ids, '地板');
const wangsets = [
    wang('地表', 'corner', MAT.grass, [color('草地', '#6fa52c', MAT.grass), color('泥土路', '#d08a3c', MAT.dirt)],
        [...solid(grasses, 1), ...solid(dirts, 2),...span(MAT.groundEdge,MAT.roadEdge).map(i=>[i,corner(groundMask(i),1,2)])]),
    wang('石板路','corner',roads[0],[color('石板路','#8d8d8d',roads[0])],[...solid(roads,1),...span(MAT.roadEdge,MAT.track).map(i=>[i,corner(roadMask(i),0,1)])]),
    over('耕地', '#6b3d1e', 3, [id(0, 12)]),
    room('房間（木地板）', '#d08a3c', range(5, 0, 2)),
    room('房間（石地板）', '#8d8d8d', range(5, 3, 5)),
    wang('圍籬', 'edge', id(6, 10), [color('圍籬', '#c0392b', id(6, 10))], range(6, 1, 15).map((i, n)=>[i, edge4(n+1)])),
];
const prop = ([name, value])=>({name, type:typeof value==='boolean' ? 'bool' : 'float', value});
const ids = [...new Set([...Object.keys(props), ...Object.keys(prob)].map(Number))].sort((a, b)=>a - b);
fs.writeFileSync(TSJ, JSON.stringify({columns:COLS, image:`../textures/maps/tiles/${NAME}.png`, imageheight:ROWS*T, imagewidth:COLS*T, margin:0, name:NAME, spacing:0, tilecount:COLS*ROWS,
    tiledversion:'1.11.0', tileheight:T, tiles:ids.map(i=>({id:i, ...(prob[i]!==undefined && {probability:prob[i]}), ...(props[i] && {properties:Object.entries(props[i]).map(prop)})})),
    tilewidth:T, type:'tileset', version:'1.10', wangsets}, null, 1) + '\n');
console.log(`${PNG}：${Object.keys(img).length} 格`);

if(process.argv.includes('--water')) {convertWaterMaps();}

if(process.argv.includes('--redistribute'))
{
    const root='public/assets/maps/';
    const world=JSON.parse(fs.readFileSync(root+'main.world','utf8'));
    for(const {fileName,x,y} of world.maps)
    {
        const file=root+fileName,raw=fs.readFileSync(file,'utf8'),map=JSON.parse(raw);
        const first=map.tilesets.find(t=>t.source?.endsWith('/town-tiles.tsj'))?.firstgid;
        if(first===undefined) {continue;}
        const lawn=map.tilesets.find(t=>t.source?.endsWith('/town-lawn-tiles.tsj'));
        const styles=readStyles(map.properties?.find(p=>p.name===STYLE_PROPERTY)?.value);
        const layers=map.layers.filter(l=>l.type==='tilelayer'&&l.encoding==='base64'&&!l.compression)
            .map(layer=>({layer,data:Buffer.from(layer.data,'base64')}));
        const overlay=layers.find(l=>l.layer.name==='map-1');
        const votes=new Map();
        const ground=layers.find(l=>l.layer.name==='map');
        if(ground) for(let i=0;i<ground.data.length/4;i++)
        {
            const id=(ground.data.readUInt32LE(i*4)&0x0fffffff)-first;
            if(!isGrass(id)||id<MAT.grass) {continue;}
            const wx=x/T+i%ground.layer.width,wy=y/T+Math.floor(i/ground.layer.width),key=blockKey(wx,wy);
            const count=votes.get(key)??[0,0];
            count[id>=MAT.grass+64?1:0]++;
            votes.set(key,count);
        }
        const style=(wx,wy)=>{
            const key=blockKey(wx,wy),count=votes.get(key);
            return styles[key]??(count?(count[1]>count[0]?1:0):defaultGrassStyle(wx,wy));
        };
        let changed=0;
        for(const {layer,data} of layers)
        {
            for(let i=0;i<data.length/4;i++)
            {
                const gid=data.readUInt32LE(i*4),tile=(gid&0x0fffffff)-first;
                if(!gid) {continue;}
                const wx=x/T+i%layer.width,wy=y/T+Math.floor(i/layer.width);
                let id=tile;
                if(lawn&&gid>=lawn.firstgid&&gid<lawn.firstgid+1984)
                {
                    const local=gid-lawn.firstgid;
                    id=local<128?MAT.grass:local>=1920?MAT.dirt:MAT.groundEdge+(local-128)%14;
                }
                let next=alignedTile(id,wx,wy,style(wx,wy));
                if(!isWaterTile(tile)&&tile>=160&&tile<172&&layer.name==='map'&&overlay&&!overlay.data.readUInt32LE(i*4))
                {
                    overlay.data.writeUInt32LE(first+MAT.track+tile-160,i*4);
                    next=alignedTile(MAT.dirt,wx,wy);
                }
                if(tile===next) {continue;}
                data.writeUInt32LE(((gid&0xf0000000)|(first+next))>>>0,i*4);
                changed++;
            }
        }
        for(const {layer,data} of layers) {layer.data=data.toString('base64');}
        if(lawn) {map.tilesets=map.tilesets.filter(t=>t!==lawn);}
        const result=stringify(map,eolOf(raw));
        if(result!==raw) {fs.writeFileSync(file,result);}
        console.log(`${fileName}：${changed} 格重新排列`);
    }
    for(const {fileName,x,y} of world.maps)
    {
        const changed=applyHousePaving(root+fileName,x/T,y/T);
        if(changed) {console.log(`${fileName}：${changed} 格屋旁石板`);}
    }
}

const at = process.argv.indexOf('--preview');
if(at > 0)
{
    const W = 30, H = 20, out = [];
    let seed = 7;
    const pick = (l)=>{seed = (seed*16807) % 2147483647; let r = seed/2147483647*l.reduce((s, i)=>s + (prob[i] ?? 1), 0); return l.find(i=>(r -= prob[i] ?? 1) <= 0) ?? l[0];};
    const inside = (rs, x, y)=>rs.some(([a, b, c, d])=>x>=a && x<=c && y>=b && y<=d);
    const mask = (rs, x, y)=>(inside(rs, x, y) && 1) | (inside(rs, x+1, y) && 2) | (inside(rs, x+1, y+1) && 4) | (inside(rs, x, y+1) && 8);
    const G = {dirt:[[2, 9, 17, 10], [8, 9, 10, 19]], road:[[13, 1, 16, 6]], soil:[[2, 13, 6, 17]]};
    for(let y=0; y<H; y++) for(let x=0; x<18; x++)
    {
        const k = Object.keys(G).find(k=>mask(G[k], x, y)), m = k && mask(G[k], x, y);
        if(k && GROUND[k].clear) {out.push([alignedTile(MAT.grass,x,y), x, y]);}
        const tile=!k?MAT.grass:k==='dirt'?(m===15?MAT.dirt:MAT.groundEdge+m-1):k==='road'?(m===15?MAT.road:MAT.roadEdge+m-1):m===15?id(0,12):id(3,m);
        out.push([alignedTile(tile,x,y),x,y]);
    }
    const R = [[20, 1, 27, 6], [20, 6, 23, 10]], S2 = [[20, 13, 27, 17]];
    for(let y=0; y<H; y++) for(let x=18; x<W; x++)
    {
        for(const [rs, fl] of [[R, range(5, 0, 2)], [S2, range(5, 3, 5)]])
        {
            const m = mask(rs, x, y);
            if(m) {out.push([m===15 ? pick(fl) : id(4, m), x, y]);}
        }
    }
    for(const [i, x, y] of [[id(5, 6), 22, 0], [id(5, 7), 25, 0], [id(5, 6), 24, 12]]) {out.push([i, x, y]);}
    const F = new Set(), key = (x, y)=>`${x},${y}`;
    for(let x=1; x<=11; x++) {F.add(key(x, 1)); if(x!==5 && x!==6) {F.add(key(x, 7));}}
    for(let y=1; y<=7; y++) {F.add(key(1, y)); F.add(key(11, y)); if(y<=4) {F.add(key(6, y));}}
    for(const k of F)
    {
        const [x, y] = k.split(',').map(Number), h = (a, b)=>F.has(key(x+a, y+b)) || (y+b===7 && (x+a===5 || x+a===6) && b===0);
        out.push([id(6, (h(0, -1) && 1) | (h(1, 0) && 2) | (h(0, 1) && 4) | (h(-1, 0) && 8)), x, y]);
    }
    out.push([id(7, 0), 5, 7], [id(7, 1), 6, 7], [id(7, 2), 12, 17], [id(7, 3), 13, 17]);
    const wet=k=>{const [x,y]=k.split(',').map(Number);return x>=12&&x<=17&&y>=12&&y<=16;};
    for(let y=12; y<=16; y++) for(let x=12; x<=17; x++) {out.push([waterTile(maskOf(wet,x,y)), x, y]);}
    for(let x=12; x<=17; x++) {out.push([id(7, 4), x, 13]);}
    for(let y=14; y<=16; y++) {out.push([id(7, 9), 14, y], [id(7, 11), 15, y]);}
    const buf = await sheet(W, H, out).flatten({background:'#15100e'}).png().toBuffer();
    await sharp(buf).resize(W*T*2, H*T*2, {kernel:'nearest'}).png().toFile(process.argv[at+1]);
}
