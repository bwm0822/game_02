import {GameObject} from '../core/gameobject.js'
import {ZoneView} from '../components/view.js'
import {GM} from '../core/setting.js'
import DB from '../data/db.js'
import {computeDamage} from '../core/combat.js'

//--------------------------------------------------
// 類別 : 地面危險區域(如火焰地帶)
// 功能 :
//  持續存在幾回合，範圍內的角色每回合都會被套用技能的 effects(如持續灼燒)
//  視覺/物理/地圖權重都交給 ZoneView(components/view.js) 處理，
//  本身只負責 TimeSystem 驅動的回合邏輯(掃描範圍、套效果、倒數銷毀)
//--------------------------------------------------

export default class HazardZone extends GameObject
{
    get stepOn() {return !this._ability?.zoneBlock;}

    init_runtime(ability, caster)
    {
        if(!super.init_prefab()) {return;}

        this._ability = ability;
        this._caster = caster;
        this._w = ability.zoneW ?? 1;   // 橫向總格數(不是半徑)
        this._h = ability.zoneH ?? 1;   // 縱向總格數
        this._remaining = ability.zoneDur ?? 1;

        this.bb.weight = ability.zoneBlock ? GM.W.BLOCK : 100;
        this.bb.isBlock = !!ability.zoneBlock;
        this.bb.wid = this._w*GM.TILE_W;    // 範圍的整體寬高，_addGrid() 靠這個算出 grid 範圍
        this.bb.hei = this._h*GM.TILE_H;
        this.bb.zoneW = this._w;            // 給 ZoneView._addShape() 畫每一格用
        this.bb.zoneH = this._h;
        this.bb.zoneRound = !!ability.zoneRound;
        const fx = DB.fx(ability.zoneFx);   // 每格的外觀/動畫(fx.json，技能用 zoneFx 指 id)
        this.bb.zoneImg = fx?.img;
        this.bb.zoneAnim = fx;
        this.bb.zoneSrc = caster ? {x:caster.x, y:caster.y} : null;

        this.addCom(new ZoneView(this.scene), {modify:false});

        this.regTS();

        return this;
    }

    _updateTime()
    {
        super._updateTime();

        // 身體任一格在區域裡就算(一隻只算一次)，tick 特效播在第一個碰到的格子
        const map = this.scene.map;
        const [cx,cy] = map.worldToTile(this.x, this.y);
        [...this.scene.roles].forEach(role=>{
            if(!role.isAlive) {return;}
            const ts = role.tiles?.() ?? [map.worldToTile(role.pos.x, role.pos.y)];
            const hit = ts.map(([tx,ty])=>[tx-cx, ty-cy]).find(([ox,oy])=>this.hasCell(ox,oy));
            if(!hit) {return;}
            const [ox,oy] = hit;
            if(this._ability.zoneBlock) {return;}
            if(this._ability.hits?.length && this._caster)
            {
                role.takeDamage(computeDamage(this._caster, role, this._ability, {alwaysHit:true}), this._caster);
            }
            else
            {
                role.emit(GM.EVT.UNDERATK, this._caster?.id);
                role.addEffs?.(this._ability.effects ?? [], 'target', 'hit', {by:this._caster});
            }
            this.playTick(ox, oy);
        });

        this._remaining -= 1;
        if(this._remaining===1) {this.playFade();}
        if(this._remaining<=0) {this._expire();}
    }

    // end 動畫不卡回合：先停止回合結算，播完才真正銷毀；播放途中場景被關掉(this.scene 變 null)就不再 _remove
    async _expire()
    {
        this.unregTS();
        await this.playEnd();
        if(this.scene) {this._remove();}
    }

    _remove()
    {
        this.unregTS();   // 沒有這行，TimeSystem 會在銷毀後繼續呼叫 _updateTime()，此時 this.scene 已是 null
        super._remove();  // 會連帶 unbind ZoneView，自動還原地圖權重(View._remove() 已處理)
    }
}
