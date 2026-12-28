import Com from './com.js'
import {GM,GS} from '../core/setting.js'
import {T,dlog} from '../core/debug.js'

const RANGE = 8;        // 叫得到幾格內的同伴(隔著牆也聽得到)

const _tag = 'rally';
//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : rally
// 功能 : 主動攻擊的敵人(style aggressive)發現玩家或挨打時叫同伴(同 role.json 的 clan，沒寫＝同 id)
//  聽到的人跑向玩家當時的位置(bb.alarmPos，BehRespond)，看到才開打；被叫來的不再往外叫；每人每場只喊一次，不花回合
//--------------------------------------------------
export class COM_Rally extends Com
{
    get tag() {return _tag;}   // 回傳元件的標籤
    get scene() {return this._root.scene;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _near(other)
    {
        const a = this._root.senseBB(RANGE), b = other.gridBB;
        return Math.abs(a.x-b.x) < a.hw+b.hw && Math.abs(a.y-b.y) < a.hh+b.hh;
    }

    _rally()
    {
        const {root,bb} = this.ctx;
        if(this._done || !root.isAlive) {return;}
        this._done = true;
        const mates = this.scene.roles.filter(r=>r!==root && r.clan===root.clan && r.hearRally && this._near(r));
        const heard = mates.filter(r=>r.hearRally(GM.player.pos));
        if(heard.length) {root.speak?.('st-rally');}
        dlog(T.AI,bb.id)('[RALLY]', heard.length);
    }

    // 回傳有沒有要趕過去
    _hear(pos)
    {
        const {root,bb} = this.ctx;
        if(!root.isAlive || bb.sensePlayer) {return false;}
        this._done = true;
        if(bb.sta===GM.ST.SLEEP) {root.wake?.();}
        bb.alarmPos = {x:pos.x, y:pos.y};
        root.pop?.('st-alert');
        return true;
    }

    // UNDERATK 在扣血前發，DAMAGE 在扣血後：一擊打死的來不及喊
    _damaged()
    {
        const hit = this._hit;
        this._hit = false;
        if(hit) {this._rally();}
    }

    // 這場結束(一般模式、沒在找玩家)：下一場可以再喊
    _turnStart()
    {
        const {bb} = this.ctx;
        if(GS.mode===GM.MODE.NORMAL && !bb.sensePlayer && !bb.lastKnownPos && !bb.alarmPos) {this._done = false;}
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        const {bb} = this.ctx;
        this._done = false;     // 這場喊過了，或是被叫來的
        this._hit = false;

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.clan = bb.meta.clan ?? bb.id;
        root.rally = this._rally.bind(this);
        root.hearRally = this._hear.bind(this);

        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.UNDERATK, (id)=>{if(id===GM.player?.id) {this._hit = true;}});
        root.on(GM.EVT.DAMAGE, this._damaged.bind(this));
        root.on(GM.EVT.TURNSTART, this._turnStart.bind(this));
    }
}
