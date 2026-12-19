import {GameObject} from '../core/gameobject.js'
import {ItemView} from '../components/view.js'
import {COM_Read} from '../components/com_read.js'
import {COM_Bed} from '../components/com_bed.js'
import {COM_Storage} from '../components/com_inventory.js'
import {COM_Lock} from '../components/com_lock.js'
import {COM_Door} from '../components/com_door.js'
import {COM_Lamp} from '../components/com_lamp.js'
import {COM_Well, COM_Scoop} from '../components/com_well.js'
import {COM_Manu} from '../components/com_manufacture.js'
import {COM_Pickable} from '../components/com_pickable.js'
import {COM_Port, COM_Node} from '../components/com_port.js'
import {COM_Chop, COM_Mine, COM_Harvest} from '../components/com_harvest.js'
import {COM_Pool} from '../components/com_pool.js'
import {COM_Farm} from '../components/com_farm.js'
import {COM_Board} from '../components/com_board.js'
import {COM_Level} from '../components/com_level.js'
import {COM_Boat} from '../components/com_boat.js'
import {CAPS, capsOf, usageOf, sideOf} from '../data/caps.js'
import DB from '../data/db.js'

const COMS = {chop:COM_Chop, mine:COM_Mine, harvest:COM_Harvest, read:COM_Read, bed:COM_Bed, storage:COM_Storage, lock:COM_Lock, door:COM_Door, lamp:COM_Lamp,
              well:COM_Well, manu:COM_Manu, pickable:COM_Pickable, port:COM_Port, node:COM_Node, pool:COM_Pool, scoop:COM_Scoop, farm:COM_Farm, board:COM_Board, level:COM_Level, boat:COM_Boat};

// 地圖物件的通用組裝者：usage(usage.json 的 key；有 prefab＝prefab 的 usage)決定能力(caps)，照能力掛元件(docs/prefab.md)
export default class Fixture extends GameObject
{
    static _cls = {};
    // 每個 type 一個子類別(Phaser createFromObjects／存檔重建只給 class，不給參數)
    static of(type) {return this._cls[type] ??= class extends Fixture {get objType() {return type;}};}

    // 建它的 type（不能叫 type：Phaser 的 GameObject 自己有 type 欄位）
    get objType() {return 'deco';}
    get isFixture() {return true;}  // 遮擋：躲前景後面會被挖洞(docs/occlusion.md)
    // 實際的 usage：有 prefab 照 prefab 的 usage，_build 前＝objType
    get usage() {return this._usage ?? this.objType;}
    get caps() {return this._caps ?? [];}
    hasCap(cap) {return this.caps.includes(cap);}

    // noCaps＝只建外觀(場景分頁的 prefab 實例)
    _build(viewCfg={}, noCaps=false)
    {
        const pf = this.bb.prefab ? DB.prefab(this.bb.prefab) : null;
        this._usage = usageOf(this.objType, pf);
        this._caps = noCaps ? [] : capsOf(this.usage, DB.usages());
        if(this._caps.some(c=>CAPS[c].act)) {this.bb.interactive = true;}
        this.side = noCaps ? null : sideOf(this.usage, DB.usages());

        this._caps.filter(c=>CAPS[c].pre).forEach(c=>this.addCom(new COMS[c]()));
        this.addCom(new ItemView(this.scene), {modify:true, ...viewCfg});
        this._caps.filter(c=>!CAPS[c].pre).forEach(c=>this.addCom(new COMS[c]()));
        this._defAct ??= DB.usage(this.usage)?.defAct;      // prefab 的 defAct 在 ItemView 已經設好，優先
    }

    init_prefab({noCaps=false}={})
    {
        if(!super.init_prefab()) {return;}
        this._build({}, noCaps);
        this.load();
        return this;
    }

    // 放置道具(item.json device.type)／存檔重建(runtime 的 type)：外觀跟數值照 item.json 那筆的 bb；
    // 沒有道具、直接給 prefab 的(開墾的田)寫 obj.prefab
    init_runtime(obj)
    {
        if(!super.init_prefab()) {return;}
        this._rtId = obj.id;
        this._rtPrefab = obj.prefab;
        this.bb.id = obj.id;
        const dat = DB.item(obj.id);
        if(dat?.bb) {Object.assign(this.bb, dat.bb);}
        if(obj.prefab) {this.bb.prefab = obj.prefab;}
        this._build();
        this.load(obj);
        return this;
    }

    // Tiled 畫的一格水(map.js 的 _createWater)：不存 runtime，填掉的格子、魚、橋由 pools.js 整張圖一起存；data＝那格的 {fish, at, bridge}；decks／decor＝疊在上面的橋／裝飾的圖塊
    init_water({prefab, lake, data, decks=[], decor=[]}={})
    {
        if(!super.init_prefab()) {return;}
        Object.assign(this.bb, {prefab, wild:true, lake});
        this._build();
        if(decor.length) {this.setDecor(decor);}
        if(decks.length) {this.fixBridge(decks);}
        if(data) {this.load({pool:data});}
        return this;
    }

    // 地圖邊界出口：每次 create() 整批重新產生，不登記 scene.gos、不存讀檔
    // icon＝"spritesheet:frame"；bb 的 key 不能叫 pos(View._setData() 會把 bb 每個 key 塞進元件，撞到唯讀 getter)，用 dest
    init_exit({icon, map, entry, dest, water=false}={})
    {
        this.onWater = water;
        Object.assign(this.bb, {map, entry, dest, wid:32, hei:32, keepRatio:true, weight:1});
        if(icon)
        {
            const [key, frame] = icon.split(':');
            this.bb.key = key;
            this.bb.frame = frame;
        }
        this._build({depth:0, alpha:0.5});
        this.load();
        return this;
    }

    // Tiled 擺的改成會搬動的 runtime 物件(船被划走)：原本那筆記成拿掉，之後照現在的位置存
    toRuntime()
    {
        if(this.uid===-1) {return;}
        this._saveData({removed:true});
        this.uid = -1;
        this.qid = '';
        this._rtPrefab = this.bb.prefab;
    }

    save()
    {
        if(this.bb.wild || this.rider) {return;}      // 有人坐的船跟著那個人存(com_sail)
        const rt = this._rtId!=null ? {id:this._rtId} : this._rtPrefab ? {prefab:this._rtPrefab} : null;
        super.save(rt ? {...this.pos, type:this.objType, ...rt} : {});
    }

    static ghost(scene, obj)
    {
        const {key, frame, wid, hei} = DB.item(obj.id)?.bb ?? {};
        if(!key) {return null;}
        return scene.add.container(0, 0, [scene.add.image(0, 0, key, frame).setDisplaySize(wid, hei)]);
    }
}
