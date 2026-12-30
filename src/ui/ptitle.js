import * as ui from './uicomponents.js'
import Org from '../systems/org.js'

// UiMisc 的職銜頁：版面在 ui.json 的 panels.misc（tabs 的頁 title），列已加入的組織
export class PTitle
{
    constructor(frame)
    {
        this.frame = frame;
        this.scene = frame.scene;
        this._list = frame.$('titleList');
    }

    _row(m)
    {
        const next = m.next === null ? 'org_max'.lab() : 'org_next'.lab({n:m.next - m.pts});
        return `${ui.headText(m.lab)}\n${m.title}　${'org_pts'.lab()} ${m.pts}　${ui.noteText(next)}`;
    }

    update()
    {
        this._list.clearAll();
        const ms = Org.members();
        const text = ms.length ? ms.map(m=>this._row(m)).join('\n\n') : ui.subText('org_none'.lab());
        this._list.addItem(ui.uBbc(this.scene, {text}), {align:'left'});
        this.frame.layout();
    }

    mouseWheel(on) {this._list.mouseWheel(on);}
}
