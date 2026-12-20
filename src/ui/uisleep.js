import UiFrame from './uiframe.js'
import * as ui from './uicomponents.js'
import {GM,UI} from '../core/setting.js'
import TimeSystem from '../systems/time.js'
import Inn from '../systems/inn.js'
import Sleep from '../systems/sleep.js'
import {brightness} from '../data/ambient.js'
import {wakeTimes, defaultWake, nearest, MAX_SLEEP, DAY} from '../data/sleepplan.js'
import {hhmm, clockText, durText} from './timetext.js'

// 日夜色帶＋把手(docs/sleep.md)：最左＝現在、最右＝24 小時後，點或拖都能選；超過 limit 的部分變暗、選不到
const BAND = {H:26, LABEL:16, KNOB:12, EVERY:3};
const NIGHT = 0x1f2a5c, DAWN = 0xe08a4a, NOON = 0x9ad4ff;

function _lerp(a, b, t)
{
    const c = (s)=>Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * t) << s;
    return c(16) | c(8) | c(0);
}
const _sky = (h)=>{const b = brightness(h % 24); return b < 0.5 ? _lerp(NIGHT, DAWN, b * 2) : _lerp(DAWN, NOON, b * 2 - 1);};

class SleepBar extends Phaser.GameObjects.Container
{
    constructor(scene, w, h, onpick)
    {
        super(scene, 0, 0);
        this.setSize(w, h);
        this._g = scene.add.graphics();
        this._labels = scene.add.container(0, 0);
        this._knob = scene.add.graphics();
        this.add([this._g, this._labels, this._knob]);
        const pick = (p)=>onpick(this._now + Phaser.Math.Clamp(this.getLocalPoint(p.x, p.y).x / w + 0.5, 0, 1) * MAX_SLEEP);
        this.setInteractive({draggable:true})
            .on('pointerdown', pick)
            .on('drag', pick);
    }

    _x(t) {return ((t - this._now) / MAX_SLEEP - 0.5) * this.width;}

    draw(now, limit)
    {
        this._now = now;
        const g = this._g.clear(), w = this.width, y = this.height/2 - BAND.H, end = now + MAX_SLEEP;
        for(let a = now; a < end;)
        {
            const b = Math.min(end, (Math.floor(a / 60) + 1) * 60), h = Math.floor(a / 60);
            const c0 = _lerp(_sky(h), _sky(h + 1), a % 60 / 60), c1 = b === end ? _lerp(_sky(h), _sky(h + 1), (b - h * 60) / 60) : _sky(h + 1);
            g.fillGradientStyle(c0, c1, c0, c1, 1).fillRect(this._x(a), y, this._x(b) - this._x(a), BAND.H);
            a = b;
        }
        if(limit < end) {g.fillStyle(0x000000, 0.75).fillRect(this._x(limit), y, w/2 - this._x(limit), BAND.H);}
        g.lineStyle(2, GM.COLOR.GRAY).strokeRect(-w/2, y, w, BAND.H);

        // 時刻：最左是現在，其他每 3 小時一個(跟「現在」太近的不寫)
        this._labels.removeAll(true);
        const label = (t, color, origin)=>this._labels.add(
            this.scene.add.text(this._x(t), y - 8, hhmm(t), {fontSize:BAND.LABEL, fontFamily:GM.FONT, color}).setOrigin(origin, 1));
        label(now, '#ffff00', 0);
        for(let t = Math.ceil(now / 60) * 60; t <= end; t += 60)
        {
            const big = t % (BAND.EVERY * 60) === 0;
            g.lineStyle(1, GM.COLOR.WHITE, big ? 0.9 : 0.35).lineBetween(this._x(t), y + BAND.H - (big ? 12 : 6), this._x(t), y + BAND.H);
            if(big && this._x(t) > -w/2 + 70 && this._x(t) < w/2 - 20) {label(t, '#ffffff', 0.5);}
        }
    }

    setValue(t)
    {
        const y = this.height/2 - BAND.H, x = this._x(t);
        this._knob.clear()
            .fillStyle(GM.COLOR.BLACK, 0.5).fillRect(x, y, this.width/2 - x, BAND.H)
            .lineStyle(3, GM.COLOR.WHITE).lineBetween(x, y - 4, x, y + BAND.H + 4)
            .fillStyle(GM.COLOR.WHITE).fillCircle(x, y + BAND.H/2, BAND.KNOB)
            .lineStyle(2, GM.COLOR.BLACK).strokeCircle(x, y + BAND.H/2, BAND.KNOB);
    }
}

// 睡覺面板：版面在 ui.json 的 panels.sleep；show(床)，按鈕的 click 呼叫 cancel()／confirm()
export default class UiSleep extends UiFrame
{
    static instance = null;
    static need = ['info', 'bar', 'note'];

    constructor(scene)
    {
        super(scene, {ui:'sleep'}, UI.TAG.SLEEP);
        UiSleep.instance = this;
        const box = this.$('bar');
        this._bar = new SleepBar(scene, box?._uiNode?.width ?? 600, box?._uiNode?.height ?? 60, t=>this._set(t));
        scene.add.existing(this._bar);
        box?.add(this._bar);
        this.layout().hide();
    }

    get value() {return this._until;}

    // 選離 t 最近的那一格
    _set(t)
    {
        this._until = nearest(this._times, t);
        this._bar.setValue(this._until);
        this.$('info').setText('sleep_info'.lab({dur:durText(this._until - this._now), time:clockText(this._until)}));
        this.layout();
    }

    cancel() {this.close();}

    confirm()
    {
        this.close();
        Sleep.start(this._bed, this._until);
    }

    show(bed)
    {
        super.show();
        this._bed = bed;
        this._now = TimeSystem.toTotalMinutes(TimeSystem.time);
        const limit = Inn.until(bed?.bb.rent);
        this._times = wakeTimes(this._now, limit);
        this._bar.draw(this._now, limit);
        this.$('note').setText(limit < Infinity ? `[color=yellow]${'sleep_checkout'.lab({time:clockText(limit)})}[/color]` : 'sleep_drag'.lab());
        this._set(defaultWake(this._now, this._times));
    }
}
