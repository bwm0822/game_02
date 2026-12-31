import {MAT,STYLE_PROPERTY,alignedTile,blockKey,defaultGrassStyle,readStyles,isGrass,isGround,isPaving,texIndex} from './terrainlayout.mjs'
import {maskOf, waterTile} from './waterlayout.mjs'

const NAME='town-tiles';
const GROUND='map', PAVING='map-1', WATER='water';
const layers=map=>Array.from({length:map.layerCount},(_,i)=>map.layerAt(i));
const layerNamed=(map,name)=>layers(map).find(layer=>layer.isTileLayer&&layer.name===name);
const tilesetFor=map=>map.tilesets.find(set=>set.name===NAME);
const tileId=(layer,x,y)=>{
    const tile=layer.tileAt(x,y);
    return tile&&tile.tileset.name===NAME?tile.id:-1;
};

export function worldOrigin(map)
{
    if(!map||!map.isTileMap||map.infinite||!map.fileName||!tilesetFor(map)) {return null;}
    const fileName=FileInfo.cleanPath(map.fileName);
    let mapsDir=FileInfo.path(fileName);
    while(mapsDir)
    {
        const worldPath=mapsDir+'/main.world';
        if(File.exists(worldPath))
        {
            const file=new TextFile(worldPath,TextFile.ReadOnly);
            const world=JSON.parse(file.readAll());
            file.close();
            const entry=world.maps.find(m=>FileInfo.cleanPath(mapsDir+'/'+m.fileName)===fileName);
            if(entry) {return {x:entry.x/map.tileWidth,y:entry.y/map.tileHeight};}
            return null;
        }
        const parent=FileInfo.path(mapsDir);
        if(parent===mapsDir) {break;}
        mapsDir=parent;
    }
    return null;
}

function inMap(map,rect)
{
    const x=Math.max(0,rect.x),y=Math.max(0,rect.y);
    return {x,y,width:Math.max(0,Math.min(map.width,rect.x+rect.width)-x),
        height:Math.max(0,Math.min(map.height,rect.y+rect.height)-y)};
}

function blockRect(map,origin,x,y)
{
    return inMap(map,{
        x:Math.floor((x+origin.x)/8)*8-origin.x,
        y:Math.floor((y+origin.y)/8)*8-origin.y,width:8,height:8
    });
}

function eachCell(rect,fn)
{
    for(let y=rect.y;y<rect.y+rect.height;y++)
        for(let x=rect.x;x<rect.x+rect.width;x++) {fn(x,y);}
}

function styleFor(layer,rect,origin,styles,edited)
{
    const key=blockKey(rect.x+origin.x,rect.y+origin.y);
    if(styles[key]===0||styles[key]===1) {return styles[key];}
    const count=[0,0];
    eachCell(rect,(x,y)=>{
        if(edited&&edited.contains(x,y)) {return;}
        const id=tileId(layer,x,y), n=texIndex(x+origin.x,y+origin.y,8);
        if(id===MAT.grass+n) {count[0]++;}
        if(id===MAT.grass+64+n) {count[1]++;}
    });
    return count[0]!==count[1]?(count[1]>count[0]?1:0):defaultGrassStyle(rect.x+origin.x,rect.y+origin.y);
}

export function normalizeTerrain(map,layer,region=null,origin=worldOrigin(map))
{
    if(!origin||!layer||!layer.isTileLayer||layer.locked||![GROUND,PAVING].includes(layer.name)) {return 0;}
    const tileset=tilesetFor(map);
    if(!tileset) {return 0;}
    const edit=layer.edit(), rects=region?region.rects:[{x:0,y:0,width:map.width,height:map.height}];
    const ground=layer.name===GROUND, styles=readStyles(map.property(STYLE_PROPERTY));
    let changed=0;
    const align=(x,y,style)=>{
        const id=tileId(layer,x,y);
        if(!(ground?isGround(id):isPaving(id))) {return;}
        const next=alignedTile(id,x+origin.x,y+origin.y,style);
        if(next===id) {return;}
        edit.setTile(x,y,tileset.tile(next),layer.flagsAt(x,y));
        changed++;
    };
    if(ground)
    {
        const blocks=new Map();
        for(const rect of rects) {eachCell(inMap(map,rect),(x,y)=>{
            const key=blockKey(x+origin.x,y+origin.y);
            if(!blocks.has(key)) {blocks.set(key,blockRect(map,origin,x,y));}
        });}
        for(const rect of blocks.values())
        {
            const style=styleFor(layer,rect,origin,styles,region);
            eachCell(rect,(x,y)=>align(x,y,style));
        }
    }
    else for(const rect of rects) {eachCell(inMap(map,rect),(x,y)=>align(x,y));}
    if(changed)
    {
        edit.mergeable=!!region;
        edit.apply();
    }
    return changed;
}

export function paintGrassStyle(map,x,y,style,origin=worldOrigin(map))
{
    const ground=layerNamed(map,GROUND);
    if(!origin||!ground||ground.locked||x<0||y<0||x>=map.width||y>=map.height) {return;}
    const rect=blockRect(map,origin,x,y),key=blockKey(x+origin.x,y+origin.y);
    const styles=readStyles(map.property(STYLE_PROPERTY)),tileset=tilesetFor(map);
    map.macro(style?'帶花草地':'一般草地',()=>{
        if(styles[key]!==style)
        {
            styles[key]=style;
            map.setProperty(STYLE_PROPERTY,JSON.stringify(styles));
        }
        const edit=ground.edit();
        let changed=false;
        eachCell(rect,(px,py)=>{
            const id=tileId(ground,px,py);
            if(!isGrass(id)) {return;}
            const next=alignedTile(id,px+origin.x,py+origin.y,style);
            if(id===next) {return;}
            edit.setTile(px,py,tileset.tile(next));
            changed=true;
        });
        if(changed) {edit.apply();}
    });
}

export function pavingLayer(map)
{
    const ground=layerNamed(map,GROUND);
    if(!ground) {return null;}
    let paving=layerNamed(map,PAVING);
    if(!paving)
    {
        paving=new TileLayer(PAVING);
        paving.width=map.width;
        paving.height=map.height;
        map.insertLayerAt(layers(map).findIndex(l=>l.id===ground.id)+1,paving);
    }
    return paving;
}

function selectTerrainLayer()
{
    const map=tiled.activeAsset, wang=tiled.mapEditor.currentWangSet;
    if(!worldOrigin(map)||!wang||wang.tileset.name!==NAME) {return;}
    const layer=wang.name==='地表'?layerNamed(map,GROUND):wang.name==='石板路'?pavingLayer(map):null;
    if(layer&&map.currentLayer!==layer) {map.currentLayer=layer;}
}

const isWet=tile=>tile?.property('water')===true;
const inBounds=(map,x,y)=>x>=0&&y>=0&&x<map.width&&y<map.height;

export function normalizeWater(map,region=null)
{
    const tileset=tilesetFor(map);
    if(!tileset||map.infinite) {return 0;}
    const tileLayers=layers(map).filter(l=>l.isTileLayer);
    const has=k=>{
        const [x,y]=k.split(',').map(Number);
        return !inBounds(map,x,y)||tileLayers.some(l=>isWet(l.tileAt(x,y)));
    };
    const rects=region?region.rects.map(r=>inMap(map,{x:r.x-1,y:r.y-1,width:r.width+2,height:r.height+2})): [{x:0,y:0,width:map.width,height:map.height}];
    let changed=0;
    for(const layer of tileLayers)
    {
        if(layer.locked) {continue;}
        const edit=layer.edit();
        let count=0;
        for(const rect of rects) eachCell(rect,(x,y)=>{
            const tile=layer.tileAt(x,y);
            if(!isWet(tile)) {return;}
            const id=waterTile(maskOf(has,x,y));
            if(tile.tileset.name===NAME&&tile.id===id&&!layer.flagsAt(x,y)) {return;}
            edit.setTile(x,y,tileset.tile(id));count++;
        });
        if(count) {edit.mergeable=!!region;edit.apply();changed+=count;}
    }
    return changed;
}

function waterLayer(map)
{
    let layer=layerNamed(map,WATER);
    if(layer) {return layer;}
    const ground=layerNamed(map,PAVING)??layerNamed(map,GROUND);
    if(!ground) {return null;}
    layer=new TileLayer(WATER);layer.width=map.width;layer.height=map.height;
    map.insertLayerAt(layers(map).findIndex(l=>l.id===ground.id)+1,layer);
    return layer;
}

export function paintWater(map,x,y,erase)
{
    if(!inBounds(map,x,y)) {return;}
    map.macro('水域地形筆刷',()=>{
        const layer=erase?layerNamed(map,WATER):waterLayer(map);
        if(!layer||layer.locked) {return;}
        map.currentLayer=layer;
        const tile=layer.tileAt(x,y);
        if(erase?!isWet(tile):!!tile) {return;}
        const edit=layer.edit();
        edit.setTile(x,y,erase?null:tilesetFor(map).tile(waterTile(0)));
        edit.apply();
        normalizeWater(map,{rects:[{x,y,width:1,height:1}]});
    });
}

function connectMap(map)
{
    if(!map||!map.isTileMap||mapHooks.has(map)) {return;}
    let normalizing=false;
    const handler=(region,layer)=>{
        if(normalizing) {return;}
        normalizing=true;
        try
        {
            normalizeTerrain(map,layer,region);
            if(layer?.name===WATER) {normalizeWater(map,region);}
        }
        finally {normalizing=false;}
    };
    map.regionEdited.connect(handler);
    mapHooks.set(map,handler);
}

const mapHooks=new Map();
function registerStyleTool(name,title,style)
{
    const paint=tool=>{
        const origin=worldOrigin(tool.map);
        if(!origin) {return;}
        const {x,y}=tool.tilePosition,key=blockKey(x+origin.x,y+origin.y);
        if(key===tool.lastBlock) {return;}
        tool.lastBlock=key;
        paintGrassStyle(tool.map,x,y,style,origin);
    };
    tiled.registerTool(name,{
        name:title,
        targetLayerType:Layer.TileLayerType,
        activated(){const ground=layerNamed(this.map,GROUND);if(ground) {this.map.currentLayer=ground;}},
        updateEnabledState(){this.enabled=!!(worldOrigin(this.map)&&layerNamed(this.map,GROUND));},
        mousePressed(button){
            if(button!==Qt.LeftButton) {return;}
            this.pressed=true;
            this.lastBlock=null;
            paint(this);
        },
        mouseReleased(){this.pressed=false;},
        deactivated(){this.pressed=false;},
        tilePositionChanged(){if(this.pressed) {paint(this);}}
    });
}

if(tiled.mapEditor)
{
    tiled.openAssets.forEach(connectMap);
    tiled.assetOpened.connect(connectMap);
    tiled.assetCreated.connect(connectMap);
    tiled.assetReloaded.connect(connectMap);
    tiled.assetAboutToBeClosed.connect(map=>{
        const handler=mapHooks.get(map);
        if(handler) {map.regionEdited.disconnect(handler);mapHooks.delete(map);}
    });
    tiled.mapEditor.currentWangSetChanged.connect(selectTerrainLayer);
    tiled.mapEditor.currentWangColorIndexChanged.connect(selectTerrainLayer);
    registerStyleTool('TownGrassPlain','一般草地 8×8',0);
    registerStyleTool('TownGrassFlowers','帶花草地 8×8',1);
    tiled.registerTool('TownWaterPaint',{
        name:'水域地形筆刷',
        targetLayerType:Layer.TileLayerType,
        activated(){const layer=layerNamed(this.map,WATER)??layerNamed(this.map,PAVING)??layerNamed(this.map,GROUND);if(layer) {this.map.currentLayer=layer;}},
        updateEnabledState(){this.enabled=!!(this.map&&!this.map.infinite&&tilesetFor(this.map)&&layerNamed(this.map,GROUND));},
        mousePressed(button){
            if(button!==Qt.LeftButton&&button!==Qt.RightButton) {return;}
            this.pressed=true;this.erase=button===Qt.RightButton;
            const {x,y}=this.tilePosition;paintWater(this.map,x,y,this.erase);
        },
        mouseReleased(){this.pressed=false;},
        deactivated(){this.pressed=false;},
        tilePositionChanged(){if(this.pressed) {const {x,y}=this.tilePosition;paintWater(this.map,x,y,this.erase);}}
    });
    const normalize=tiled.registerAction('TownTerrainNormalize',()=>{
        const map=tiled.activeAsset,origin=worldOrigin(map);
        if(!origin) {return;}
        map.macro('排列地表材質',()=>{
            normalizeTerrain(map,layerNamed(map,GROUND),null,origin);
            normalizeTerrain(map,layerNamed(map,PAVING),null,origin);
            normalizeWater(map);
        });
    });
    normalize.text='排列地表材質';
    tiled.extendMenu('Map',[{action:'TownTerrainNormalize'}]);
}
