
import {Evt} from './event.js'
import Record from '../infra/record.js'
import {GM, ORDER} from './setting.js'
import {ACT_NONE} from '../data/caps.js'
import {DEBUG,DBG,T,dlog} from '../core/debug.js'
import Utility from './utility.js'
import TimeSystem from '../systems/time.js'

//--------------------------------------------------
// 遊戲場景中的物件都繼承 GameObject
// 功能 :
//  1. 提供 元件庫、載入、儲存的功能
//  2. 提供 bb(blackboard)，讓元件共享資訊
//  3. 提供 事件監聽與觸發的功能(Evt)
//  4. 提供 drop / falling
//--------------------------------------------------
export class GameObject extends Phaser.GameObjects.Container
{
    static gid=0;   //id，產生一個沒有name的GO，就加1

    constructor(scene,x,y)
    {
        super(scene,x??0,y??0);
        scene.add.existing(this);
        this.scene = scene;

        this._coms = {};    // 元件庫
        this._bb = {};      // bb(blackboard)，共享資料中心，可與各元件共享資訊
        this._pts = null;   // 可互動的點(陣列)
        this._acts = {};    // 可供操作的指令
        this._info = {};    // 存放可供外界(如:slot)參考的資訊

        this.uid = -1;  // map.createMap() 會自動設定 uid
        this.qid = '';  // map.createMap() 會自動設定 qid, (questid)

        // 初始化
        this._init();
    }

    get mapName() {return this.scene._data.map;}    // 取得地圖名稱，存檔時，需要地圖名稱
    
    // 位置 (world space)
    get pos() 
    {
        // pos 要轉成 world space，否則將 go 置於其他 go 裡面時，pos 會出錯
        // 例如 : Role睡在床上
        const m = this.getWorldTransformMatrix();
        return { x: m.tx, y: m.ty };
        // return {x:this.x, y:this.y};
    }       
    set pos(p) {this.x=p.x; this.y=p.y}
    // 最外層容器的深度：被裝進別的物件(坐船、睡床)時自己的 depth 沒有作用
    get outerDepth()
    {
        let c = this;
        while(c.parentContainer) {c = c.parentContainer;}
        return c.depth;
    }
    get coms() {return this._coms;}         // 元件庫
    get bb() {return this._bb;}             // blackboard
    set bb(v) {this._bb.bb=v;}              // 避免 Tiled 物件的自訂屬性剛好叫 "bb" 時，Phaser 直接賦值撞到唯讀 getter；寫進 _bb.bb，不覆蓋整個 blackboard 參考
    get info() {return this._info;}
    set info(v) {this._info=v;}

    // ctx 這個縮寫在程式裡很常見，它通常是 context 的縮寫，意思就是「上下文」或「語境」。
    get ctx() {return { 
                        root : this,
                        bb : this.bb, 
                        scene : this.scene,
                        pos : this.pos,
                        emit : this.emit.bind(this), 
                        aEmit : this.aEmit.bind(this),
                        send : this._send.bind(this),
                        ept : this._getEmptyPt.bind(this),
                        fpt : this._getFleePt.bind(this),
                        probe : this._probe.bind(this),
                        gw : this._getWeight.bind(this),
                        dropItem : (content)=>this.scene.map.dropItem(this, content),
                    }}

    // 所有可操作的指令
    get acts() {return this._acts;}

    // 左鍵的預設指令：有 _defAct(defAct，prefab＞usage.json)且可用就是它，否則依 ORDER 取第一個可用的；ACT_NONE＝左鍵只走過去
    get act()
    {
        if(this.walkOver) {return undefined;}
        if(this._defAct===ACT_NONE) {return undefined;}
        if(this._defAct && this._acts[this._defAct]===GM.EN) {return this._defAct;}
        return ORDER.find(key=>this._acts[key]===GM.EN && key!==GM.OBSERVE);
    }

    // 物件狀態
    get sta() {return this.bb.sta;}

    // player/npc 會設
    get id() {return this.bb.id;}

    //------------------------------------------------------
    // map.createFromObjects() 會呼叫到以下的 function
    //------------------------------------------------------
    set displayWidth(value) {this.bb.wid=value;} 
    set displayHeight(value) {this.bb.hei=value;}  
    // map.createFromObjects 要參考 originX、originY、x、y 才能算出正確的 position
    get originX() {return 0.5;}
    get originY() {return 0.5;}
    //---- function 
    setName(name) {name!==""&&(this.bb.name=name);}
    setPosition(x,y) {this.x=x; this.y=y;}
    // Phaser 從 gid 算 frame 時假設 tileset 是共用一張 spritesheet；image-collection tileset(每個 tile 各自一張獨立圖)沒有數字 frame，
    // 算出來的 frame 會是無效值，這裡驗證一次，無效就丟掉，讓下游改用整張圖(base frame)
    setTexture(key,frame)
    {
        if(key && frame!=null && !this.scene.textures.get(key).has(frame)) {frame=null;}
        this.bb.key=key; this.bb.frame=frame;
    }
    setFlip(h,v) {this.bb.flipX=h; this.bb.flipY=v;}
    // map.createFromObjects() 會利用 setData() 傳遞參數給 GameObject
    setData(key,value) {this.bb[key]=value;}   

    //------------------------------------------------------
    // Local
    //------------------------------------------------------
    // 載入紀錄
    _loadData() {return Record.getByUid(this.mapName, this.uid, this.qid);}
    // 儲存紀錄
    _saveData(data) {Record.setByUid(this.mapName, this.uid, data, this.qid);}

    _send(type, ...args) {this.scene.events.emit(type, ...args);}
    _onover() {this._send('over',this);}
    _onout() {this._send('out',this);}
    _ondown()
    {
        if(GM.player?.sta===GM.ST.SLEEP && this!==GM.player) {return;}
        const cam = this.scene.cameras.main;
        const wp = this.pos;
        const {x,y} = Utility.worldToScreen(cam,wp.x,wp.y);
        if(Object.keys(this.acts).length>0) {this._send('option',x,y-10,this.acts,this);}
    }

    // 將物件加入List
    // gos 用唯一 gid 當 key，保證每個物件都登記；named 給作息/port 用名字查
    _addToList()
    {
        if(!this.scene.gos) {return;}
        this._gid = GameObject.gid++;
        this.scene.gos[this._gid] = this;

        const name = this.bb.name;
        if(name == null) {return;}
        if(this.scene.named[name]) {dlog(T.WARN)(`[GameObject] 同一張地圖有重複的名字 "${name}"，作息/port 只會查到最後一個`);}
        this.scene.named[name] = this;
    }

    // 將物件從List移除
    _removeFromList()
    {
        if(!this.scene.gos) {return;}
        delete this.scene.gos[this._gid];
        const name = this.bb.name;
        if(name != null && this.scene.named[name] === this) {delete this.scene.named[name];}
    }

    _isRemoved()
    {
        let data = this._loadData();
        if(!data?.removed) {return false;}

        // 若有設定重生時間，且已到達，則清除紀錄讓物件重生
        if(data.respawnAt)
        {
            const now = TimeSystem.toTotalMinutes(TimeSystem.time);
            const at  = TimeSystem.toTotalMinutes(data.respawnAt);
            if(now >= at) { this._clearData(); return false; }
        }

        this._remove();
        return true;
    }

    _clearData() { Record.deleteByUid(this.mapName, this.uid, this.qid); }

    _setAct(key,get)
    {
        Object.defineProperty(this._acts, key, { 
                get: get, 
                enumerable: true, 
                configurable: true }); 
    }

    _delAct(key) {delete this._acts[key];}

    // 初始化物件
    _init()
    {
        // 提供事件監聽與觸發的功能(Evt)
        this._evt = new Evt();  

        // view 會觸發
        this.on('over', this._onover.bind(this))
        this.on('out', this._onout.bind(this))
        this.on('down', this._ondown.bind(this))

        // 移除 gameObject
        this.on('remove', this._remove.bind(this));

    }

    // 物件消滅時，要呼叫 _remove()
    _remove()
    {
        this._send('out', this);    // 滑鼠停在上面時被移除不會觸發 pointerout，要手動通知場景放掉 hover 引用
        this._removeFromList();

        // 1) 如果是 prefab，將 removed 設成 true；有 respawn 屬性則記錄重生時間
        //    若已有 respawnAt（場景重載時再次 _remove），保留原有時間，不重設
        if(this.uid!==-1)
        {
            const respawn = this._bb?.respawn;
            if(respawn > 0)
            {
                const existing = this._loadData();
                const respawnAt = existing?.respawnAt ?? TimeSystem.timeAfter(respawn);
                this._saveData({removed:true, respawnAt});
            }
            else { this._saveData({removed:true}); }
        }

        // 2) 銷毀所有元件
        Object.keys(this._coms).forEach(key=>this.rmCom(key));
        this._coms = null;
        
        // 3) 清空共享資料（可選）
        this._bb = null;

        // 4) 從場景中移除 container
        this.removeAll(true)    // true -> destroy 子物件
        this.destroy(true);     // destroy self

        // 5) 移除場景引用，讓 GC 可以回收，要放(4)之後，不然切換場景時會當機
        this.scene = null;
    }

    // 處理傳遞給 GameObject 的參數
    _processBB()
    {
        if(this.bb.json_pts) {this._pts = JSON.parse(this.bb.json_pts);}
    }

    // 取得 gameObject
    _probe(p)
    {
        const map = this.scene.map;
        const [tx,ty] = map.worldToTile(p.x,p.y);
        return Object.values(this.scene.gos).find(go=>
            go.view?.weight &&
            map.gridTiles(go.posG, go.gridBB).some(([x,y])=>x===tx && y===ty)
        );
    }

    // 取得逃跑點
    _getFleePt(src)
    {
        return this.scene.map.flee(this.pos,src,this.bb.tile);
    }

    // 取的空地(整個身體站得下)
    _getEmptyPt(pt,config={})
    {
        return this.scene.map.getValidPoint(pt,{tile:this.bb.tile, ...config});
    }

    // 錨點放到 pt 時整個身體的 weight(先拿掉自己佔的，免得大型角色往右走被自己擋)
    _getWeight(pt)
    {
        this.removeWeight?.();
        const w = this.scene.map.getWeight(pt, this.bb.tile);
        this.addWeight?.();
        return w;
    }

    // 在 src(this/bb) 加入 get/set, ro 為 readonly
    addP(name,{src,get,set,ro=false}={})
    {
        const srcName = src ? 'bb' : 'root';
        if(!get)
        {
            const key='_'+name;
            Object.defineProperty(src??this, name, { 
                get: ()=>{return this[key]}, 
                set: (v)=>{ if(ro) {this.warn(srcName,name);return;}
                            this[key]=v;
                            dlog(T.GO,this.id)(`${srcName}.${name} = ${v}`)
                        }, 
                enumerable: true, 
                configurable: true }); 
        }
        else
        {
            Object.defineProperty(src??this, name, { 
                get: get, 
                set: (v)=>{
                    set?.(v); 
                    dlog(T.GO,this.id)(`${srcName}.${name} = ${v}`);
                }, 
                enumerable: true, 
                configurable: true }); 
        }
    }

    //------------------------------------------------------
    // debug 用
    //------------------------------------------------------
    warn(src, name)
    {
        dlog(T.GO)(`%c[${src}.${name}] is readonly, ignore set`,'color: orange');
    }
    //------------------------------------------------------
    // Public
    //------------------------------------------------------
    // 事件監聽與觸發
    on(...args) {this._evt?.on(...args);}
    off(...args) {this._evt?.off(...args);}
    getEvts() { return this._evt.getMap(); }
    emit(...args) {return this._evt?.emit(...args);}
    aEmit(...args) {return this._evt?.aEmit(...args);}

    // 要踩上去互動(point、出口…)：class 覆寫或能力元件在 bind() 設 root.stepOn
    get stepOn() {return this._stepOn ?? false;}
    set stepOn(v) {this._stepOn = v;}

    // 可以走上去的物件(蓋了橋的水格)：左鍵沒有預設動作時＝走到那一格，不是走到旁邊
    get walkOver() {return this._walkOver ?? false;}
    set walkOver(v) {this._walkOver = v;}

    // 浮在水上(船、船上的玩家)：佔格記在水面上(map.occupy)
    get onWater() {return this._onWater ?? !!this.bb.tile?.water;}
    set onWater(v) {this._onWater = v;}

    // 站哪裡施作(caps.js 的 side)：'lr'＝只站佔格左右(種植格)，null＝四周；Fixture 照能力設
    get side() {return this._side ?? null;}
    set side(v) {this._side = v;}

    // 可互動的點(陣列)：互動點＞踩上去＞站佔格旁邊
    getPts(mover)
    {
        if (this._pts) {return this._pts.map((p) => ({x: p.x + this.pos.x, y: p.y + this.pos.y}));}
        // 坐在大船上：船身任一格碰到就算踩上去(水面的出口)
        if(this.stepOn) {return mover?.bb.tile?.water ? this.scene.map.coverEps(this.posG, mover.bb.tile) : [this.posG];}
        return this.scene.map.getApproachEps(this.footprint(), mover?.bb.tile, {side:this.side});
    }

    // 從 from 瞄準這個物件：身體上離 from 最近那一格的格心(近戰前撲、轉向、遠程、擊退方向)；
    // 先挑 from 看得到(只有地形擋)的格子，全被擋才退回最近那格(避免投射物穿牆)
    aimAt(from)
    {
        const map = this.scene.map;
        const ts = this.tiles?.() ?? [map.worldToTile(this.pos.x, this.pos.y)];
        let best = null, bd = Infinity, seen = false;
        for(const [tx,ty] of ts)
        {
            const p = map.tileToWorld(tx,ty), d = Math.hypot(p.x-from.x, p.y-from.y);
            const vis = ts.length===1 || map.los(from, p, {roles:false});
            if((vis && !seen) || (vis===seen && d<bd)) {bd = d; best = p; seen = vis;}
        }
        return best;
    }
    
    // 插入元件(component)
    addCom(com, config={})
    {   
        const {enable=true} = config;
        if(enable) 
        {
            this.coms[com.tag] = com;
            com.bind?.(this, config);
        }
        return this;
    }

    // 拔除元件(component)
    rmCom(tag)
    {
        this.coms[tag]?.unbind?.(this);
        delete this.coms[tag];
    }

    // 載入資料
    load(extData=null)
    {
        let data = extData ?? this._loadData();
        for(let com of Object.values(this.coms)) {com.load?.(data);}
    }

    // 儲存資料
    save(data={})
    {
        for(let com of Object.values(this.coms)) {data = {...data,...com.save?.()}}
        // 沒有任何元件提供資料就不存：uid===-1 的物件會直接 push 進 runtime 陣列，
        // 空物件也會被 push 進去，之後 createRuntime() 讀到會因為缺資料而崩潰
        if(Object.keys(data).length===0) {return;}
        this._saveData(data);
    }

    // 載著自己的物件(坐的船，com_boat)；位置、佔格、深度都看它
    get carrier() {return this._carrier ?? null;}
    set carrier(v) {this._carrier = v;}

    // 更新 Z depth
    updateDepth()
    {
        if(this.carrier) {this.carrier.updateDepth(); this.carrier.layer?.(this); return;}
        let depth = this.y;
        this.setDepth(depth);
    }

    // 掉落動畫
    falling(p)
    {
        dlog(T.GO)('-------------w=',this.weight)
        const{root}=this.ctx;
        root.removeWeight?.();
        root.addWeight?.(p);

        let tx = (this.x+p.x)/2;
        let ty = this.y-32;

        // let a = Phaser.Math.Between(-45, 45);

        // this.scene.tweens.chain({
        //     targets: this._ent,
        //     tweens:[{angle:a, duration:100, ease:'linear'},
        //             {angle:2*a, duration:100, ease:'linear'}]
        // });

        this.scene.tweens.chain({
            targets: this,
            tweens:[{x:tx, duration:100, ease:'linear'},
                    {x:p.x, duration:100, ease:'linear'}]
        });

        this.scene.tweens.chain({
            targets: this,
            tweens:[{y:ty, duration:100, ease:'exp.out'},
                    {y:p.y, duration:100, ease:'exp.in'}]
        });
    }

    // 是否抵達（跟目標在同一格 tile 內就算抵達，不用座標完全相等）
    isAt(go)
    {
        const map = this.scene.map;
        const me = this.pos, [tx,ty] = map.worldToTile(me.x, me.y);
        for(let p of go.getPts(this))
        {
            const [px,py] = map.worldToTile(p.x, p.y);
            if(px===tx && py===ty) {return true;}
        }
        return false;
    }

    debugDraw({clr=false}={})
    {
        if(clr) {this.dbg?.(0);}
        else {this.dbg?.(DEBUG.mode, this.bb.name??'');}
    }

    // 註冊 TimeSystem
    regTS()
    {
        if(!this._updateTimeCallback)
        {
            this._updateTimeCallback = this._updateTime.bind(this); // 保存回调函数引用
            TimeSystem.register(this._updateTimeCallback);
        }
        else
        {
            dlog(T.WARN)('已經註冊TS...')
        }
    }
        
    unregTS() 
    {
        TimeSystem.unregister(this._updateTimeCallback);
        this._updateTimeCallback = null;
    }

    _updateTime() {this.emit(GM.EVT.UPDATETIME);}

    //------------------------------------------------------
    // mehod
    //------------------------------------------------------
    init_prefab(id) 
    {
        if(this._isRemoved()) { return false; }
        else
        {
            this._processBB();      // 處理傳遞給 GameObject 的參數            
            this._addToList();      // 加入 List

            // 1) 設定 bb.id，在 bb.sta 之前設定 bb.id，dlog() 才可顯示 id
            if(id) {this.bb.id=id;} // 設定 bb.id
            // 2) 新增 bb.sta(狀態) : this._sta，this.bb.sta 指向 this._sta
            this.addP('sta',{src:this.bb});
            this.bb.sta = GM.ST.IDLE;

            return true;
        }

    }

}



// export class GameObject
// {
//     static gid=0;   //id，產生一個沒有name的GO，就加1

//     constructor(scene,x,y)
//     {
//         this.scene = scene;
//         this._coms = {}; // 元件庫
//         this._bb = {};  // bb(blackboard)，共享資料中心，可與各元件共享資訊
//         this._ent = scene.add.container(x,y);    // gameObject 的可視實體，view 掛在其下

//         this._pts = null;           // 可互動的點(陣列)
//         this._acts = {};            // 可供操作的指令

//         this.uid = -1;  // map.createMap() 會自動設定 uid
//         this.qid = '';  // map.createMap() 會自動設定 qid, (questid)

//         // 新增 property
//         // 狀態 : this._sta，this.bb.sta 指向 this._sta
//         this.addP('sta',{src:this.bb});
//         this.bb.sta = GM.ST.IDLE;

//         // 初始化
//         this._init();
//     }

//     get mapName() {return this.scene._data.map;}    // 取得地圖名稱，存檔時，需要地圖名稱
//     // get pos() {return {x:this.ent.x, y:this.ent.y};}        // 位置
//     // 位置(world space)
//     get pos() {
//         const m = this.ent.getWorldTransformMatrix();
//         return { x: m.tx, y: m.ty };
//     }       
//     set pos(p) {this.ent.x=p.x; this.ent.y=p.y}

//     get ent() {return this._ent;}                   // 實體
//     get coms() {return this._coms;}                 // 元件庫
//     get bb() {return this._bb;}                     // blackboard

//     // ctx 這個縮寫在程式裡很常見，它通常是 context 的縮寫，意思就是「上下文」或「語境」。
//     get ctx() {return { 
//                         root : this,
//                         bb : this.bb, 
//                         scene : this.scene,
//                         pos : this.pos,
//                         emit : this.emit.bind(this), 
//                         aEmit : this.aEmit.bind(this),
//                         send : this._send.bind(this),
//                         ept : this._getEmptyPt.bind(this),
//                         fpt : this._getFleePt.bind(this),
//                         probe : this._probe.bind(this), 
//                         gw : this._getWeight.bind(this), 
//                     }}

//     // 所有可操作的指令
//     get acts() {return this._acts;}

//     // 依順序取出第一個可供操作的指令
//     get act() { return ORDER.find(key=>this._acts[key]===GM.EN &&
//                                         key!==GM.OBSERVE); }

//     // 可互動的點(陣列)
//     get pts() {return this._pts ? this._pts.map((p)=>{return {x:p.x+this.pos.x,y:p.y+this.pos.y}})
//                                 : [this.pos]} 

//     // 物件狀態
//     get state() {return this.bb.sta;}

//     // player/npc 會設
//     get id() {return this.bb.id;}

//     //------------------------------------------------------
//     // map.createFromObjects() 會呼叫到以下的 function
//     //------------------------------------------------------
//     set displayWidth(value) {this.bb.wid=value;} 
//     set displayHeight(value) {this.bb.hei=value;}  
//     // map.createFromObjects 要參考 originX、originY、x、y 才能算出正確的 position
//     get originX() {return 0.5;}
//     get originY() {return 0.5;}
//     get x() {return this.ent.x;}
//     get y() {return this.ent.y;}
//     set x(value) {this.ent.x=value;}
//     set y(value) {this.ent.y=value;}
//     //---- function 
//     setName(name) {name!==""&&(this.bb.name=name);}
//     setPosition(x,y) {this.x=x; this.y=y;}
//     setTexture(key,frame) {this.bb.key=key; this.bb.frame=frame;}
//     setFlip(h,v) {this.bb.flipX=h; this.bb.flipY=v;}
//     // map.createFromObjects() 會利用 setData() 傳遞參數給 GameObject
//     setData(key,value) {this.bb[key]=value;}   

//     //------------------------------------------------------
//     // Local
//     //------------------------------------------------------
//     // 載入紀錄
//     _loadData() {return Record.getByUid(this.mapName, this.uid, this.qid);}
//     // 儲存紀錄
//     _saveData(data) {Record.setByUid(this.mapName, this.uid, data, this.qid);}

//     _send(type, ...args) {this.scene.events.emit(type, ...args);}
//     _onover() {this._send('over',this);}
//     _onout() {this._send('out',this);}
//     _ondown()
//     {
//         const wp = this.pos;
//         const x = wp.x - this.scene.cameras.main.worldView.x;
//         const y = wp.y - this.scene.cameras.main.worldView.y;
//         if(Object.keys(this.acts).length>0) {this._send('option',x,y-10,this.acts,this);}
//     }

//     // 將物件加入List
//     _addToList()
//     {
//         this._gid = this.bb.name??GameObject.gid++;
//         this.scene.gos && (this.scene.gos[this._gid]=this);
//     }

//     // 將物件從List移除
//     _removeFromList()
//     {
//         if(!this.scene.gos) {return;}
//         delete this.scene.gos[this._gid];
//     }

//     _isRemoved()
//     {
//         let data = this._loadData();
//         if(data?.removed) {this._remove(); return true;}
//         return false;
//     }

//     // _setAct(key,value) {this._acts[key]=value;}
//     _setAct(key,get)
//     {
//         Object.defineProperty(this._acts, key, { 
//                 get: get, 
//                 enumerable: true, 
//                 configurable: true }); 
//     }

//     _delAct(key) {delete this._acts[key];}

//     // 初始化物件
//     _init()
//     {
//         // 提供事件監聽與觸發的功能(Evt)
//         this._evt = new Evt();  

//         // view 會觸發
//         this.on('over', this._onover.bind(this))
//         this.on('out', this._onout.bind(this))
//         this.on('down', this._ondown.bind(this))

//         // 移除 gameObject
//         this.on('remove', this._remove.bind(this));

//         // // 加入 List
//         // this._addToList();

//     }

//     // 物件消滅時，要呼叫 _remove()
//     _remove()
//     { 
//         this._removeFromList();

//         // 1) 如果是 prefab，將 removed 設成 true
//         if(this.uid!==-1) {this._saveData({removed:true})}

//         // 2) 銷毀所有元件（如果元件有自帶 unbind 方法）
//         for (let key in this._coms) {this._coms[key].unbind?.();}
//         this._coms = null;

//         // 3) 銷毀視覺實體
//         if(this._ent) {this._ent.destroy(true); this._ent=null;} 

//         // 4) 清空共享資料（可選）
//         this._bb = null;

//         // 5) 移除場景引用，讓 GC 可以回收
//         this.scene = null;
//     }

//     // 處理傳遞給 GameObject 的參數
//     _processBB()
//     {
//         if(this.bb.json_pts)
//         {
//             this._pts = JSON.parse(this.bb.json_pts);
//         }
//     }

//     // 取得 gameObject
//     _probe(p)
//     {
//         const bodies = this.scene.physics.overlapCirc(p.x,p.y,0,true,true);
//         return bodies[0]?.gameObject.root; 
//     }

//     // 取得逃跑點
//     _getFleePt(src)
//     {
//         return this.scene.map.flee(this.pos,src);
//     }

//     // 取的空地
//     _getEmptyPt(pt,config={})
//     {
//         return this.scene.map.getValidPoint(pt,config);
//     }

//     // 取得 weight
//     _getWeight(pt)
//     {
//         return this.scene.map.getWeight(pt)
//     }

//     // 在 src(this/bb) 加入 get/set, ro 為 readonly
//     addP(name,{src,get,set,ro=false}={})
//     {
//         const srcName = src ? 'bb' : 'root';
//         if(!get)
//         {
//             const key='_'+name;
//             Object.defineProperty(src??this, name, { 
//                 get: ()=>{return this[key]}, 
//                 set: (v)=>{ if(ro) {this.warn(srcName,name);return;}
//                             this[key]=v;
//                             this.log(this.id,srcName,name,v);
//                         }, 
//                 enumerable: true, 
//                 configurable: true }); 
//         }
//         else
//         {
//             Object.defineProperty(src??this, name, { 
//                 get: get, 
//                 set: (v)=>{set?.(v); this.log(this.id,srcName,name,v);}, 
//                 enumerable: true, 
//                 configurable: true }); 
//         }
//     }

//     //------------------------------------------------------
//     // debug 用
//     //------------------------------------------------------
//     warn(src, name)
//     {
//         if(!DEBUG.log) {return;}
//         console.log(`%c[${src}.${name}] is readonly, ignore set`,'color: orange');
//     }

//     log(id, src, name, v)
//     {
//         if(!DEBUG.log) {return;}
//         // DEBUG.filter 為空陣列或包含name時為 true
//         const pass = (DEBUG.filter.length === 0 || 
//                         DEBUG.filter.includes(name));
//         if(pass) {console.log(`%c[${id}]%c ${src}.${name} = ${v}`,
//                                 'color:dodgerblue; font-weight:bold;',
//                                 'color:inhire;');}          
//     }

//     //------------------------------------------------------
//     // Public
//     //------------------------------------------------------
//     // 在ent下，加入 sprite
//     addSprite(key_frame)
//     {
//         const [key,frame]=key_frame.split(':');
//         const sp = this.scene.add.sprite(0,0,key,frame);
//         sp.setPipeline('Light2D');
//         sp.displayWidth = this.bb.wid;
//         sp.displayHeight = this.bb.hei;
//         this.ent.add(sp);
//         return sp;
//     }

//     addText(label)
//     {
//         const ot = -this.bb.hei/2+this.bb.zt;
//         let lb = this.scene.add.text(
//                 0, ot, label,
//                 {   
//                     fontFamily:'Arial',
//                     fontSize:'24px',
//                     color:'#000',
//                     // stroke:'#fff',
//                     // strokeThickness:3,
//                     backgroundColor: '#ccc',
//                     padding: {x:1,y:1}    
//                 })
//                 .setOrigin(0.5,1);

//         this.ent.add(lb);
//     }

//     // 加入物件
//     add(go) {this.ent.add(go.ent);}

//     // 移除物件
//     remove(go)  {this.ent.remove(go.ent);}

//     // 事件監聽與觸發
//     on(...args) {this._evt?.on(...args);}
//     off(...args) {this._evt?.off(...args);}
//     emit(...args) {return this._evt?.emit(...args);}
//     aEmit(...args) {return this._evt?.aEmit(...args);}
//     // aEmit(k,...args) {return new Promise(resolve=>this._evt?.emit(k,resolve,...args));}
    
//     // 插入元件(component)
//     addCom(com, config={})
//     {   
//         this.coms[com.tag] = com;
//         com.bind?.(this, config);
//         return this;
//     }

//     // 拔除元件(component)
//     rmCom(tag)
//     {
//         this.coms[tag]?.unbind?.(this);
//         delete this.coms[tag];
//     }

//     // 載入資料
//     load()
//     {
//         let data = this._loadData();
//         // if(data) {for(let com of Object.values(this.coms)) {com.load?.(data);}}
//         for(let com of Object.values(this.coms)) {com.load?.(data);}
//     }

//     // 儲存資料
//     save(data={}) 
//     { 
//         for(let com of Object.values(this.coms)) {data = {...data,...com.save?.()}}
//         this._saveData(data); 
        
//     }

//     // 更新 Z depth
//     updateDepth()
//     {
//         let depth = this.y;
//         this.ent.setDepth(depth);
//     }

//     // 掉落動畫
//     falling(p)
//     {
//         console.log('-------------w=',this.weight)
//         const{root}=this.ctx;
//         root.removeWeight?.();
//         root.addWeight?.(p);

//         let tx = (this.x+p.x)/2;
//         let ty = this.y-32;

//         // let a = Phaser.Math.Between(-45, 45);

//         // this.scene.tweens.chain({
//         //     targets: this._ent,
//         //     tweens:[{angle:a, duration:100, ease:'linear'},
//         //             {angle:2*a, duration:100, ease:'linear'}]
//         // });

//         this.scene.tweens.chain({
//             targets: this,
//             tweens:[{x:tx, duration:100, ease:'linear'},
//                     {x:p.x, duration:100, ease:'linear'}]
//         });

//         this.scene.tweens.chain({
//             targets: this,
//             tweens:[{y:ty, duration:100, ease:'exp.out'},
//                     {y:p.y, duration:100, ease:'exp.in'}]
//         });
//     }

//     // 是否抵達
//     isAt(go)
//     {
//         for(let p of go.pts) {if(p.x===this.x && p.y===this.y){return true;}}
//         return false;
//     }

//     // debug 用
//     // debugDraw_old({clr=false}={})
//     // {
//     //     if(clr)
//     //     {
//     //         this._dg && this._dg.clear();
//     //         if(this._dt) 
//     //         {
//     //             this._dt.destroy();
//     //             this._dt=null;
//     //         }
//     //     }
//     //     else
//     //     {
//     //         // debugInfo
//     //         const[x,y,w,h,name]=[this.x,this.y,
//     //                             this.bb.wid,this.bb.hei,
//     //                             this.bb.name];
//     //         if(!this._dg)
//     //         {
//     //             this._dg = this.scene.add.graphics();
//     //             this._dg.setDepth(Infinity);
//     //         }

//     //         if(name && !this._dt)
//     //         {
//     //             this._dt = this.scene.add.text(x,y-h/2,name,{
//     //                     fontSize: '16px',
//     //                     color: '#000',
//     //                     backgroundColor: '#fff',
//     //                     padding: { x: 6, y: 4 }})
//     //             this._dt.setDepth(Infinity);
//     //             this._dt.setOrigin(0.5,1.5);
//     //         }
            
//     //         this._dg.lineStyle(2, 0xffffff, 1);
//     //         const rect = new Phaser.Geom.Rectangle(x-w/2,y-h/2,w,h);
//     //         const circle = new Phaser.Geom.Circle(x,y,5);
//     //         this._dg.strokeRectShape(rect);
//     //         this._dg.strokeCircleShape(circle);
//     //     }
//     // }

//     debugDraw({clr=false}={})
//     {
//         if(clr)
//         {
//             this.dbg(DBG.MODE.CLR)
//         }
//         else
//         {
//             this.dbg(DEBUG.mode, this.bb.name??'')
//         }
//     }

//     //------------------------------------------------------
//     // mehod
//     //------------------------------------------------------
//     init_prefab() 
//     {
//         console.log('bb=',this.bb);

//         if(this._isRemoved()) { return false; }
//         else
//         {
//             if(DEBUG.rect) {this.debugDraw();}

//             this._processBB();  // 處理傳遞給 GameObject 的參數            
//             this._addToList();  // 加入 List

//             return true;
//         }

//     }

// }

