import Record from '../infra/record'
import {T, dlog} from '../core/debug.js'

export default class AudioManager
{
    static scene;
    static get bgmVolume() {return Record.setting.bgmVolume;}
    static get sfxVolume() {return Record.setting.sfxVolume;}
    static _init = false;
    static bgm0;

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
    static startSfx(sfx, scene=this.scene)
    {
        if(!scene?.cache.audio.exists(sfx)) {dlog(T.WARN)(`音效 ${sfx} 不存在`); return null;}
        let s = scene.sound.add(sfx, {volume:this.sfxVolume});
        const free = ()=>{s?.destroy(); s = null;};
        s.once('complete', free);
        s.play();
        return {stop:free};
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
    static harvest() {this.playSfx('harvest');}
}