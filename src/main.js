import { Boot } from './scenes/Boot';
import { Game } from './scenes/Game';
import { GameOver } from './scenes/GameOver';
import { MainMenu } from './scenes/MainMenu';
import { Preloader } from './scenes/Preloader';
import { UI } from './scenes/UI';
import { Top } from './scenes/Top';
import { GameScene } from './scenes/GameScene';
import UIPlugin from 'phaser3-rex-plugins/templates/ui/ui-plugin.js';
import BBCodeTextPlugin from 'phaser3-rex-plugins/plugins/bbcodetext-plugin.js';
import TextTypingPlugin from 'phaser3-rex-plugins/plugins/texttyping-plugin.js';
import TextPagePlugin from 'phaser3-rex-plugins/plugins/textpage-plugin.js';
import OutlinePipelinePlugin from 'phaser3-rex-plugins/plugins/outlinepipeline-plugin.js';
//import ContainerLitePlugin from 'phaser3-rex-plugins/plugins/containerlite-plugin.js';
//import TextEditPlugin from 'phaser3-rex-plugins/plugins/textedit-plugin.js';
import RoundRectangleProgressPlugin from 'phaser3-rex-plugins/plugins/roundrectangleprogress-plugin.js';
import Record from './infra/record.js';
import Quality from './systems/quality.js';
import Story from './systems/story.js';
import Line from './systems/line.js';
import TimeSystem from './systems/time.js';
import Org from './systems/org.js';
import Guild from './systems/guild.js';
import Inn from './systems/inn.js';
import Sleep from './systems/sleep.js';
import Battle from './systems/battle.js';
import DB from './data/db.js';
import Lang from './infra/lang.js';
import Local from './infra/local.js';
import Ui from './ui/uicommon.js';
import {GM, GS, UI as UI_DEF} from './core/setting.js';
import { Sandbox } from './scenes/Sandbox';
import { UiLab } from './scenes/UiLab';
import {installSpotLight} from './core/spotlight.js';
import {installWaterSurf} from './core/watersurf.js';
import {installFire} from './core/firewall.js';
import {installMeteor} from './core/meteor.js';
import {installNova} from './core/nova.js';
import {installPostFxBlend} from './core/postfxblend.js';
import {installOutlineOnly} from './core/outlineonly.js';

// 開發版 /?sandbox：工具殼「場景」分頁的 iframe，Preloader 完直接進 Sandbox（不經主選單、不寫存檔），畫布跟著 iframe 大小
const SANDBOX = import.meta.env.DEV && new URLSearchParams(location.search).has('sandbox');
// 開發版 /?uilab：工具殼「介面」分頁的 iframe，Preloader 完直接進 UiLab（只建一個面板的空殼）；畫布跟著 iframe 大小，遊戲螢幕 1024×768 由 UiLab 的鏡頭縮放
const UILAB = import.meta.env.DEV && new URLSearchParams(location.search).has('uilab');

//  Find out more information about the Game Config at:
//  https://newdocs.phaser.io/docs/3.70.0/Phaser.Types.Core.GameConfig
const config = {
    type: Phaser.AUTO,
    width: 1024,
    height: 768,
    // width: 800,
    // height: 600,
    parent: 'game-container',
    backgroundColor: '#000000',//'#028af8',
    // sandbox 的分頁藏起來時 iframe 是 0×0：RESIZE 跟著縮成 0 會讓 WebGL framebuffer 建不出來（Incomplete Attachment），最小留 1px
    scale: SANDBOX || UILAB ? {mode: Phaser.Scale.RESIZE, min: {width: 1, height: 1}} : {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
    },
    physics:{
        default:'arcade',
        arcade:{
            // debug:true,
            //debug:false,
            //gravity:{y:300,}
        }
    },
    plugins: {
        scene: [{
            key: 'rexUI',
            plugin: UIPlugin,
            mapping: 'rexUI'
        },
        ],
        global: [
            {
                key: 'rexBBCodeTextPlugin',
                plugin: BBCodeTextPlugin,
                start: true
            },
            {
                key: 'rexTextTyping',
                plugin: TextTypingPlugin,
                start: true
            },
            {
                key: 'rexTextPage',
                plugin: TextPagePlugin,
                start: true
            },
            {
                key: 'rexOutlinePipeline',
                plugin: OutlinePipelinePlugin,
                start: true
            },
            // {
            //     key: 'rexTextEdit',
            //     plugin: TextEditPlugin,
            //     start: true
            // },
            {
                key: 'rexRoundRectangleProgressPlugin',
                plugin: RoundRectangleProgressPlugin,
                start: true
            },

        ]
    },
    dom: {
        createContainer: true
    },
    callbacks: {postBoot: (game)=>{installSpotLight(game); installWaterSurf(game); installFire(game); installMeteor(game); installNova(game); installPostFxBlend(); installOutlineOnly(game);}},
    scene: [
        Boot,
        Preloader,
        MainMenu,
        Game,
        GameScene,
        UI,
        Top,
        ...(SANDBOX ? [Sandbox] : []),
        ...(UILAB ? [UiLab] : []),
    ]
};

if(SANDBOX || UILAB) {document.getElementById('game-container').style.cssText = 'position:fixed; inset:0;';}

const game = new Phaser.Game(config);

// 開發版才掛到 window，給 scripts/test/ 的無頭瀏覽器測試讀寫遊戲狀態
if(import.meta.env.DEV) {window.__dbg = {game, Record, Quality, Story, Line, TimeSystem, Org, Guild, Inn, Sleep, Battle, DB, Lang, Local, Ui, GM, GS, UI:UI_DEF};}

export default game;
