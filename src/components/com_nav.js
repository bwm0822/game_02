import Com from './com.js'
import {GM} from '../core/setting.js'
const _tag = 'nav';

//--------------------------------------------------
// 類別 : 元件(component)
// 標籤 : nav
// 功能 : 
//  尋找路徑
//--------------------------------------------------

export class COM_Nav extends Com
{
    get tag() {return _tag;}   // 回傳元件的標籤
    get pos() {return this._root.pos;}
    get bb() {return this._root.bb;}
    get scene() {return this._root.scene;}

    get map() {return this._root.scene.map;}
    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _drawPath(path,{drawLast=true,color=0xffffff,alpha=1,size=5}={})
    {    
        if(!this._graph)
        {
            this._graph = this.scene.add.graphics();
            this._graph.name = 'path';
            this._graph.fillStyle(0xffffff);
            this._graph.setDepth(Infinity);
        }
        this._graph.clear();

        if(!path || path.state===GM.PATH.NONE || !path.pts) {return;}  

        const len = drawLast ? path.pts.length : path.pts.length-1;
        path.pts.forEach((node,i)=>{
            if(i<len)
            {
                const circle = new Phaser.Geom.Circle(node.x, node.y, size);
                this._graph.fillStyle(color,alpha).fillCircleShape(circle);
            }
        })
    }

    _hidePath()
    {
        if(!this._graph)
        {
            this._graph = this.scene.add.graphics();
            this._graph.name = 'path';
            this._graph.fillStyle(0xffffff);
            this._graph.setDepth(Infinity);
        }
        this._graph.clear();
    }

    _sameTile(a, b)
    {
        const [ax,ay] = this.map.worldToTile(a.x, a.y), [bx,by] = this.map.worldToTile(b.x, b.y);
        return ax===bx && ay===by;
    }

    _updatePath() {this._drawPath(this.bb.path);}

    _updateDebugPath() {this._drawPath(this.bb.path,{alpha:0.5,size:10});}

    _showPath({ep,ent})
    {
        const{root,bb}=this.ctx;
        const eps = ent ? ent.getPts(root) : this.map.coverEps(ep, bb.tile);
        root.removeWeight?.();
        const path = this._getPath(root.pos, eps)
        root.addWeight?.();
        if(path) {this._drawPath(path,{drawLast:!!ent || !this._sameTile(path.ep, ep)});}
        return path;
    }

    _findPath({ep,ent})
    {
        const{root,bb}=this.ctx;
        root.removeWeight?.();
        const eps = ent ? ent.getPts(root) : this.map.coverEps(ep, bb.tile);
        const path = this._getPath(root.pos, eps)
        root.addWeight?.();
        bb.path = path;
    }

    _getPath(sp, eps)
    {
        // path 的格式 = { state:NONE/BLK/OK, pts:[], ep:ep cost:cost }
        const{bb}=this.ctx;
        return this.map.getPath(sp, eps, bb.tile);
    }

    // 走得到 target 旁邊嗎(關著的門算走得到)；不動 bb.path
    _canReach(target)
    {
        const {root} = this.ctx;
        root.removeWeight?.();
        const path = this._getPath(root.pos, target.getPts(root));
        root.addWeight?.();
        return path?.state > GM.PATH.NONE;
    }

    // 有射程的攻擊打得到 target 的站位：現在這裡就行＝自己的位置，不然是最近走得到的；沒有射程或到不了＝null
    _shootPos(target)
    {
        const {root, bb} = this.ctx, reach = root.atkReach?.() ?? 1;
        if(reach <= 1) {return null;}
        const ok = (p)=>{
            const t = target.aimAt(p);
            return Math.max(Math.abs(t.x-p.x)/GM.TILE_W, Math.abs(t.y-p.y)/GM.TILE_H) <= reach && this.map.los(p, t, {roles:false});
        };
        const me = this.map.getPt(root.pos);
        return ok(me) ? me : this.map.nearest(me, bb.tile, ok);
    }

    _setPath(path) {this.bb.path = path;}

    _clearPath() {this.bb.path = null;}

    // 檢查下一個點是否被阻擋(整個身體)
    _checkPath()
    {
        const{bb,gw}=this.ctx;
        const pt = bb.path?.pts[0];
        if(pt)
        {
            let w = gw(pt);
            // 被阻擋，就清除路徑 
            if(w > GM.W.BLOCK) {this._clearPath(); return false;}
        }
        return true;
    }

    // 角色死亡時，清除路徑
    _ondead() {this._graph && this._graph.destroy();}

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        // 0.[bb]
        this.addBB('path');     //

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        // 外部
        root.showPath = this._showPath.bind(this);
        root.hidePath = this._hidePath.bind(this);
        // 其他元件
        root.findPath=this._findPath.bind(this);
        // root.findPathTo=this._findPathTo.bind(this);
        root.clearPath=this._clearPath.bind(this);
        root.updatePath=this._updatePath.bind(this);
        root.updateDebugPath=this._updateDebugPath.bind(this);
        root.setPath=this._setPath.bind(this);
        root.checkPath=this._checkPath.bind(this);
        root.getPath=this._getPath.bind(this);
        root.canReach=this._canReach.bind(this);
        root.shootPos=this._shootPos.bind(this);
        
        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.ONDEAD, this._ondead.bind(this));

    }




}