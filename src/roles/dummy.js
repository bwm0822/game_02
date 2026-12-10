import {RoleView} from '../components/view.js'
import {COM_Anim} from '../components/com_anim.js'
import {COM_Stats} from '../components/com_stats.js'
import {COM_Disp} from '../components/com_disp.js'
import {COM_Pickable} from '../components/com_pickable.js'
import {GameObject} from '../core/gameobject.js'
import DB from '../data/db.js'
import {GM, ROLE_PART, PART_NODE, flatDepth} from '../core/setting.js'
import {ROLE_PARTS, flatPart, hiddenParts} from '../core/equip.js'
import Role from './role.js'

//--------------------------------------------------
// 練習木樁：物品(device.type='dummy')放置後、或 Tiled 放 type:'dummy' 的角色，變成這個角色，拿取變回物品
// HP 歸 0 只倒地不移除，「恢復」補滿 HP、清狀態、站起來
//--------------------------------------------------
export default class Dummy extends Role
{
    // Role 把 uid===-1 存進 Record.game.roles[id](給玩家用)，木樁可以放很多個，要走 runtime 陣列
    _saveData(data) {GameObject.prototype._saveData.call(this, data);}

    _ondead()
    {
        this.clearEffs?.();
        this.setZone?.(true);   // RoleView 倒地時會關掉互動，木樁倒地還要能恢復/拿取
    }

    _restore()
    {
        const dead = !this.isAlive;
        const {states, [GM.HPMAX]:max} = this.total;
        this.clearEffs?.();
        if(states[GM.HP] < max) {this.heal?.(max - states[GM.HP]);}
        if(dead) {this.emit(GM.EVT.ONREVIVE);}
    }

    // Tiled 放的(role.json 寫 type:'dummy' 的角色，map.js 把 npc 物件改建成這個)：照 uid 存讀
    init_prefab() {return this.init_runtime({id:this.bb.id}, null);}

    init_runtime(obj, data=obj)
    {
        if(!super.init_prefab(obj.id)) {return;}

        const {bb} = this.ctx;
        bb.meta = DB.role(bb.id);
        bb.isStatic = false;
        bb.interactive = true;
        bb.noCombat = true;

        this.addCom(new RoleView(this.scene), {modify:data===null})   // Tiled 的位置＝物件中心，要挪到錨點
            .addCom(new COM_Anim())
            .addCom(new COM_Stats())
            .addCom(new COM_Disp(), {mute:true})
            .addCom(new COM_Pickable())

        this.on(GM.EVT.ONDEAD, this._ondead.bind(this));
        this.on(GM.RESTORE, this._restore.bind(this));

        this.load(data);

        this._setAct(GM.OBSERVE, ()=>GM.EN);
        this._setAct(GM.ATTACK,()=>this.isAlive ? GM.EN : GM.HIDE);
        this._setAct(GM.RESTORE, ()=>{
            const {states, [GM.HPMAX]:max} = this.total;
            return states[GM.HP] < max || this.actives.length>0 ? GM.EN : GM.DIS;
        });

        if(!this.isAlive) {this.emit(GM.EVT.ONDEAD, null, true);}

        return this;
    }

    async process()
    {
        if(!this.isAlive) {return;}
        const {emit, aEmit} = this.ctx;
        await aEmit(GM.EVT.TURNSTART);
        emit(GM.EVT.TURNEND);
    }

    save() {super.save({type:'dummy'});}

    // 跟 RoleView._addPart 同樣的組法，部位相對錨點(container 原點)
    static ghost(scene, obj)
    {
        const meta = DB.role(obj.id);
        const body = DB.rolePart(meta, 'body');
        const hide = hiddenParts([], GM.CAT, DB.rolePart(meta, 'hat'));
        const sps = ROLE_PARTS.filter(k=>!hide.has(k)).map(k=>[k, DB.rolePart(meta, k)]).filter(([,p])=>p?.sprite).flatMap(([k, p])=>{
            if(k!=='body') {p = flatPart(p, body, PART_NODE[ROLE_PART[k]]);}
            const depth = flatDepth(ROLE_PART[k]);
            return [[p.sprite, depth.sprite], [p.back, depth.back]].filter(([s])=>s).map(([s, d])=>{
                const [key, frame] = s.split(':');
                return scene.add.sprite(p.x??0, p.y??0, key, frame)
                    .setScale(p.scale).setOrigin(p.ox??0.5, p.oy??1).setAngle(p.a??0).setDepth(d);
            });
        });
        return scene.add.container(0, 0, sps).sort('depth');
    }
}
