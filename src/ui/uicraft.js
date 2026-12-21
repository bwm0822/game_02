import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'
import DB from '../data/db.js'
import Local from '../infra/local.js'
import {outOf} from '../data/recipecheck.js'
import TimeSystem from '../systems/time.js'
import UiInv from './uiinv.js'
import UiDragged from './uidragged.js'

// 製作面板(docs/crafting.md §1)：版面在 ui.json 的 panels.craft
//  左＝配方清單(照 grp 分組、材料不夠變灰、☐ 只顯示能做的)
//  右上＝說明(可捲)，右下＝材料格、燃料／進度／成品、領取、數量＋製作鈕(固定)
//  show(owner)：owner＝工作站物件(灶、鍋子…)，沒給＝隨手做(沒有燃料／成品那排跟領取鈕)
const ICON = 32;
// 面板 540＝清單 200＋說明 310 固定不變：內容寬度超過就會把 sizer 撐開，所以文字一律照扣掉捲軸／內距後的寬度換行
const ROW_TEXT = 123;
const DETAIL_W = 265;
const HEAD_ICON = 64, HEAD_GAP = 10;
const BTN_TEXT = {only:155, cancelJob:135, takeAll:135, make:135};
const _wrap = (width)=>({mode:'mix', width});
const _item = (id)=>DB.item(id);
const _lab = (id)=>_item(id)?.lab || id;

export default class UiCraft extends UiFrame
{
    static instance = null;
    static need = ['where', 'only', 'list', 'detail', 'dec', 'num', 'inc', 'make', 'craftRight', 'mats', 'stationRow', 'fuelBox', 'fuel', 'progress', 'output', 'stationActions', 'cancelJob', 'takeAll'];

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
        this._right = this.$('craftRight');
        this._materials = [];
        this.$('mats').loop(slot=>this._materials.push(slot));
        this._fuel = this.$('fuel');
        this._output = this.$('output');
        this._progress = this.$('progress');
        this._cancel = this.$('cancelJob');
        this._takeAll = this.$('takeAll');
        for(const [id, w] of Object.entries(BTN_TEXT)) {this.$(id)._text.setWrapMode('mix').setWrapWidth(w).updateText(true);}
        this._setOwner(null);
        this._onlyCan = false;
        this._onTime = ()=>{if(this.isOpen && this._owner) {this._fillList();}};
        this.layout().hide();
    }

    get station() {return this._owner ? (DB.usage(this._owner.usage)?.station ?? this._owner.usage) : null;}

    // 夠做幾個(配方不在這個工作站＝0)
    _max(rid) {return this._owner ? this._owner.manufactureMax(rid, this.player) : this.player?.craftable(rid) ?? 0;}

    //------------------------------------------------------
    //  按鈕(ui.json 的 click)
    //------------------------------------------------------
    onOnly(btn) {this._onlyCan = btn.value; this._fillList();}

    dec() {this._setNum(this._n - 1);}

    inc() {this._setNum(this._n + 1);}

    cancelJob()
    {
        this._owner?.cancelManufacture(this.player);
        this.refreshAll();
    }

    takeAll()
    {
        this._owner?.takeAllManufacture(this.player);
        this.refreshAll();
    }

    make()
    {
        if(!this._rid) {return;}
        const ok = this._owner ? this._owner.startManufacture(this._rid, this._n, this.player) : this.player.craft(this._rid, this._n, this.station);
        if(ok)
        {
            this.refreshAll();
            this.close();
        }
        else {this._fillList();}
    }

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _setNum(n)
    {
        const max = this._rid ? this._max(this._rid) : 0;
        const job = this._owner?.manufactureState().job;
        this._n = job ? job.total : Math.max(1, Math.min(n, Math.max(1, max)));
        this._num.setText(`${this._n}`);
        this._make.setEnable(max > 0);
        this.$('dec').setEnable(!job && this._n > 1);
        this.$('inc').setEnable(this._n < max);
        this._refreshSlots();
        this.layout();
    }

    // 換工作站：隨手做藏掉燃料／成品那排跟領取鈕，不用燃料的工作站藏燃料格
    _setOwner(owner)
    {
        this._owner = owner;
        const row = this.$('stationRow'), fuelBox = this.$('fuelBox'), actions = this.$('stationActions');
        const fuels = owner?.manufactureFuels();
        for(const slot of [...this._materials, this._fuel, this._output]) {slot.owner = owner;}
        for(const o of [row, actions]) {owner ? this._right.show(o) : this._right.hide(o);}
        if(owner) {fuels ? row.show(fuelBox) : row.hide(fuelBox);}
        this._fuel.hint = fuels ? ['craft_fuel_types'.lab(), ...Object.entries(fuels).map(([id, n])=>'craft_fuel_time'.lab({item:_lab(id), n}))].join('\n') : '';
    }

    _row(rid, r)
    {
        const o = outOf(r);
        const max = this._max(rid);
        // uButton 的 ITEM 樣式把 icon 當文字(setColor)，圖片 icon 自己組：hover／選中＝底色
        const btn = ui.uLabel(this.scene, {
            icon: {icon:_item(o.id)?.icon, width:ICON, height:ICON, ext:{align:'top'}},
            text: {text:`${_lab(o.id)}${o.n > 1 ? ` x${o.n}` : ''}`, wrap:_wrap(ROW_TEXT)},
            space: {left:3, right:3, top:2, bottom:2, item:4},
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
        const job = this._owner?.manufactureState().job;
        const rows = this.player.recipesAt(this.station).filter(([rid])=>rid === job?.rid || !this._onlyCan || this._max(rid) > 0);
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
        if(job) {this._rid = job.rid;}
        else if(!rows.some(([rid])=>rid === this._rid)) {this._rid = rows[0]?.[0] ?? null;}
        this._rows.forEach(b=>b.setValue(b.rid === this._rid));
        this._fillDetail();
        this.layout();
    }

    _select(rid)
    {
        if(this._owner?.manufactureState().job) {return;}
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
            const card = ui.uPanel(scene, {orientation:'y', space:{item:6}});
            const head = ui.uPanel(scene, {space:{item:HEAD_GAP}});
            head.add(new ui.Icon(scene, HEAD_ICON, HEAD_ICON, {icon:it?.icon, count:o.n > 1 ? o.n : ''}), {align:'top'});
            ui.uBbc.call(head, scene, {text:`[color=yellow]${_lab(o.id)}[/color]\n${it?.des ?? ''}`, wrap:_wrap(DETAIL_W - HEAD_ICON - HEAD_GAP), ext:{align:'top'}});
            card.add(head, {align:'left', expand:true});

            const lines = [];
            if(r.tool)
            {
                const ok = this._hasTool(r.tool);
                lines.push(`${'craft_tool'.lab()}：[color=${ok ? '#ffffff' : '#ff6060'}]${Local.name(r.tool)}[/color]`);
            }
            lines.push(`${'craft_time'.lab()}：${'craft_minutes'.lab({n:r.time})}`);
            card.add(ui.uBbc(scene, {text:lines.join('\n'), wrap:_wrap(DETAIL_W)}), {align:'left'});
            this._detail.addItem(card, {align:'left', expand:true});
        }
        this._hint = ui.uBbc(scene, {text:'', color:'#ffff00', wrap:_wrap(DETAIL_W)});
        this._detail.addItem(this._hint, {align:'left'});
        this._setNum(this._n ?? 1);
    }

    // 材料格：備料中＝工作站裡的；還沒做＝選中配方 × 數量的預覽(有／要，不夠紅字變暗)
    _refreshSlots()
    {
        const state = this._owner?.manufactureState(), job = state?.job;
        const stored = !!state?.materials.some(Boolean);
        const recipe = DB.recipe(this._rid);
        const preview = !job && !stored && recipe ? Object.entries(recipe.in).map(([id, count])=>({id, count:count*this._n})) : [];
        this._materials.forEach((slot, i)=>{
            const item = state?.materials[i], need = preview[i];
            if(item || !need) {slot.display(item, !!item && !job); return;}
            const have = this.player.queryItem(it=>it.id === need.id).reduce((sum, it)=>sum + it.count, 0);
            const ok = have >= need.count;
            slot.display(need, false, !ok);
            slot.setCount(`[color=${ok ? '#ffffff' : '#ff6060'}]${have}/${need.count}[/color]`);
        });
        if(!this._owner) {return;}

        const fuels = this._owner.manufactureFuels();
        this._output.display(state.output, true);
        this._fuel.display(state.fuel, true);
        this._cancel.setEnable(!!job);
        this._takeAll.setEnable(!!state.output || (!job && stored));

        const lines = [];
        if(job)
        {
            lines.push('craft_progress'.lab({done:job.done, total:job.total}));
            lines.push(fuels && !state.burn && !state.fuel ? `[color=#ff6060]${'craft_wait_fuel'.lab()}[/color]` : 'craft_left'.lab({n:job.left || job.time}));
        }
        if(fuels) {lines.push('craft_burn'.lab({n:state.burn}));}
        this._progress.setText(lines.join('\n'));

        const blocked = !job && (stored ? 'craft_return_mats' : state.output && recipe && outOf(recipe).id !== state.output.id ? 'craft_clear_output' : null);
        this._hint.setText(blocked ? blocked.lab() : '');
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
        if(this.isOpen) {this.close();}
        super.show();
        this._setOwner(owner);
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
        if(owner)
        {
            this._autoBag = !UiInv.instance.isOpen;
            UiInv.show(this.player);
            TimeSystem.register(this._onTime);
        }
    }

    close()
    {
        if(!this.isOpen) {return;}
        if(UiDragged.obj?.deferredSource?.owner === this._owner) {UiDragged.empty();}
        super.close();
        this._list.mouseWheel(false);
        this._detail.mouseWheel(false);
        this.unregister();
        this.clrCamera(GM.CAM_RIGHT);
        TimeSystem.unregister(this._onTime);
        if(this._autoBag && UiInv.instance?.isOpen)
        {
            this._autoBag = false;
            UiInv.instance.close();
        }
        this._autoBag = false;
    }

    toggle(owner=null)
    {
        if(this.isOpen) {this.close();}
        else {this.show(owner);}
    }

    static show(owner) {this.instance?.show(owner);}
    static toggle(owner) {this.instance?.toggle(owner);}
}
