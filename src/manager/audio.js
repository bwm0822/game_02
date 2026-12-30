import Record from '../infra/record'
import {T, dlog} from '../core/debug.js'

export default class AudioManager
{
    static scene;
    static get bgmVolume() {return Record.setting.bgmVolume;}
    static get sfxVolume() {return Record.setting.sfxVolume;}
    static _init = false;
    static bgm0;
    static _loops = {};

    static init(scene)
    {
        // console.log(scene.sound)

        this.scene = scene;
        if(!this._init)
        {
            dlog()('[AudioManager] init')
            this._init = true;
            this.bgm0 = this.scene.sound.add('bgm',{loop: true});
        }
    }

    static playSfx(sfx)
    {
        this.scene.sound.play(sfx, {volume:this.sfxVolume});
    }

    // 會被中途停掉的音效(動畫的 sfx)：回傳 {stop}，沒有這個音效＝null；scene 給 sandbox 用(沒跑 init)
    // vol＝再乘幾倍音量、rate＝播放速度(音高)；on＝還在播
    static startSfx(sfx, scene=this.scene, {vol=1, rate=1}={})
    {
        if(!scene?.cache.audio.exists(sfx)) {dlog(T.WARN)(`音效 ${sfx} 不存在`); return null;}
        let s = scene.sound.add(sfx, {volume:this.sfxVolume*vol, rate});
        const free = ()=>{s?.destroy(); s = null;};
        s.once('complete', free);
        s.play();
        return {stop:free, get on() {return !!s;}};
    }

    // 持續循環的音效(風聲)：同一個 key 只播一份，音量取所有 handle 最大的；場景關掉自己停
    // 回傳 {to(音量, ms), stop(ms)}，一開始是 0；沒有這個音效＝null
    static startLoop(key, scene=this.scene)
    {
        if(!scene?.cache.audio.exists(key)) {dlog(T.WARN)(`音效 ${key} 不存在`); return null;}
        const loop = this._loops[key] ??= this._newLoop(key, scene);
        const h = {v:0, goal:0, rate:0};
        loop.hs.add(h);
        const to = (goal, ms=0)=>{h.goal = goal; h.rate = ms>0 ? Math.abs(goal-h.v)/ms : Infinity;};
        return {to, stop:(ms=0)=>{h.end = true; to(0, ms); if(ms<=0) {loop.drop(h);}}};
    }

    static _newLoop(key, scene)
    {
        const s = scene.sound.add(key, {loop:true, volume:0}), hs = new Set();
        const free = ()=>{
            if(this._loops[key]!==loop) {return;}
            delete this._loops[key];
            scene.events.off('update', tick);
            scene.events.off('shutdown', free);
            s.destroy();
        };
        const tick = (t, dt)=>{
            for(const h of [...hs])
            {
                h.v = h.v<h.goal ? Math.min(h.goal, h.v + h.rate*dt) : Math.max(h.goal, h.v - h.rate*dt);
                if(h.end && h.v<=0) {hs.delete(h);}
            }
            if(!hs.size) {free(); return;}
            s.setVolume(Math.max(...[...hs].map(h=>h.v))*this.sfxVolume);
        };
        const loop = {s, hs, drop:(h)=>{hs.delete(h); if(!hs.size) {free();}}};
        scene.events.on('update', tick);
        scene.events.once('shutdown', free);
        s.play();
        return loop;
    }

    static bgmStart()
    {
        this.bgm0.setVolume(this.bgmVolume)           
        if(this.bgm0.isPaused) {this.bgm0.resume();}
        else if(!this.bgm0.isPlaying) {this.bgm0.play();}
    }

    static bgmPause() {this.bgm0.pause();}

    static bgmStop() {this.bgm0.stop();}

    static doorOpen() {this.playSfx('doorOpen');}
    static doorClose() {this.playSfx('doorClose');}
    static drop() {this.playSfx('drop');}
    static chop() {this.playSfx('chop');}
}