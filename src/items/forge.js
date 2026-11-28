import {GM} from '../core/setting.js';
import {ItemView} from '../components/view.js';
import {GameObject} from '../core/gameobject.js';

// 鍛造爐：NPC 作息 do:"forge" 的工作台，開關走 prefab 的 api(op('fire_on'/'fire_off'))，玩家不能操作
export default class Forge extends GameObject
{
    get occludeType() {return GM.OCCLUDE.DEVICE;}

    get station() {return 'forge';}

    // 爐火不存檔：進地圖一律是 prefab 預設(關)，有人在工作時由他點起來
    get saveLook() {return false;}

    init_prefab()
    {
        if(!super.init_prefab()) {return;}

        this.addCom(new ItemView(this.scene), {modify:true});

        this.load();
    }
}
