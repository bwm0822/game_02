import Com from './com.js'
import DB from '../data/db.js'
import {GM} from '../core/setting.js'
import Utility from '../core/utility.js'
import {computeHealing, hitRate} from '../core/combat.js'
import HazardZone from '../items/hazardzone.js'
import {bodyTiles} from '../data/navgrid.js'
import {zoneCells} from '../data/zonecells.js'
const _tag = 'ability';

//--------------------------------------------------
// 類別 : 元件(component) 
// 標籤 : ability
// 功能 :
//  角色的技能
//--------------------------------------------------

export class COM_Ability extends Com
{
    get tag() {return _tag;}   // 回傳元件的標籤
    get scene() {return this._root.scene;}
    get x() {return this._root.pos.x;}
    get y() {return this._root.pos.y;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _toObj(abilities)
    {
        if(!abilities) {return {};}
        return Object.fromEntries(
            abilities.map(ability => [ability, { skip: false, remain: 0 }])
        );
    }

    // 學習新技能
    _learn(id)
    {
        const {root}= this.ctx;
        this._abilities[id] = {remain:0};
        // this._ability = null;
        root.setDirty?.();  // 更新屬性
    }

    // _showRange(on, range, checkBlock)
    // {
    //     this._graphics?.clear();
    //     if(!on) {return;}
    //     if(!this._graphics) {this._graphics = this.scene.add.graphics();}

    //     let n = range;
    //     let rows = 2*n+1;
    //     let cols = 2*n+1;
    //     let a = Array.from({ length: rows }, () => Array(cols));
    //     let [h,w,h_2,w_2] = [GM.TILE_H, GM.TILE_W, GM.TILE_H/2, GM.TILE_W/2];

    //     for(let x=0; x<=2*n; x++)
    //     {
    //         for(let y=0; y<=2*n; y++)
    //         {
    //             let px = this.x + (x-n)*w;
    //             let py = this.y + (y-n)*h;
    //             let wei = this.scene.map.getWeight({x:px,y:py});
    //             let hits = checkBlock ? Utility.raycast(this.x,this.y,px,py,[this.scene.staGroup]) : [];
    //             let block = wei<=0 || hits.length>0;
    //             a[y][x] = {x:px-w_2, y:py-h_2, width:w, height:h, block:block};
    //         }
    //     }

    //     for(let x=0; x<=2*n; x++)
    //     {
    //         for(let y=0; y<=2*n; y++)
    //         {
    //             a[y][x].l = a[y][x-1]?.block===false ? false : true;
    //             a[y][x].r = a[y][x+1]?.block===false ? false : true;
    //             a[y][x].t = a[y-1]?.[x]?.block===false ? false : true;
    //             a[y][x].b = a[y+1]?.[x]?.block===false ? false : true;
    //         }
    //     }

    //     for(let y=0; y<=2*n; y++)
    //     {
    //         for(let x=0; x<=2*n; x++)
    //         {
    //             let rect = a[y][x];
    //             if(!rect.block)
    //             {
    //                 Utility.drawBlock(this._graphics, rect);
    //             }
    //         }
    //     }

    //     this.a=a;
    // }

    // AREA scope 或 SUMMON tag(如召喚地面區域的技能)，都是「點擊位置決定作用範圍中心」，用虛線可點擊範圍+游標處實心作用範圍預覽
    _isAreaLike(ability)
    {
        return ability.scope===GM.AREA || ability.scope===GM.CONE || ability.scope===GM.ARC || ability.tag===GM.SUMMON;
    }

    _isAimed(ability)
    {
        return ability.scope===GM.CONE || ability.scope===GM.ARC;
    }

    _isSelfTile(pos)
    {
        return Math.round((pos.x-this.x)/GM.TILE_W)===0 && Math.round((pos.y-this.y)/GM.TILE_H)===0;
    }

    // CONE 技能：以自己為原點、朝 dirPt 方向，列出格中心落在扇形內(歐式距離<=range、夾角<=angle/2)且可通行、沒被遮擋的格子偏移
    _coneTiles(dirPt)
    {
        const {range, angle, checkBlock, roles=false} = this._ability;
        const [tw,th] = [GM.TILE_W, GM.TILE_H];
        const dir = Math.atan2(dirPt.y-this.y, dirPt.x-this.x);
        const half = Phaser.Math.DegToRad(angle/2);
        const tiles = [];
        for(let ox=-range; ox<=range; ox++)
        {
            for(let oy=-range; oy<=range; oy++)
            {
                if((ox===0 && oy===0) || Math.hypot(ox,oy)>range) {continue;}
                const px = this.x+ox*tw, py = this.y+oy*th;
                const diff = Phaser.Math.Angle.Wrap(Math.atan2(py-this.y, px-this.x)-dir);
                if(Math.abs(diff)>half) {continue;}
                const map = this.scene.map;
                if(map.isBlocked(...map.worldToTile(px,py))) {continue;}
                if(checkBlock!==false && !map.los(this, {x:px,y:py}, {roles})) {continue;}
                tiles.push({ox,oy,x:px,y:py});
            }
        }
        return tiles;
    }

    // ARC 技能：游標方向吸附到 8 方向，取那格＋周圍 8 格環上的左右鄰格(排除 isBlocked)；center 是吸附方向那格(不管有沒有被擋)
    _arcDir(dirPt)
    {
        const k = Math.round(Math.atan2(dirPt.y-this.y, dirPt.x-this.x)/(Math.PI/4));
        const tile = (i)=>{
            const a = i*Math.PI/4;
            const [ox, oy] = [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
            return {ox, oy, x:this.x+ox*GM.TILE_W, y:this.y+oy*GM.TILE_H};
        };
        return {center:tile(k), tiles:[k-1, k, k+1].map(tile)};
    }

    _arcTiles(dirPt)
    {
        const map = this.scene.map;
        return this._arcDir(dirPt).tiles.filter(t=>!map.isBlocked(...map.worldToTile(t.x, t.y)));
    }

    _aimedTiles(dirPt)
    {
        return this._ability.scope===GM.ARC ? this._arcTiles(dirPt) : this._coneTiles(dirPt);
    }

    _previewTiles(tiles)
    {
        const [h,w,h_2,w_2] = [GM.TILE_H, GM.TILE_W, GM.TILE_H/2, GM.TILE_W/2];
        tiles.forEach(({x,y})=>{
            Utility.drawBlock(this._previewGraphics, {x:x-w_2, y:y-h_2, width:w, height:h});
        });
    }

    // 依總格數 count 算出以中心為準的偏移範圍(start,end 皆為inclusive)；格數為偶數時，中心點偏向負向那格
    _axisRange(count)
    {
        const start = -Math.floor(count/2);
        return {start, end: start+count-1};
    }

    // 取得作用範圍的橫/縱總格數(w/h，不是半徑)：SUMMON 用 zoneW/zoneH，其餘(GROUP/AREA)用 w/h
    _resolveSize(ability)
    {
        if(ability.tag===GM.SUMMON)
        {
            return {w: ability.zoneW ?? 1, h: ability.zoneH ?? 1};
        }
        return {w: ability.w ?? 1, h: ability.h ?? 1};
    }

    _showRange(on, w, h, checkBlock, ability)
    {
        this._graphics?.clear();
        if(!on) {return;}
        if(!this._graphics) {this._graphics = this.scene.add.graphics();}

        if(!this._rangeGrid) {this._genRangeGrid(w, h, checkBlock, ability);}

        const a = this._rangeGrid;
        const {start:xs} = this._axisRange(w), {start:ys} = this._axisRange(h);
        const skipSelf = ability?.tag===GM.ATK && ability.scope!==GM.AREA;     // 打不到自己的技能，自己那格不畫
        const draw = ability && this._isAreaLike(ability) ? Utility.drawBlockDashed : Utility.drawBlock;   // AREA/SUMMON 用虛線無填滿，跟裡面的作用範圍預覽區分

        for(let y=0; y<h; y++)
        {
            for(let x=0; x<w; x++)
            {
                let rect = a[y][x];
                if(!rect.block && !(skipSelf && x===-xs && y===-ys))
                {
                    draw(this._graphics, rect);
                }
            }
        }

    }

    // 以自己為中心，產生 w x h 的施法範圍網格(存到 this._rangeGrid)：
    // 每格記錄世界座標、是否可通行/被遮蔽(block)，以及依鄰格開放與否算出的外框線標記(l/r/t/b)，
    // 讓 _showRange()(畫格線)、_isInRange()(判斷點擊/滑鼠位置是否在範圍內)可以共用同一份資料，不必每次重算
    // SUMMON/AREA 只排除地圖外(不看遮擋/LOS)，SUMMON 中心格能不能生成交給 _zoneCells() 判斷
    // DASH 只畫「敵人站得上去(空地或現有角色)、且假設敵人在那格時衝得到」的格子
    _genRangeGrid(w, h, checkBlock, ability)
    {
        const {start:xs} = this._axisRange(w);
        const {start:ys} = this._axisRange(h);
        const a = Array.from({ length: h }, () => Array(w));
        const [th,tw,th_2,tw_2] = [GM.TILE_H, GM.TILE_W, GM.TILE_H/2, GM.TILE_W/2];
        const loose = ability?.tag===GM.SUMMON || ability?.scope===GM.AREA;
        const dash = ability?.scope===GM.DASH;
        const map = this.scene.map;
        const tile = this.ctx.bb.tile, sail = tile?.water ? tile : undefined;

        for(let xi=0; xi<w; xi++)
        {
            for(let yi=0; yi<h; yi++)
            {
                const px = this.x + (xs+xi)*tw;
                const py = this.y + (ys+yi)*th;
                const [tx,ty] = map.worldToTile(px,py);
                const p = {x:px, y:py};
                const block = loose ? !map.isInside(tx,ty)
                            : dash  ? !(map.isStandable(p, sail) || this._roleAt(p)) || !this._dashLandingAt(this._roleAt(p)?.footprint?.() ?? this._tileRect(p), ability.range)
                                    : map.isBlocked(tx,ty) || (checkBlock && !map.los(this, p, {roles:ability?.roles ?? false}));
                a[yi][xi] = {x:px-tw_2, y:py-th_2, width:tw, height:th, block:block};
            }
        }

        for(let xi=0; xi<w; xi++)
        {
            for(let yi=0; yi<h; yi++)
            {
                a[yi][xi].l = a[yi][xi-1]?.block===false ? false : true;
                a[yi][xi].r = a[yi][xi+1]?.block===false ? false : true;
                a[yi][xi].t = a[yi-1]?.[xi]?.block===false ? false : true;
                a[yi][xi].b = a[yi+1]?.[xi]?.block===false ? false : true;
            }
        }

        this._rangeGrid = a;
    }

    // group 技能爆炸中心固定是自己、範圍=w/h，所以顯示/點擊判定都改用 w/h，而非施法距離 range(range 一律對稱，換算成 2*range+1 格)
    _castRange(ability)
    {
        if(ability.scope===GM.GROUP) {return this._resolveSize(ability);}
        const count = 2*ability.range+1;
        return {w:count, h:count};
    }

    // 只能在室外用的技能(outdoor)，現在在室內
    _isIndoorBan(id) {return !!DB.ability(id)?.outdoor && this.scene.map.indoor;}

    _canUse(id)
    {
        const {reqClass:req} = DB.ability(id) ?? {};
        return !this._isIndoorBan(id) && (!req || this.root.equippedWeaponSub().includes(req));
    }

    // 選擇技能
    _select(id)
    {
        if(!this._abilities[id] || !this._canUse(id)) {return false;}
        this.ctx.root.wake?.();
        const ability = DB.ability(id);

        this._rangeGrid = null;   // 不同技能的 range/w/h 可能不同，強制重建網格，避免沿用上一個技能的舊網格尺寸
        if(!this._isAimed(ability))
        {
            const {w,h} = this._castRange(ability);
            this._showRange(true, w, h, ability.checkBlock!==false, ability);
        }

        this._ability = ability;
        this._id = id;

        const {bb}=this.ctx;
        bb.sta=GM.ST.ABILITY;

        if(ability.tag===GM.ATK && ability.scope===GM.GROUP) {this._highlight(this._groupTargets());}   // group 目標跟游標無關，選取時就亮
    }

    // 取消選擇技能
    _unselect()
    {
        this._showRange(false);
        this._clrAbility();
    }

    _clrAbility()
    {
        this._previewGraphics?.clear();
        this._highlight([]);
        this._ability = null;
        this._id = null;

        const {bb}=this.ctx;
        bb.sta=GM.ST.IDLE;
    }

    // 把世界座標對齊到地圖的絕對格線中心點(不是相對施法者自己，避免施法者本身沒對齊格子時連帶偏移)
    _snapToGrid(pos)
    {
        return this.scene.map.getPt(pos);
    }

    // AREA scope / SUMMON tag 技能專用：跟著游標顯示會被影響的範圍，不做遮蔽檢查，純視覺預覽
    _previewArea(pt)
    {
        if(!this._previewGraphics) {this._previewGraphics = this.scene.add.graphics();}
        this._previewGraphics.clear();

        if(this._ability?.scope===GM.DASH) {this._previewDash(pt); return;}
        if(!this._ability || !this._isAreaLike(this._ability)) {return;}
        if(!this._isInRange(pt)) {this._highlight([]); return;}
        const aimed = this._isAimed(this._ability);
        if(this._ability.tag===GM.ATK)
        {
            this._highlight((aimed ? this._aimedTargets(pt) : this._areaTargets(pt)) ?? []);
        }
        if(aimed) {this._previewTiles(this._aimedTiles(pt)); return;}

        let {w:pw, h:ph} = this._resolveSize(this._ability);
        const [h,w,h_2,w_2] = [GM.TILE_H, GM.TILE_W, GM.TILE_H/2, GM.TILE_W/2];
        if(this._ability.tag===GM.SUMMON) {this._previewTiles(this._zoneCells(pt)); return;}     // 跟 ZoneView 一致：不可生成的格子不畫
        const {x:cx, y:cy} = this._snapToGrid(pt);

        // 游標在自己左右方向(水平偏移>垂直偏移)時，w/h 對調，讓矩形範圍轉向跟指向方向垂直(跟 _zoneCells() 一致)
        if(Math.abs(cx-this.x) > Math.abs(cy-this.y)) {[pw,ph] = [ph,pw];}

        const {start:xs} = this._axisRange(pw);
        const {start:ys} = this._axisRange(ph);

        for(let xi=0; xi<pw; xi++)
        {
            for(let yi=0; yi<ph; yi++)
            {
                const px = cx + (xs+xi)*w;
                const py = cy + (ys+yi)*h;
                Utility.drawBlock(this._previewGraphics, {x:px-w_2, y:py-h_2, width:w, height:h});
            }
        }
    }

    // DASH：游標所在格的目標有落點才亮紅框，落點畫實心方塊
    _previewDash(pt)
    {
        const target = this._roleAt(pt);
        const landing = this._dashLanding(target);
        if(!landing) {this._highlight([]); return;}
        this._highlight([target]);
        const [h,w,h_2,w_2] = [GM.TILE_H, GM.TILE_W, GM.TILE_H/2, GM.TILE_W/2];
        Utility.drawBlock(this._previewGraphics, {x:landing.x-w_2, y:landing.y-h_2, width:w, height:h});
    }

    _roleAt(pos)
    {
        const {root} = this.ctx;
        const map = this.scene.map;
        const [tx,ty] = map.worldToTile(pos.x, pos.y);
        return this.scene.roles.find(role=>{
            if(role===root || !role.isAlive) {return false;}
            const ts = role.tiles?.() ?? [map.worldToTile(role.pos.x, role.pos.y)];
            return ts.some(([rx,ry])=>rx===tx && ry===ty);
        });
    }

    // DASH 落點(身體對身體)：自己→目標直線被擋(地形/角色/站不上去的格子)就不能衝；錨點放下去身體貼著目標身體(含斜角)、整個身體站得上去、
    // 直線衝得到(路徑可走且沒被地形/角色擋)、距離自己不超過 range 的位置，取歐式距離最近的；同距離取「落點→目標」跟「自己→目標」方向最接近的；已經貼身就是原地
    _dashLanding(target)
    {
        const {root} = this.ctx;
        if(!target?.isAlive || target===root) {return null;}
        return this._dashLandingAt(target.footprint?.() ?? this._tileRect(target.pos), this._ability.range);
    }

    _tileRect(pos)
    {
        const [x,y] = this.scene.map.worldToTile(pos.x, pos.y);
        return {x0:x, y0:y, x1:x, y1:y};
    }

    // rect＝目標佔的格子範圍 {x0,y0,x1,y1}
    _dashLandingAt(rect, range)
    {
        const {root, bb} = this.ctx;
        const map = this.scene.map;
        const [tw,th] = [GM.TILE_W, GM.TILE_H];
        const me = map.getPt(this), tile = root.walkTile ?? bb.tile;     // 大船掌舵時衝的是人，不是船
        const ship = bb.tile?.water && !root.walkTile ? undefined : map.deckAt(...map.worldToTile(me.x, me.y));      // 在甲板上只能落在同一艘的甲板，在陸地不能衝上船
        const [mx,my] = map.worldToTile(me.x, me.y);
        const cheb = (p)=>Math.max(Math.abs(Math.round((p.x-me.x)/tw)), Math.abs(Math.round((p.y-me.y)/th)));
        // 兩個身體之間隔幾格(貼著＝1、重疊＝0)
        const body = (ax,ay)=>{const ts = bodyTiles(ax, ay, tile); return {x0:Math.min(...ts.map(t=>t[0])), x1:Math.max(...ts.map(t=>t[0])), y0:Math.min(...ts.map(t=>t[1])), y1:Math.max(...ts.map(t=>t[1]))};};
        const gap = (a)=>Math.max(rect.x0-a.x1, a.x0-rect.x1, rect.y0-a.y1, a.y0-rect.y1, 0);
        // 目標身上離自己最近那一格
        const near = (p)=>map.tileToWorld(Math.min(rect.x1, Math.max(rect.x0, map.worldToTile(p.x,p.y)[0])), Math.min(rect.y1, Math.max(rect.y0, map.worldToTile(p.x,p.y)[1])));
        const t = near(me);
        const dist = gap(body(mx,my));
        if(dist>range || !map.los(me, t, {walk:true, tile})) {return null;}
        if(dist<=1) {return me;}

        const dir = Math.atan2(t.y-me.y, t.x-me.x);
        let best = null;
        root.removeWeight?.();
        for(const [ax,ay] of map.ringEps(rect, tile, {diag:true}))
        {
            const p = map.tileToWorld(ax, ay);
            if(cheb(p)>range || map.deckAt(ax, ay)!==ship || !map.isStandable(p, tile) || !map.los(me, p, {walk:true, corner:true, tile})) {continue;}
            const d = Math.hypot(p.x-me.x, p.y-me.y);
            const q = near(p);
            const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(q.y-p.y, q.x-p.x)-dir));
            if(!best || d<best.d-0.001 || (Math.abs(d-best.d)<=0.001 && diff<best.diff)) {best = {x:p.x, y:p.y, d, diff};}
        }
        root.addWeight?.();
        return best && {x:best.x, y:best.y};
    }

    _isInRange(pos, checkBlock=true)
    {
        if(this._ability.scope===GM.DASH) {return !!this._dashLanding(this._roleAt(pos));}
        if(this._isAimed(this._ability)) {return !this._isSelfTile(pos);}   // CONE/ARC 點哪都往該方向發射，只排除點自己
        const {w:nW, h:nH} = this._castRange(this._ability);
        !this._rangeGrid && this._genRangeGrid(nW, nH, checkBlock, this._ability);
        const a = this._rangeGrid;
        for(let x=0; x<nW; x++)
        {
            for(let y=0; y<nH; y++)
            {
                let rect = a[y][x];
                if( !rect.block &&
                    pos.x>=rect.x && pos.x<rect.x+rect.width &&
                    pos.y>=rect.y && pos.y<rect.y+rect.height)
                {
                    return this._ability.tag!==GM.SUMMON || this._zoneCells(pos).length>0;   // 火牆一格都生不出來就不算範圍內
                }
            }
        }
        return false;
    }

    // 大型目標身上任一格在施法範圍內就算
    _bodyInRange(target)
    {
        const map = this.scene.map;
        const ts = target.tiles?.() ?? [map.worldToTile(target.pos.x, target.pos.y)];
        return ts.some(([tx,ty])=>this._isInRange(map.tileToWorld(tx,ty)));
    }

    // SUMMON 以 pos 為中心會生成的格子(世界座標，格中心)：跟 _use() 一樣依方向對調 w/h，只留 isOpenGround 的格子(規則同 ZoneView)
    _zoneCells(pos)
    {
        const map = this.scene.map;
        const {x:cx, y:cy} = this._snapToGrid(pos);
        let {w:cw, h:ch} = this._resolveSize(this._ability);
        if(Math.abs(cx-this.x) > Math.abs(cy-this.y)) {[cw,ch] = [ch,cw];}
        return zoneCells(cw, ch)
            .map(([x,y])=>({x:cx+x*GM.TILE_W, y:cy+y*GM.TILE_H}))
            .filter(p=>map.canPlaceZoneCell(p, this._ability.zoneBlock));
    }

    // heavy＝要蓄力的重招(com_windup.js)，跟一般技能分開查
    _query(tag, heavy=false)
    {
        return Object.keys(this._abilities).filter(id => 
            DB.ability(id)?.tag===tag &&
            !!DB.ability(id).windup===heavy &&
            this._abilities[id].remain===0 &&
            this._canUse(id));
    }

    _find(id) {return this._abilities[id];}

    // 攻擊最遠打得到幾格：武器跟攻擊技能(含冷卻中的)取最大；衝刺、撲擊要走得過去，不算
    _atkReach()
    {
        const abs = Object.keys(this._abilities).filter(id=>this._canUse(id)).map(id=>DB.ability(id)).filter(a=>a?.tag===GM.ATK && a.scope!==GM.DASH && a.scope!==GM.LEAP && !a.rush);
        return Math.max(this.root.total.range ?? 1, ...abs.map(a=>a.range ?? 1));
    }

    // ability：用這份資料代替 DB.ability(id)（開發版 sandbox 放大 range 來忽略射程）
    async _use(target, id, pt, ability)
    {
        const {root} = this.ctx;

        if(id) {this._ability = ability ?? DB.ability(id); this._rangeGrid = null;}
        else {id = this._id;}
        if(!this._canUse(id)) {this._unselect(); return false;}   // 選取後才換掉武器，順便解除選取狀態

        if(this._ability.tag===GM.HEAL)
        {
            this._abilities[id]={skip:true, remain:this._ability.cd};
            const amount = computeHealing(target, this._ability);
            await   root.fx?.(this._ability);    // 播放技能動畫, com_disp.js
            root.heal?.(amount);                    // 治療量, com_stats.js
            this._clrAbility();
            return true;
        }
        else if(this._ability.tag===GM.ATK)
        {
            const ability = this._ability;
            const targets = this._resolveTargets(target, pt);
            if(!targets) {return false;}
            const emptyTiles = this._emptyTiles;
            const landing = this._landing;
            const arcPt = this._arcPt;

            this._abilities[id]={skip:true, remain:ability.cd};
            this._showRange(false);
            this._clrAbility();   // 先歸零選取狀態(含 bb.sta)，避免攻擊動畫播放期間滑鼠移動還一直觸發範圍預覽

            if(landing) {await root.dashAttack?.(targets[0], landing, ability); return true;}
            if(arcPt) {await root.sweepAttack?.(targets, arcPt, ability); return true;}
            await Promise.all([
                root.attack?.(targets, ability),               // 播放攻擊動畫, com_action.js
                emptyTiles?.length ? root.attackDecor?.(emptyTiles, ability) : null,   // minCount 補位的空格也播放動畫(無傷害)
            ]);

            return true;
        }
        else if(this._ability.tag===GM.SUMMON)
        {
            const ability = this._ability;
            const pos = pt ?? target?.pos;   // 玩家點擊用游標位置(跟預覽一致)，AI 沒有 pt 才用目標
            if(!pos || !this._isInRange(pos)) {return false;}

            this._abilities[id]={skip:true, remain:ability.cd};
            this._showRange(false);
            this._clrAbility();

            if(ability.cast) {await root.castFx?.(ability);}   // stage1: 施法動作(com_action.js)
            const snapped = this._snapToGrid(pos);
            // 點擊位置在左右方向(水平偏移>垂直偏移)時，zoneW/zoneH 對調，讓矩形範圍轉向跟點擊方向垂直(不修改原始 ability 資料)
            const dx = Math.abs(snapped.x-this.x), dy = Math.abs(snapped.y-this.y);
            const zoneAbility = dx>dy ? {...ability, zoneW:ability.zoneH, zoneH:ability.zoneW} : ability;
            const zone = new HazardZone(this.scene, snapped.x, snapped.y).init_runtime(zoneAbility, root);
            await zone?.playSpawn();   // 等地帶動畫長完才結束回合

            return true;
        }
        return false;
    }

    // 依技能 scope(single/group/area) 解析出這次要打的目標清單；找不到有效目標回傳 null
    _resolveTargets(target, pt)
    {
        const scope = this._ability.scope ?? GM.SINGLE;
        this._emptyTiles = null;
        this._landing = null;
        this._arcPt = null;

        if(scope===GM.SINGLE)
        {
            return (target?.isAlive && this._canTarget(target) && this._bodyInRange(target)) ? [target] : null;
        }
        if(scope===GM.DASH)    // 衝向目標揮砍後回到落點(_use 交給 root.dashAttack)
        {
            this._landing = this._dashLanding(target);
            return this._landing ? [target] : null;
        }
        if(scope===GM.GROUP)   // 點擊只是確認手勢(需落在施法距離內)，爆炸中心永遠是自己，與點擊位置無關
        {
            const clickPos = pt ?? target?.pos;
            if(!clickPos || !this._isInRange(clickPos)) {return null;}
            return this._groupTargets();
        }
        if(scope===GM.AREA)    // 以游標位置為中心(跟預覽一致，AI 沒有 pt 才用目標座標)，且中心點需在施法距離內
        {
            const center = pt ?? target?.pos;
            if(!center || !this._isInRange(center)) {return null;}
            const targets = this._areaTargets(center);
            const fill = (this._ability.minCount ?? 0) - targets.length;
            if(fill>0)
            {
                const {w,h} = this._resolveSize(this._ability);
                this._emptyTiles = this._genEmptyTiles(this._snapToGrid(center), w, h, targets, fill);
            }
            return targets;
        }
        if(scope===GM.CONE)    // 方向優先用游標原始座標(跟預覽一致)，AI 沒有 pt 才朝目標；扇形內沒人就不發射、不吃 CD
        {
            const dirPt = pt ?? target?.pos;
            if(!dirPt || this._isSelfTile(dirPt)) {return null;}
            return this._aimedTargets(dirPt);
        }
        if(scope===GM.ARC)     // 同 CONE，揮砍方向吸附到 8 方向(_use 交給 root.sweepAttack)
        {
            const dirPt = pt ?? target?.pos;
            if(!dirPt || this._isSelfTile(dirPt)) {return null;}
            const targets = this._aimedTargets(dirPt);
            if(targets) {this._arcPt = this._arcDir(dirPt).center;}
            return targets;
        }
        return null;
    }

    // 選取中的單體技能對 ent 的命中率；範圍類技能、打不到＝null
    _hitRateOf(ent)
    {
        const {root} = this.ctx, ability = this._ability;
        if(ability?.tag!==GM.ATK || !ent?.isAlive || !ent.calcStats || ent===root || !this._canTarget(ent)) {return null;}
        const scope = ability.scope ?? GM.SINGLE;
        const ok = scope===GM.SINGLE ? this._bodyInRange(ent) : scope===GM.DASH && !!this._dashLanding(ent);
        return ok ? hitRate(root, ent, ability) : null;
    }

    _canTarget(target)
    {
        const detonate = this._ability?.detonate;
        return !detonate || target.actives?.some(eff=>eff.id===detonate.id && eff.type===GM.DOT && eff.remaining>0);
    }

    _groupTargets()
    {
        const {w,h} = this._resolveSize(this._ability);
        return this._findTargets({x:this.x, y:this.y}, w, h, this._ability.checkBlock);
    }

    // 中心對齊格子，跟 _previewArea() 畫的範圍一致；AREA 不排除自己，站在範圍內也會受傷
    _areaTargets(pt)
    {
        const {w,h} = this._resolveSize(this._ability);
        return this._findTargets(this._snapToGrid(pt), w, h, this._ability.checkBlock, false);
    }

    _aimedTargets(dirPt) {return this._tileTargets(this._aimedTiles(dirPt));}

    _tileTargets(tiles)
    {
        const {root} = this.ctx;
        const keys = new Set(tiles.map(t=>`${t.ox},${t.oy}`));
        const targets = this.scene.roles.filter(role=>{
            if(role===root || !role.isAlive) {return false;}
            return this._offsets(role, this).some(([ox,oy])=>keys.has(`${ox},${oy}`));
        });
        return targets.length ? targets : null;
    }

    // 角色身體每一格相對 center 那格的格數 [[ox,oy],…]
    _offsets(role, center)
    {
        const map = this.scene.map;
        const [cx,cy] = map.worldToTile(center.x, center.y);
        const ts = role.tiles?.() ?? [map.worldToTile(role.pos.x, role.pos.y)];
        return ts.map(([tx,ty])=>[tx-cx, ty-cy]);
    }

    _highlight(targets)
    {
        const next = new Set(targets);
        this._highlighted?.forEach(role=>{ if(!next.has(role)) {role.setTargeted?.(false);} });
        next.forEach(role=>role.setTargeted?.(true));
        this._highlighted = next;
    }

    // minCount 的技能，目標數不足時從範圍內沒有目標的空格隨機挑 count 格，讓 _use() 也對空格播放動畫(純視覺)
    _genEmptyTiles(center, w, h, targets, count)
    {
        const {start:xs, end:xe} = this._axisRange(w);
        const {start:ys, end:ye} = this._axisRange(h);
        const [th,tw] = [GM.TILE_H, GM.TILE_W];
        const occupied = new Set(targets.flatMap(t=>this._offsets(t, center).map(([x,y])=>`${x},${y}`)));

        const tiles = [];
        for(let x=xs; x<=xe; x++)
        {
            for(let y=ys; y<=ye; y++)
            {
                if(occupied.has(`${x},${y}`)) {continue;}
                tiles.push({pos:{x:center.x+x*tw, y:center.y+y*th}});
            }
        }
        Utility.shuffle(tiles);
        return tiles.slice(0, count);
    }

    // 找出以 center 為中心、寬 w/高 h(格)矩形範圍內的所有目標(排除已死亡；excludeSelf 決定要不要排除施法者自己)
    // 距離判定為方格，跟施法範圍格線(_genRangeGrid)的判定方式一致，而非直線距離
    _findTargets(center, w, h, checkBlock=true, excludeSelf=true)
    {
        const {root} = this.ctx;
        const {start:xs, end:xe} = this._axisRange(w);
        const {start:ys, end:ye} = this._axisRange(h);

        // 身體任一格在範圍內(而且看得到那一格)就算，一隻只算一次
        return this.scene.roles.filter(role=>{
            if((excludeSelf && role===root) || !role.isAlive) {return false;}
            return this._offsets(role, center).some(([ox,oy])=>{
                if(ox<xs || ox>xe || oy<ys || oy>ye) {return false;}
                const p = {x:center.x+ox*GM.TILE_W, y:center.y+oy*GM.TILE_H};
                return checkBlock===false || this.scene.map.los(center, p, {roles:this._ability.roles ?? false});
            });
        });
    }

    // 更新技能冷卻時間
    _turnStart()
    {
        Object.values(this._abilities).forEach(s=>{
            if(s.skip) {s.skip=false;}
            else if(s.remain>0) {s.remain--;}
        });
        this._rangeGrid=null;
    }

    _passTime(minutes)
    {
        Object.values(this._abilities).forEach(s=>{s.skip = false; s.remain = Math.max(0, s.remain - minutes);});
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root)
    {
        super.bind(root);

        const {bb} = this.ctx;

        // 初始化技能資料
        this._abilities = this._toObj(bb.meta.abilities); // 可用的技能
        this._ability = null; // 當前選擇的技能
        this._id = null;
        
        // 共享資料 (有共享的資料，load()時，要用 Object.assign)
        bb.abilities = this._abilities;

        // 1.提供 [外部操作的指令]
        
        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        this.addRt('abilities');    // abilities 屬性
        root.learnAbility = this._learn.bind(this);
        root.selectAbility = this._select.bind(this);
        root.unselectAbility = this._unselect.bind(this);
        root.isInRange = this._isInRange.bind(this);
        root.previewArea = this._previewArea.bind(this);
        root.isSelAreaLike = () => this._ability && this._isAreaLike(this._ability);   // 目前選取的技能是不是 AREA/SUMMON 這種靠 previewArea 顯示範圍的技能
        root.abHitRate = this._hitRateOf.bind(this);
        // 內部使用
        root.useAb = this._use.bind(this);
        root.queryAb = (tag)=>this._query(tag);
        root.queryHeavy = ()=>this._query(GM.ATK, true);
        root.findAb = this._find.bind(this);
        root.canUseAb = this._canUse.bind(this);
        root.isIndoorBan = this._isIndoorBan.bind(this);
        root.atkReach = this._atkReach.bind(this);
        
        // 3.註冊(event)給其他元件或外部呼叫
        root.on(GM.EVT.TURNSTART, this._turnStart.bind(this));
        root.on(GM.EVT.PASSTIME, this._passTime.bind(this));

    }

    //------------------------------------------------------
    // 提供 載入、儲存的功能，上層會呼叫
    //------------------------------------------------------
    load(data) { if(data?.[_tag]) {Object.assign(this._abilities, data[_tag]);} }
    save() {return {[_tag]:this._abilities};}
}
