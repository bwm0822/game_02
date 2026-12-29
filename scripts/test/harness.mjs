// 無頭瀏覽器測試的共用工具：自己開 vite dev server + 無頭 Chrome，透過 src/main.js 掛的 window.__dbg 操作遊戲
// 只印文字結果，不截圖；失敗時才把畫面存到 scripts/test/out/
import {createServer} from 'vite'
import puppeteer from 'puppeteer-core'
import fs from 'fs'

const CHROME = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(p => fs.existsSync(p));

const OUT = './scripts/test/out';

// 頁面卡住時 puppeteer 每個指令預設等 180 秒；收尾一律限時，超過就砍 Chrome、process.exit，保證會結束
const PROTOCOL_MS = 60000, TEARDOWN_MS = 10000;
const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`逾時 ${ms}ms`)), ms).unref())]);

export async function run(name, scenario)
{
    const server = await createServer({configFile:'vite/config.dev.mjs', server:{port:5190}, logLevel:'error'});
    await server.listen();
    const url = server.resolvedUrls.local[0];
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: true,
        protocolTimeout: PROTOCOL_MS,
        // GPU=1＝用真的顯示卡(量幀率)
        args: [...(process.env.GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
    });
    const page = await browser.newPage();
    await page.setViewport({width:1024, height:768});
    // 第一次啟動的語言看 navigator.language（Record.defaultLang），測試的預期值都是中文
    await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'language', {get: () => 'zh-TW'}));

    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {if (m.type() === 'error') errors.push(m.text());});

    const t = new Tester(page, errors);
    console.log(`▶ ${name}`);
    try
    {
        await page.goto(url);
        await scenario(t);
    }
    catch (e)
    {
        t.fail(`中斷：${e.message}`);
    }
    if (errors.length) t.fail(`console 錯誤 ${errors.length} 個：\n    ${[...new Set(errors)].slice(0, 5).join('\n    ')}`);
    if (t.failed)
    {
        fs.mkdirSync(OUT, {recursive:true});
        const shot = `${OUT}/${name}.png`;
        await within(page.screenshot({path:shot}), TEARDOWN_MS)
            .then(() => console.log(`  畫面存到 ${shot}`), e => console.log(`  截圖失敗（${e.message}）`));
    }
    console.log(t.failed ? `✘ ${name}：${t.failed} 個失敗` : `✔ ${name}：全部通過`);
    await within(browser.close(), TEARDOWN_MS).catch(() => browser.process()?.kill('SIGKILL'));
    await within(server.close(), TEARDOWN_MS).catch(() => {});
    process.exit(t.failed ? 1 : 0);
}

class Tester
{
    constructor(page, errors) {this.page = page; this.errors = errors; this.failed = 0;}

    ok(msg) {console.log(`  ✔ ${msg}`);}
    fail(msg) {this.failed++; console.log(`  ✘ ${msg}`);}
    check(msg, cond, detail='') {cond ? this.ok(msg) : this.fail(`${msg}${detail ? `（${detail}）` : ''}`);}
    eq(msg, actual, expect) {this.check(msg, actual === expect, `實際 ${JSON.stringify(actual)}，預期 ${JSON.stringify(expect)}`);}

    // 超過 PROTOCOL_MS 的長 evaluate：在頁面背景跑、這邊輪詢結果（頁面真的卡死時輪詢那一下照樣會逾時）
    async long(fn, ms = 180000)
    {
        await this.page.evaluate(`window.__long = null; (${fn})().then(r => {window.__long = {r};}, e => {window.__long = {e: e.stack ?? String(e)};}); 0`);
        for (const end = Date.now() + ms; Date.now() < end;)
        {
            const v = await this.page.evaluate(() => window.__long);
            if (v?.e) throw new Error(v.e);
            if (v) return v.r;
            await new Promise(res => setTimeout(res, 200));
        }
        throw new Error(`逾時 ${ms}ms`);
    }

    // 預覽欄（.split > .pv）左邊的把手：往左拖 200 變寬、畫布照 W:H 跟著變大、記 localStorage、雙擊回預設
    async rightResize(glob, tool, W, H)
    {
        const r = await this.page.evaluate(async (glob, tool, W, H) => {
            const PV = window[glob].PV, game = PV.st.game;
            const frame = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
            const pv = document.querySelector('#view .split > .pv'), grip = pv?.querySelector('.right-grip');
            if (!grip) return {err: '沒有把手'};
            const ev = (type, x) => grip.dispatchEvent(new PointerEvent(type, {button: 0, clientX: x, bubbles: true}));
            await frame();
            const w0 = pv.getBoundingClientRect().width, s0 = [game.scale.width, game.scale.height];
            ev('pointerdown', 500); ev('pointermove', 400); ev('pointermove', 300); ev('pointerup', 300);
            await frame();
            const w1 = pv.getBoundingClientRect().width, s1 = [game.scale.width, game.scale.height];
            const saved = localStorage.getItem(`tools.right.${tool}`);
            const canvas = pv.querySelector('canvas').getBoundingClientRect();
            grip.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
            await frame();
            const w2 = pv.getBoundingClientRect().width, s2 = [game.scale.width, game.scale.height];
            return {w0, w1, w2, s0, s1, s2, saved, max: Math.round(innerWidth * 0.6), fits: canvas.right <= pv.getBoundingClientRect().right + 0.5,
                ratio: Math.abs(s1[1] - s1[0] * H / W) <= 1, cam: PV.st.scene.cameras.main.width === s1[0] || PV.st.scene.cameras.main.width === s2[0]};
        }, glob, tool, W, H);
        if (r.err) return this.fail(`預覽欄拖寬：${r.err}`);
        this.check('預覽欄：預設畫布是原本大小', r.s0[0] === W && r.s0[1] === H, JSON.stringify(r.s0));
        this.check('預覽欄往左拖 200：變寬（最多視窗 60%）、畫布照比例變大、塞得進欄位', Math.round(r.w1) === Math.min(Math.round(r.w0 + 200), r.max) && r.s1[0] > W && r.ratio && r.fits,
            `${r.w0}→${r.w1} ${JSON.stringify(r.s1)}`);
        this.eq('預覽欄寬記在 localStorage', r.saved, String(Math.round(r.w1)));
        this.check('雙擊把手回預設', r.w2 === r.w0 && r.s2[0] === W && r.s2[1] === H, `${r.w2} ${JSON.stringify(r.s2)}`);
    }

    // 表單＋右邊預覽（.split）的工具頁：每筆都不能蓋到預覽；寬的視窗連捲軸都不能有，窄的允許表單那欄自己捲
    async formFits(glob)
    {
        for (const [w, strict] of [[1024, false], [1400, true]])
        {
            await this.page.setViewport({width: w, height: 768});
            const bad = await this.page.evaluate(async (glob, strict) => {
                const T = window[glob], S = T.S, bad = [];
                const json = S.json, sel = S.sel;
                S.view = 'form'; S.json = false;
                for (const id of Object.keys(S.data))
                {
                    S.sel = id; T.render();
                    await new Promise(r => requestAnimationFrame(r));
                    const form = document.querySelector('#view .split > .form'), pv = document.querySelector('#view .split > .pv'), view = document.getElementById('view');
                    const over = form.scrollWidth > form.clientWidth + 1;
                    if (form.getBoundingClientRect().right > pv.getBoundingClientRect().left || view.scrollWidth > view.clientWidth + 1
                        || over && (strict || getComputedStyle(form).overflowX === 'visible'))
                        bad.push(`${id}(${form.scrollWidth}>${form.clientWidth})`);
                }
                S.json = json; S.sel = sel; T.render();
                return bad;
            }, glob, strict);
            this.check(`視窗 ${w} 寬：表單不溢出到預覽${strict ? '（不出捲軸）' : ''}`, !bad.length, bad.join(' '));
        }
        await this.page.setViewport({width: 1024, height: 768});
    }

    // 在頁面裡執行，fn 拿到 window.__dbg 和額外參數
    // d.objs()：目前地圖的所有物件（角色在 scene.roles，其他在 scene.gos）
    eval(fn, ...args)
    {
        return this.page.evaluate((src, args) => {
            const d = window.__dbg;
            d.objs = () => {const gs = d.game.scene.getScene('GameScene'); return [...new Set([...(gs.roles ?? []), ...Object.values(gs.gos ?? {})])];};
            return new Function('d', 'args', `return (${src})(d, ...args)`)(d, args);
        }, fn.toString(), args);
    }

    async waitFor(fn, {timeout=20000, what='條件'}={}, ...args)
    {
        const end = Date.now() + timeout;
        while (Date.now() < end)
        {
            if (await within(this.eval(fn, ...args), Math.max(1, end - Date.now())).catch(() => false)) return;
            await new Promise(r => setTimeout(r, 200));
        }
        throw new Error(`等待逾時：${what}`);
    }

    // 主選單 → 選角面板開新遊戲（沒給 pid 選第一個；有存檔時自動按覆蓋確認），等到起始地圖載入完成
    async newGame(pid)
    {
        await this.waitFor(d => d?.game.scene.isActive('MainMenu'), {what:'主選單'});
        await this.eval((d, pid) => {
            const sel = d.Ui.get(d.UI.TAG.SELECT);
            sel.show();
            if (pid) sel.select(pid);
            sel.start();
            const c = d.Ui.get(d.UI.TAG.CONFIRM);
            if (c.isOpen) c.confirm();
        }, pid);
        await this.waitReady(await this.eval(d => d.Record.game_def.map));
    }

    // 切到跟目前同一張地圖時，舊場景也符合條件，所以要等到換了新的玩家物件（window.__oldPlayer）
    async waitReady(map)
    {
        await this.waitFor((d, map) => {
            const gs = d.game.scene.getScene('GameScene');
            return gs?.sys.isActive() && gs._data?.map === map && d.GM.player?.scene === gs && d.GM.player !== window.__oldPlayer;
        }, {what:`地圖 ${map} 載入`}, map);
    }

    // 直接切地圖（不走路），沒給 entry 就放在地圖中心
    async gotoMap(map)
    {
        await this.eval((d, map) => {window.__oldPlayer = d.GM.player; d.game.scene.getScene('GameScene').gotoScene({map});}, map);
        await this.waitReady(map);
    }

    q(name) {return this.eval((d, name) => d.Quality.get(name), name);}
    setQ(name, v) {return this.eval((d, name, v) => d.Quality.set(name, v), name, v);}

    // 目前地圖上活著的某種角色
    count(id) {return this.eval((d, id) => d.objs().filter(g => g.id === id && g.isAlive !== false).length, id);}

    // 走 UI 的路徑對話：npc.talk() 開對話框，再照順序點選項；回傳每一步 NPC 說的話
    talk(npc, ...labels)
    {
        return this.eval((d, npc, labels) => {
            const gs = d.game.scene.getScene('GameScene');
            const who = d.objs().find(g => g.id === npc);
            if (!who) throw new Error(`地圖上找不到 ${npc}`);
            who.talk();
            const dlg = d.Ui.get(d.UI.TAG.DIALOG);
            const said = [dlg.dialog.A];
            for (const l of labels)
            {
                const opt = dlg.dialog.B.find(b => b.text === l);
                if (!opt) throw new Error(`${npc} 沒有選項「${l}」，目前：${dlg.dialog.B.map(b => b.text).join('/')}`);
                dlg.owner.select(opt, dlg.cb.bind(dlg));
                said.push(dlg.dialog.A);
            }
            dlg.close();
            return said;
        }, npc, labels);
    }

    // 不戰鬥，直接走傷害流程打死（死亡事件跟真的打死一樣）
    kill(id)
    {
        return this.eval((d, id) => {
            const gs = d.game.scene.getScene('GameScene');
            const list = d.objs().filter(g => g.id === id && g.isAlive !== false);
            list.forEach(g => g.takeDamage({amount:-99999}, d.GM.player));
            return list.length;
        }, id);
    }

    give(id, count=1) {return this.eval((d, id, count) => d.GM.player.reward([{type:'item', id, count}]), id, count);}

    journal(id) {return this.eval((d, id) => d.Story.thread(id), id);}

    // 除錯面板下 ff 指令（同手打的路），等快轉跑完；回傳 {ok＝指令結果, dt＝時間前進幾分鐘}
    ff(arg)
    {
        return this.eval(async (d, arg) => {
            const now = () => d.TimeSystem.toTotalMinutes(d.TimeSystem.time);
            const ui = d.Ui.get(d.UI.TAG.DEBUGER);
            if (!ui._area) {ui.show('t'); ui.close();}
            const t0 = now();
            const ok = await ui.process(`ff ${arg}`);
            return {ok, dt: now() - t0};
        }, arg);
    }
}
