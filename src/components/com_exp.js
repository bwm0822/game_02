import Com from './com.js'
import {GM} from '../core/setting.js'
import {BASE, LEVEL_MAX, PTS_PER_LEVEL, RESPEC_COST, addExp, expNext} from '../core/level.js'
const _tag = 'exp';

const sum = (o)=>BASE.reduce((n, k)=>n + (o?.[k] ?? 0), 0);

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : exp
// 功能 : 玩家的等級、經驗、五圍配點(公式在 core/level.js)
//  分配的點數放 bb.alloc，COM_Stats 算屬性時加進五圍
//--------------------------------------------------
export class COM_Exp extends Com
{
    constructor()
    {
        super();
        this._level = 1;
        this._exp = 0;
        this._alloc = {};
    }

    get tag() {return _tag;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    get _free() {return (this._level - 1) * PTS_PER_LEVEL - sum(this._alloc);}

    _gain(n)
    {
        if(!(n > 0) || this._level >= LEVEL_MAX) {return;}
        const {root, send, emit} = this.ctx, was = this._level;
        ({level:this._level, exp:this._exp} = addExp({level:was, exp:this._exp}, n));
        send('msg', '_exp_gain'.lab({n}));
        if(this._level > was)
        {
            send('msg', '_level_up'.lab({level:this._level, n:(this._level - was) * PTS_PER_LEVEL}));
            root.popup?.('lv'.lab({n:this._level}), '#ff0', '#000');
        }
        emit(GM.EVT.REFRESH);
    }

    // 換一組配點；生命上限差多少，目前生命就跟著差多少(重置再點回去不會白補血)
    _setAlloc(alloc)
    {
        const {root, emit} = this.ctx;
        const was = root.total[GM.HPMAX], hp = root.total.states[GM.HP];
        this._alloc = alloc;
        root.setDirty();
        const max = root.total[GM.HPMAX];
        root.total.states[GM.HP] = Math.max(1, Math.min(max, hp + max - was));
        emit(GM.EVT.REFRESH);
    }

    // add＝{str:1, con:1…}，超過剩餘點數就整批不做
    _allot(add)
    {
        const n = sum(add);
        if(!n || n > this._free || BASE.some(k=>(add[k] ?? 0) < 0)) {return false;}
        this._setAlloc(Object.fromEntries(BASE.map(k=>[k, (this._alloc[k] ?? 0) + (add[k] ?? 0)])));
        return true;
    }

    _respec()
    {
        const {root} = this.ctx, cost = sum(this._alloc) * RESPEC_COST;
        if(!cost || root.gold < cost) {return false;}
        root.reward([{type:'gold', count:-cost}]);
        this._setAlloc({});
        return true;
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        this.addBB('alloc', {ro:true});
        this.addRt('level', {ro:true});
        this.addRt('exp', {ro:true});
        root.gainExp = this._gain.bind(this);
        root.freePts = ()=>this._free;
        root.usedPts = ()=>sum(this._alloc);
        root.expNext = ()=>expNext(this._level);
        root.allotPts = this._allot.bind(this);
        root.respec = this._respec.bind(this);
    }

    load(data)
    {
        const d = data?.[_tag];
        if(!d) {return;}
        this._level = d.level ?? 1;
        this._exp = d.exp ?? 0;
        this._alloc = {...d.alloc};
        this.ctx.root.setDirty?.();
    }

    save() {return {[_tag]:{level:this._level, exp:this._exp, alloc:this._alloc}};}
}
