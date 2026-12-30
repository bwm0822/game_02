import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import UiConfirm from './uiconfirm.js'
import {GM,UI} from '../core/setting.js'
import DB from '../data/db.js'
import Record from '../infra/record.js'
import {innate} from '../core/level.js'

//--------------------------------------------------
// 新遊戲的選角面板（主選單用）：可選角色是 role.json 裡 kind:'player' 的角色
//--------------------------------------------------
// 版面在 ui.json 的 panels.select；角色按鈕照樣板 roleBtn 填進 roles（click 呼叫 onRole(btn)）
export default class UiSelect extends UiFrame
{
    static instance = null;
    static need = ['roles', 'doll', 'des', 'stats'];

    constructor(scene)
    {
        super(scene, {ui:'select'}, UI.TAG.SELECT);
        UiSelect.instance = this;
        this._ids = DB.playerIds();
        this._doll = this.$('doll');
        this._des = this.$('des');
        this._stats = this.$('stats');
        this._btns = [];
        this.fill('roles', this._ids, (btn, id) => {
            btn.roleId = id;
            btn.setText(DB.role(id).lab);
            this._btns.push(btn);
        });
        this.layout().hide();
    }

    onRole(btn) {this.select(btn.roleId);}

    select(id)
    {
        this._id = id;
        this._btns.forEach((btn,i)=>btn.setValue(this._ids[i]===id));

        const dat = DB.role(id);
        this._doll.update({bb:{meta:dat}, equips:dat.inv?.equips});
        this._des.setText(`${ui.headText(dat.lab)}  ${dat.job?.lab() ?? ''}\n${dat.des ?? ''}`);
        this._stats.removeAll(true);
        const add = (key,val)=>{ui.uStat.call(this._stats, this.scene, key.lab(), val ?? 0, {interactive:false});};
        const base = innate(dat);
        GM.BASE.forEach(key=>add(key, base[key]));
        add('gold', dat.gold);
        this.layout();
    }

    async start()
    {
        if(Record.hasGame() && !await UiConfirm.msg('overwrite_save'.lab())) {return;}
        Record.newGame(this._id);
        this.scene.scene.start('Game');
    }

    show()
    {
        super.show();
        this.select(this._id ?? this._ids[0]);
    }

    static show() {this.instance?.show();}
}
