import Com from './com.js'
import DB from '../data/db.js'
import AudioManager from '../manager/audio.js'
import Local from '../infra/local.js'
const _tag = 'till';
const TOOL = 'hoe';
const USAGE = 'tilled';
const PREFAB = 'field-tilled';

//--------------------------------------------------
// 類別 : 元件(component)，只有玩家
// 標籤 : till
// 功能 : 開墾(docs/farming.md「開墾」)：右鍵空地(map.canTill)＋手上或包包有鋤頭(cat_sub hoe)＝「開墾」，
//  走到旁邊揮一下，原地長出一格田(usage tilled、prefab field-tilled，跟著 runtime 存檔)
//  也提供 root.hasTool(cat)／takeTool(cat)：田的剷平(com_level.js)、挖水池(com_dig.js)、填平(com_pool.js)共用
//--------------------------------------------------
export class COM_Till extends Com
{
    get tag() {return _tag;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _isTool(cat) {return (e)=>DB.item(e.id)?.cat_sub?.includes(cat);}

    _hasTool(cat)
    {
        const {root} = this.ctx;
        return !!(root.findEquip?.(this._isTool(cat)) || root.findItem?.(this._isTool(cat)));
    }

    // 拿出 cat 類工具：手上有＝直接用，包包有＝暫拿到手上；回傳放下用的函式，沒有工具＝null(發訊息)
    _takeTool(cat, msg='_till_need_tool')
    {
        const {root, send} = this.ctx;
        if(root.findEquip?.(this._isTool(cat))) {return ()=>{};}
        const tool = root.findItem?.(this._isTool(cat));
        if(!tool) {send('msg', msg.lab({tool:Local.name(cat)})); return null;}
        return root.hold?.(tool.id) ?? (()=>{});
    }

    _canTill(pt) {return this._hasTool(TOOL) && !!this.ctx.scene.map?.canTill(pt);}

    async _till(pt)
    {
        const {root, scene, send} = this.ctx;
        const map = scene.map;
        if(!map.canTill(pt)) {return false;}
        const putDown = this._takeTool(TOOL);
        if(!putDown) {return false;}
        const c = map.tileToWorld(...map.worldToTile(pt.x, pt.y));
        await root.anim_melee?.({pos:c}, ()=>AudioManager.chop());
        putDown();
        if(!map.canTill(c)) {return false;}     // 揮的時候有人走上來
        map.addRuntime(USAGE, c.x, c.y - map.map.tileHeight/2, {prefab:PREFAB});   // prefab 錨點在格子上緣中間(depth 比站在田上的角色小)
        send('msg', '_till_done'.lab());
        return true;
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        root.canTill = this._canTill.bind(this);
        root.till = this._till.bind(this);
        root.hasTool = this._hasTool.bind(this);
        root.takeTool = this._takeTool.bind(this);
    }
}
