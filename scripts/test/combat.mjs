// 戰鬥（docs/combat-plan.md）：開始／結束、貼身不能換地圖、戰鬥中不能存檔、敵人走回原位回血、打輸讀檔、戰利品、除錯指令 spawn／heal；node scripts/test/combat.mjs
import {run} from './harness.mjs'

const MODE = d => d.GS.mode === d.GM.MODE.COMBAT ? 'combat' : 'normal';
const sleep = ms => new Promise(r => setTimeout(r, ms));

run('戰鬥', async t => {
    await t.newGame();
    const cmd = line => t.eval(async (d, line) => {
        const ui = d.Ui.get(d.UI.TAG.DEBUGER);
        if (!ui._area) {ui.show('t'); ui.close();}
        await ui.process(line);
    }, line);
    // 玩家跳過一回合，等整輪跑完（時間前進）
    const turn = (n = 1) => t.eval(async (d, n) => {
        const p = d.GM.player, wait = async ok => {for (let i = 0; i < 1000 && !ok(); i++) await new Promise(r => setTimeout(r, 10)); if (!ok()) throw new Error('回合沒有跑完');};
        for (let i = 0; i < n; i++)
        {
            await wait(() => p._resolve);
            const t0 = d.TimeSystem.ticks;
            p.next();
            await wait(() => d.TimeSystem.ticks > t0 && p._resolve);
        }
    }, n);
    const msgs = () => t.eval(d => {
        const gs = d.game.scene.getScene('GameScene');
        if (!window.__msgs) {window.__msgs = []; gs.events.on('msg', m => window.__msgs.push(m));}
        return window.__msgs;
    });
    await msgs();

    // ---- spawn／heal ----
    const wolves0 = await t.count('wolf');     // 地圖上可能本來就擺了狼
    await cmd('spawn wolf 2');
    t.eq('spawn wolf 2：叫出 2 隻', await t.count('wolf') - wolves0, 2);
    await t.kill('wolf');
    await cmd('spawn karen');
    await cmd('spawn bandit-4');
    const hp = await t.eval(d => {const b = d.objs().find(g => g.id === 'bandit-4' && g.uid === -1); return b.total.states.hp === b.total.hpMax;});
    t.check('spawn 出來是滿血', hp);
    await t.eval(d => d.GM.player.takeDamage({amount:-20}));
    await cmd('heal');
    t.check('heal：補滿血', await t.eval(d => d.GM.player.total.states.hp === d.GM.player.total.hpMax));

    // ---- 敵對判斷 ----
    t.check('盜匪沒被打也敵對（主動攻擊）', await t.eval(d => d.objs().find(g => g.id === 'bandit-4' && g.uid === -1).isHostile()));
    const guard1 = await t.eval(async d => {
        const {Npc} = await import('/src/roles/npc.js'), p = d.GM.player, n = new Npc(p.scene, p.x + 64, p.y);
        n.init_runtime('guard-1');
        const out = [n.isHostile()];
        n.setFavor(p.id, 0);
        out.push(n.isHostile());
        n._remove();
        return out.join();
    });
    t.eq('守衛：平常不敵對、好感 0＝敵對', guard1, 'false,true');

    // ---- 戰鬥結束 ----
    // 換成聽話的盜匪：感知由測試決定，不走不打
    await t.eval(d => {
        const b = d.objs().find(g => g.id === 'bandit-4' && g.uid === -1);
        window.__b = b;
        b.think = async () => {b.bb.sensePlayer = window.__see ? d.GM.player : null;};
        window.__see = true;
        d.Battle.start();
    });
    await turn(5);
    t.eq('敵人盯著：不會結束', await t.eval(MODE), 'combat');
    await t.eval(() => {window.__see = false; window.__b.bb.sensePlayer = null;});
    await turn(2);
    t.eq('沒人盯著 2 回合：還在戰鬥', await t.eval(MODE), 'combat');
    await t.eval(d => {window.__see = true; window.__b.bb.sensePlayer = d.GM.player;});
    await turn(1);
    await t.eval(() => {window.__see = false; window.__b.bb.sensePlayer = null;});
    await turn(2);
    t.eq('中途又被看到＝重新數', await t.eval(MODE), 'combat');
    await turn(1);
    t.eq('連續 3 回合沒人盯著＝回一般模式', await t.eval(MODE), 'normal');
    t.check('顯示「戰鬥結束」', (await msgs()).includes('戰鬥結束'));

    // 昏迷的敵人仍然算
    await t.eval(d => {
        const b = window.__b;
        b.addEffs([{scope:'target', id:'stun', type:'debuff', ctrl:true, dur:20}], 'target', 'hit');
        d.Battle.start();
    });
    await turn(5);
    t.eq('昏迷的敵人在旁邊：不會結束', await t.eval(MODE), 'combat');
    await t.eval(() => window.__b.clearEffs());

    // ---- 戰鬥中不能存檔、貼身不能換地圖 ----
    const saved = await t.eval(d => {
        const before = localStorage.getItem('game');
        d.GM.player.gold += 7;
        d.game.scene.getScene('UI').events.emit('save');
        return before === localStorage.getItem('game');
    });
    t.check('戰鬥中按存檔：不寫檔、顯示訊息', saved && (await msgs()).includes('戰鬥中不能存檔'));

    const exit = near => t.eval((d, near) => {
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player, b = window.__b, goto = gs.gotoScene;
        const [x, y] = gs.map.worldToTile(p.x, p.y);
        const at = gs.map.tileToWorld(x + (near ? 1 : 4), y);
        const was = [b.x, b.y];
        b.setPosition(at.x, at.y);
        b.bb.sensePlayer = p;
        const r = d.Battle.cornered(gs);
        b.setPosition(...was);
        return r;
    }, near);
    t.eq('敵人貼在旁邊＝走不開', await exit(true), true);
    t.eq('隔 4 格＝走得開', await exit(false), false);
    await t.eval(async d => {
        const gs = d.game.scene.getScene('GameScene'), real = d.Battle.cornered;
        d.Battle.cornered = () => true;
        await gs._changeScene({map:'m/m_-01_00'});
        d.Battle.cornered = real;
    });
    t.check('走不開時換地圖：擋下、顯示訊息', (await msgs()).includes('敵人就在旁邊，走不開！') && await t.eval(d => !d.game.scene.getScene('GameScene')._transitioning));

    // ---- 走回原位、回血 ----
    await t.eval(() => window.__b._remove());
    await t.eval(d => {d.GS.mode = d.GM.MODE.NORMAL;});
    await cmd('spawn bandit-4');
    const back = await t.eval(d => {
        const b = window.__b = d.objs().find(g => g.id === 'bandit-4' && g.uid === -1 && g.isAlive);
        const map = b.scene.map, [hx, hy] = map.worldToTile(b.x, b.y);
        b.setFavor(d.GM.player.id, 0);
        b.sensePlayer = () => null;
        const at = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([x, y]) => map.tileToWorld(hx + x, hy + y)).find(p => map.isStandable(p));
        b.updatePos(at);
        b.takeDamage({amount:-20});
        return {home:[hx, hy], hp:b.total.states.hp};
    });
    await turn(2);
    const beh = await t.eval(() => [window.__b.bb.beh, window.__b.total.states.hp]);
    t.eq('跟丟玩家：行為是 RETURN', beh[0], 'RETURN');
    t.check('走回去時回血', beh[1] > back.hp, `${back.hp}→${beh[1]}`);
    await turn(12);
    t.eq('走回原位', JSON.stringify(await t.eval(() => window.__b.scene.map.worldToTile(window.__b.x, window.__b.y))), JSON.stringify(back.home));
    t.check('回滿血就停', await t.eval(() => window.__b.total.states.hp === window.__b.total.hpMax));
    t.check('回滿血、在原位：不再 RETURN', await t.eval(() => window.__b.bb.beh !== 'RETURN'));
    await t.eval(() => window.__b._remove());

    // ---- 戰利品 ----
    // 叫一隻出來打死，roll＝算戰利品時 Math.random() 的值；回傳屍體裡的東西
    const loot = async (id, roll) => {
        await cmd(`spawn ${id}`);
        return t.eval(async (d, id, roll) => {
            const b = d.objs().find(g => g.id === id && g.uid === -1 && g.isAlive), real = Math.random, strip = b.strip;
            b.strip = () => {if (roll !== null) Math.random = () => roll; strip(); Math.random = real;};     // 只釘住這一下，Phaser 的貼圖 id 也用 Math.random
            b.takeDamage({amount:-9999}, d.GM.player);
            const items = b.storage.items.filter(Boolean).map(i => `${i.id}:${i.count}`);
            await new Promise(r => setTimeout(r, 1500));      // 等倒地、受傷動畫播完再收掉
            b._remove();
            return {gold: items.filter(i => i.startsWith('gold:')).map(i => +i.slice(5))[0] ?? 0, rest: items.filter(i => !i.startsWith('gold:')).join()};
        }, id, roll);
    };
    t.eq('盜匪裝備：擲中（0.19）才留下', (await loot('bandit-4', 0.19)).rest, 'sword-1:1');
    t.eq('盜匪裝備：沒中（0.2）就沒了', (await loot('bandit-4', 0.2)).rest, '');
    await t.eval(d => {d.GM.player.bb.alloc = {luk: 10}; d.GM.player.setDirty();});
    t.eq('幸運 15：機率 ×1.3，0.25 也中', (await loot('bandit-4', 0.25)).rest, 'sword-1:1');
    await t.eval(d => {d.GM.player.bb.alloc = {}; d.GM.player.setDirty();});
    t.eq('任務匕首（loot）一定在、只有一把', JSON.stringify([(await loot('bandit-2', 0.99)).rest, (await loot('bandit-2', 0)).rest]), JSON.stringify(['dagger-1:1', 'dagger-1:1']));
    const golds = [];
    for (let i = 0; i < 6; i++) golds.push((await loot('bandit-4', null)).gold);
    t.check('盜匪帶 5～15 金幣、每隻不同', golds.every(g => g >= 5 && g <= 15) && new Set(golds).size > 1, golds.join());
    t.eq('獸人一定掉獸牙、沒有錢', JSON.stringify(await loot('orc', 0.99)), JSON.stringify({gold: 0, rest: 'orc_tusk:1'}));
    const guard = await t.eval(async d => {
        const {Npc} = await import('/src/roles/npc.js'), p = d.GM.player, g = new Npc(p.scene, p.x + 64, p.y);
        g.init_runtime('guard-1');
        const real = Math.random, n = g.equips.filter(Boolean).length;
        Math.random = () => 0.999;
        g.strip();
        Math.random = real;
        const kept = g.storage.items.filter(i => i && i.id !== 'gold').length;
        g._remove();
        return [n, kept];
    });
    t.check('守衛（一般 NPC）裝備照舊全留', guard[0] > 0 && guard[0] === guard[1], guard.join('/'));

    // ---- 打輸＝讀上次存檔 ----
    await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene'), p = d.GM.player;
        const at = gs.map.getValidPoint({x:p.x + 64, y:p.y}, {includeP:false});
        const cls = Object.getPrototypeOf(gs.map).constructor.classOf('pickup');
        new cls(gs, at.x, at.y).init_runtime({id:'apple', count:3});
        p.gold = 123;
        gs.save();
    });
    const drops = d => d.objs().filter(o => o.isDrop && o.bb?.content?.id === 'apple').length;
    const nDrop = await t.eval(drops);
    t.check('地上有蘋果', nDrop > 0, `${nDrop}`);
    const die = async () => {
        await t.eval(d => {
            window.__oldPlayer = d.GM.player;
            d.GM.player.gold = 5;
            d.GM.player.takeDamage({amount:-9999});
        });
        await t.waitFor(d => d.Ui.get(d.UI.TAG.GAMEOVER)?.isOpen, {what:'GameOver 畫面'});
        await sleep(300);
        t.check('打輸：存檔還在', await t.eval(d => d.Record.hasGame()));
        await t.eval(d => d.Ui.get(d.UI.TAG.GAMEOVER).ondown());
        await t.waitReady('m/m_00_00');
        await t.waitFor(d => d.Ui.get(d.UI.TAG.MAIN)?.isOpen, {what:'主畫面'});
    };
    await die();
    const st = await t.eval(d => ({gold:d.GM.player.gold, alive:d.GM.player.isAlive}));
    t.check('讀回上次存檔（金幣 123、活著）', st.gold === 123 && st.alive, JSON.stringify(st));
    t.eq('地上的東西還在', await t.eval(drops), nDrop);
    await die();     // 讀檔進地圖時的自動存檔也要帶著地上的東西
    t.eq('再輸一次：地上的東西還在', await t.eval(drops), nDrop);
    await turn(2);
    t.check('讀檔後回合照常跑', await t.eval(d => d.GM.player.isAlive));

    // ---- 死了不能存檔、不能換地圖 ----
    const savedHp = () => t.eval(() => JSON.parse(localStorage.getItem('game')).player.stats.states.hp);
    const over = () => t.waitFor(d => d.Ui.get(d.UI.TAG.GAMEOVER)?.isOpen, {what:'GameOver 畫面'});
    const reload = async () => {
        await t.eval(d => {window.__oldPlayer = d.GM.player;});
        await sleep(1200);
        await t.page.mouse.click(512, 300);
        await t.waitReady('m/m_00_00');
    };
    await t.eval(d => {d.GM.player.takeDamage({amount:-9999}); d.game.scene.getScene('GameScene').save();});
    t.check('死掉後存檔：不寫進去', await savedHp() > 0, `${await savedHp()}`);
    await over();
    await reload();
    t.check('真的點畫面：讀檔後活著', await t.eval(d => d.GM.player.isAlive));

    await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene');
        gs.events.emit('scene', {map:'m_00_00/musk-home', pos:{x:100, y:100}});
        d.GM.player.takeDamage({amount:-9999});
    });
    await over();
    await sleep(1000);
    t.eq('換地圖途中死掉：留在原地圖', await t.eval(d => d.game.scene.getScene('GameScene').mapName), 'm/m_00_00');
    await reload();
    t.check('換地圖途中死掉：讀檔後活著', await t.eval(d => d.GM.player.isAlive));

    // ---- 換地圖花一回合：燃燒照樣扣血、倒數 ----
    const state = () => t.eval(d => {
        const p = d.GM.player, a = n => p.save && d.Record.game.player.stats.actives.find(e => e.id === n)?.remaining;
        d.game.scene.getScene('GameScene').save();
        return {hp:p.total.states.hp, burn:a('burn'), slow:a('test-slow'), t:d.TimeSystem.toTotalMinutes(d.TimeSystem.time)};
    });
    // 真的走門：對門下 enter
    const enter = hp => t.eval((d, hp) => {
        const p = d.GM.player, s = p.total.states;
        s.hp = hp;
        window.__oldPlayer = p;
        d.objs().find(o => o.bb?.map === 'm_00_00/musk-home').emit(d.GM.ENTER, p);
    }, hp);
    await t.eval(d => {
        const gs = d.game.scene.getScene('GameScene');
        gs.save();
        d.Record.game.player.stats.actives.push({id:'burn', type:'dot', a:-3, dur:5, remaining:5}, {id:'test-slow', type:'debuff', dur:5, remaining:5});
        d.Record.saveGame();
        window.__oldPlayer = d.GM.player;
        gs.restart();
    });
    await t.waitReady('m/m_00_00');
    await sleep(500);
    const s0 = await state();
    await enter(30);
    await t.waitReady('m_00_00/musk-home');
    await sleep(500);
    const s1 = await state();
    t.eq('換地圖：時間 +1、燃燒扣 3、兩種狀態都少 1 回合', JSON.stringify([s1.t - s0.t, s1.hp, s1.burn, s1.slow]), JSON.stringify([1, 27, s0.burn - 1, s0.slow - 1]));
    await t.gotoMap('m/m_00_00');
    await enter(2);
    await over();
    await sleep(1000);
    t.eq('換地圖那一回合燒死：留在原地圖', await t.eval(d => d.game.scene.getScene('GameScene').mapName), 'm/m_00_00');
    await reload();

    // 舊版留下的生命 0 存檔
    await t.eval(d => {
        const g = JSON.parse(localStorage.getItem('game'));
        g.player.stats.states.hp = 0;
        localStorage.setItem('game', JSON.stringify(g));
        window.__oldPlayer = d.GM.player;
        d.game.scene.getScene('GameScene').restart();
    });
    await t.waitReady('m/m_00_00');
    t.check('生命 0 的舊存檔：讀進來補滿血', await t.eval(d => d.GM.player.total.states.hp === d.GM.player.total.hpMax));
});
