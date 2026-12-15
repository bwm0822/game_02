import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'
import DB from '../data/db.js'
import Local from '../infra/local.js'
import {outOf} from '../data/recipecheck.js'

// 製作面板(docs/crafting-plan.md §2)：版面在 ui.json 的 panels.craft
//  左＝配方清單(照 grp 分組、材料不夠變灰、☐ 只顯示能做的)，右＝選中配方的細節＋數量＋製作鈕
//  show(owner)：owner＝工作站物件(灶、鍋子…)，沒給＝隨手做
const ICON = 32;
const _item = (id)=>DB.item(id);
const _lab = (id)=>_item(id)?.lab || id;

export default class UiCraft extends UiFrame
{
    static instance = null;
    static need = ['where', 'only', 'list', 'detail', 'dec', 'num', 'inc', 'make'];

    constructor(scene)
    {
        super(scene, {ui:'craft'}, UI.TAG.CRAFT);
        UiCraft.instance = this;

        this._where = this.$('where');
        this._only = this.$('only');
        this._list = this.$('list');
        this._detail = this.$('detail');
        this._num = this.$('num');
        this._make = this.$('make');
        this._onlyCan = false;
        this.layout().hide();
    }

    get station() {return this._owner ? (DB.usage(this._owner.usage)?.station ?? this._owner.usage) : null;}

    // 夠做幾個(配方不在這個工作站＝0)
    _max(rid) {return this.player?.craftable(rid) ?? 0;}

    //------------------------------------------------------
    //  按鈕(ui.json 的 click)
    //------------------------------------------------------
    onOnly(btn) {this._onlyCan = btn.value; this._fillList();}

    dec() {this._setNum(this._n - 1);}

    inc() {this._setNum(this._n + 1);}

    make()
    {
        if(!this._rid) {return;}
        const ok = this.player.craft(this._rid, this._n, this.station);
        if(ok) {this.close();}
        else {this._fillList();}
    }

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _setNum(n)
    {
        const max = this._rid ? this._max(this._rid) : 0;
        this._n = Math.max(1, Math.min(n, Math.max(1, max)));
        this._num.setText(`${this._n}`);
        this._make.setEnable(max > 0);
        this.$('dec').setEnable(this._n > 1);
        this.$('inc').setEnable(this._n < max);
        this.layout();
    }

    _row(rid, r)
    {
        const o = outOf(r);
        const max = this._max(rid);
        // uButton 的 ITEM 樣式把 icon 當文字(setColor)，圖片 icon 自己組：hover／選中＝底色
        const btn = ui.uLabel(this.scene, {
            icon: {icon:_item(o.id)?.icon, width:ICON, height:ICON},
            text: `${_lab(o.id)}${o.n > 1 ? ` x${o.n}` : ''}`,
            space: {left:5, right:5, top:2, bottom:2, item:8},
            bg: {color:GM.COLOR.LIGHTGRAY},
        });
        btn.rid = rid;
        btn.alpha = max > 0 ? 1 : 0.5;
        btn.setAlpha(btn.alpha);
        const paint = ()=>btn._bg.setAlpha(btn._over || btn._sel ? (btn._sel ? 0.6 : 0.3) : 0);
        btn.setValue = (on)=>{btn._sel = on; paint(); return btn;};
        btn.setInteractive()
            .on('pointerover', ()=>{btn._over = true; paint();})
            .on('pointerout', ()=>{btn._over = false; paint();})
            .on('pointerup', ()=>this._select(rid));
        btn.setValue(rid === this._rid);
        return btn;
    }

    _fillList()
    {
        this._list.clearAll();
        const rows = this.player.recipesAt(this.station).filter(([rid])=>!this._onlyCan || this._max(rid) > 0);
        const groups = new Map();
        for(const [rid, r] of rows)
        {
            const g = r.grp ?? 'other';
            if(!groups.has(g)) {groups.set(g, []);}
            groups.get(g).push([rid, r]);
        }
        this._rows = [];
        for(const [g, list] of groups)
        {
            const title = g === 'other' ? 'other'.lab() : `craft.${g}`.lab();
            const group = ui.uGroup(this.scene, {title, fontSize:GM.FONT_SIZE + 2});
            for(const [rid, r] of list)
            {
                const btn = this._row(rid, r);
                this._rows.push(btn);
                group.addItem(btn, {align:'left', expand:true});
            }
            this._list.addItem(group);
        }
        if(!rows.some(([rid])=>rid === this._rid)) {this._rid = rows[0]?.[0] ?? null;}
        this._rows.forEach(b=>b.setValue(b.rid === this._rid));
        this._fillDetail();
        this.layout();
    }

    _select(rid)
    {
        this._rid = rid;
        this._rows.forEach(b=>b.setValue(b.rid === rid));
        this._fillDetail();
    }

    _fillDetail()
    {
        const scene = this.scene;
        this._detail.clearAll();
        const r = DB.recipe(this._rid);
        if(r)
        {
            const o = outOf(r);
            const it = _item(o.id);
            const head = ui.uPanel(scene, {space:{item:10}});
            head.add(new ui.Icon(scene, 64, 64, {icon:it?.icon, count:o.n > 1 ? o.n : ''}), {align:'top'});
            ui.uBbc.call(head, scene, {text:`[color=yellow]${_lab(o.id)}[/color]\n${it?.des ?? ''}`, wrapWidth:220, ext:{align:'top'}});
            this._detail.addItem(head, {align:'left', expand:true});

            const mats = ui.uGroup(scene, {title:'craft_mats'.lab()});
            for(const [id, need] of Object.entries(r.in))
            {
                const have = this.player.queryItem(itm=>itm.id === id).reduce((s, itm)=>s + itm.count, 0);
                const c = have >= need ? '#ffffff' : '#ff6060';
                mats.addItem(ui.uLabel(scene, {icon:{icon:_item(id)?.icon, width:ICON, height:ICON},
                                               text:`${_lab(id)}  [color=${c}]${have}/${need}[/color]`,
                                               space:{item:8}}), {align:'left'});
            }
            this._detail.addItem(mats, {align:'left', expand:true});

            const lines = [];
            if(r.tool)
            {
                const ok = this._hasTool(r.tool);
                lines.push(`${'craft_tool'.lab()}：[color=${ok ? '#ffffff' : '#ff6060'}]${Local.name(r.tool)}[/color]`);
            }
            lines.push(`${'craft_time'.lab()}：${'craft_minutes'.lab({n:r.time})}`);
            this._detail.addItem(ui.uBbc(scene, {text:lines.join('\n')}), {align:'left'});
        }
        this._setNum(this._n ?? 1);
    }

    _hasTool(cat)
    {
        const ok = (e)=>DB.item(e.id)?.cat_sub?.includes(cat);
        return !!(this.player.findEquip?.(ok) || this.player.findItem?.(ok));
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    refresh() {if(this.isOpen) {this._fillList();}}

    show(owner=null)
    {
        super.show();
        this._owner = owner;
        this._n = 1;
        const name = owner ? (DB.prefab(owner.bb?.prefab)?.lab || DB.item(owner.bb?.id)?.lab || this.station) : 'craft_hand'.lab();
        this._where.setText(`[color=yellow]${name}[/color]`);
        this._only.setValue(this._onlyCan);
        this._fillList();
        this._list.mouseWheel(true);
        this._detail.mouseWheel(true);
        this.closeAll(GM.UI_LEFT_P);
        this.register(GM.UI_LEFT);
        this.setCamera(GM.CAM_RIGHT);
    }

    close()
    {
        super.close();
        this._list.mouseWheel(false);
        this._detail.mouseWheel(false);
        this.unregister();
        this.clrCamera(GM.CAM_RIGHT);
    }

    toggle(owner=null)
    {
        if(this.isOpen) {this.close();}
        else {this.show(owner);}
    }

    static show(owner) {this.instance?.show(owner);}
    static toggle(owner) {this.instance?.toggle(owner);}
}
