import {Pic} from '../ui/uicomponents.js'
import {playParticle} from '../core/particle.js'
import TimeSystem from '../systems/time.js'

//--------------------------------------------------
// 類別 : 特效元件
// 功能 : 投射物特效，如 : 箭、火球
//  trail : particle.json 的一筆(呼叫端查 DB.particle)，跟著飛當拖尾，命中時 stop(剩下的自己飄散)
//--------------------------------------------------
export class Projectile extends Pic
{
    constructor(scene, x, y, {img, size=25, deg=-90, trail=null}={})
    {
        super(scene, size, size, {icon:img,x:x,y,y:y});
        this.trail = playParticle(scene, trail, {target:this});   // 先建，同 depth 時畫在投射物後面
        scene.add.existing(this);
        this.setDepth(Infinity);
        this.from = {x:x, y:y};
        this.deg = deg;
    }

    shoot(x, y, {onComplete, bias=50, speed=350}={})
    {
        let from = this.from;
        
        let dx = x - from.x;
        let dy = y - from.y;
        let dist = Phaser.Math.Distance.Between(0, 0, dx, dy);
        let rad = dy > 0 ? Math.acos(dx/dist) : -Math.acos(dx/dist);
        bias = -bias * Math.cos(rad);
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        this.scene.tweens.addCounter({
            from: 0,
            to: 1,
            duration: dist/speed*1000, 
            onUpdate: (tween, target, key, current, previous, param)=>{
                const x = dist * current;
                const y = bias * Math.sin(current * Math.PI);

                // rotate + offset
                const nx = x * cos - y * sin + from.x; 
                const ny = x * sin + y * cos + from.y;
                // angle                
                // let a = Math.atan((ny - this.y)/(nx - this.x));
                const a = Math.atan2(ny - this.y, nx - this.x);

                this.x = nx;
                this.y = ny;
                this.angle = (a * 180 / Math.PI) + this.deg;
            },
            onComplete:()=>{this.trail?.stop();onComplete?.();this.destroy();}
        });
    }
}

//--------------------------------------------------
// 類別 : 地面痕跡(隕石坑、火牆的焦痕)
// 功能 : 技能的 mark、fx.json 的 zone.mark 的外觀，純視覺：不佔格、不存檔，換地圖就沒了
//  size＝寬度 px，留 dur 回合：第 1 回合疊 glow(餘燼)、最後 1 回合變淡
//--------------------------------------------------
const MARK_DEPTH = 0.3;     // 地面圖層(0)上面，角色、物件下面

export class GroundMark extends Phaser.GameObjects.Container
{
    constructor(scene, x, y, {img, glow, dur=5, age=-1, fadeIn=0, turn=false}, size)
    {
        super(scene, x, y);
        this.dur = dur;
        this.age = age;         // -1＝施放那一回合的結算不算，從下一回合開始數
        const flip = Math.random()<0.5, flipY = turn && Math.random()<0.5;     // turn＝上下也隨機翻(連著鋪的焦痕才不會看出重複)
        const pic = (key)=>{
            const sp = scene.add.image(0, 0, ...key.split(':')).setFlip(flip, flipY);
            this.add(sp.setScale(size/sp.width));
            return sp;
        };
        pic(img).setPipeline('Light2D');
        this.glow = glow ? pic(glow) : null;
        this.setDepth(MARK_DEPTH);
        scene.add.existing(this);
        if(fadeIn) {scene.tweens.add({targets:this, alpha:{from:0, to:1}, duration:fadeIn});}

        const tick = (dt)=>this._tick(dt);
        TimeSystem.register(tick);
        this.once('destroy', ()=>TimeSystem.unregister(tick));
    }

    _tick(dt)
    {
        if(!dt || this.age>=this.dur) {return;}
        this.age += dt;
        if(this.age>=this.dur) {this._fade(this, 0, ()=>this.destroy());}      // 播完才銷毀：TimeSystem 正在跑清單，不能當場 unregister
        else if(this.age===this.dur-1) {this._fade(this, 0.4);}
        if(this.age>=1 && this.glow)
        {
            const {glow} = this;
            this.glow = null;
            this._fade(glow, 0, ()=>glow.destroy());
        }
    }

    _fade(targets, alpha, onComplete) {this.scene.tweens.add({targets, alpha, duration:400, onComplete});}
}

// export class Projectile extends Phaser.GameObjects.Sprite
// {
//     constructor(scene, x, y, {img, scl=1, deg=0}={})
//     {
//         let[texture, frame] = img.split(':')
//         super(scene, x, y, texture, frame);
//         scene.add.existing(this);
//         this.setScale(scl);
//         this.depth = Infinity;
//         this.from = {x:x, y:y};
//         this.deg = deg;
//     }

//     shoot(x, y, {onComplete, bias=50, speed=350}={})
//     {
//         let from = this.from;
        
//         let dx = x - from.x;
//         let dy = y - from.y;
//         let dist = Phaser.Math.Distance.Between(0, 0, dx, dy);
//         let rad = dy > 0 ? Math.acos(dx/dist) : -Math.acos(dx/dist);
//         bias = -bias * Math.cos(rad);
//         const cos = Math.cos(rad);
//         const sin = Math.sin(rad);

//         this.scene.tweens.addCounter({
//             from: 0,
//             to: 1,
//             duration: dist/speed*1000, 
//             onUpdate: (tween, target, key, current, previous, param)=>{
//                 let x = dist * current;
//                 let y = bias * Math.sin(current * Math.PI);

//                 // rotate + offset
//                 let nx = x * cos - y * sin + from.x; 
//                 let ny = x * sin + y * cos + from.y;
//                 // angle                
//                 // let a = Math.atan((ny - this.y)/(nx - this.x));
//                 let a = Math.atan2(ny - this.y, nx - this.x);

//                 this.x = nx;
//                 this.y = ny;
//                 this.angle = (a * 180 / Math.PI) + this.deg;
//             },
//             onComplete:()=>{onComplete?.();this.destroy();}
//         });
//     }
// }