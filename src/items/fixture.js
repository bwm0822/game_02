import {GM} from '../core/setting.js'
import {GameObject} from '../core/gameobject.js'
import {ItemView} from '../components/view.js'
import {COM_Read} from '../components/com_read.js'

export default class Fixture extends GameObject
{
    get occludeType() {return GM.OCCLUDE.SOLID;}

    init_prefab()
    {
        if(!super.init_prefab()) {return;}

        // Tiled 寫了 text＝可閱讀(會設 bb.interactive，要在 ItemView 之前)
        if(this.bb.text) {this.addCom( new COM_Read() );}

        // 加入元件
        this.addCom( new ItemView(this.scene), {modify:true} )

        this.load();

        return this;
    }
}
