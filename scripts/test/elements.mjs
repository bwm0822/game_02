import {run} from './harness.mjs'

run('ice-poison', async t=>{
    await t.newGame();
    const result = await t.eval(async d=>{
        const p = d.GM.player, scene = p.scene, map = scene.map, db = d.DB;
        const {default:Dummy} = await import('/src/roles/dummy.js');
        const {GM} = d, out = {};
        const free = (x,y)=>map.getWeightByTile(x,y)===GM.W.EMPTY && !map.isBlocked(x,y);
        let origin;
        for(let y=1;y<map.map.height-7 && !origin;y++)
            for(let x=1;x<map.map.width-7 && !origin;x++)
                if(Array.from({length:49},(_,i)=>free(x+i%7,y+Math.floor(i/7))).every(Boolean)) {origin=[x,y];}
        if(!origin) {throw new Error('沒有 7×7 空地');}
        const at = (x,y)=>map.tileToWorld(origin[0]+x,origin[1]+y);
        const spawn = (x,y)=>new Dummy(scene,at(x,y).x,at(x,y).y).init_runtime({id:'dummy'});
        p.updatePos(at(2,1));
        const a = spawn(2,4), b = spawn(3,4), occupied = spawn(4,2);
        const cast = async (id,target,pt)=>{p.learnAbility(id);return p.useAb(target,id,pt);};
        const effect = (role,id)=>role.actives.find(e=>e.id===id);
        const zone = id=>Object.values(scene.gos).find(g=>g._ability?.zoneFx===id);
        const random = Math.random;
        let seed = 412351;
        Math.random=()=>0.08*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
        try
        {
            const assets = ['fx-icebolt','fx-icewall','fx-chill','fx-frozen','fx-blizzard','fx-poisondart','fx-poisonmist','fx-venomburst','st-frozen','fx-ice-spike','fx-ice-bits','fx-ice-ring'];
            out.assets = assets.every(key=>scene.textures.exists(key));
            out.icebolt = await cast('icebolt',a) && effect(a,'chill')?.remaining===3;
            p.addEffs(db.ability('icebolt').effects,'target','hit',{by:a});
            out.slow = [p.coms.action._isMoveBlocked()];
            p.emit(GM.EVT.TURNEND);
            out.slow.push(p.coms.action._isMoveBlocked());
            p.emit(GM.EVT.TURNEND);
            out.slow.push(p.coms.action._isMoveBlocked());
            const pos = p.pos;
            p.findPath({ep:at(2,0)});
            await p.move();
            out.slowMove = p.pos.x===pos.x && p.pos.y===pos.y;
            p.clearPath();
            p.clearEffs();

            out.deepfreeze = await cast('deepfreeze',a) && !effect(a,'chill') && effect(a,'frozen')?.remaining===3;
            out.freezeBare = await cast('deepfreeze',b) && effect(b,'frozen')?.remaining===1;
            a.clearEffs(); b.clearEffs();

            await cast('icewall',null,at(2,2));
            const wall = zone('icewall'), wallTile = map.worldToTile(at(2,2).x,at(2,2).y);
            out.wall = !!wall && wall.hasCell(0,0) && !wall.hasCell(2,0) && !map.isStandable(at(2,2)) && map.isBlocked(...wallTile) && !map.los(p.pos,a.pos,{roles:false});
            const hp = a.total.states.hp;
            await p.attack([a],db.ability('fireball'));
            out.wallProjectile = a.total.states.hp===hp;
            for(let i=0;i<3;i++) {wall._updateTime();}
            out.wallDuration = map.isBlocked(...wallTile);
            wall._updateTime();
            out.wallExpiry = !map.isBlocked(...wallTile) && map.isStandable(at(2,2)) && map.los(p.pos,a.pos,{roles:false});
            occupied._remove();

            out.poisondart = await cast('poisondart',a) && effect(a,'poison')?.remaining===5;
            a.clearEffs();
            await cast('poisonmist',null,at(2,4));
            const mist = zone('poisonmist');
            for(let i=0;i<3;i++) {mist._updateTime();}
            out.mist = a.actives.filter(e=>e.id==='poison').length===3 && b.actives.filter(e=>e.id==='poison').length===3;
            a.actives.filter(e=>e.id==='poison').forEach((eff,i)=>{eff.remaining=3+i;});
            b.clearEffs();
            const before = a.total.states.hp;
            out.detonate = await cast('venomburst',a) && before-a.total.states.hp===105 && !effect(a,'poison') && effect(b,'poison')?.remaining===5;
            out.noPoison = !await cast('venomburst',a);
            b.clearEffs();

            await cast('blizzard',null,at(2,4));
            const snow = zone('blizzard');
            const oldHP = a.total.states.hp;
            snow._updateTime();
            out.blizzard = a.total.states.hp<oldHP && effect(a,'frozen')?.remaining===1;
            const first = a.total.states.hp;
            snow._updateTime(); snow._updateTime();
            out.blizzardDuration = a.total.states.hp<first && snow._remaining===0;
        }
        finally {Math.random=random;}
        return out;
    });
    for(const [key,value] of Object.entries(result))
    {
        if(key==='slow') {t.eq('冰冷每三回合限制一次移動',JSON.stringify(value),'[false,false,true]');}
        else {t.check(key, value===true,JSON.stringify(value));}
    }
});
