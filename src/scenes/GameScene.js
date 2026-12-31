import {Scene} from 'phaser'
import Map from '../manager/map.js'
import Record from '../infra/record.js'
import {GM,UI,GS} from '../core/setting.js'
import {Occlusion} from '../core/occlusion.js'
import {DEBUG,T,dlog} from '../core/debug.js'
import Ui from '../ui/uicommon.js'
import UiMark from '../ui/uimark.js'
import UiCursor from '../ui/uicursor.js'
import UiMain from '../ui/uimain.js'
import UiSleeping from '../ui/uisleeping.js'
import {lutAmbient} from '../data/ambient.js'
import TimeSystem from '../systems/time.js'
import AudioManager from '../manager/audio.js'
import {GameObject} from '../core/gameobject.js'
import {MiniMap} from '../manager/minimap.js'
import ScheduleManager from '../manager/schedule.js'
import Story from '../systems/story.js'
import Guild from '../systems/guild.js'
import Inn from '../systems/inn.js'
import Sleep from '../systems/sleep.js'
import Battle from '../systems/battle.js'
import {hitRate} from '../core/combat.js'
import {Player} from '../roles/player.js'
import Fixture from '../items/fixture.js'
import Utility from '../core/utility.js'
import DB from '../data/db.js'
import {prefabGhost} from '../core/prefab.js'
import Spot from '../items/spot.js'
import {sideOf, onOf, usageOf} from '../data/caps.js'
import {DIRS, adjacentMap, edgeTiles, landing} from '../data/edge.js'
import {waterTiles, waterSpot} from '../data/waterdata.js'
import {keyOf} from '../data/pooldata.js'
import TileMap from '../core/tilemap.js'

const PLACE_RANGE = 2;  // 放置範圍：玩家周圍 ±2 格(5x5)

const INDOOR_AMBIENT = 0xffffff;

export class GameScene extends Scene
{
    constructor (key='GameScene')
    {
        console.log(`[${key}]`);
        super(key);
    }

    get mapName() {return this._data.map;}

    init(data) 
    {
        dlog(T.SCENE)('[1] init');
        this._data = data;
    }

    update(time, delta)
    {
        this.cameraMove();
        this._refreshCursor();
        this._refreshHitRate();
        this.occlusion?.update(delta);
    }

    // 依 main.world 找出目前地圖在世界座標中的位置(x,y,width,height)
    _findWorldMap(mapName)
    {
        const world = this.cache.json.get('world');
        return world?.maps.find(m=>m.fileName===`${mapName}.json`);
    }

    // 地圖四個角同時符合兩個方向的邊界條件(例如左上角 tx<=0 也 ty<=0)，乾脆設成不可走(weight=0)，
    // 玩家永遠站不到那格，就不用煩惱出口物件該建在哪個方向、會不會兩個方向都建、疊在一起
    _blockCorners()
    {
        const cols = this.map.map.width, rows = this.map.map.height;
        [[0,0],[cols-1,0],[0,rows-1],[cols-1,rows-1]].forEach(([tx,ty])=>{
            this.map.setWeight(this.map.tileToWorld(tx,ty), 0);
            if(this.map.isWater(tx,ty)) {this.map.setWater(tx,ty,false);}
        });
    }

    // 在有鄰圖的邊界上，每一格可通行的 tile 建立一個 Port 出口物件，點擊後切到鄰圖對應座標(不用走到才判斷)
    // 水格的出口(docs/boat.md)：在船上才看得到，蓋了橋就跟陸地一樣
    _createEdgeExits()
    {
        if(!this._worldMap) {return;}

        this._blockCorners();

        const cols = this.map.map.width, rows = this.map.map.height;
        const tw = this.map.map.tileWidth, th = this.map.map.tileHeight;
        // frame 對照 textures/icons/cursors_atlas.json 的座標換算成 cursors spritesheet(33x33,margin 1,14 欄) 的 index：
        // arrow_n=1, arrow_s=2, arrow_e=0, arrow_w=29
        const frames = {t:1, b:2, l:29, r:0};
        const isCorner = (tx,ty)=>(tx===0 || tx===cols-1) && (ty===0 || ty===rows-1);

        for(const dir of DIRS)
        {
            const next = adjacentMap(this.cache.json.get('world').maps, this._worldMap, dir);
            if(!next) {continue;}

            const map = next.fileName.replace(/\.json$/,'');

            edgeTiles(dir, cols, rows).forEach(([tx,ty])=>{
                const water = this.map.wasWater(tx,ty);
                if(isCorner(tx,ty) || (!water && this.map.getWeightByTile(tx,ty)===0)) {return;}   // 碰撞格不放出口

                const [ntx, nty] = landing(this._worldMap, next, dir, tx, ty, tw, th);
                const pos = {x:ntx*tw+tw/2, y:nty*th+th/2};

                const {x,y} = this.map.tileToWorld(tx,ty);
                const exit = new (Fixture.of('port'))(this,x,y).init_exit({icon:`cursors:${frames[dir]}`, map, dest:pos, water});
                if(water) {this._waterExits.push({exit,tx,ty});}
            });
        }
        this._syncWaterExits();
    }

    _syncWaterExits() {this._waterExits.forEach(({exit,tx,ty})=>exit.setVisible(!this.map.isWater(tx,ty) || !!GM.player?.sailing));}

    // 坐船去另一張圖：落腳的地方停不停得下整艘船(照那張圖的圖塊＋存檔裡填掉的、蓋的橋)；大船往旁邊找一點，順便把 pos 改成找到的
    async _waterAt(config)
    {
        const {map, pos} = config, hull = GM.player.carrier.hull;
        await TileMap.load(this, map);
        const data = this.cache.tilemap.get(map).data, bridged = new Set();
        const {tilewidth:tw, tileheight:th} = data, wet = waterTiles(data, data.tilesets, {bridged});
        const rec = Record.game.scenes?.[map]?._water;
        const free = (x, y)=>{const k = keyOf(x, y); return k in wet && !bridged.has(k) && !rec?.gone?.includes(k) && !rec?.cells?.[k]?.bridge;};
        const at = waterSpot([Math.floor(pos.x/tw), Math.floor(pos.y/th)], hull, hull.tw - 1, free);
        if(at) {config.pos = {x:(at[0] + 0.5)*tw, y:(at[1] + 0.5)*th};}
        return !!at;
    }

    async _changeScene(config)
    {
        if(this._transitioning || !GM.player.isAlive) {return;}
        if(Battle.cornered(this)) {this.events.emit('msg', '_exit_threat'.lab()); return;}
        this._transitioning = true;
        GM.player.stop();
        if(config.water && !await this._waterAt(config))
        {
            this._transitioning = false;
            this.events.emit('msg', '_no_waterway'.lab());
            return;
        }
        await GM.player.passTurn();
        if(!GM.player.isAlive) {this._transitioning = false; return;}
        Ui.get(UI.TAG.CHANGESCENE).start(()=>{this.gotoScene(config);});
    }

    _refreshCursor()
    {
        // 選取/取消 area-like 技能時，目前 hover 中物件的白框要立即熄滅/恢復
        const selArea = !!GM.player?.isSelAreaLike?.();
        if(selArea !== this._selArea)
        {
            this._selArea = selArea;
            this._ent?.refreshOutline?.();
        }

        if(this._atEdge) {return;}
        if(this._aiming()) {this._lastAct = null; return;}   // 清掉，取消技能／瞄準後才會恢復成物件的互動游標
        if(!this._ent) {return;}

        const act = this._cursorAct(this._ent);
        if(act !== this._lastAct)
        {
            this._lastAct = act;
            UiCursor.set(act);
        }
    }

    // 攻擊游標、單體技能的準星上方顯示命中率；其他游標(偷竊機率…)的字不碰
    _refreshHitRate()
    {
        const key = UiCursor.key, ent = this._ent, p = GM.player;
        if((key!==GM.ATTACK && key!=='aim') || Ui.mode!==UI.MODE.NORMAL) {return;}
        let rate = null;
        if(key==='aim') {if(p?.sta===GM.ST.ABILITY) {rate = p.abHitRate?.(ent) ?? null;}}
        else if(!this._aiming() && p?.calcStats && ent?.calcStats && ent.act===GM.ATTACK) {rate = hitRate(p, ent);}
        UiCursor.text(rate===null ? '' : `${Math.floor(rate*100 + 1e-6)}%`);    // 1e-6：0.29*100＝28.999…
    }

    // 選了技能或在拋竿瞄準：游標由瞄準自己管
    _aiming() {const s = GM.player?.sta; return s===GM.ST.ABILITY || s===GM.ST.AIM;}

    // 左鍵走過去的目標：點橋＝走到那一格，當成點地面
    get _goEnt() {return this._ent?.walkOver && !this._ent.act ? null : this._ent;}

    // 睡覺時只有自己(右鍵起床)可互動，其他物件維持預設游標
    _cursorAct(ent)
    {
        if(GM.player.sta===GM.ST.SLEEP) {return ent===GM.player ? GM.WAKE : undefined;}
        return ent.act;
    }

    async create ()
    {
        GS.mode = GM.MODE.NORMAL;

        dlog(T.SCENE)('[2] create')
        this._dbgPos = null;
        this._graphics = null;
        this._dbgPath = null;
        this._pos = null;
        this._act = 'go';
        this._ent = null;
        this._lastAct = null;
        this._transitioning = false;
        this._worldMap = null;
        this._waterExits = [];
        this.roles = [];
        this.occlusion = new Occlusion(this);
        // this.entities = [];
        GameObject.gid=0;
        this.gos = {};
        this.named = {};
        this.loadRecord();
        this.setEvent();
        this.initUI();
        this.lights.enable();

        await new Map(this).createMap(this._data.map, true);
        this.initAmbient();
        this._worldMap = this._findWorldMap(this._data.map);
        this._createEdgeExits();
        await MiniMap.init(this);
        this.createRuntime();
        this.setPosition(Player);
        this.initSchedule();
        TimeSystem.register(Story.onTime.bind(Story));
        TimeSystem.register(Guild.onTime.bind(Guild));
        TimeSystem.register(Inn.onTime.bind(Inn));
        Story.onEnter();
        this.dbgRect();
        this.processInput();

        AudioManager.init(this);
        TimeSystem.start();
        Ui.get(UI.TAG.MESSAGE).clean();
        Ui.get(UI.TAG.CHANGESCENE).done();
        AudioManager.bgmStart();

        this.log();
        this.save();    // createRuntime() 已經清空 runtime，要等場上的物件都建好才存，不然讀檔會少掉地上的東西

        this.process();
    }

    // 換地圖後 await 可能才醒來：不停掉的話，角色都銷毀了、每個 await 立刻完成，會空轉卡死頁面(或跟新地圖的迴圈一起跑)
    async process()
    {
        let on = true;
        this.events.once('shutdown', ()=>{on = false;});

        await GM.player.process({skipTurnStart:true});
        if(!on) {return;}
        await TimeSystem.inc();

        while(on)
        {
            if(GS.mode===GM.MODE.NORMAL)
            {
                const ps = this.roles.map(role=>role.process());
                const rs = await Promise.allSettled(ps);
                // console.log(rs);
            }
            else
            {
                for(let i=0;i<this.roles.length;i++)
                {
                    if(this.roles[i].isPlayer) {continue;}
                    await this.roles[i].process();
                    if(!on) {return;}
                }
                await GM.player.process();
            }
            if(!on) {return;}
            await TimeSystem.inc();
            if(!on) {return;}
            Battle.tick(this);
        }
    }

    log()
    {
        dlog(T.SCENE)("Roles:", this.roles);
        // dlog(T.SCENE)("Entities:", this.entities);
        dlog(T.SCENE)("gos:", this.gos);
    }

    // 地圖屬性 ambient＝固定環境光；沒寫時 indoor（室內）固定全亮、室外照時間查 lutAmbient
    initAmbient()
    {
        const {ambient, indoor} = Utility.getProps({properties:this.map.map.properties});
        const amb = ambient ?? (indoor ? INDOOR_AMBIENT : null);
        if(amb!=null) {this.lights.setAmbientColor(parseInt(amb));}
        else {TimeSystem.register(this.setAmbient.bind(this));}
    }

    setAmbient(dt,time)
    {
        this.lights.setAmbientColor(this.getAmbientColor(time));
    }

    getAmbientColor(time)
    {
        return lutAmbient[time.h];
    }

    createRuntime()
    {
        let objs = Record.game.scenes?.[this._data.map]?.runtime;
        if(objs)
        {
            objs.forEach((obj)=>{
                const cls = Map.classOf(obj.type??'pickup');
                if(cls) {new cls(this,obj.x,obj.y).init_runtime(obj);}
            });
            Record.game.scenes[this._data.map].runtime = [];
        }
        if(this._pools) {this._pools.hold = false;}     // 地圖的水、挖的水都建好了才分池
    }

    loadRecord()
    {
        TimeSystem.load();
        //Role.Player.load();
    }

    initSchedule()
    {
        ScheduleManager.init(this);
        TimeSystem.register(ScheduleManager.update.bind(ScheduleManager));
    }

    cameraMove()
    {
        if(this._atEdge)
        {
            this.cameras.main.scrollX += this._mv.x;
            this.cameras.main.scrollY += this._mv.y;
        }
    }

    cameraPan()
    {
        const {x, y} = GM.player.pos;
        this.cameras.main.pan(x, y, 100, 'Power2');
        // pan 結束後再開始跟隨
        this.cameras.main.once('camerapancomplete', () => {
            this.setCameraFollow(GM.CAM_CENTER);
        });
    }

    isMouseAtEdge(pointer)
    {
        const p = pointer;
        const m = 5;
        const atEdge = p.x<=m||p.x>=GM.w-m||p.y<=m||p.y>=GM.h-m;
        const d = 3.5;

        if(atEdge && GM.player.sta!==GM.ST.MOVING)
        {
            // console.log('--------------- edge:',p.x,p.y)
            this._mv = {x : p.x<GM.w*0.2 ? -d :
                            p.x>GM.w*0.8 ? d : 0, 
                        y : p.y<GM.h*0.2 ? -d :
                            p.y>GM.h*0.8 ? d : 0};

            if(!this._atEdge)
            {
                this._atEdge=true;
                this._atEdge=true;
                this._path=null;
                this.stopCameraFollow();
                this.clearPath();
                UiCursor.set('cross');
            }
        }
        else if(this._atEdge)
        {
            this._atEdge=false;
            UiCursor.set('none');
        }

        return this._atEdge;
    }

    stopCameraFollow()
    {
        this._follow=false;
        this.cameras.main.stopFollow();
    }

    setCameraFollow(mode)
    {
        this._follow=true;
        dlog(T.SCENE)('setCameraFollow:',mode)
        let offsetX=0,offsetY=0;
        if((mode&GM.CAM_LEFT_TOP)==GM.CAM_LEFT_TOP) {mode=GM.CAM_LEFT_TOP;}
        else {mode&=~GM.CAM_LEFT_TOP;}
        
        switch(mode)
        {
            case GM.CAM_CENTER: 
                offsetX = 0; offsetY = 0; break;
            case GM.CAM_LEFT: 
                offsetX = -this.cameras.main.width/4; offsetY = 0; break;
            case GM.CAM_RIGHT: 
                offsetX = this.cameras.main.width/4; offsetY = 0; break;
            case GM.CAM_LEFT_TOP:
                offsetX = -this.cameras.main.width/4;
                offsetY = this.map.small ? 0 : -this.cameras.main.width/4; break;
            case GM.CAM_TOP:
                offsetX = 0; offsetY = -this.cameras.main.height/3; break;
            case GM.CAM_BOTTOM:
                offsetX = 0; offsetY = this.cameras.main.height/3; break;
            default:
                offsetX = 0; offsetY = 0; break;
        }

    
        if(this.map.small)
        {
            this.cameras.main.centerOn(this.map.center.x-offsetX,this.map.center.y-offsetY);
        }
        else
        {
            const pl = GM.player;      // 坐船時人在船的 container 裡，x/y 是相對船的，要跟世界座標
            this.cameras.main.startFollow({get x() {return pl.pos.x;}, get y() {return pl.pos.y;}},true,0.01,0.01,offsetX,offsetY);
        }
      
    }

    setPosition(classType)
    {
        let pos;
        if(this._data.pos) {pos = this._data.pos}
        else {
            dlog(T.SCENE)('----- entry=',this._data.entry)
            dlog(T.SCENE)(this.gos)
            const target = this.named[this._data.entry];
            if(!target)
            {
                console.warn(`[setPosition] map=${this._data.map} 找不到落腳點 entry「${this._data.entry}」，改用地圖中心點`);
                pos = this.map.center;
            }
            else {pos = target.getPts(GM.player)[0];}
        }

        dlog(T.SCENE)('------------ pos=',pos)
        new classType(this,pos.x,pos.y).init_runtime(Record.game.pid ??= DB.playerIds()[0]).load();
        if(!GM.player.isAlive) {GM.player.heal({m:1});}     // 舊版會在死掉後存檔，救回那種存檔

        this.setCameraFollow(GM.CAM_CENTER);
 
        Record.game.pos = GM.player.pos;   
        Record.game.map = this._data.map;
        delete Record.game.ambient;
    }

    initUI()
    {
        UiCursor.set();
        new UiMark(this);
        Ui.on(UI.TAG.MAIN);
        Ui.on(UI.TAG.EFFECT)
        TimeSystem.register(UiMain.updateTime.bind(UiMain))
        TimeSystem.register(UiSleeping.updateTime.bind(UiSleeping))
    }

    processInput()
    {    
        this.input
        .on('pointerdown', (pointer)=>{
            this.onPointerDown(pointer);
            // console.log('game down')
        })
        .on('pointermove',(pointer)=>{
            this.onPointerMove(pointer);
            // console.log('game move:',pointer.x,pointer.y,pointer.worldX,pointer.worldY)
        })

        this.input.keyboard.on('keydown-ESC', ()=>{
            if(Sleep.busy) {Sleep.stop();}
            else if(GM.player?.sta===GM.ST.BUSY) {GM.player.stopBusy('cancel');}
            else if(GM.player?.sta===GM.ST.AIM) {GM.player.aimCancel(); UiCursor.set();}
            else {this.cancelAbility();}
        });

        // C＝隨手做的製作面板（打字中不算）
        this.input.keyboard.on('keydown-C', ()=>{
            if(/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) {return;}
            if(GM.player?.sta!==GM.ST.IDLE && !Ui.get(UI.TAG.CRAFT)?.isOpen) {return;}
            Ui.get(UI.TAG.CRAFT)?.toggle(null);
        });

        //this.keys = this.input.keyboard.createCursorKeys();
        //this.input.keyboard.on('keydown',()=>{this.keyin();})
    }

    onPointerDown(pointer,gameObject)
    {        
        if(GM.player.sta===GM.ST.SLEEP) {return;}

        if(GM.player.sta===GM.ST.ACTION) {return;}

        if(GM.player.sta===GM.ST.BUSY)
        {
            if(pointer.leftButtonDown()) {GM.player.busyClick({x:pointer.worldX, y:pointer.worldY});}
            else {GM.player.stopBusy('cancel');}
            return;
        }

        if(GM.player.sta===GM.ST.AIM)
        {
            if(pointer.leftButtonDown()) {GM.player.aimPick({x:pointer.worldX, y:pointer.worldY});}
            else {GM.player.aimCancel(); UiCursor.set(this._ent ? this._cursorAct(this._ent) : undefined);}
            return;
        }

        if (pointer.rightButtonDown())
        {
            dlog(T.SCENE)('right');
            if(Ui.mode===UI.MODE.PLACE) {this.exitPlaceMode();}
            else if(GM.player.sta===GM.ST.ABILITY)
            {
                if(!Object.keys(this._ent?.acts ?? {}).length) {this.cancelAbility();}   // 有選單的物件＝看選單，技能留著
            }
            else {this.groundOption(pointer);}
        }
        else if (pointer.middleButtonDown())
        {
            dlog(T.SCENE)('middle');
        }
        else
        {
            let pt = {x:pointer.worldX, y:pointer.worldY};
            if(Ui.mode===UI.MODE.PLACE)
            {
                this.doPlace(pt);
            }
            else if(GM.player.sta===GM.ST.MOVING)
            {
                GM.player.stop();
            }
            else if(GM.player.sta===GM.ST.ABILITY)
            {
                GM.player.cmd({pt:pt,ent:this._ent});
            }
            else if(this._path?.state===GM.PATH_OK)
            {
                if(!this._follow) {this.cameraPan(pt);}
                GM.player.cmd({pt:pt,ent:this._goEnt,path:this._path});
                UiMark.close();
                // this._path=null;
            }
        }
    }

    // 取消選取中的技能；選技能時路徑沒更新，照游標現在的位置重算，免得下一次左鍵走到舊的地方
    cancelAbility()
    {
        if(!Ui.get(UI.TAG.MAIN)?.cancelAbility()) {return;}
        UiCursor.set(this._ent ? this._cursorAct(this._ent) : undefined);
        const p = this.input.activePointer;
        this.showPath(this.cameras.main.getWorldPoint(p.x, p.y), this._goEnt);
    }

    onPointerMove(pointer)
    {
        if(Record.setting.mouseEdgeMove&&this.isMouseAtEdge(pointer))
        {
            return;
        }

        if(DEBUG.enable&&DEBUG.loc) {this.showMousePos();}
        if(Ui.mode===UI.MODE.PLACE)
        {
            this.previewPlace({x:pointer.worldX, y:pointer.worldY});
            return;
        }
        if(GM.player.sta===GM.ST.AIM)
        {
            UiCursor.set(GM.player.aimHover({x:pointer.worldX, y:pointer.worldY}) ? 'aim' : 'none');
            return;
        }
        if(GM.player.sta===GM.ST.ABILITY)
        {
            let pt = {x:pointer.worldX,y:pointer.worldY};
            if(GM.player.isSelAreaLike?.())   // AREA/SUMMON 在有效範圍內已經有範圍預覽(previewArea)可以看，不用再疊準星；範圍外還是要顯示 none 提示不能點
            {
                if(GM.player.isInRange(pt)) {UiCursor.hide();}
                else {UiCursor.set('none');}
            }
            else if(GM.player.isInRange(pt)) {UiCursor.set('aim');}
            else {UiCursor.set('none');}
            GM.player.previewArea?.(pt);
            return;
        }
        else if(GM.player.sta===GM.ST.SLEEP) {return;}
        else if(GM.player.sta===GM.ST.IDLE)
        {
            const ep = {x:pointer.worldX,y:pointer.worldY};
            this.showPath(ep, this._goEnt);
        }
    }

    keyin()
    {
        let mx=0,my=0
        if(this.keys.left.isDown){mx--;}
        if(this.keys.right.isDown){mx++;}
        if(this.keys.up.isDown){my--;}
        if(this.keys.down.isDown){my++;}
        if(mx!=0||my!=0)
        {
            GM.player.stepMove(mx,my);
            this.clearPath();
        }
    }

    showPath(ep, ent)
    {
        if(ent===GM.player) {this._path=null; return;}
        // const pts = ent?.pts ?? [pt];
        // const pts = ent?.getPts(GM.player) ?? [pt];
        // const path = GM.player.showPath(pts,ent);
        const path = GM.player.showPath({ep,ent});
        if(path)
        {
            // 佔多格角色的錨點可能不在游標格，方塊一律畫在游標格
            const mp = ent ? path.ep : this.map.tileToWorld(...this.map.worldToTile(ep.x, ep.y));
            if(path.state===GM.PATH_OK)
            {
                if(this._ent) {UiMark.close();}
                else {UiMark.show(mp,GM.COLOR.WHITE);}
            }
            else
            {
                UiMark.show(mp,GM.COLOR.RED);
            }
        }
        else
        {
            UiMark.close();
        }

        this._path = path;
    }

    clearPath()
    {
        // console.log('clearpath')
        // 放置模式下滑鼠移到 HUD 上：收起殘影、游標回來
        if(Ui.mode===UI.MODE.PLACE)
        {
            this._placeGhost?.setVisible(false);
            UiCursor.show();
            return;
        }
        GM.player?.hidePath();
        UiMark.close();
        UiCursor.set(); 
    }

    npcPath(on) 
    {
        this.roles.forEach(role=>{
            if(role.isPlayer) {return;}
            if(on) {role.updateDebugPath();}
            else  {role.hidePath();}
        });
    }

    // 死了就不寫檔：存進去的話，讀回來是生命 0 的活人，再也不會打輸
    save()
    {
        if(!GM.player?.isAlive) {return;}
        GM.player?.stopBusy?.('save');
        GM.player?.aimCancel?.();
        Record.game.pos = GM.player.pos;
        // 先清空 runtime，下面 go.save?.() 才會重新 push 目前場上還有的物件；不清的話同一次
        // 進地圖存檔存好幾次，每次都疊加一份，離開再回來 createRuntime() 就會重複生成掉落物
        if(Record.game.scenes?.[this._data.map]?.runtime) {Record.game.scenes[this._data.map].runtime = [];}
        // console.log('gos:',this.gos)
        // this.gos.forEach(go=>go.save?.())
        Object.values(this.gos).forEach(go=>go.save?.())
        this._pools?.save();
        this.roles.forEach(role=>role.save())
        TimeSystem.save();
        Record.saveGame();
    }

    mainMenu()
    {
        dlog(T.SCENE)('------------------------ mainMenu')
        if(!Battle.on) {this.save();}
        this.scene.stop('UI');
        this.scene.start('MainMenu');
        AudioManager.bgmPause();
        Ui.reset();
    }

    // 打輸：讀取上次存檔
    restart()
    {
        dlog(T.SCENE)('------------------------ restart')
        this.scene.stop('UI');
        this.scene.start(Record.hasGame() ? 'Game' : 'MainMenu');
        AudioManager.bgmPause();
        Ui.reset();
    }

    gotoScene(config)
    {
        if(!GM.player.isAlive)      // 畫面變暗的途中死了：留在原地等 GameOver
        {
            Ui.get(UI.TAG.CHANGESCENE).done();
            this._transitioning = false;
            return;
        }
        if(!config.water) {GM.player?.disembark?.();}      // 不是划船過去的：船留在這張圖
        this.save();
        Ui.closeAll(GM.UI_ALL);
        this.scene.start('GameScene',config);
    }

    gameOver()
    {
        this.clearPath()
        this.input.keyboard.off('keydown');
        Ui.on(UI.TAG.GAMEOVER);
    }

    showMousePos()
    {
        if(!this._dbgPos)
        {
            this._dbgPos = this.add.text(0,0,'',{fontSize:'16px',color:'#fff',stroke:'#000',strokeThickness:3});
            this._dbgPos.setDepth(Infinity);
        }

        const x = this.input.activePointer.worldX;
        const y = this.input.activePointer.worldY;
        const w = this.map.getWeight({x:x,y:y});
        const w2 = this.map.getWeight({x:x,y:y},{tw:2,th:1});
        const text = `${x.toFixed(0)},${y.toFixed(0)},(${w},${w2})`;
        this._dbgPos.setPosition(x+20,y).setText(text);
    }

    // dbg()
    // {
    //     if(!this._dbg)
    //     {
    //         this._dbg = this.add.graphics();
    //         this._dbg.name = 'dbg';
    //     }
    //     this._dbg.clear();
    //     this._dbg.fillStyle(0xff0000);
    //     this._dbg.lineStyle(2, 0xff0000, 1);
    //     let x = this.input.activePointer.worldX;
    //     let y = this.input.activePointer.worldY;
    //     let circle = new Phaser.Geom.Circle(x,y,5);
    //     this._dbg.strokeCircleShape(circle);
    // }

    dbgRect()
    {
        Object.values(this.gos).forEach(go=>{go.debugDraw({clr:!DEBUG.rect})})
    }

    dbgRefresh()
    {
        this.dbgRect();
        this.npcPath(DEBUG.enable&&DEBUG.path);
        if(!(DEBUG.enable&&DEBUG.loc)) {this._dbgPos?.setText('');}
    }

    fill()
    {
        Ui.on(UI.TAG.INV,GM.player,[{p:GM.CAPACITY}]);
        UiCursor.set('aim');
        Ui.on(UI.TAG.COVER)
        Ui.setMode(UI.MODE.FILL)
    }

    // 播種：開包包、只亮種子(item.json 有 grow)，點一包＝種進 plot(uiclass 的 sow())；水池放魚也走這裡(p＝'fish')
    sow(plot, p='grow')
    {
        Ui.on(UI.TAG.INV,GM.player,[{p}]);
        UiCursor.set('aim');
        Ui.on(UI.TAG.COVER)
        Ui.setMode(UI.MODE.SOW, plot)
    }

    // 右鍵空地(沒指著物件)：能開墾／挖水池才跳選單(docs/farming.md「開墾」、docs/fishing.md「挖水池」)，都不能＝什麼都不做
    groundOption(pointer)
    {
        if(this._ent || Ui.mode!==UI.MODE.NORMAL) {return;}
        const sta = GM.player?.sta;
        if(sta!==GM.ST.IDLE && sta!==undefined) {return;}
        const pt = {x:pointer.worldX, y:pointer.worldY};
        const acts = {...(GM.player.canTill?.(pt) && {[GM.TILL]:GM.EN}), ...(GM.player.canDig?.(pt) && {[GM.DIG]:GM.EN})};
        if(!Object.keys(acts).length) {return;}
        Ui.on(UI.TAG.OPTION, pointer.x, pointer.y-10, acts, new Spot(this, pt));
    }

    enterPlaceMode(dat, ent)
    {
        GM.player.wake?.();
        Ui.closeAll();
        this.clearPath();
        const pf = dat.bb?.prefab ? DB.prefab(dat.bb.prefab) : null;
        const usage = usageOf(dat.device?.type, pf);
        this._placeData = {dat, ent, side:sideOf(usage, DB.usages()), on:onOf(usage, DB.usages())};
        Ui.setMode(UI.MODE.PLACE);
        UiCursor.hide();
        this._onPlaceEsc = ()=>{this.exitPlaceMode();};
        this.input.keyboard.on('keydown-ESC', this._onPlaceEsc);

        this._placeRange = this.add.graphics().setDepth(1);
        const me = GM.player.pos, [px, py] = this.map.worldToTile(me.x, me.y);
        for(let ty=py-PLACE_RANGE; ty<=py+PLACE_RANGE; ty++)
        {
            for(let tx=px-PLACE_RANGE; tx<=px+PLACE_RANGE; tx++)
            {
                const {cx, cy} = this._tileCenter(tx, ty);
                if(!this._placeTileOk(tx, ty)) {continue;}
                const {tileWidth:w, tileHeight:h} = this.map.map;
                Utility.drawBlock(this._placeRange, {x:cx-w/2, y:cy-h/2, width:w, height:h});
            }
        }

        this._placeGhost = (pf ? prefabGhost(this, pf) : Map.classOf(dat.device.type)?.ghost?.(this, ent.content))
            ?.setDepth(Infinity).setAlpha(0.5).setVisible(false);
    }

    exitPlaceMode()
    {
        this.input.keyboard.off('keydown-ESC', this._onPlaceEsc);
        this._placeRange?.destroy();
        this._placeGhost?.destroy();
        delete this._onPlaceEsc;
        delete this._placeData;
        delete this._placeRange;
        delete this._placeGhost;
        Ui.setMode(UI.MODE.NORMAL);
        UiCursor.set();
    }

    _tileCenter(tx, ty)
    {
        const m = this.map.map;
        return {cx:m.tileToWorldX(tx)+m.tileWidth/2, cy:m.tileToWorldY(ty)+m.tileHeight/2};
    }

    // 放置的位置：一般裝置＝格子中心；prefab 外觀(bb.prefab)的位置是錨點，放在格子底邊中間
    _placeAt(pt)
    {
        const {cx, cy} = this._tileCenter(...this.map.worldToTile(pt.x, pt.y));
        return this._placeData?.dat.bb?.prefab ? {cx, cy:cy + this.map.map.tileHeight/2} : {cx, cy};
    }

    // 空地；只站左右施作的(種植箱，caps.js 的 side)左右至少一邊要站得了人；船(caps.js 的 on)＝靠岸的空水格
    _placeTileOk(tx, ty)
    {
        if(this._placeData?.on==='water') {return this.map.isWater(tx, ty) && !this.map.waterTaken(tx, ty) && this.map.hasSide(tx, ty, {around:true});}
        if(this.map.getWeightByTile(tx, ty) !== GM.W.EMPTY) {return false;}
        return this._placeData?.side!=='lr' || this.map.hasSide(tx, ty);
    }

    isPlaceable(pt)
    {
        const [tx, ty] = this.map.worldToTile(pt.x, pt.y);
        if(!this._placeTileOk(tx, ty)) {return false;}
        const me = GM.player.pos, [px, py] = this.map.worldToTile(me.x, me.y);
        return Math.abs(tx - px) <= PLACE_RANGE && Math.abs(ty - py) <= PLACE_RANGE;
    }

    previewPlace(pt)
    {
        UiCursor.hide();
        const ghost = this._placeGhost;
        if(!ghost) {return;}
        const {cx, cy} = this._placeAt(pt);
        const tint =this.isPlaceable(pt) ? 0xffffff : 0xff4040;
        ghost.setPosition(cx, cy).setVisible(true).each(sp=>sp.setTint(tint));
    }

    doPlace(pt)
    {
        if(!this.isPlaceable(pt)) {return;}
        const {dat, ent} = this._placeData;
        const cls = Map.classOf(dat.device.type);
        if(!cls) {return;}
        const {cx, cy} = this._placeAt(pt);
        new cls(this, cx, cy).init_runtime(ent.content);
        ent.empty();
        Ui.refreshAll();
        this.exitPlaceMode();
    }

    setEvent()
    {      
        // 切換場景時，this.events 不會被清除，所以設過後就無須再設
        if(!this._done)
        {
            this._done = true;
            this.events
                .on('over', (ent)=>{this._ent=ent;if(!this._aiming()){UiCursor.set(this._cursorAct(ent));}UiMark.close();})
                .on('out', (ent)=>{if(ent!==this._ent){return;}this._ent=null;this._lastAct=null;if(!this._aiming()){UiCursor.set();}})
                .on('storage', (owner)=>{Ui.on(UI.TAG.STORAGE,owner);})
                .on('talk', (owner)=>{Ui.on(UI.TAG.DIALOG,owner);})
                .on('read', (owner)=>{Ui.on(UI.TAG.OBSERVE,owner);})
                .on('trade', (owner)=>{Ui.on(UI.TAG.TRADE,owner);})
                .on('steal', (owner)=>{Ui.on(UI.TAG.STEAL,owner);})
                .on('option', (x,y,acts,owner)=>{Ui.on(UI.TAG.OPTION,x,y,acts,owner)})
                .on('refresh', ()=>{Ui.refreshAll()})
                .on('msg', (msg)=>{Ui.get(UI.TAG.MESSAGE).push(msg);})
                .on('pop', (msg)=>{Ui.get(UI.TAG.POPUP).push(msg);})
                .on('scene', (config)=>{this._changeScene(config);})
                .on('waterway', ()=>{this._syncWaterExits();})
                .on('gameover',()=>{this.gameOver();})
                .on('craft',(owner)=>{Ui.on(UI.TAG.CRAFT,owner);})
                .on('bed',(bed)=>{Sleep.open(bed);})
                .on('board',(org,mode)=>{Ui.on(UI.TAG.BOARD,org,mode);})
                .on('clearpath',()=>{this.clearPath();})
                .on('fill',()=>{this.fill();})
                .on('sow',(plot,p)=>{this.sow(plot,p);})
                .on('confirm',(msg,cb)=>{Ui.on(UI.TAG.CONFIRM,msg).then(cb);})
                .on('place',(dat,ent)=>{this.enterPlaceMode(dat,ent);})
        }

        // 切換場景時，events 不會被清除，所以重設時，須先清除之前的設定
        const ui = this.scene.get('UI');
        ui.events
            .off('menu').on('menu', ()=>{this.mainMenu();})
            .off('save').on('save', ()=>{if(Battle.on) {this.events.emit('msg', '_save_combat'.lab());} else {this.save();}})
            .off('restart').on('restart', ()=>{this.restart();})
            .off('goto').on('goto',(pos,act)=>{this.setDes(pos,act);})
            .off('camera').on('camera',(mode)=>{this.setCameraFollow(mode)})
            .off('clearpath').on('clearpath',()=>{this.clearPath();})
            .off('setWeight').on('setWeight',(p,weight)=>{this.map.setWeight(p,weight)})
            .off('log').on('log',()=>{this.log();})
            .off('dbgRefresh').on('dbgRefresh',()=>{this.dbgRefresh();})

    }

}