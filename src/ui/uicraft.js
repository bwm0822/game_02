import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {RecipeSlot} from './uiclass.js'
import {GM,UI} from '../core/setting.js'
import DB from '../data/db.js'
import Local from '../infra/local.js'
import {outOf} from '../data/recipecheck.js'
import TimeSystem from '../systems/time.js'
import UiInv from './uiinv.js'

// 製作面板(docs/crafting.md §1)：版面在 ui.json 的 panels.craft
//  上＝生產清單：分頁照配方 grp 動態產生（只列這個工作站有的）、☐ 只顯示能做的、80 格子（hover＝道具資訊＋配方、點＝選）
//  下＝材料 3×2、燃料｜成品、黃字提示、數量＋進度條＋製作鈕；格子拖曳／右鍵領取＝拿取
//  show(owner)：owner＝工作站物件(灶、鍋子…)，沒給＝隨手做(沒有燃料／成品)；標題＝工作站名
//  按製作不關面板；做的時候製作鈕＝取消、點格子跟數量鎖住（hover／切分頁照常）；隨手做關面板＝取消
const CELL = 80, COLS = 5, GAP = 5;
const BTN_TEXT = {only:155, make:135};
const TAB_TEXT = 90;    // 分頁字太長就換行，免得分頁＋☐ 撐開面板
const BAR_GAP = 10;
const OTHER = 'other';
const _item = (id)=>DB.item(id);
const _lab = (id)=>_item(id)?.lab || id;
const _grp = (r)=>r.grp ?? OTHER;

export default class UiCraft extends UiFrame
{
    static instance = null;
    static need = ['title', 'tabs', 'only', 'list', 'dec', 'num', 'inc', 'make', 'craftBottom', 'mats', 'stationRow', 'fuelBox', 'fuel', 'burn', 'output', 'ctrl', 'hint', 'bar'];

    constructor(scene)
    {
        super(scene, {ui:'craft'}, UI.TAG.CRAFT);
        UiCraft.instance = this;

        this._tabs = this.$('tabs');
        this._only = this.$('only');
        this._list = this.$('list');
        this._num = this.$('num');
        this._make = this.$('make');
        this._hint = this.$('hint');
        this._materials = [];
        this.$('mats').loop(slot=>this._materials.push(slot));
        this._fuel = this.$('fuel');
        this._output = this.$('output');
        this._burn = this.$('burn');
        this._bar = this.$('bar');
        const barText = this._bar.p.bbc;
        this._bar.p.remove(barText);
        this._bar.p.pin(barText);
        barText.setOrigin(0, 0.5).setFontSize(GM.FONT_SIZE - 2);
        this._barTime = ui.uBbc(scene, {text:''}).setOrigin(1, 0.5).setFontSize(GM.FONT_SIZE - 2);
        this._bar.p.pin(this._barTime);
        this._bar.p.setMinWidth(0);
        this._bar.p.bar.minWidth = 0;
        for(const [id, w] of Object.entries(BTN_TEXT)) {this.$(id)._text.setWrapMode('mix').setWrapWidth(w).updateText(true);}
        this._rows = [];
        this._grps = '';
        this._setOwner(null);
        this._onlyCan = false;
        this._onTime = ()=>{
            if(!this.isOpen) {return;}
            if(this._owner) {this._fillList();}
            else if(this._job()) {this._refreshBar(); this.layout();}
        };
        this.layout().hide();
    }

    // 進度條跟數量／製作鈕擠一排：文字 pin 著不參與排版(長字不撐開面板)，排完才擺上去：數量貼左、時間貼右
    layout()
    {
        super.layout();
        const bar = this._bar?.p.bar, text = this._bar?.p.bbc;
        if(bar && text)
        {
            const l = bar.x - bar.originX * bar.displayWidth, y = bar.y + (0.5 - bar.originY) * bar.displayHeight;
            text.setPosition(l + BAR_GAP, y);
            this._barTime.setPosition(l + bar.displayWidth - BAR_GAP, y);
        }
        return this;
    }

    get station() {return this._owner ? (DB.usage(this._owner.usage)?.station ?? this._owner.usage) : null;}

    // 夠做幾個(配方不在這個工作站＝0)
    _max(rid) {return this._owner ? this._owner.manufactureMax(rid, this.player) : this.player?.craftable(rid) ?? 0;}

    // 進行中的訂單 {rid, total, done, left, time}：工作站的 job／隨手做的 craftJob
    _job() {return this._owner ? this._owner.manufactureState().job : this.player?.craftJob?.() ?? null;}

    _haveOf(id) {return this.player.queryItem(it=>it.id === id).reduce((sum, it)=>sum + it.count, 0);}

    //------------------------------------------------------
    //  按鈕(ui.json 的 click)
    //------------------------------------------------------
    onOnly(btn) {this._onlyCan = btn.value; this._fillList();}

    onTab(btn) {this._tab = btn.name; this._fillList();}

    dec() {this._setNum(this._n - 1);}

    inc() {this._setNum(this._n + 1);}

    make()
    {
        if(this._job())
        {
            this._owner ? this._owner.cancelManufacture(this.player) : this.player.cancelCraft();
            this.refreshAll();
            return;
        }
        if(!this._rid || !this._n) {return;}
        const ok = this._owner ? this._owner.startManufacture(this._rid, this._n, this.player) : this.player.craft(this._rid, this._n, this.station);
        if(ok) {this.refreshAll();}
        else {this._fillList();}
    }

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _setNum(n)
    {
        const max = this._rid ? this._max(this._rid) : 0;
        const job = this._job();
        if(!job && this._wasJob) {n = 0;}
        this._wasJob = !!job;
        this._n = job ? job.total : Phaser.Math.Clamp(n, 0, max);
        this._num.setText(`${this._n}`);
        this._make.setText((job ? 'cancel' : 'make').lab());
        this._make.setEnable(!!job || this._n > 0);
        this.$('dec').setEnable(!job && this._n > 0);
        this.$('inc').setEnable(!job && this._n < max);
        this._refreshSlots();
        this._refreshBar();
        this.layout();
    }

    // 進度條＝整批：(已完成＋這一個的進度)／總數，文字＝整批剩幾分；沒在做＝選中配方×數量的預估
    _refreshBar()
    {
        const job = this._job();
        let frac = 0, cnt = '', time = '';
        if(job)
        {
            const left = job.left || job.time;
            frac = (job.done + (job.time - left) / job.time) / job.total;
            cnt = 'craft_bar_cnt'.lab({done:job.done, total:job.total});
            time = 'craft_bar_time'.lab({n:left + (job.total - job.done - 1) * job.time});
        }
        else if(DB.recipe(this._rid) && this._n > 0)
        {
            cnt = 'craft_bar_cnt'.lab({done:0, total:this._n});
            time = 'craft_bar_time'.lab({n:DB.recipe(this._rid).time * this._n});
        }
        this._bar.p.bar.setValue(Phaser.Math.Clamp(frac, 0, 1));
        this._bar.p.bbc?.setText(cnt);
        this._barTime.setText(time ? `${ui.inlineIcon(this._barTime, 'ui-hourglass', '⏳')}${time}` : '');
        this._bar.p.layout();
    }

    // 換工作站：隨手做藏掉燃料／成品，不用燃料的工作站藏燃料格
    _setOwner(owner)
    {
        this._owner = owner;
        const bottom = this.$('craftBottom'), row = this.$('stationRow'), fuelBox = this.$('fuelBox');
        const fuels = owner?.manufactureFuels();
        for(const slot of [...this._materials, this._fuel, this._output]) {slot.owner = owner;}
        owner ? bottom.show(row) : bottom.hide(row);
        if(owner) {fuels ? row.show(fuelBox) : row.hide(fuelBox);}
        this._fuel.hint = fuels ? ['craft_fuel_types'.lab(), ...Object.entries(fuels).map(([id, n])=>'craft_fuel_time'.lab({item:_lab(id), n}))].join('\n') : '';
    }

    // hover 格子時道具資訊下面那段：材料(包包有/單個，不夠紅字)、工具、時間、夠做幾個
    _recipeHint(rid, r)
    {
        const red = (s, ok)=>ok ? s : `[color=#ff6060]${s}[/color]`;
        const lines = [`${'craft_mats'.lab()}：`];
        for(const [id, one] of Object.entries(r.in))
        {
            const have = this._haveOf(id);
            lines.push(red(`  ${_lab(id)} ${have}/${one}`, have >= one));
        }
        if(r.tool) {lines.push(`${'craft_tool'.lab()}：${red(Local.name(r.tool), this._hasTool(r.tool))}`);}
        lines.push(`${'craft_time'.lab()}：${'craft_minutes'.lab({n:r.time})}`);
        lines.push('craft_can'.lab({n:this._max(rid)}));
        return lines.join('\n');
    }

    // 分頁鈕：分類變了才重建（每回合都會刷新）
    _fillTabs(grps)
    {
        const key = grps.join();
        if(key !== this._grps)
        {
            this._grps = key;
            this._tabs.clearButtons('top', true);
            for(const g of grps)
            {
                const text = g === OTHER ? 'other'.lab() : `craft.${g}`.lab();
                const btn = ui.uLabel(this.scene, {space:10, bg:{radius:{tl:20, tr:20}}, text:{text, wrap:{mode:'mix', width:TAB_TEXT}}});
                btn.name = g;
                this._tabs.addButton('top', btn);
                // 分頁鈕的 sizer 不在 layer 裡，rexUI 不會同步：不手動放進面板的 layer 會跑到場景最上層、蓋過 Info
                if(this.displayList) {btn.addToLayer(this.displayList);}
            }
        }
        const i = grps.indexOf(this._tab);
        this._tabs.mark(i < 0 ? null : this._tabs.getButton('top', i));
    }

    _fillList()
    {
        const job = this._job();
        const rows = this.player.recipesAt(this.station).filter(([rid])=>rid === job?.rid || !this._onlyCan || this._max(rid) > 0);
        const grps = [...new Set(rows.map(([, r])=>_grp(r)))];
        if(!grps.includes(this._tab)) {this._tab = grps[0] ?? null;}
        this._fillTabs(grps);

        const page = rows.filter(([, r])=>_grp(r) === this._tab);
        const key = page.map(([rid])=>rid).join();
        if(key !== this._page)
        {
            this._page = key;
            this._list.clearAll();
            const grid = this.scene.rexUI.add.gridSizer({column:COLS, row:Math.max(1, Math.ceil(page.length / COLS)), space:{column:GAP, row:GAP}});
            this._rows = page.map(([rid, r])=>{
                const cell = new RecipeSlot(this.scene, CELL, CELL, rid, outOf(r), (id)=>this._select(id));
                grid.add(cell);
                return cell;
            });
            // 外框固定 5 格寬：格子少也靠左排，整塊在清單裡置中
            const box = ui.uPanel(this.scene, {width:COLS * CELL + (COLS - 1) * GAP});
            box.add(grid, {align:'left'});
            this._list.addItem(box, {align:'center'});
        }
        for(const cell of this._rows)
        {
            const max = this._max(cell.rid);
            cell.alpha = max > 0 ? 1 : 0.5;
            cell.setAlpha(cell.alpha);
            cell.hint = this._recipeHint(cell.rid, DB.recipe(cell.rid));
        }

        if(job) {this._rid = job.rid;}
        else if(!rows.some(([rid])=>rid === this._rid)) {this._rid = page[0]?.[0] ?? null;}
        this._rows.forEach(c=>c.setSel(c.rid === this._rid));
        this._setNum(this._n ?? 0);
    }

    _select(rid)
    {
        if(this._job()) {return;}
        this._rid = rid;
        this._n = 0;
        this._rows.forEach(c=>c.setSel(c.rid === rid));
        this._setNum(0);
    }

    // 材料格：右上＝背包裡有幾個，右下＝總數/單個
    //  製作中＝工作站裡剩下的；還沒做＝選中配方 × 數量的預覽(包包的 < max(單個,總數)＝右上右下橘字＋圖示半透明，底色不變)
    _refreshSlots()
    {
        const state = this._owner?.manufactureState(), job = state?.job;
        const stored = !!state?.materials.some(Boolean);
        const recipe = DB.recipe(this._rid);
        const preview = !job && !stored && recipe ? Object.entries(recipe.in) : [];
        this._materials.forEach((slot, i)=>{
            const item = state?.materials[i];
            if(item)
            {
                slot.display(item, !job);
                slot.setCount(job ? `${item.count}/${job.in[item.id]}` : item.count);
                slot.setHave(this._haveOf(item.id));
                return;
            }
            if(!preview[i]) {slot.display(null, false); return;}
            const [id, one] = preview[i], total = one*this._n, have = this._haveOf(id);
            const ok = have >= Math.max(one, total);
            const short = s=>ok ? s : `[color=#ffa040]${s}[/color]`;
            slot.display({id, count:total}, false, false, true);
            slot.setIcon(slot.dat?.icon, {alpha:ok ? 1 : 0.5});
            slot.setCount(short(`${total}/${one}`));
            slot.setHave(short(have));
        });

        let blocked = null;
        if(this._owner)
        {
            const fuels = this._owner.manufactureFuels();
            this._output.display(state.output ?? (job ? {id:job.out.id, count:0} : null), true);
            this._fuel.display(state.fuel ?? (state.burn > 0 && state.burnId ? {id:state.burnId, count:0} : null), true);

            const lines = [];
            if(fuels)
            {
                const stock = state.fuel ? state.fuel.count * (fuels[state.fuel.id] ?? 0) : 0;
                lines.push(`${ui.inlineIcon(this._burn, 'ui-fire', '🔥')} ${'craft_burn'.lab({n:Math.max(0, state.burn) + stock})}`);
                if(job && !state.burn && !state.fuel) {lines.push(`[color=#ff6060]${'craft_wait_fuel'.lab()}[/color]`);}
            }
            this._burn.setText(lines.join('\n'));
            blocked = !job && (stored ? 'craft_return_mats' : state.output && recipe && outOf(recipe).id !== state.output.id ? 'craft_clear_output' : null);
        }
        this._setHint(blocked ? blocked.lab() : '');
    }

    // 黃字提示：沒字就不佔位
    _setHint(text)
    {
        this._hint.setText(text);
        const ctrl = this.$('ctrl');
        text ? ctrl.show(this._hint) : ctrl.hide(this._hint);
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
        this._n = 0;
        this._wasJob = false;
        this._rid = null;
        this._page = null;
        const job = this._job(), jr = job && DB.recipe(job.rid);
        this._tab = jr ? _grp(jr) : null;
        const name = owner ? (DB.prefab(owner.bb?.prefab)?.lab || DB.item(owner.bb?.id)?.lab || this.station) : 'craft_hand'.lab();
        this.$('title').getElement('label')?.setText(name);
        this._only.setValue(this._onlyCan);
        this._fillList();
        this._list.mouseWheel(true);
        this.closeAll(GM.UI_LEFT_P);
        this.register(GM.UI_LEFT);
        this.setCamera(GM.CAM_RIGHT);
        if(owner)
        {
            this._autoBag = !UiInv.instance.isOpen;
            UiInv.show(this.player);
        }
        TimeSystem.register(this._onTime);
    }

    close()
    {
        if(!this.isOpen) {return;}
        super.close();
        this._list.mouseWheel(false);
        this.unregister();
        this.clrCamera(GM.CAM_RIGHT);
        TimeSystem.unregister(this._onTime);
        if(this._autoBag && UiInv.instance?.isOpen)
        {
            this._autoBag = false;
            UiInv.instance.close();
        }
        this._autoBag = false;
        if(!this._owner) {this.player?.cancelCraft?.();}
    }

    toggle(owner=null)
    {
        if(this.isOpen) {this.close();}
        else {this.show(owner);}
    }

    static show(owner) {this.instance?.show(owner);}
    static toggle(owner) {this.instance?.toggle(owner);}
}
