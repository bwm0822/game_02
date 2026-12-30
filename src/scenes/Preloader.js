import { Scene } from 'phaser';
import Map from '../manager/map.js';
import Record from '../infra/record.js';
import Lang from '../infra/lang.js';
import { GM } from '../core/setting.js';
import { queueTextures, queueMaps, prefabKeys } from '../core/texlist.js';

export class Preloader extends Scene
{
    constructor ()
    {
        console.log('[Preloader]');
        super('Preloader');
    }

    init ()
    {
        const screenCenterX = this.cameras.main.worldView.x + this.cameras.main.width / 2;
        const screenCenterY = this.cameras.main.worldView.y + this.cameras.main.height / 2;
        //console.log(screenCenterX, screenCenterY);

        //  We loaded this image in our Boot Scene, so we can display it here
        this.add.image(screenCenterX, screenCenterY, 'background').setOrigin(0.5);

        //  A simple progress bar. This is the outline of the bar.
        this.add.rectangle(screenCenterX, screenCenterY, 468, 32).setStrokeStyle(1, 0xffffff);

        //  This is the progress bar itself. It will increase in size from the left based on the % of progress.
        const bar = this.add.rectangle(screenCenterX-230, screenCenterY, 4, 28, 0xffffff);

        //  Use the 'progress' event emitted by the LoaderPlugin to update the loading bar
        this.load.on('progress', (progress) => {
            //  Update the progress bar (our bar is 464px wide, so 100% = 464px)
            bar.width = 4 + (460 * progress);
        });
    }

    preload ()
    {
        //  Load the assets for the game - Replace with your own assets
        this.load.setPath('assets');

        // 圖片清單由 scripts/textures.js 掃 textures/ 產生，json 載完才排入圖；
        // maps/ 的圖平常進地圖才載，prefab.json 用到的要等兩個 json 都到了才知道、先排
        const maps = ()=>{
            const tex = this.cache.json.get('textures'), pf = this.cache.json.get('prefab');
            if(tex && pf) {queueMaps(this.load, tex, prefabKeys(pf));}
        };
        this.load.once('filecomplete-json-textures', (key, type, tex) => {queueTextures(this.load, tex); maps();});
        this.load.once('filecomplete-json-prefab', maps);
        this.load.json('textures', 'json/textures.json');
        // 動畫音效(anim.json 的 sfx)＋GM.SFX：key＝audios/sfx/ 底下的檔名
        this.load.once('filecomplete-json-anim', (key, type, anims)=>{
            for(const k of new Set([...Object.values(GM.SFX), ...Object.values(anims).flatMap((a)=>(a.sfx ?? []).map((s)=>s.key)).filter(Boolean)]))
            {
                this.load.audio(k, `audios/sfx/${k}.wav`);
            }
        });

        // 區域特效的音效(fx.json 的 zone.sfx)
        this.load.once('filecomplete-json-fx', (key, type, fxs)=>{
            const ks = Object.values(fxs).flatMap((f)=>[f.zone?.sfx?.in, f.zone?.sfx?.loop]).filter(Boolean);
            for(const k of new Set(ks)) {this.load.audio(k, `audios/sfx/${k}.wav`);}
        });

        // 隕石、火浪的音效(ability.json 的 meteor、nova)
        this.load.once('filecomplete-json-skill', (key, type, abs)=>{
            const ks = Object.values(abs).flatMap((a)=>[a.meteor?.sfxIn, a.meteor?.sfxHit, a.nova?.sfxIn, a.nova?.sfxHit].flat()).filter(Boolean);
            for(const k of new Set(ks)) {this.load.audio(k, `audios/sfx/${k}.wav`);}
        });

        // this.load.plugin('rexbbcodetextplugin', 'https://raw.githubusercontent.com/rexrainbow/phaser3-rex-notes/master/dist/rexbbcodetextplugin.min.js', true);
        // this.load.plugin('rextexteditplugin', 'https://raw.githubusercontent.com/rexrainbow/phaser3-rex-notes/master/dist/rextexteditplugin.min.js', true);

        this.load.json('local', 'json/local.json');
        this.load.json('item', 'json/item.json');
        this.load.json('role', 'json/role.json');
        this.load.json('part', 'json/part.json');
        this.load.json('dialog', 'json/dialog.json');
        this.load.json('skill', 'json/ability.json');
        this.load.json('sk_tree', 'json/ab_tree.json');
        this.load.json('fx', 'json/fx.json');
        this.load.json('particle', 'json/particle.json');
        this.load.json('prefab', 'json/prefab.json');
        this.load.json('anim', 'json/anim.json');
        this.load.json('work', 'json/work.json');
        this.load.json('usage', 'json/usage.json');
        this.load.json('recipe', 'json/recipe.json');
        this.load.json('water', 'json/water.json');
        this.load.json('org', 'json/org.json');
        this.load.json('request', 'json/request.json');
        this.load.json('navgraph', 'json/navgraph.json');
        this.load.json('story', 'json/story.json');
        this.load.json('ui', 'json/ui.json');
        Record.loadSetting();
        if(Lang.needsTable) {this.load.json('lang', `lang/${Lang.code}.json`);}
        this.load.json('world', 'maps/main.world');

        // audios
        this.load.audio('doorClose', 'audios/scene/doorClose_1.ogg');
        this.load.audio('doorOpen', 'audios/scene/doorOpen_1.ogg');
        this.load.audio('drop', 'audios/scene/dropLeather.ogg');
        this.load.audio('chop', 'audios/scene/chop.ogg');
        this.load.audio('bgm', 'audios/music/今夜妳會不會來.mp3');

    }

    async create ()
    {
        //  When all the assets have loaded, it's often worth creating global objects here that the rest of the game can use.
        //  For example, you can define global animations here, so we can use them in other scenes.

        //  Move to the MainMenu. You could also swap this for a Scene Transition, such as a camera fade.
        // 開發版 /?sandbox 才有 Sandbox 場景（main.js），場景分頁用；/?uilab 才有 UiLab，介面分頁用
        const has = (k)=>this.scene.getIndex(k)>=0;
        this.scene.start(has('Sandbox') ? 'Sandbox' : has('UiLab') ? 'UiLab' : 'MainMenu')
    }
}
