import UiFrame from './uiframe.js'
import UiConfirm from './uiconfirm.js'
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'
import DB from '../data/db.js'
import Guild from '../systems/guild.js'
import Org from '../systems/org.js'
import {roleName, needText, rewardText, timeText} from './reqtext.js'

// 委託面板(docs/guild-plan.md)：版面在 ui.json 的 panels.board，每張委託＝templates.reqCard
//  show(org, mode)：mode＝'board'(委託板：接、放棄)／'counter'(櫃台人員：多了回報)
//  上半＝今天的布告(接受)，下半＝進行中(進度、期限、放棄、櫃台模式能回報)

export default class UiBoard extends UiFrame
{
    static instance = null;
    static need = ['title', 'org', 'posted', 'activeHead', 'active'];

    constructor(scene)
    {
        super(scene, {ui:'board'}, UI.TAG.BOARD);
        UiBoard.instance = this;
        this.layout().hide();
    }

    get counter() {return this._mode === 'counter';}

    //------------------------------------------------------
    //  按鈕(ui.json 的 click)
    //------------------------------------------------------
    // 布告＝接受；進行中＝回報(櫃台模式)
    onGo(btn)
    {
        const id = btn.rid;
        if(btn.posted)
        {
            const err = Guild.accept(id);
            this._msg(err ? err.lab() : '_guild_accepted'.lab({req:DB.request(id).lab}));
        }
        else
        {
            const res = Guild.submit(id);
            if(typeof res === 'string') {this._msg(res.lab());}
            else
            {
                this._msg('_guild_done'.lab({req:DB.request(id).lab}));
                for(const r of res.ups) {this._msg('_guild_rank_up'.lab({title:Org.title(this._org)}));}
            }
        }
        this.refresh();
    }

    async onDrop(btn)
    {
        const r = DB.request(btn.rid);
        if(!await UiConfirm.msg('board_abandon_confirm'.lab({req:r.lab, n:DB.org(r.org)?.fail ?? 5}))) {return;}
        Guild.abandon(btn.rid);
        this.refresh();
    }

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _msg(text) {this.send('msg', text);}

    _card(list, id, posted)
    {
        const r = DB.request(id);
        const row = this.tpl('reqCard');
        row.$('who').setIcon(DB.role(r.who)?.icon ?? '');
        const rank = r.rank && r.rank !== Org.ranks(r.org)[0]?.id ? `  [color=#aaaaaa]${'board_rank'.lab({r:r.rank})}[/color]` : '';
        row.$('info').setText([
            `[color=yellow]${r.lab}[/color]${rank}`,
            `${roleName(r.who)}：${r.des ?? ''}`,
            `${'board_need'.lab()}：${needText(id, posted)}`,
            `${'board_reward'.lab()}：${rewardText(id)}`,
            `${'board_deadline'.lab()}：${timeText(id, posted)}`,
        ].join('\n'));
        const go = row.$('go'), drop = row.$('drop');
        go.rid = drop.rid = id;
        go.posted = posted;
        const hide = (b)=>b.getParentSizer().hide(b);
        if(posted) {hide(drop);}
        else if(this.counter) {go.setText('board_report'.lab()).setEnable(Guild.canSubmit(id));}
        else {hide(go);}
        list.addItem(row, row._uiExt);
    }

    _fill(list, ids, posted)
    {
        list.clearAll();
        if(!ids.length) {list.addItem(ui.uBbc(this.scene, {text:`[color=#aaaaaa]${'board_none'.lab()}[/color]`}), {align:'left'});}
        ids.forEach(id=>this._card(list, id, posted));
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    refresh()
    {
        if(!this.isOpen) {return;}
        const org = this._org;
        const rank = Org.isMember(org) ? `${Org.title(org)}　${'board_pts'.lab()} ${Org.pts(org)}` : `[color=#ff8080]${'board_not_member'.lab()}[/color]`;
        this.$('org').setText(`[color=yellow]${DB.org(org)?.lab ?? org}[/color]　${rank}`);
        this._fill(this.$('posted'), Guild.board(org), true);
        const act = Guild.active(org).map(a=>a.id);
        this.$('activeHead').setText(`${'board_active'.lab()} ${act.length}/${Org.activeMax(org)}`);
        this._fill(this.$('active'), act, false);
        this.layout();
    }

    show(org, mode='board')
    {
        super.show();
        this._org = org;
        this._mode = mode;
        this.$('title').getElement('label')?.setText((mode === 'counter' ? 'board_counter' : 'board').lab());
        this.refresh();
        this.$('posted').mouseWheel(true);
        this.$('active').mouseWheel(true);
        this.closeAll(GM.UI_LEFT_P);
        this.register(GM.UI_LEFT);
    }

    close()
    {
        super.close();
        this.$('posted').mouseWheel(false);
        this.$('active').mouseWheel(false);
        this.unregister();
    }

    static show(org, mode) {this.instance?.show(org, mode);}
}
