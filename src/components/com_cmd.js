import Com from './com.js'
import {GM} from '../core/setting.js'
const _tag = 'cmd';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : cmd
// 功能 : 提供外界對Role下指令的功能
//--------------------------------------------------
export class COM_Cmd extends Com
{
    get tag() {return _tag;}   // 回傳元件的標籤

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    async _cmd({pt, ent, act, path}={})
    {
        const {root,bb} = this.ctx;

        if(!root.isAlive || bb.sta===GM.ST.ACTION) {return;}     // ACTION＝正在做播種／澆水之類的動作
        root.wake?.();
        if(ent===root && act) {await root.aEmit(act, root); return;}      // 對自己下的指令(下船)

        if(bb.sta===GM.ST.ABILITY) {root.useAbility(ent, undefined, pt);}
        else
        {
            act=act??ent?.act;
            // 物件說這個動作在原地就能做(人已經在水邊釣魚)：不走過去
            if(bb.sta===GM.ST.IDLE && ent?.actHere?.(act, root)) {await this._interact(ent, act); return;}
            if(path) { root.setPath?.(path); }
            else
            {
                root.findPath?.({ep:pt,ent:ent});
            }

            if(bb.path?.state===GM.PATH_OK)
            {
                bb.ent = ent;
                bb.act = act;
                if(act===GM.ATTACK)
                {
                    await this._attack();
                }
                else if(bb.path.pts.length===0)  // 已抵達目的地
                {
                    await this._interact(ent,act);
                }
                else    // 還未抵達目的地
                {
                    bb.sta=GM.ST.MOVING;
                    root._resume();   
                }
            }
        }
    }

    async _interact(ent, act)
    {
        if(!act || !ent.scene) {return;}   // ent.scene===null 代表已被 _remove()，走過去的路上可能已經消失(如屍體腐爛移除)
        const {root,bb} = this.ctx;
        if(ent) {root.face?.(ent.pos);}
        await ent.aEmit(act,root);
    }

    async _attack()
    {
        const {bb, root} = this.ctx;
        if (root.inAttackRange?.(bb.ent)) 
        {
            await root.attack?.([bb.ent]);
        }
        else 
        { 
            await root.move?.();
        }

        root.clearPath?.();
        root._resume(); 
          
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.cmd = this._cmd.bind(this);
        root.interact = this._interact.bind(this);
        
        // 3.註冊(event)給其他元件或外部呼叫
    }
}