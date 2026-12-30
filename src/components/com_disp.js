import Com from './com.js'
import Utility from '../core/utility.js'
import {uBbc,uRect,uImage,Pic,uPanel,inlineIcon} from '../ui/uicomponents.js'
import { GM } from '../core/setting.js'
import {T,dlog} from '../core/debug.js'
import DB from '../data/db.js'
import {attachCell, bodyTween, cellPos} from '../core/fxcell.js'
import {playParticle} from '../core/particle.js'
import Line from '../systems/line.js'
const _tag = 'disp';
const BUBBLE_CD = 3000;
const HEAD_Y = -48;

//--------------------------------------------------
// 類別 : 元件(component) 
// 標籤 : disp
// 功能 :
//  負責顯示 傷害、對話...等
//--------------------------------------------------

export class COM_Disp extends Com
{
    get tag() {return _tag;}  // 回傳元件的標籤
    get scene() {return this._root.scene;}

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _create(value, color='#fff', stroke='#000')
    {
        const text=`[stroke=${stroke}]${value}[/stroke]`;
        const t = uBbc(this.scene,{text:text,color:color,strokeThickness:5});
        this.ctx.root.add(t);
        t.setOrigin(0.5,0.5);
        t.setDepth(100);
        let x = Phaser.Math.Between(10, -10);
        return new Promise((resolve)=>{
            this.scene.tweens.add({
                    targets: t,
                    x: {from:x, to:x},
                    y: {from:this._cy()+HEAD_Y, to:this._cy()+HEAD_Y-16},
                    duration: 300,
                    ease: 'linear',
                    onStart: ()=>{},
                    onComplete: (tween, targets, gameObject)=>{t.destroy();resolve()}         
                });
        });
    }

    async _show()
    {
        this._busy = true;
        let m = this._queue.shift();
        this._promises.push(this._create(m.value,m.color,m.stroke));
        await Utility.delay(100);
        if(!this.scene) {return;}   // 等的時候換了地圖，角色已經銷毀
        if (this._queue.length === 0)
        {
            this._busy = false;
        }
        else
        {
            this._busy = true;
            this._show();
        }
    }

    _popup(value, color='#fff', stroke='#000')
    {
        if(!this._queue){this._queue=[];}
        if(!this._promises) {this._promises=[];}
        this._queue.push({value:value,color:color,stroke:stroke});
        if(!this._busy) {this._show();}
    }

    _init()
    {
        const{root}=this.ctx;
        const config=
        {
            x:0,
            y:HEAD_Y,
            orientation:'y',
            space:{item:5},
        }
        const p=uPanel.call(root, this.scene, config).setOrigin(0.5,1);
        p.add(this._createPop()).add(this._createSpeak());
        this._sz=p;
    }

    _createSpeak()
    {
        const p=uPanel(this.scene, {space:5});
        p.addBackground(uRect(this.scene,{color:GM.COLOR.WHITE,radius:10}))
            .add(uBbc(this.scene,{color:'#000',wrapWidth:5*GM.FONT_SIZE}),{key:'text'})
            .hide()
        this._spk=p;
        return p;
    }

    _createPop()
    {
        const p=uPanel(this.scene, {space:5});
        p.addBackground(uRect(this.scene,{color:GM.COLOR.BLACK,radius:10,alpha:0.25}))
            .add(uBbc(this.scene,{color:'#000',wrapWidth:5*GM.FONT_SIZE}),{key:'text'})
            .hide()
        this._p=p;
        return p;
    }

    _speak(words,{duration=1000}={})
    {
        const{root}=this.ctx;

        if(words)
        {
            const text = this._spk.getElement('text');
            text.setText(typeof words === 'string' && words.startsWith('st-') ? inlineIcon(text, words) : words);
            this._spk.show();
            if(duration>0)
            {
                if (this._toSpk) {clearTimeout(this._toSpk);this._toSpk=null;}
                this._toSpk = setTimeout(()=>{
                    this._toSpk=null;
                    if(!this._sz?.active) {return;}
                    this._spk?.hide();
                    this._sz.layout();
                }, duration);
            }
            else
            {
                if (this._toSpk) {clearTimeout(this._toSpk);this._toSpk=null;}
            }
        }
        else
        {
            if (this._toSpk) {clearTimeout(this._toSpk);this._toSpk=null;}
            this._spk.hide();
        }

        this._place();
        this._sz.layout();
    }

    _pop(icon, {duration=1000,tween=false}={})
    {
        if(tween)
        {
            this._p.tw = this.scene.tweens.add({
                targets: this._p,
                scale: 0.5,
                loop: -1,
                duration: 1000,
                yoyo:true,
                onStop: ()=>{this._p.setScale(1);}, 
            })
        }

        if(icon)
        {
            const text = this._p.getElement('text');
            text.setText(inlineIcon(text, icon));
            this._p.show();
            
            if(duration>0)
            {
                if (this._to) {clearTimeout(this._to);this._to=null;}
                this._to = setTimeout(()=>{
                    this._to=null;
                    if(!this._sz?.active) {return;}
                    this._p?.hide();
                    this._sz.layout();
                }, duration);
            }
            else
            {
                if (this._to) {clearTimeout(this._to);this._to=null;}
            }
        }
        else
        {
            if (this._to) {clearTimeout(this._to);this._to=null;}
            this._p.hide();
            this._p.tw?.stop();
        }

        this._place();
        this._sz.layout();
    }

    // 身體中心(支點)的 x；佔多格的錨點不在身體中間
    _cx() {return this.ctx.root.view?.pivot?.x ?? 0;}
    // 人抬高多少(坐船，com_sail)：頭上的東西跟著
    _cy() {return this.ctx.root.view?.y ?? 0;}
    _place() {this._sz.setPosition(this._cx(), this._cy() + HEAD_Y);}

    // _pop(words, {duration=1000,tween=false}={})
    // {
    //     if(!this._p)
    //     {
    //         this._p = this.scene.rexUI.add.sizer(0,-48,{space:5});
    //         this._p.addBackground(uRect(this.scene,{color:GM.COLOR.WHITE,radius:10,strokeColor:0x0,strokeWidth:0}))
    //                     .add(uBbc(this.scene,{color:'#000',wrapWidth:5*GM.FONT_SIZE}),{key:'text'})
    //                     .setOrigin(0.5,1)
    //                     .setDepth(100)
    //         this.ctx.root.add(this._p);
    //     }

    //     if(tween)
    //     {
    //         this._p.tw = this.scene.tweens.add({
    //             targets: this._p,
    //             scale: 0.5,
    //             loop: -1,
    //             duration: 1000,
    //             yoyo:true,
    //             onStop: ()=>{this._p.setScale(1);}, 
    //         })
    //     }

    //     console.trace();
    //     const{bb}=this.ctx;
    //     dlog(T.NPC,bb.id)('pop=',words);

    //     if(words)
    //     {
    //         this._p.getElement('text').setText(words);
    //         this._p.show();
    //         this._p.layout();
    //         if(duration>0)
    //         {
    //             if (this._to) {clearTimeout(this._to);this._to=null;}
    //             this._to = setTimeout(()=>{this._p?.hide();this._to=null;}, duration);
    //         }
    //         else
    //         {
    //             if (this._to) {clearTimeout(this._to);this._to=null;}
    //         }
    //     }
    //     else
    //     {
    //         if (this._to) {clearTimeout(this._to);this._to=null;}
    //         this._p.hide();
    //         this._p.tw?.stop();
    //     }
    // }

    // 等待所有彈出完成，才繼續下一步
    async _waitAll() 
    {
        if (!this._promises || 
            this._promises.length === 0 && !this._currentWait) 
        {
            return;
        }

        // 如果已經有人在 wait 了，就直接 await 那個正在進行的 process
        if (this._currentWait) {return await this._currentWait;}

        // 建立一個新的等待程序並存起來，確保同一時間只有一個等待程序在運行
        this._currentWait = (async () => {
            try 
            {
                while (this._promises.length > 0) 
                {
                    const currentBatch = [...this._promises];
                    this._promises = [];
                    await Promise.all(currentBatch);
                }
            } 
            finally 
            {
                this._currentWait = null; // 確保發生錯誤也會清空，避免鎖死
            }
        })();

        return await this._currentWait;
    }


    // icon 跳一下；x/y 相對錨點，沒寫＝身體中心(支點)上方 32
    async _fx(cfg)
    {
        const {x=this._cx(), y=this._cy()-32} = cfg;
        const sp = new Pic(this.scene,30,30,{icon:cfg.icon});
        this.ctx.root.add(sp);
        sp.setOrigin(0.5,0.5);
        sp.setDepth(100);
        sp.x = x;

        return new Promise((resolve)=>{
            this.scene.tweens.add({
                targets: sp,
                y: {from:y, to:y},
                scale:{from:1, to:2},
                duration: 500,
                ease: 'linear',
                onStart: ()=>{},
                onComplete: (tween, targets, gameObject)=>{sp.destroy();resolve()}         
            });
        });
    }

    // 持續效果(buff/dot...)的常駐特效，外觀/動畫由 fx.json 依效果 id 決定(查不到就不顯示)，顯示到 _fxOff(id) 才消失
    // 同 id 疊層只顯示一個，用引用計數，最後一層結束才播 end
    // cell.align='bottom'('top'|'center'|'bottom') 決定基準位置，ox/oy 是基準位置上的額外偏移
    // body 是套在角色身體(view.shape)上的 tween，跟著特效開關
    // cell.flash=true 的特效不常駐，只在 _fxTick 時閃一下(見 _fxFlash)
    // ice：冰封(core/icecage.js)，竄出來的那段丟進 _promises，回合等它凍好才繼續
    // particle：particle.json 的 id，效果期間在 cell 的位置持續噴(不管 flash)，結束時 stop；img 沒寫就只有粒子
    _fxOn(id, {skipSpawn=false}={})
    {
        this._fxMap ??= {};
        const cur = this._fxMap[id];
        if(cur) {cur.ref++; return;}
        const cfg = DB.fx(id);
        if(!cfg || this.ctx.root.isAlive===false) {return;}
        const flash = cfg.cell?.flash;
        if(flash && !cfg.particle) {return;}

        const cell = !flash && cfg.img ? this._fxCell(cfg) : null;
        if(skipSpawn) {cell?.startIdle();}
        else
        {
            const p = cell?.spawn();
            if(cfg.ice) {(this._promises ??= []).push(p);}
        }
        const body = cfg.body && !flash ? this._bodyTween(cfg.body, cell?.holder) : null;
        const part = this._fxParticle(cfg, cfg.particle);
        this._fxMap[id] = {cell, body, part, ref:1};
    }

    _fxParticle(cfg, pid)
    {
        const root = this.ctx.root, {x, y} = cellPos(root, cfg);
        return playParticle(this.scene, DB.particle(pid), {target:root, ox:x, oy:y});
    }

    _bodyTween(cfg, holder)
    {
        const view = this.ctx.root.view;
        return view?.shape ? bodyTween(this.scene, view, holder, cfg) : null;
    }

    _fxOff(id, force=false)
    {
        const cur = this._fxMap?.[id];
        if(!cur) {return;}
        if(--cur.ref>0 && !force) {return;}
        delete this._fxMap[id];
        cur.cell?.end().then(()=>cur.cell.destroy());
        cur.part?.stop();
        if(cur.body)
        {
            cur.body.tween.stop();
            // body 只支援 angle(擺動)；死亡時倒地動畫會接手 angle/y，不能轉回正
            const {x, y} = cur.body.base;
            if(this.ctx.root.isAlive) {this.ctx.root.view?.shape?.setAngle(0).setPosition(x, y);}
        }
    }

    _fxCell(cfg)
    {
        return attachCell(this.scene, this.ctx.root, cfg, {burst:DB.particle(cfg.ice?.particle)});
    }

    // 被打時：冰封的冰抖一下，回傳 true＝身體被固定住，不用彈
    _fxHit()
    {
        const ice = Object.values(this._fxMap ?? {}).filter(c=>c.cell?.hit);
        ice.forEach(c=>c.cell.hit());
        return ice.length>0;
    }

    // tickParticle：每次 tick 噴一次(不等)
    _fxTick(id)
    {
        const cfg = DB.fx(id);
        if(!cfg) {return;}
        this._fxMap?.[id]?.cell?.tick();
        if(cfg.cell?.flash && cfg.img) {this._fxFlash(cfg);}
        this._fxParticle(cfg, cfg.tickParticle);
    }

    // 播 spawn → tick → end 後銷毀，不播 idle；丟進 _promises 讓 root.wait() 跟扣血 popup 一起等
    _fxFlash(cfg)
    {
        const cell = this._fxCell({...cfg, idle:null});
        const p = cell.spawn().then(()=>cell.tick()).then(()=>cell.end()).then(()=>cell.destroy());
        (this._promises ??= []).push(p);
    }

    // 查 dialog 的 line 冒泡泡；同一個 concept 冷卻 BUBBLE_CD 毫秒，連續挨打不會每下都喊
    _say(concept)
    {
        const now = this.scene.time.now;
        if(now < (this._sayCd[concept] ?? 0)) {return;}
        const id = this.ctx.bb.id;
        const text = Line.pick(id, concept, Line.facts(id, this.root));
        if(!text) {return;}
        this._sayCd[concept] = now + BUBBLE_CD;
        this._speak(Phaser.Utils.Array.GetRandom(text.split('/')));
    }

    _underAtk(id)
    {
        this._say('underAtk');
    }

    _stolen(id)
    {
        this._say('stolen');
    }

    _ondead()
    {
        this._queue = [];
        this._busy = false;
        this._speak(null);
        this._pop(null);
        Object.keys(this._fxMap??{}).forEach(id=>this._fxOff(id, true));   // 死亡時常駐特效全部播 end 收掉，不等效果自然到期
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    bind(root, {mute=false}={})
    {
        super.bind(root);
        this._init();
        this._sayCd = {};

        // 1.提供 [外部操作的指令]

        // 2.在上層(root)綁定API/Property，提供給其他元件或外部使用
        root.popup = this._popup.bind(this);
        root.pop = this._pop.bind(this);
        root.speak = this._speak.bind(this);
        root.wait = this._waitAll.bind(this);
        root.fx = this._fx.bind(this);
        root.fxOn = this._fxOn.bind(this);
        root.fxOff = this._fxOff.bind(this);
        root.fxTick = this._fxTick.bind(this);
        root.fxHit = this._fxHit.bind(this);

        // 3.註冊(event)給其他元件或外部呼叫
        if(!mute)
        {
            root.on(GM.EVT.UNDERATK, this._underAtk.bind(this));
            root.on(GM.EVT.STOLEN, this._stolen.bind(this));
        }
        root.on(GM.EVT.ONDEAD, this._ondead.bind(this));
    }

    
}
