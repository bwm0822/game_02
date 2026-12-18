import { defineConfig } from 'vite';
import { resolve } from 'path';
import { run as genTextures } from '../scripts/textures.js';
import { run as genNavgraph } from '../scripts/navgraph.js';
import { run as genTiledTypes } from '../scripts/tiledtypes.js';

const norm = (p) => p.replace(/\\/g, '/').toLowerCase();
const TEX = norm(resolve('public/assets/textures')) + '/';
const WATCH = /\.(png|jpe?g)$|_(sheet|atlas)\.json$/i;
const SKIP = /^(\.tbd|minimap)\//;
const TSJ = norm(resolve('public/assets/tilesets')) + '/';
const IMG = norm(resolve('images')) + '/';
const IMG_WATCH = /\.png$|\.pdproj\.json$/i;
const JSON_DIR = norm(resolve('public/assets/json')) + '/';
const TT_JSON = /^(prefab|role|item|particle|usage|water)\.json$/;
const MAPS = norm(resolve('public/assets/maps')) + '/';
const TPL = norm(resolve('public/assets/templates')) + '/';

function gen()
{
    try {return genTextures();}
    catch (e) {return {ok: false, errors: [e.message]};}
}

// 工具殼「更新圖片清單」按鈕＋textures/ 或 tilesets/*.tsj 有變動自動重跑 scripts/textures.js，結果用 ws 'tools:textures' 推給殼
const toolsApi = {
    name: 'tools-api',
    configureServer(server)
    {
        server.middlewares.use('/__tools/textures', (req, res) => {
            if (req.method !== 'POST') {res.statusCode = 405; res.end(); return;}
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(gen()));
        });
        // 角色分頁作息地圖的「更新路網」：重跑 scripts/navgraph.js，回 {ok, warns, count} 或 {ok:false, errors}
        server.middlewares.use('/__tools/navgraph', async (req, res) => {
            if (req.method !== 'POST') {res.statusCode = 405; res.end(); return;}
            let r;
            try {r = await genNavgraph();}
            catch (e) {r = {ok: false, errors: [e.message]};}
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(r));
        });
        let timer;
        const onFile = (file) => {
            file = norm(file);
            const tex = file.startsWith(TEX) && WATCH.test(file) && !SKIP.test(file.slice(TEX.length));
            const tsj = file.startsWith(TSJ) && file.endsWith('.tsj');   // maps 區的格子照 tsj
            if (!tex && !tsj) return;
            clearTimeout(timer);
            timer = setTimeout(() => server.ws.send({type: 'custom', event: 'tools:textures', data: gen()}), 300);
        };
        for (const ev of ['add', 'unlink', 'change']) server.watcher.on(ev, onFile);

        // Tiled 自訂型別（game_02.tiled-project）：下拉的來源 json 改了、地圖／template 增刪改（class 只列用過的共用成員）就重產（scripts/tiledtypes.js，內容一樣不寫；Tiled 要重開專案才看得到）
        // caps.js（成員）是 import 進來的，改了要重開 dev server 或跑 node scripts/tiledtypes.js
        let ttTimer;
        const onTiledSrc = (ev, file) => {
            file = norm(file);
            const hit = (file.startsWith(JSON_DIR) && TT_JSON.test(file.slice(JSON_DIR.length)))
                || (file.startsWith(MAPS) && file.endsWith('.json'))
                || (file.startsWith(TPL) && file.endsWith('.tj'));
            if (!hit) return;
            clearTimeout(ttTimer);
            ttTimer = setTimeout(() => {
                try {genTiledTypes();}
                catch (e) {server.config.logger.error(`tiledtypes：${e.message}`);}
            }, 300);
        };
        for (const ev of ['add', 'unlink', 'change']) server.watcher.on(ev, (file) => onTiledSrc(ev, file));

        // 紙娃娃的工作資料夾 images/：300ms 內的變動合成一次，推 'tools:images' {dirs: 要重列的資料夾, changed: 內容改了的檔}（相對 images/）
        let imgTimer, dirs = new Set(), changed = new Set();
        const onImage = (ev, file) => {
            const p = file.replace(/\\/g, '/');
            if (!p.toLowerCase().startsWith(IMG)) return;
            const rel = p.slice(IMG.length), isDir = ev.endsWith('Dir');
            if (!rel || (!isDir && !IMG_WATCH.test(rel))) return;
            if (ev === 'change') changed.add(rel);
            else dirs.add(rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '');
            clearTimeout(imgTimer);
            imgTimer = setTimeout(() => {
                server.ws.send({type: 'custom', event: 'tools:images', data: {dirs: [...dirs], changed: [...changed]}});
                dirs = new Set();
                changed = new Set();
            }, 300);
        };
        for (const ev of ['add', 'unlink', 'change', 'addDir', 'unlinkDir']) server.watcher.on(ev, (file) => onImage(ev, file));
    },
};

export default defineConfig({
    base: './',
    plugins: [toolsApi],
    build: {
        rollupOptions: {
            output: {
                manualChunks: {
                    phaser: ['phaser']
                }
            }
        },
    },
    server: {
        port: 8080
    }
});
