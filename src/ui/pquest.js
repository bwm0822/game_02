import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'
import Story from '../systems/story.js'
import Guild from '../systems/guild.js'
import DB from '../data/db.js'
import {roleName, needText, rewardText, timeText} from './reqtext.js'


// UiMisc 的任務頁：版面在 ui.json 的 panels.misc（tabs 的頁 quest），這裡只填任務清單跟內容
export class PQuest
{
    constructor(frame)
    {
        this.frame = frame;
        this.scene = frame.scene;
        this._scroll = frame.$('questList');
        this._title = frame.$('questTitle');
        this._content = frame.$('questBody');
        // 「地圖」按鈕固定佔位，沒有 pos 時只是藏起來＋不能點，避免面板高度跳動
        this._mapBtn = frame.$('mapBtn');
    }

    get target() {return {pos:this._pos, qid:this._qid};}

    layout() {this.frame.layout();}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _createQuestItem(scene, q, onclick)
    {
        const wrapper = scene.rexUI.add.overlapSizer();

        const btn = ui.uButton(scene, {
            style: UI.BTN.ITEM,
            text: {text: q.title, wrapWidth: 125},
            onclick: () => onclick(wrapper)
        });
        wrapper.q = q;
        wrapper.add(btn, {key: 'btn'});

        const dot = ui.uBbc(scene, {
            fontSize: 18,
            color: GM.COLOR.RED,
            ext: {align: 'left-top', expand: false}
        });
        dot.setText(ui.inlineIcon(dot, 'ui-dot', '🔴'));

        dot.setAlpha(0);
        wrapper.add(dot, {key: 'dot', align: 'left-top', offsetX: -10, offsetY: -10});
        wrapper.layout();

        // method
        wrapper.setDot = (on) => {dot.setAlpha(on?1:0);return wrapper;};
        wrapper.setValue = (on) => {btn.setValue(on);return wrapper;};

        return wrapper;
    }

    _updateContent(q)
    {
        this._title.removeAll(true);
        this._content.clearAll();

        this._pos = q?.pos ?? null;
        this._qid = q?.id ?? null;
        this._mapBtn.setAlpha(this._pos?1:0);
        this._pos ? this._mapBtn.setInteractive() : this._mapBtn.disableInteractive();

        if(q)
        {
            const scene = this.scene;

            // _title 是 x 軸排列，cross axis（高度）本來就是滿版，垂直置中不用
            // 額外處理；水平置中則用左右各一個 addSpace() 撐開空間，讓標題文字
            // 維持原尺寸夾在中間，不會像給 proportion 撐開那樣被硬改 displayWidth
            this._title
                .addSpace()
                .add(ui.uBbc(scene,{text:`[color=yellow]${q.title}[/color]`}),{align:'center',padding:{top:10,bottom:10}})
                .addSpace()

            // 走過的路 ✔、目前這一行 ▸；沒走到的值不列出（不劇透岔路）
            const progress = q.lines.map(l=>`${l.cur?'▸':'✔'} ${l.text}`).join('\n');

            this._content
                .add(ui.uGroup(scene,{title:'description'.lab(),fontSize:GM.FONT_SIZE})
                        .addItem(ui.uBbc(scene,{text:q.desc ?? '',wrapWidth:480})),{align:'left',expand:true})
            if(q.reward)
            {
                this._content
                    .add(ui.uGroup(scene,{title:'rewards'.lab(),fontSize:GM.FONT_SIZE})
                            .addItem(ui.uBbc(scene,{text:q.reward,wrapWidth:480})),{align:'left',expand:true})
            }
            this._content
                .add(ui.uGroup(scene,{title:'progress'.lab(),fontSize:GM.FONT_SIZE})
                        .addItem(ui.uBbc(scene,{text:progress,wrapWidth:480})),{align:'left',expand:true})
        }

        this.layout();
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    update()
    {
        const scene = this.scene;

        const onclick = (itm)=>{
            if(this._itm === itm)
            {
                this._itm.setValue(false);
                this._itm=null;
                this._updateContent(null);
            }
            else
            {
                if(this._itm) {this._itm.setValue(false);}
                this._itm=itm;
                itm.setValue(true);
                this._updateContent(itm.q);
            }
            itm.setDot(false);
            Story.updated.delete(itm.q.id);
        }

        this._itm = null;
        this._scroll.clearAll();
        this._updateContent(null);

        const threads = Story.threads();
        const done = threads.filter(q=>q.done);
        const active = threads.filter(q=>!q.done);

        if(done.length > 0)
        {
            const fold = ui.uFold(scene, {title:'completed'.lab(),
                                                fontSize:GM.FONT_SIZE+4,
                                                onclick: ()=>{this.layout();}
                                            });
            this._scroll.addItem(fold);

            for(const q of done)
            {
                const itm = this._createQuestItem(scene, q, onclick);
                fold.addItem(itm,{align:'left',padding:{left:10}});
            }
        }

        if(active.length > 0)
        {
            const group = ui.uGroup(scene, {title:'quest_general'.lab(),
                                            fontSize:GM.FONT_SIZE+4
                                        });
            this._scroll.addItem(group);

            for(const q of active)
            {
                const itm = this._createQuestItem(scene, q, onclick);
                group.addItem(itm,{align:'left',padding:{left:10}});
                if(Story.updated.has(q.id)) {itm.setDot(true);}
            }
        }

        const reqs = Guild.active().filter(a=>DB.request(a.id)).map(a=>this._request(a.id));
        if(reqs.length > 0)
        {
            const group = ui.uGroup(scene, {title:'quest_request'.lab(), fontSize:GM.FONT_SIZE+4});
            this._scroll.addItem(group);
            for(const q of reqs) {group.addItem(this._createQuestItem(scene, q, onclick), {align:'left', padding:{left:10}});}
        }

        this.layout();

    }

    // 公會委託當成一筆任務顯示：說明＝委託人的話、進度＝需要什麼＋剩多久
    _request(id)
    {
        const r = DB.request(id);
        return {
            id: `req:${id}`,
            title: r.lab,
            desc: `${DB.org(r.org)?.lab ?? r.org}　${roleName(r.who)}：${r.des ?? ''}`,
            reward: rewardText(id),
            lines: [{cur: true, text: `${needText(id, false)}\n${'board_deadline'.lab()}：${timeText(id, false)}`}],
        };
    }

    mouseWheel(on)
    {
        this._scroll.mouseWheel(on);
        this._content.mouseWheel(on);
    }
}
