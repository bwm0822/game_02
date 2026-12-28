// 戰鬥（docs/combat-plan.md）：開始／結束、貼身不能換地圖、戰鬥中不能存檔、敵人走回原位回血、打輸讀檔、除錯指令 spawn／heal；node scripts/test/combat.mjs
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
    await cmd('spawn wolf 2');
    t.eq('spawn wolf 2：叫出 2 隻', await t.count('wolf'), 2);
    await t.kill('wolf');
    await cmd('spawn karen');
    await cmd('spawn bandit-4');
    const hp = await t.eval(d => {const b = d.objs().find(g => g.id === 'bandit-4' && g.uid === -1); return b.total.states.hp === b.total.hpMax;});
    t.check('spawn 出來是滿血', hp);
    await t.eval(d => d.GM.player.takeDamage({amount:-20}));
    await cmd('heal');
    t.check('heal：補滿血', await t.eval(d => d.GM.player.total.states.hp === d.GM.player.total.hpMax));

    // ---- 敵對判斷 ----
    const hostile = () => t.eval(d => d.objs().find(g => g.id === 'bandit-4' && g.uid === -1).isHostile());
    t.eq('盜匪沒被打＝還不敵對', await hostile(), false);
    await t.eval(d => {const b = d.objs().find(g => g.id === 'bandit-4' && g.uid === -1); b.setFavor(d.GM.player.id, 0);});
    t.eq('好感 0＝敵對', await hostile(), true);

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
        await gs._changeScene({map:'m/m_03x05'});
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
        await t.waitReady('m/m_04x05');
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
});
