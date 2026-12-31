// 城鎮圖塊（scripts/towntiles.mjs 產生的 town-tiles）：地形筆刷的規則、在遊戲裡載得到、擋路／開墾／水／橋的屬性
import fs from 'fs'
import sharp from 'sharp'
import {run} from './harness.mjs'
import {useMap} from './watermap.mjs'
import {resolveObject,placeObject,footprint} from '../../src/data/navgrid.js'
import {MAT,alignedTile,blockKey,texIndex} from '../../extensions/terrainlayout.mjs'
import {WATER_BASE_MASKS,WATER_MASKS,waterTile,waterFrame,WATER_ART,maskOf} from '../../extensions/waterlayout.mjs'

const json = f => JSON.parse(fs.readFileSync(new URL(f, new URL('../../public/assets/', import.meta.url)), 'utf8'));
const ts = json('tilesets/town-tiles.tsj');
const farmFirst=ts.tilecount+1;
const W = 24, H = 16, id = (r, c) => r * 16 + c;

// 左上角 (2,2) 起：第 0 列草地、泥土、石板、耕地；第 1 列圍籬、牆；第 2 列開著的柵門；第 3 列水、水上的橋
const SPOTS = {grass: [2, 2, MAT.grass], dirt: [3, 2, MAT.dirt], road: [4, 2, MAT.road], soil: [5, 2, id(0, 12)], edge: [6, 2, MAT.groundEdge+2],
    fence: [2, 4, id(6, 10)], farmFence: [3, 4, farmFirst-1+10], wall: [4, 4, id(4, 12)], shut: [6, 4, id(7, 0)], open: [2, 6, id(7, 2)], water: [2, 8, id(0, 13)], bridge: [4, 8, id(0, 13)],
    flowers:[8,2,MAT.grass+64],ruts:[11,2,MAT.singleTrack],roadEdge:[12,2,MAT.roadEdge]};

function testMap()
{
    const d = json('maps/m/m_00_01.json'), src = d.layers.find(l => l.name === 'water');
    const layer = (n, name, f) => {
        const b = Buffer.alloc(W * H * 4);
        for (let i = 0; i < W * H; i++) {const t = f(i % W, Math.floor(i / W)); b.writeUInt32LE(t === undefined ? 0 : t + 1, i * 4);}
        return {...src, id: n, name, width: W, height: H, data: b.toString('base64'), encoding: 'base64', compression: ''};
    };
    const at = {};
    for (const [x, y, t] of Object.values(SPOTS)) {at[`${x},${y}`] = t;}
    d.width = W; d.height = H;
    d.tilesets = [{firstgid: 1, source: '../../tilesets/town-tiles.tsj'},{firstgid:farmFirst,source:'../../tilesets/farm-fence.tsj'}];
    d.layers = [layer(1, 'ground', () => MAT.grass), layer(2, 'things', (x, y) => at[`${x},${y}`]), layer(3, 'deck', (x, y) => x === 4 && y === 8 ? id(7, 4) : undefined),
        {draworder: 'topdown', id: 4, name: 'obj', objects: [], opacity: 1, type: 'objectgroup', visible: true, x: 0, y: 0}];
    return d;
}

await run('towntiles', async (t) => {
    const count = (name) => ts.wangsets.find(w => w.name === name).wangtiles;
    t.eq('六組地形筆刷', ts.wangsets.map(w => w.name).join(), '地表,石板路,耕地,房間（木地板）,房間（石地板）,圍籬');
    t.eq('圍籬 15 種接法不重複', new Set(count('圍籬').map(w => w.wangid.join())).size, 15);
    const mids = (name, a, b) => {
        const has = new Set(count(name).map(w => w.wangid.join()));
        return Array.from({length: 14}, (_, i) => i + 1).every(m => has.has([0, m & 2 ? b : a, 0, m & 4 ? b : a, 0, m & 8 ? b : a, 0, m & 1 ? b : a].join()));
    };
    t.check('草地跟泥土、石板跟空白、耕地跟空白的 14 種交界都有', mids('地表', 1, 2) && mids('石板路', 0, 1) && mids('耕地', 0, 1));
    t.eq('草地僅保留兩套完整紋理', count('地表').filter(w=>w.wangid.join()==='0,1,0,1,0,1,0,1').length,128);
    t.eq('泥土僅保留一套完整紋理', count('地表').filter(w=>w.wangid.join()==='0,2,0,2,0,2,0,2').length,64);
    t.check('世界座標為負數時依然正確對齊',texIndex(-100,-1,8)===60&&blockKey(-100,-1)==='-13,-1'
        &&alignedTile(MAT.grass,-100,-1,1)===MAT.grass+64+60
        &&alignedTile(MAT.groundEdge+2,-100,-1)===MAT.groundEdge+60*14+2
        &&alignedTile(MAT.road,-100,-1)===MAT.road+12);
    const used = json('maps/main.world').maps.map(({fileName})=>{
        const m=json('maps/'+fileName),first=m.tilesets.find(t=>t.source.endsWith('/town-tiles.tsj')).firstgid;
        const b=Buffer.from(m.layers.find(l=>l.name==='map').data,'base64'), found=new Set();
        for(let i=0;i<b.length;i+=4) {const tile=(b.readUInt32LE(i)&0x1fffffff)-first; if(tile>=176&&tile<304) {found.add(tile);}}
        return found.size;
    });
    t.check('三張世界地圖皆使用連續材質的草地變體', used.every(n=>n>=64), used.join());
    const village=json('maps/m/m_00_00.json'),town=village.tilesets.find(x=>x.source.endsWith('/town-tiles.tsj'));
    const ground=Buffer.from(village.layers.find(l=>l.name==='map').data,'base64');
    const paving=Buffer.from(village.layers.find(l=>l.name==='map-1').data,'base64');
    const farm=village.tilesets.find(x=>x.source.endsWith('/farm-fence.tsj'));
    const fenceIds=new Set(json('tilesets/farm-fence.tsj').tiles.map(t=>farm.firstgid+t.id));
    const roadMasks=new Map(count('石板路').map(({tileid,wangid})=>[tileid,wangid[7]|wangid[1]<<1|wangid[3]<<2|wangid[5]<<3]));
    const villageUrl=new URL('../../public/assets/maps/m/m_00_00.json',import.meta.url);
    const buildings=village.layers.filter(l=>l.type==='objectgroup').flatMap(l=>l.objects).map(o=>
        resolveObject(o,o.template?JSON.parse(fs.readFileSync(new URL(o.template,villageUrl),'utf8')):null))
        .filter(o=>o.gid&&/^(house|inn|cabin|hut|shed)-/.test(o.props.prefab??''));
    const prefabs=json('json/prefab.json');
    const gaps=[],baseGaps=[],corners=new Set(),cells=new Set();
    for(const o of buildings)
    {
        const {posG,grid}=placeObject({...o,pf:prefabs[o.props.prefab]});
        const {x0,y0,x1,y1}=footprint(posG,grid,village.tilewidth,village.tileheight);
        for(let y=y0;y<=y1+1;y++) for(let x=x0;x<=x1+1;x++) {corners.add(`${x},${y}`);}
        for(let y=y0-1;y<=y1+1;y++) for(let x=x0-1;x<=x1+1;x++) {cells.add(y*village.width+x);}
    }
    let edges=0,rounded=0;
    for(const cell of cells)
    {
        const x=cell%village.width,y=Math.floor(cell/village.width),i=cell*4;
        const expected=(corners.has(`${x},${y}`)?1:0)|(corners.has(`${x+1},${y}`)?2:0)|(corners.has(`${x+1},${y+1}`)?4:0)|(corners.has(`${x},${y+1}`)?8:0);
        const gid=paving.readUInt32LE(i)&0x1fffffff,mask=roadMasks.get(gid-town.firstgid)??0;
        if((mask&expected)!==expected&&!fenceIds.has(gid)) {gaps.push(`${x},${y}`);}
        if(mask&&mask===expected&&mask!==15) {edges++; if((mask&(mask-1))===0) {rounded++;}}
        const base=(ground.readUInt32LE(i)&0x1fffffff)-town.firstgid;
        if(!(base>=176&&base<432)&&!(base>=448&&base<1344)) {baseGaps.push(`${x},${y}`);}
    }
    t.check('每棟房屋實際佔格外一格在 map-1 鋪同款石板或保留柵欄',buildings.length>0&&!gaps.length,gaps.slice(0,10).join(' '));
    t.check('屋旁石板外緣有自然交界和圓角',edges>buildings.length&&rounded>=buildings.length,`${edges} 邊緣、${rounded} 圓角`);
    t.check('屋旁 map 底層保留草地、泥土及交界',!baseGaps.length,baseGaps.slice(0,10).join(' '));
    t.check('村莊已移除淘汰的庭院圖塊集',!village.tilesets.some(x=>x.source.endsWith('/town-lawn-tiles.tsj')));
    const {data, info} = await sharp(fs.readFileSync(new URL('../../public/assets/textures/maps/tiles/town-tiles.png', import.meta.url))).raw().toBuffer({resolveWithObject: true});
    const alpha = (tile, bit) => data[((Math.floor(tile/16)*32+(bit&3?2:29))*info.width+tile%16*32+(bit&9?2:29))*4+3];
    t.check('石板、耕地交界：沒鋪的角透明、有鋪的角不透明', [MAT.roadEdge-1,id(3,0)].every(start => Array.from({length: 14}, (_, i) => i + 1).every(m =>
        [1, 2, 4, 8].every(b => alpha(start+m, b) === (m & b ? 255 : 0)))));
    const waterIds=new Set(ts.tiles.filter(t=>t.properties?.some(p=>p.name==='water'&&p.value)).map(t=>t.id));
    t.check('47 種基礎水岸及 114 種弧線銜接圖塊都標記為水，且編號不重複',WATER_BASE_MASKS.length===47&&waterIds.size===161&&WATER_MASKS.length===161&&WATER_MASKS.every(m=>waterIds.has(waterTile(m)))&&new Set(WATER_MASKS.map(waterFrame)).size===161);
    const {data:art,info:artInfo}=await sharp('public/assets/textures/others/town-water-cells.png').raw().toBuffer({resolveWithObject:true});
    const {size,pad,cols,panels}=WATER_ART, step=size+pad*2;
    const sample=(mask,panel,x,y,c)=>{const frame=waterFrame(mask)+panel*cols;return art[((Math.floor(frame/(cols*panels))*step+pad+y)*artInfo.width+(frame%(cols*panels))*step+pad+x)*4+c];};
    t.check('單格的預製圓角透明，中心可游；岸邊疊圖與成品分開',sample(15,0,0,0,3)===0&&sample(15,2,16,16,0)>=10&&sample(15,1,16,6,3)>0&&sample(15,1,16,16,3)===0);
    for(const {fileName} of json('maps/main.world').maps)
    {
        const m=json('maps/'+fileName),first=m.tilesets.find(t=>t.source.endsWith('/town-tiles.tsj')).firstgid;
        const l=m.layers.find(l=>l.name==='water');if(!l) {continue;}
        const b=Buffer.from(l.data,'base64'),wet=new Set(),cells=[];
        for(let i=0;i<b.length/4;i++) {const id=(b.readUInt32LE(i*4)&0x0fffffff)-first;if(waterIds.has(id)) {const x=i%l.width,y=Math.floor(i/l.width);wet.add(`${x},${y}`);cells.push({x,y,id});}}
        const has=k=>{const [x,y]=k.split(',').map(Number);return wet.has(k)||x<0||y<0||x>=m.width||y>=m.height;};
        t.check(`${fileName} 水岸圖塊已拼接`,cells.length>0&&cells.every(({x,y,id})=>id===waterTile(maskOf(has,x,y))));
    }

    await useMap(t.page, testMap());
    await t.newGame();
    t.check('村莊石板材質已載入',await t.eval(d=>d.game.textures.exists('town-tiles')));
    t.check('村莊木柵欄已載入',await t.eval(d=>d.game.textures.exists('farm-fence')));
    await t.gotoMap('m/m_00_01');
    const r = await t.eval((d, S) => {
        const {map} = d.game.scene.getScene('GameScene'), o = {tex: d.game.textures.exists('town-tiles')};
        for (const [k, [x, y]] of Object.entries(S)) {o[k] = {w: map.graph.grid[y][x].weight, till: map.tillGrid[y][x], water: `${x},${y}` in map._water, decks: map._water[`${x},${y}`]?.decks.length ?? 0};}
        return o;
    }, SPOTS);
    t.check('圖載進來了', r.tex);
    t.eq('走不過去的：圍籬、木柵欄、牆、關著的柵門', Object.keys(SPOTS).filter(k => r[k].w === 0 && !r[k].water).join(), 'fence,farmFence,wall,shut');
    t.eq('能開墾的：草地、泥土、耕地的整格', Object.keys(SPOTS).filter(k => r[k].till && !r[k].water).join(), 'grass,dirt,soil,flowers,ruts');
    t.check('疊在草地上的石板路可通行、不能開墾',r.road.w>0&&!r.road.till);
    t.eq('水、水上的橋', Object.keys(SPOTS).filter(k => r[k].water).map(k => k + r[k].decks).join(), 'water0,bridge1');
});
