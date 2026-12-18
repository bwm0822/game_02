import Com from './com.js'
import AudioManager from '../manager/audio.js'
const _tag = 'dig';
const TOOL = 'shovel';
const USAGE = 'pool';
const PREFAB = 'pool-dug';
const HITS = 3;         // 揮幾下(每下 1 回合)才挖好

//--------------------------------------------------
// 類別 : 元件(component)，只有玩家
// 標籤 : dig
// 功能 : 挖水池(docs/fishing.md「挖水池」)：右鍵空地(map.canDig)＋手上或包包有鏟子(cat_sub shovel)＝「挖水池」，
//  走到旁邊挖 HITS 下(持續動作，中斷＝沒挖)，原地長出一格水(usage pool、prefab pool-dug，跟著 runtime 存檔)；會擋住路的不給挖
//--------------------------------------------------
export class COM_Dig extends Com
{
    get tag() {return _tag;}

    _canDig(pt) {return !!this.ctx.root.hasTool?.(TOOL) && !!this.ctx.scene.map?.canDig(pt);}

    // 回傳挖好沒有；回合要往下走才會挖，走到定位後的互動(Spot)不能等它
    async _dig(pt)
    {
        const {root, scene, send} = this.ctx;
        const map = scene.map;
        if(!map.canDig(pt)) {return false;}
        if(map.digBlocks(pt)) {send('msg', '_dig_blocked'.lab()); return false;}
        const putDown = root.takeTool?.(TOOL, '_dig_need_tool');
        if(!putDown) {return false;}
        const c = map.tileToWorld(...map.worldToTile(pt.x, pt.y));
        return new Promise(res=>{
            let left = HITS, over = false, ok = false;
            root.busy({
                speed: 60,
                step: async ()=>{
                    await root.anim_melee?.({pos:c}, ()=>AudioManager.chop());
                    if(over || --left > 0) {return 'go';}
                    if(!map.canDig(c) || map.digBlocks(c)) {return 'done';}     // 挖的時候有人走上來
                    map.addRuntime(USAGE, c.x, c.y - map.map.tileHeight/2, {prefab:PREFAB});
                    ok = true;
                    return 'done';
                },
                click: ()=>false,
                stop: ()=>{
                    over = true;
                    putDown();
                    send('msg', (ok ? '_dig_done' : '_dig_stop').lab());
                    res(ok);
                },
            });
        });
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);
        root.canDig = this._canDig.bind(this);
        root.dig = this._dig.bind(this);
    }
}
