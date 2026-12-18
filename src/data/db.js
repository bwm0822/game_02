import {GM} from '../core/setting.js'
import {tr} from '../infra/lang.js'
import {flattenStory, mergeDialog} from './storydata.js'
import {partFor} from '../core/equip.js'
import {T, dlog} from '../core/debug.js'

export default class DB
{
    static _itemDB;

    static get abilities() {return this._abilityDB;}
    static get abTree() {return this._abTree;}

    // 顯示文字在載入時換成目前語言；MainMenu 每次進來都會重跑，所以原文另存在 _src
    static _localize(db, domain)
    {
        for(const [id, val] of Object.entries(db))
        {
            val._src ??= {lab:val.lab ?? id, des:val.des};
            val.lab = tr(`${domain}.${id}`, val._src.lab);
            val.des = tr(`${domain}.${id}`, val._src.des);
        }
    }

    static load(scene)
    {
        this._itemDB = scene.cache.json.get('item');
        for (let val of Object.values(this._itemDB))
        {
            if(typeof val.cat === 'string') {val.cat = this.lut(val.cat);}
        }
        this._localize(this._itemDB, 'item');

        this._roleDB = scene.cache.json.get('role');
        this._localize(this._roleDB, 'role');

        this._partDB = scene.cache.json.get('part');

        this._dialogDB = mergeDialog(scene.cache.json.get('dialog'), this._roleDB);

        this._abilityDB = scene.cache.json.get('skill');
        this._localize(this._abilityDB, 'ability');

        this._abTree = scene.cache.json.get('sk_tree');

        this._fxDB = scene.cache.json.get('fx');

        this._particleDB = scene.cache.json.get('particle');

        this._prefabDB = scene.cache.json.get('prefab') ?? {};
        // 只翻有寫 lab 的(有 lab＝可觀察)，沒寫的不能被補成 id
        this._localize(Object.fromEntries(Object.entries(this._prefabDB).filter(([,v])=>v._src?.lab ?? v.lab)), 'prefab');

        this._animDB = scene.cache.json.get('anim');

        this._workDB = scene.cache.json.get('work') ?? {};

        this._usageDB = scene.cache.json.get('usage') ?? {};

        this._recipeDB = scene.cache.json.get('recipe') ?? {};
        this._waterDB = scene.cache.json.get('water') ?? {};

        this._orgDB = scene.cache.json.get('org') ?? {};
        this._localize(this._orgDB, 'org');

        this._requestDB = scene.cache.json.get('request') ?? {};
        this._localize(this._requestDB, 'request');

        this._navDB = scene.cache.json.get('navgraph');

        this._storyDB = flattenStory(scene.cache.json.get('story'));

        this.setUi(scene.cache.json.get('ui'));
    }

    // 介面分頁的預覽（UiLab）換成工具送來的 ui.json
    static setUi(ui)
    {
        ui ??= {};
        this._uiDB = {...ui, panels:ui.panels ?? {}, templates:ui.templates ?? {}};
    }

    // ui.json：面板根節點／list 項目樣板（src/ui/uibuild.js）
    static ui(id) { return this._uiDB?.panels[id]; }

    static uiTemplate(id) { return this._uiDB?.templates[id]; }

    static uiTemplates() { return this._uiDB?.templates ?? {}; }

    static lut(key)
    {
        switch(key)
        {
            case 'CAT_WEAPON':         return GM.CAT.WEAPON;
            case 'CAT_HELMET':         return GM.CAT.HELMET;
            case 'CAT_CHESTPLATE':     return GM.CAT.CHESTPLATE;
            case 'CAT_GLOVES':         return GM.CAT.GLOVES;
            case 'CAT_BOOTS':          return GM.CAT.BOOTS;
            case 'CAT_NECKLACE':       return GM.CAT.NECKLACE;
            case 'CAT_RING':           return GM.CAT.RING;
            case 'CAT_EQUIP':          return GM.CAT.EQUIP;
            case 'CAT_BAG':            return GM.CAT.BAG;
            case 'CAT_FOOD':           return GM.CAT.FOOD;
            case 'CAT_ITEM':           return GM.CAT.ITEM;
            case 'CAT_DEVICE':         return GM.CAT.DEVICE;
            default:                   console.error(`can't find ${key}`); return GM.CAT.ITEM;
        }
    }

    static item(id) { return this._itemDB?.[id]; }

    static itemIds() { return Object.keys(this._itemDB ?? {}); }

    static role(id) { return this._roleDB?.[id]; }

    static roleIds() { return Object.keys(this._roleDB ?? {}); }

    // 可選的玩家角色，順序照 role.json
    static playerIds() { return this.roleIds().filter(id=>this._roleDB[id].kind==='player'); }

    static part(id) { return this._partDB?.[id]; }

    // 角色的部位（role.body 之類寫的是 part.json 的 id）：女角套 f；查不到 id 就不畫
    static rolePart(meta, kind)
    {
        const p = partFor(this._partDB, meta, kind);
        if(meta?.[kind] && !p) {dlog(T.WARN)(`part.json 沒有 ${meta[kind]}（${kind}）`);}
        return p;
    }

    static dialog(id) {return this._dialogDB?.[id]; }

    static ability(id) { return this._abilityDB?.[id]; }

    static fx(id) { return this._fxDB?.[id]; }

    // particle.json 的一筆(src/core/particle.js 的 playParticle 吃這個)；有 id 卻查不到就 dlog
    static particle(id)
    {
        const p = this._particleDB?.[id];
        if(id && !p) {dlog(T.WARN)(`particle.json 沒有 ${id}`);}
        return p;
    }

    // prefab.json 的一筆(docs/prefab.md)；有 id 卻查不到就 dlog
    static prefab(id)
    {
        const p = this._prefabDB?.[id];
        if(id && !p) {dlog(T.WARN)(`prefab.json 沒有 ${id}`);}
        return p;
    }

    static anim(id) { return this._animDB?.[id]; }

    // work.json 的一筆＝NPC 怎麼用這類 prefab(key＝作息 do＝prefab kind)；不是工作的 do(idle、patrol…)查不到是正常的
    static work(id) { return this._workDB?.[id]; }

    // usage.json＝Fixture 的能力組合 {<usage>:{caps}}(prefab usage、Tiled type、item.json device.type、存檔 type 都查它)
    static usage(usage) { return this._usageDB?.[usage]; }

    static usages() { return this._usageDB ?? {}; }

    // recipe.json＝製作配方 {<id>:{grp, at?, in, out, time, tool?, if?}}(docs/crafting.md §2)
    static recipe(id) { return this._recipeDB?.[id]; }

    static recipes() { return this._recipeDB ?? {}; }

    // water.json＝湖泊／河流的範本 {<id>:{fish:[{id, w, time?}], count, respawn, bury}}(docs/fishing.md)
    static waters() { return this._waterDB ?? {}; }

    // org.json＝可加入的組織 {<id>:{lab, staff, board, active, fail, ranks:[{id, lab, pts, gift, board, active}]}}(docs/guild.md §2)
    static org(id) { return this._orgDB?.[id]; }

    static orgs() { return this._orgDB ?? {}; }

    // request.json＝組織的委託 {<id>:{org, who, rank, w, days, if, repeat, lab, des, need, reward}}
    static request(id) { return this._requestDB?.[id]; }

    static requests() { return this._requestDB ?? {}; }

    static navgraph() { return this._navDB; }

    static story() { return this._storyDB; }

    static spawn(group) { return this._storyDB?.spawns?.[group]; }

    static qualities() { return this._storyDB?.qualities ?? {}; }
}