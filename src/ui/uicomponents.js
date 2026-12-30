import {OverlapSizer} from 'phaser3-rex-plugins/templates/ui/ui-components.js'
import {GM, UI} from '../core/setting.js'
import Utility from '../core/utility.js'
import {skinRect} from './skin.js'
import Ui from './uicommon.js'

// 小節標題、強調的字
export const goldText = (text)=>`[color=${UI.TXT.GOLD}]${text}[/color]`;
export const headText = (text)=>`[b]${goldText(text)}[/b]`;
export const subText = (text)=>`[color=${UI.TXT.SUB}]${text}[/color]`;
export const noteText = (text)=>`[size=${UI.TONE.sub.fontSize}]${subText(text)}[/size]`;

export class Pic extends OverlapSizer
{
    constructor(scene, w, h, config={})
    {            
        const{
            x, y, space=0, 
            icon,
            scl=1,
            bg,
            // bg={color:GM.COLOR.RED,radius:0,alpha:1,
            //     strokeColor:GM.COLOR.WHITE,strokeWidth:2 
        }=config;

        super(scene, x, y, w, h,{space:space});
        this._fontSize=w*scl;

        if(!Utility.isEmpty(bg)) 
        {
            this.addBackground(uRect(scene,bg),'background');
        }
        if(icon) 
        {
            if(Utility.isTexture(scene,icon)) {this._createImg(icon);}
            else {this._createBbc(icon);}       
        }

        this.layout()
        scene.add.existing(this);

    }

    //------------------------------------------------------
    //  Local
    //------------------------------------------------------
    _createImg(icon)
    {
        this._img=uImage.call(this,this.scene,{
                                    icon:icon,
                                    ext:{aspectRatio:true,padding:0}
                                })
    }

    // 第一次 setIcon 才補建的圖會疊在數字／條等疊加物上面：排回背景正上方
    _imgToBack()
    {
        const img = this._img, dl = img.displayList;
        if(!dl) {return;}
        const bg = this.getElement('background');
        const idx = this.getAllChildren().filter(c=>c!==img && c!==bg && c.displayList===dl).map(c=>dl.getIndex(c));
        if(!idx.length) {return;}
        const i = Math.min(...idx);
        if(dl.getIndex(img) > i) {dl.moveTo(img, i);}
    }

    _createBbc(icon)
    {
        this._bbc = uBbc.call(this,this.scene,{   
                                    text:icon,
                                    fontSize:this._fontSize,
                                    ext:{align:'center',expand:false}
                                })
    }

    _updateImg(icon)
    {
        this.show(this._img);
        const [key,frame] = icon ? icon.split(':') : [undefined,undefined];
        this._img.setTexture(key,frame);
        this._img.rexSizer.aspectRatio = this._img.width/this._img.height;
    }

    _updateBbc(icon)
    {
        this.show(this._bbc);
        this._bbc.setText(icon);
    }

    //------------------------------------------------------
    //  Public
    //------------------------------------------------------
    setIcon(icon,{tint=0xffffff,alpha=1}={})
    {
        if(Utility.isTexture(this.scene,icon))
        {
            if(this._bbc) {this.hide(this._bbc);}
            if(!this._img) {this._createImg(icon); this._imgToBack();}
            else {this._updateImg(icon);}
            this._img.setTint(tint).setAlpha(alpha);
        }
        else
        {
            if(this._img) {this.hide(this._img);}
            if(!this._bbc) {this._createBbc(icon);}
            else {this._updateBbc(icon);}
        }

        this.layout();
        return this;
    }

    empty()
    {
        if(this._img) {this.hide(this._img);}
        if(this._bbc) {this.hide(this._bbc);}
    }
}

export class Icon extends Pic
{
    constructor(scene, w, h, config={})
    {
        const
        {
            fontSize=20,
            count,
            ...cfg
        }=config;

        cfg.space = cfg.space || 10;
        cfg.bg = cfg.bg || UI.BG.SLOT_NB;
        cfg.scl = cfg.scl || 0.5;

        super(scene, w, h, cfg);
        this._cnt=uBbc.call(this,scene,{text:count,fontSize:fontSize,color:'#fff',strokeThickness:5,
                                        ext:{align:'right-bottom',expand:false,offsetY:cfg.space,offsetX:cfg.space}})
        this.layout();

    }

    setCount(count)
    {
        this._cnt.setText(`[stroke=#000]${count}[/stroke]`)
        this.layout();
        return this;
    }

    empty()
    {
        super.empty();
        this._cnt.setText('');
    }

}


// export class Icon extends OverlapSizer
// {
//     constructor(scene, w, h, config={})
//     {
//         const{
//             x, y, space=10, 
//             fontSize=20,
//             count,
//             icon, 
//             bg={color:GM.COLOR.SLOT,radius:0,alpha:1},
//         }=config;

//         super(scene, x, y, w, h,{space:space});
//         this.addBackground(uRect(scene,bg),'background')
//         this._sp=uImage.call(this,scene,{icon:icon,ext:{aspectRatio:true,padding:0}})
//         this._bbc=uBbc.call(this,scene,{text:count,fontSize:fontSize,color:'#fff',strokeThickness:5,
//                                         ext:{align:'right-bottom',expand:false,offsetY:space,offsetX:space}})
//         this.layout()

//         scene.add.existing(this);

//     }

//     setIcon(icon,{tint=0xffffff,alpha=1}={})
//     {
//         let [key,frame] = icon ? icon.split(':') : [undefined,undefined];
//         const sp = this._sp;
//         sp.setTexture(key,frame).setTint(tint).setAlpha(alpha);
//         sp.rexSizer.aspectRatio = sp.width/sp.height;
//         this.layout();
//         return this;
//     }

//     setCount(count)
//     {
//         this._bbc.setText(`[stroke=#000]${count}[/stroke]`)
//         this.layout();
//         return this;
//     }

//     empty()
//     {
//         this._sp.setTexture();
//         this._bbc.setText('');
//     }

// }

export function uRect(scene, config={})
{
    const {interactive,onover,onout,ondown,onup,ext,skin,...cfg}=config;
    const r = (skin && skinRect(scene, {skin, ...cfg})) || scene.rexUI.add.roundRectangle(cfg);

    if(interactive)
    {
        r.setInteractive();
        if(onover){r.on('pointerover',()=>{onover()})};
        if(onout){r.on('pointerout',()=>{onout()})};
        if(ondown){r.on('pointerdown',()=>{ondown()})};
        if(onup){r.on('pointerup',()=>{onup()})};
    }

    if(this&&this.add) {this.add(r,ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return r;
}

export function uDiv(scene,config={})
{
    const {
        ext={expand:true,padding:{top:5,bottom:5}},
        ...cfg
    }=config;
    cfg.width=cfg.width??100;
    cfg.height=cfg.height??1;
    cfg.color=cfg.color??GM.COLOR.EDGE;
    const r = uRect(scene,cfg);
    if(this&&this.add) {this.add(r,ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return r;
}

export function uVspace(scene,height)
{
    const r = uRect(scene,{height:height});
    if(this&&this.add) {this.add(r);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return r;
}

export function uSprite(scene, {x, y, width, height, icon, name, ext}={})
{
    const [atlas, frame] = icon ? icon.split(':'):[];
    const sprite = scene.add.sprite(x,y,atlas,frame);
    if(width) {sprite.displayWidth=width;}
    if(height) {sprite.displayHeight=height;}
    name && (sprite.name = name);

    // // 儲存原本的 destroy 方法
    // let _originalDestroy = sprite.destroy.bind(sprite);
    
    // // 改寫 destroy 方法
    // sprite.destroy = function (...args) {
    //     console.log('sprite.destroy',args)  
    //     _originalDestroy(...args);
           
    // };

    if(this&&this.add) {this.add(sprite,ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return sprite;
}

export function uImage(scene, {x, y, icon, name, ext}={})
{
    const [atlas, frame] = icon ? icon.split(':'):[];
    const img = scene.add.image(x,y,atlas,frame);
    name && (img.name = name);

    if(this&&this.add) {this.add(img,ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return img;
}

// tone＝UI.TONE 的名字(title／head／sub)，自己寫的 color／fontSize 優先
export function uBbc(scene, config={})    
{
    const {x,y,text,key,ext,tone,...cfg} = config;
    const {bold, ...toneCfg} = UI.TONE[tone] ?? {};
    for(const k in toneCfg) {cfg[k] = cfg[k] ?? toneCfg[k];}
    cfg.fontSize = cfg.fontSize ?? GM.FONT_SIZE;
    cfg.fontFamily = cfg.fontFamily ?? GM.FONT;
    cfg.color = cfg.color ?? UI.TXT.TEXT;
    cfg.lineSpacing = cfg.lineSpacing ?? 5;
    // 描邊 : 要用指令才有作用 [stroke=#000]text[/stroke]
    cfg.strokeThickness = cfg.strokeThickness ?? 3;   // 設成3才會有明顯描邊的效果
    // wrapWidth 用來控制最大寬度，超過自動換行
    cfg.wrapWidth && (cfg.wrap = {mode:'char',width:cfg.wrapWidth}); 
    //mode: 0:'none',1:'word',2:'char'|'character',3:'mix'

    let t = scene.add.rexBBCodeText(x, y, text, cfg);
    t.key = key;
    if(bold)    // BBCodeText 的 fontStyle 沒作用，粗體只能寫在字裡
    {
        const setText = t.setText;
        t.setText = function(v) {return setText.call(this, v == null || v === '' ? v : `[b]${v}[/b]`);};
        t.setText(text);
    }
    
    if(this&&this.add) {this.add(t,ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return t;
}

export function inlineIcon(text, icon, fallback=icon)
{
    if(!icon || typeof icon !== 'string' || !Utility.isTexture(text.scene, icon)) {return fallback ?? '';}
    const [key, frame] = icon.split(':');
    const size = parseFloat(text.style.fontSize);
    text.addImage(icon, {key, frame, width:size, height:size, tintFill:key.startsWith('ui-')});
    return `[img=${icon}]`;
}

export function uIconText(scene, {icon, ...config}={})
{
    const text = uBbc.call(this, scene, config);
    text.setIcon = value => text.setText(inlineIcon(text, value));
    return text.setIcon(icon);
}

export function uDes(scene, text_or_config, wrapWidth=250)    
{
    const config={wrapWidth:wrapWidth,ext:{align:'left'}};
    if(typeof text_or_config === 'object')
    {
        Object.assign(config, text_or_config);
    }
    else
    {
        config.text=text_or_config;
    }
    
    if(this&&this.add){return uBbc.call(this,scene,config);}
    else {return uBbc(scene,config);}
    
}

export function uPic(scene, config={})
{
    const {w,h,ext,...cfg}=config;
    const pic = new Pic(scene,w,h,cfg);
    if(this&&this.add) {this.add(pic,ext);}
    return pic;
}

export function uBg(scene, config={})
{   
    const r = uRect(scene, config);
    if(this&&this.addBackground) {this.addBackground(r, 'bg');}
    return r;
}

export function uPanel(scene, config={})
{
    const {bg, ext, ...cfg} = config;
    const panel = scene.rexUI.add.sizer(cfg);
    if(bg) {uBg.call(panel, scene, bg)}

    if(this&&this.add) {this.add(panel, ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return panel;
}

export function uLabel(scene, config={})
{
    const {ext,text,icon,bg,iconR,fontSize,...cfg}=config;
    const lab = scene.rexUI.add.sizer(cfg);
    if(bg&&Object.keys(bg).length!==0) {lab._bg=uBg.call(lab,scene, bg);}
    const fs = fontSize===undefined ? {} : {fontSize};

    if(icon)
    {
        if(Utility.isTexture(scene,icon)) {lab._icon=labelSprite.call(lab,scene,icon,fontSize);}
        else {lab._icon=uBbc.call(lab,scene,{text:icon,...fs,ext:{align:'center',expand:false}});}
    }

    if(text!==undefined) {lab._text=uBbc.call(lab,scene, typeof text==='object'?text:{text:text,...fs});}

    if(iconR)
    {
        if(Utility.isTexture(scene,iconR)) {lab._icon=labelSprite.call(lab,scene,iconR,fontSize);}
        else {lab._icon=uBbc.call(lab,scene,{text:iconR,ext:{align:'center',expand:false}});}
    }

    lab.setText = (text)=>{lab._text?.setText(text);return lab;}
    if(this&&this.add) {this.add(lab, ext);}
    return lab;
}

const isUiIcon = icon => icon?.texture?.key?.startsWith('ui-');
const iconColor = (icon, state) => {
    if(!isUiIcon(icon)) {return;}
    const key = icon.texture.key;
    const colors = {normal:0xffffff, hover:0xffe4a0, selected:0xe8b747, disabled:0x777777};
    const semantic = key === 'ui-confirm' ? 0x46d36a : key === 'ui-cancel' ? 0xef5252 : undefined;
    icon.setTint(state === 'disabled' ? colors.disabled : semantic ?? colors[state]);
};

function labelSprite(scene, icon, fontSize=UI.ICON_SIZE)
{
    const cfg = typeof icon === 'object' ? {...icon} : {icon};
    if(cfg.icon?.startsWith('ui-')) {cfg.width ??= fontSize; cfg.height ??= fontSize;}
    const sprite = uSprite.call(this, scene, cfg);
    iconColor(sprite, 'normal');
    return sprite;
}

// 按下去往下沉 1px＋變暗；中途重新排過版(位置已歸位)就只拿掉變暗
function sinkButton(btn, on)
{
    if(!!btn._sunk === on) {return;}
    if(on)
    {
        btn._sunk = [btn._bg, btn._icon, btn._text].filter(Boolean).map(o=>({o, dy:o.y - btn.y}));
        btn._sunk.forEach(({o})=>{o.y += 1;});
    }
    else
    {
        btn._sunk.forEach(({o, dy})=>{if(o.scene) {o.y = btn.y + dy;}});
        btn._sunk = null;
    }
    if(btn._bg?.skin?.startsWith('btn')) {btn._bg.setTint(on ? 0xb8b8b8 : 0xffffff);}
}

export function uButton(scene,config={})
{
    // 避免 config 傳入非物件參數(如:123、null)時，產生錯誤
    if (typeof config !== 'object' || config === null) {config = {};}

    const {onover, onout, ondown, onclick, ext, 
            style=UI.BTN.DEF, 
            prefix=true,
            cDEF=GM.COLOR.SUB,
            cHL=GM.COLOR.WHITE,
            cBG=GM.COLOR.DARK,
            aBG=1,
            cBGH=GM.COLOR.HOVER,
            ...cfg}=config;
    
    cfg.space = cfg.space ?? (style===UI.BTN.DEF && cfg.text ? {...UI.SPACE.LRTBI.p5, left:10, right:10} : UI.SPACE.LRTBI.p5);

    const UCHK = (style===UI.BTN.CHECK)?'☐':'▸';
    const CHK = (style===UI.BTN.CHECK)?'☑':'▾';

    switch(style)
    {
        case UI.BTN.DEF:
            cfg.bg = cfg.bg ?? {color:cBG, radius:10, skin:'btn'};
            break;
        case UI.BTN.DROP:
            cfg.bg = cfg.bg ?? UI.BG.DARK;
            break;
        case UI.BTN.ITEM:
        case UI.BTN.OPTION:    
            cfg.bg = cfg.bg ?? {color:cBGH};
            break;
        case UI.BTN.CHECK:
            if(prefix) {cfg.icon = UCHK;}
            break;
        case UI.BTN.FOLD:
            if(prefix) {cfg.iconR = UCHK;}
            break;
    }

    const btn = uLabel(scene, cfg);
    let selected = false, hovered = false, enabled = true;
    const paintIcon = () => iconColor(btn._icon, !enabled ? 'disabled' : hovered ? 'hover' : selected ? 'selected' : 'normal');

    switch(style)
    {
        case UI.BTN.ITEM:
            btn._bg?.setAlpha(0);    // 不可以用setVisible(false)，因為加入scrollablePanel會被設成true
            btn._text?.setColor(cDEF);
            btn._icon?.setColor?.(cDEF);
            break;
        case UI.BTN.OPTION:  
            btn._bg?.setAlpha(0);    // 不可以用setVisible(false)，因為加入scrollablePanel會被設成true
            break;
        case UI.BTN.CHECK:
        case UI.BTN.FOLD:
            btn.value = false;
            break;
    }

    // 換皮膚的底：按鈕皮膚有亮的那張，其他皮膚(ui.json 指定的底)不變
    const fillBg = (on)=>
    {
        if(!btn._bg.setSkin) {btn._bg.setFillStyle(on?cBGH:cBG,aBG);}
        else if(btn._bg.skin.startsWith('btn')) {btn._bg.setSkin(on?'btn-over':'btn');}
    }

    const _over = (on)=>
    {
        hovered = on;
        switch(style)
        {
            case UI.BTN.DEF:
                if(btn._bg) 
                {
                    fillBg(on);
                }
                else
                {
                    btn._text?.setTint(on?cDEF:cHL);
                    if(!isUiIcon(btn._icon)) {btn._icon?.setTint(on?cDEF:cHL);}
                }
                break;
            case UI.BTN.ITEM:
            case UI.BTN.OPTION:
                btn._bg?.setAlpha(on?1:0);
                break;
        }
        paintIcon();
    }

     // 提供外界操作
    btn.setValue = (on)=>{
        if(style===UI.BTN.CHECK||style===UI.BTN.FOLD)
        {
            btn.value = on;
            if(prefix) {btn._icon?.setText(on?CHK:UCHK);}
        }
        else
        {
            btn._text?.setColor(on?GM.COLOR.TITLE:cDEF);
            btn._icon?.setColor?.(on?GM.COLOR.TITLE:cDEF);
        }
        selected = on;
        paintIcon();
        return btn;
    }
    btn.setText = (text)=>{btn._text?.setText(text); return btn;}
    btn.setIcon = (icon)=>{
        const[key,frame]=icon.split(':');
        btn._icon?.setTexture(key,frame); 
        paintIcon();
        return btn;
    }
    btn.setTcon = (text)=>{
        btn._icon?.setText(text); 
        return btn;
    }
    btn.setEnable = (on)=>{
        enabled = on;
        if(!on) {hovered = false;}
        // console.log(`${btn._text.text} : ${on}`)
        if(on) {    
            btn.setInteractive();
            btn._text?.setAlpha(1);
            btn._icon?.setAlpha(1);
        }
        else {  
            btn.disableInteractive();
            btn._text?.setAlpha(0.5);
            btn._icon?.setAlpha(isUiIcon(btn._icon) ? 1 : 0.5);
            sinkButton(btn, false);
            style===UI.BTN.DEF&&btn._bg&&fillBg(false);
        }
        paintIcon();
        return btn;
    }

    // 事件偵測
    btn.setInteractive()
        .on('pointerover',()=>{_over(true);onover?.(btn);})
        .on('pointerout',()=>{sinkButton(btn,false);_over(false);onout?.(btn);})
        .on('pointerdown',()=>{sinkButton(btn,true);ondown?.(btn)})
        .on('pointerup',()=>{
            sinkButton(btn,false);
            if(style===UI.BTN.CHECK||style===UI.BTN.FOLD) {btn.setValue(!btn.value);}
            onclick?.(btn);            
        })

    if(this&&this.add) {this.add(btn,ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return btn;
}

export function uStat(scene, key, value, {interactive=true, onover, onout}={})
{
    const p = uPanel(scene);

    if(interactive)
    {
        const bg = uBg.call(p, scene, {color:GM.COLOR.HOVER})
        bg.alpha=0;
        p.setInteractive()
        .on('pointerover',()=>{ bg.alpha=1; onover?.(); })
        .on('pointerout',()=>{ bg.alpha=0; onout?.(); })
    }

    uBbc.call(p, scene, {text:key, color:UI.TXT.SUB, ext:{proportion:1}});
    uBbc.call(p, scene, {text:value});

    if(this&&this.add) {this.add(p, {expand:true});}
    return p;
}

export function uTop(scene, {text,color,onclose}={})
{
    const row = scene.rexUI.add.overlapSizer();
    if(color) { uBg.call(row, scene, {color}); }
    if(text) { uBbc.call(row, scene, {text, tone:'title', ext:{align:'center',expand:false,key:'label'}}) }

    //{bg:strokeColor:GM.COLOR.GRAY,strokeWidth:2}
    uButton.call(row,scene,{
                            icon: GM.ICON.CLOSE,
                            bg: false,
                            space: 0,
                            ext: {align:'right',expand:false},
                            onclick: onclose,
                            })

    if(this&&this.add) {this.add(row,{padding:{left:0,right:0}, expand:true, key:'top'});}
    return row;
}

export function uBar(scene, config={})
{
    const {ext,...cfg}=config;
    cfg.height = cfg.height ?? 20;
    cfg.width = cfg.width ?? 100;
    cfg.barColor = cfg.barColor ?? GM.COLOR.EXP;
    // cfg.trackColor = cfg.trackColor ?? GM.COLOR.BLACK;   // 底色
    // cfg.trackStrokeColor = config.trackStrokeColor;      // 邊框
    cfg.value = cfg.value ?? 0.5;
    const bar = scene.add.rexRoundRectangleProgress(cfg);

    if(this&&this.add) {this.add(bar,ext)}
    return bar;
}

// trail＝血條用：變少時殘影慢慢追上、低於 30% 緩緩閃爍
export function uProgressBase(scene, config={})
{
    const {ext,style=UI.PROGRESS.BGV,width=100,height=20,trail=false,...cfg}=config;
    // 建立 sizer，將 bar 與 text 疊在一起
    let p = scene.rexUI.add.overlapSizer({width:width, height:height})
    if(this&&this.add) {this.add(p,ext)}

    if(style===UI.PROGRESS.BGNV || style===UI.PROGRESS.BGV) {cfg.trackColor=cfg.trackColor??GM.COLOR.BLACK;}
    if(trail)
    {
        p.ghost = uBar.call(p,scene,{...cfg, barColor:GM.COLOR.HP_GHOST});
        cfg.trackColor = undefined;     // 底色只留在殘影那條，才看得到殘影
    }
    p.bar = uBar.call(p,scene,cfg)
    const follow = trail && trailBar(scene, p);
    const edge = skinRect(scene, {skin:'bar'});
    if(edge) {p.add(edge, {expand:true});}
    if(style===UI.PROGRESS.BGV || style===UI.PROGRESS.NBV) {p.bbc = uBbc.call(p,scene,{text:p.bar.value,ext:{expand:false}})}

    // 操作介面
    // label＝條上的字（沒給＝current / max 或 %）
    p.setValue = function(current,max,label) 
    {
        if(max)
        {
            const percent = Phaser.Math.Clamp(current / max, 0, 1);
            p.bar.setValue(percent);
            follow && follow(percent);
            p.bbc?.setText(label ?? `${current} / ${max}`);
        }
        else
        {
            p.bar.setValue(current);
            follow && follow(current);
            p.bbc?.setText(label ?? `${Math.round(current*100)}%`);
        }
        p.layout();

        return p;

        // // 根據血量比例改變顏色
        // if (percent > 0.5) {
        //     bar.setColor(0x00ff00); // 綠色
        // } else if (percent > 0.2) {
        //     bar.setColor(0xffff00); // 黃色
        // } else {
        //     bar.setColor(0xff0000); // 紅色
        // }
    };

    return p;
}

function trailBar(scene, p)
{
    let last, chase, pulse;
    p.once('destroy', ()=>{chase?.remove(); pulse?.remove();});
    return (v)=>{
        const old = last;
        last = v;
        if(v === old) {return;}     // 同一次扣血會重畫好幾遍，值沒變不打斷殘影
        chase?.remove();
        chase = null;
        if(old === undefined || v > old) {p.ghost.setValue(v);}
        else {chase = scene.tweens.add({targets:p.ghost, value:v, delay:300, duration:450, ease:'Quad.easeOut'});}

        const low = v > 0 && v < 0.3;
        if(low && !pulse) {pulse = scene.tweens.add({targets:p.bar, alpha:0.45, duration:600, yoyo:true, repeat:-1, ease:'Sine.easeInOut'});}
        else if(!low && pulse) {pulse.remove(); pulse = null; p.bar.setAlpha(1);}
    };
}

export function uProgress(scene, config)
{
    const {
        title,
        width,
        height,
        space={item:10},
        ext,
        ...cfg}=config;

    const p = scene.rexUI.add.sizer({width:width, height:height, space:space})
    if(this&&this.add) {this.add(p,ext)}

    if(title) {p.t=uBbc.call(p,scene,{text:title})}
    p.p = uProgressBase.call(p,scene,{...cfg,ext:{expand:true,proportion:1}});

    // 操作介面
    p.setValue = function(...args){
        p.p.setValue(...args);
        p.layout();
        return p;
    }

    return p;
}

export function uScroll(scene, config={})
{
    const{
        width = 50,
        height = 100,
        bg = UI.BG.BORDER,
        space = {...UI.SPACE.LRTB_5,column:5,row:5},
        ext = {expand:true},
        hideUnscrollableSlider = false,
        disableUnscrollableDrag = true,
        style = UI.SCROLL.DEF,
        scrollMode = 0, //0: vertical, 1: horizontal, 2: both
        // style = UI.SCROLL.CON 時，需要設定 con_w,con_h
        con_w = 0,
        con_h = 0,
        clampChildOX=false,   // 水平不超界
        clampChildOY=false,   // 垂直不超界
    }=config

    const getPanel = ()=>{
        switch(style)
        {
            case UI.SCROLL.DEF:
                return scene.rexUI.add.sizer({space,orientation:'y'});
            case UI.SCROLL.CON:
                const con = scene.add.container();
                con.width = con_w;
                con.height = con_h;
                return con;
        }
    }

    // slider 的設定，scrollMode=2 時，不顯示 slider，否則畫面左上角會有一個小方塊
    const slider = (mode)=>{
            return mode === 2 ? {} : {
                        track: uRect(scene,{...UI.BG.DARK,width:15}),
                        thumb: uRect(scene,{width:20,height:20,radius:5,color:GM.COLOR.LIGHT,skin:'btn'}),
                        space: 5,
                        hideUnscrollableSlider: hideUnscrollableSlider,
                        disableUnscrollableDrag: disableUnscrollableDrag,
                        // buttons: {
                        //     left: scene.rexUI.add.triangle(0, 0, 20, 20, GM.COLOR.DARK).setDirection('up'),
                        //     right: scene.rexUI.add.triangle(0, 0, 20, 20, GM.COLOR.DARK).setDirection('down'),
                        //     // step: 0.01,
                        // },
                    };
        }

    const scroll = scene.rexUI.add.scrollablePanel({
        width: width,
        height: height,
        background: uRect(scene, bg),
        panel: {child:getPanel()},
        scrollMode: scrollMode,
        slider: slider(scrollMode),
        clampChildOX: clampChildOX,
        clampChildOY: clampChildOY,
    });

    const _panel = scroll.getElement('panel');

    const wheel = (pointer, gameObjects, dx, dy)=>{

        const x = pointer.worldX;
        const y = pointer.worldY;

        const bounds = scroll.getBounds();

        if (!Phaser.Geom.Rectangle.Contains(bounds, x, y)) {
            return;
        }
        
        const speed = 0.001;
        scroll.setT(Phaser.Math.Clamp(scroll.t + dy * speed, 0, 1));
    }  
    
    scroll._panel = _panel;

    if(this&&this.add) {this.add(scroll, ext);}

    // 操作介面  
    scroll.addItem = (item,config)=>{
        config = config ?? 
                (style===UI.SCROLL.DEF ? {align:'left',expand:true} : {});
        _panel.add(item,config); 
        return scroll;
    }
    scroll.add = scroll.addItem; 
    scroll.clearAll = ()=>{_panel.removeAll(true); return scroll;}
    scroll.setContentSize = (w,h)=>{_panel.setSize(w,h); return scroll;}
    scroll.mouseWheel = (on)=>{
        if(on) {scene.input.on('wheel',wheel);}
        else {scene.input.off('wheel',wheel);}
    }
    scroll.getChildren =()=>{return _panel.getChildren?.()??_panel.list;}

    return scroll;
}

export function uStorage(scene, config={})
{
    const {
        column = 4,
        row = 4,
        slotSize = GM.SLOT_SIZE,
        space = {...UI.SPACE.LRTB_5,column:5,row:5},
        bg,
        ext,
    } = config;

    const w = slotSize + (column-1) * (slotSize + space.column) + space.left + space.right;
    const h = slotSize + (row-1) * (slotSize + space.row) + space.top + space.bottom;
    const innerPanel = scene.rexUI.add.gridSizer({ column, row, space });

    const scroll = scene.rexUI.add.scrollablePanel({
        width: w,
        height: h,
        background: bg ? uRect(scene, bg) : undefined,
        panel: { child: innerPanel },
        scrollMode: 0,
        slider: {
            track: uRect(scene, { ...UI.BG.DARK, width: 15 }),
            thumb: uRect(scene, { width: 20, height: 20, radius: 5, color: GM.COLOR.LIGHT, skin: 'btn' }),
            space: 5,
        },
    });

    // 操作介面  
    // 初始化
    scroll.init = (addItem, storage)=>{

        const num = Math.max(storage.capacity||0,storage.items.length);
        const len = Math.max(num, column*row);

        innerPanel.removeAll(true);
        
        for(let i = 0; i < len; i++)
        {
            const itm = addItem(i)
            itm&&innerPanel.add(itm);
        }
        scroll.layout();
        scroll.setChildOY(0);   // 上次捲到的位置可能超出這次的格子
    }

    // 遍歷所有child
    scroll.loop = (cb)=>{innerPanel.getElement('items').forEach((item)=>{cb(item);})}

    // 滾輪一格捲一列
    const wheel = (pointer, gameObjects, dx, dy)=>{
        if(!dy || !scroll.getBounds().contains(pointer.worldX, pointer.worldY)) {return;}
        const step = slotSize + space.row;
        const old = scroll.childOY;
        scroll.setChildOY((Math.round(old/step) - Math.sign(dy)) * step, true);
        if(scroll.childOY === old) {return;}
        Ui.cancelDelayCall();       // 格子換了，原本那格的說明收起來
        Ui.off(UI.TAG.INFO);
    }
    scroll.mouseWheel = (on)=>{
        scene.input.off('wheel',wheel);
        if(on) {scene.input.on('wheel',wheel);}
    }

    if(this && this.add) { this.add(scroll, ext); }
    return scroll;
}

export function uFix(scene, config={})
{
    let {bg, ext, ...cfg} = config;
    const fix = scene.rexUI.add.fixWidthSizer(cfg);
    if(bg) {uBg.call(fix, scene, bg)}

    if(this&&this.add) {this.add(fix, ext);}  // 如果有 this，表示是在 Sizer 裡面建立的，就加到 Sizer 裡面去
    return fix;
}

export function uGrid(scene, {column,row,bg,space,addItem,ext,test}={})
{
    column = column ?? 3;
    row = row ?? 3;
    bg = bg ?? UI.BG.BORDER;
    space = space ?? {column:5,row:5,left:5,right:5,top:5,bottom:5};
    if(!addItem && test)
    {
        addItem = function() {return uRect(scene,
                {color:GM.COLOR.GRAY,width:50,height:50})};
    }

    // 1. 產生 grid
    const grid = scene.rexUI.add.gridSizer({
        column: column,
        row: row,
        space: space,
    });

    uBg.call(grid, scene, bg)

    // 2. 新增 Item
    if(addItem)
    {
        const count = column*row;
        for(let i=0; i<count; i++)
        {
            const itm = addItem(i);
            itm&&grid.add(itm);
        }
    }

    // 3. 操作介面
    grid.loop = (cb)=>{grid.getElement('items').forEach((item)=>{cb(item);})}

    if(this&&this.add) { this.add(grid,{key:'grid', ...ext}); }
    return grid;
}

// sel＝內容頁的 bg：有皮膚＝選中的分頁鈕用共用的深底銅框，純色＝照抄(color／alpha／strokeColor…，沒寫＝透明)；沒選中的透明
// space＝rexUI Tabs 的 space（四邊、<side>Button、<side>ButtonsOffset、column／row）
export function uTabs(scene,{top,bottom,left,right,onclick,createpanel,onover,onout,fill=false,sel={},
    space={left:10, right:10, top:10, bottom:10, leftButton:10, rightButton:10, topButton:10, bottomButton:10}})
{
    let previous;
    const on = sel.skin ? {color:GM.COLOR.TAB, strokeColor:GM.COLOR.EDGE} : sel;
    const paint = (btn, s) => {
        btn._bg.setFillStyle(s.color, s.alpha ?? 1);
        btn._bg.setStrokeStyle(s.strokeColor == null ? 0 : s.strokeWidth ?? 2, s.strokeColor, s.strokeAlpha ?? 1);
    };

    let config = {
        topButtons: top?.map((btn)=>{return uLabel(scene,{space:10,bg:{radius:{tl:20,tr:20}},...btn})}),
        leftButtons: left?.map((btn)=>{return uLabel(scene,{space:10,bg:{radius:{tl:20,bl:20}},...btn})}),
        rightButtons: right?.map((btn)=>{return uLabel(scene,{space:10,bg:{radius:{tr:20,br:20}},...btn})}),
        bottomButtons: bottom?.map((btn)=>{return uLabel(scene,{space:10,bg:{radius:{bl:20,br:20}},...btn})}),
        space,
        panel: createpanel?.(),
        // fill:true 時，panel 隨 tabs 剩餘空間撐開，而非固定在 panel 自身宣告的大小
        expand: {panel:fill},
    }

    let tabs = scene.rexUI.add.tabs(config); 

    // const groups = ['leftButtons','rightButtons','topButtons','bottomButtons'];

    // groups.forEach((groupName)=>{
    //     const btns = tabs.getElement(groupName);
    //     btns?.forEach((btn, index)=>{
    //         Ui.setInteractive(btn)
    //         .on('pointerover',()=>{tabs.emit('button.over', btn, groupName, index);})
    //         .on('pointerout',()=>{tabs.emit('button.out', btn, groupName, index);})
    //         .on('pointerdown',()=>{tabs.emit('button.click', btn, groupName, index);})
    //     })
    // })
            

    // 提供給外界操作
    tabs.init = (groupName='top')=>{tabs.emitButtonClick(groupName,0);}
    // 只畫成選中，不呼叫 onclick
    tabs.mark = (button)=>{
        if(previous) {paint(previous, {}); iconColor(previous._icon, 'normal');}
        previous=button;
        if(button) {paint(button, on); iconColor(button._icon, 'selected');}
    }

    // events
    tabs.on('button.click', (button, groupName, index)=>{
           tabs.mark(button);
           onclick?.(button);
        })

    tabs.on('button.over', (button, groupName, index)=>{
        iconColor(button._icon, 'hover');
        onover?.();
    })

    tabs.on('button.out', (button, groupName, index)=>{
        iconColor(button._icon, button === previous ? 'selected' : 'normal');
        onout?.();
    })

    if(this&&this.add) {this.add(tabs,{expand:true,proportion:fill?1:0,key:'tags'});}

    return tabs;
}

export function uSliderBase(scene,config={})
{
    const{
        width=100,
        trackRadius=10,
        thumbRadius=20,
        onchange,
        gap,
        space,
        value=0,    // 如果沒設成undefined，create時，會呼叫valuechange(value)
        ext
    }=config;

    const s = scene.rexUI.add.slider({
        orientation: 'x',
        width: width,
        track: uRect(scene,{...UI.BG.DARK,height:20,radius:trackRadius}),
        thumb: uRect(scene,{color:GM.COLOR.LIGHT,width:30,height:36,radius:thumbRadius,skin:'btn'}),
        gap: gap,
        space: space,
        value: value,
        valuechangeCallback: function(newValue, prevValue){onchange?.(newValue, prevValue)},
        //thumbOffsetY: -10,
        //space: {top: 4,bottom: 4},
        //input: 'drag', // 'drag'|'click'
    })

    if(this&&this.add) {this.add(s,ext);}

    return s;
}

export function uSlider(scene,config={})
{ 
    const {
        style=UI.SLIDER.VL,
        ext={expand:true},
        icon,
        bg=UI.BG.DARK,
        width=100,
        dp=0,
        space={item:10},
        onchange,
    }=config;

    let {min=0,max=1,gap}=config;

    const C = {fSize:40,w:50,h:50};

    // let icons=['🔇','🔈','🔉','🔊'];
    // let gap=1/(icons.length-1);
    const icons = Array.isArray(icon) ? [...icon] : [icon];
    gap = gap ?? icons.length>1 ? 1/(icons.length-1) : 0;

    const valuechange=(newValue, prevValue)=>{
        p.value = getVal(newValue,dp)
        if(p.l) {p.l.setText(p.value).layout();}
        if(p.i) {p.i.setIcon(getIcon(newValue));}
        // 判斷prevValue，避免create時，呼叫onchange
        if(prevValue!==undefined) {onchange?.(p.value)}
    }
    const getVal=(value,dp=0)=>{
        let f = Math.pow(10,dp);
        let v = min+value*(max-min);
        return Math.round(v*f)/f;
    }

    const getIcon=(value)=>{
        let i = gap===0 ? 0 : Math.round(value/gap);
        return icons[i];
    }

    const p = uPanel(scene,{width:width,space:space});

    switch(style)
    {
        case UI.SLIDER.NV:
            if(icon){p.i=uIconText.call(p,scene,{icon:icons[0],fontSize:C.fSize});}
            p.s=uSliderBase.call(p,scene,{gap:gap,
                                    ext:{proportion:1},onchange:valuechange})
            break;
        case UI.SLIDER.VR:
            if(icon){p.i=uIconText.call(p,scene,{icon:icons[0],fontSize:C.fSize});}
            p.s=uSliderBase.call(p,scene,{gap:gap,
                                    ext:{proportion:1},onchange:valuechange})
            p.l=uLabel.call(p,scene,{text:{text:0,align:'center',ext:{proportion:1}},bg:bg,width:C.w,height:C.h})
            break;
        case UI.SLIDER.VL:
            p.l=uLabel.call(p,scene,{text:{text:0,align:'center',ext:{proportion:1}},bg:bg,width:C.w,height:C.h})
            p.s=uSliderBase.call(p,scene,{gap:gap,
                                    ext:{proportion:1},onchange:valuechange})
            if(icon){p.i=uIconText.call(p,scene,{icon:icons[0],fontSize:C.fSize});}
            break;
    }
    
    if(this&&this.add) {this.add(p,ext);}

    // 操作介面
    p.setRange = (vmin,vmax,value)=>{
        min=vmin; max=vmax;
        if(value)
        {
            value = Utility.clamp(value,min,max);
            p.s.setValue((value-min)/(max-min));
            p.value=value;   
        }
        else
        {
            p.s.setValue(0);
            p.value=min;
        }
        p.l?.setText(p.value)?.layout();
        return p;
    }

    p.setValue = (val)=>{p.s.setValue(val); return p;}

    return p;
    
}

export function uDropdownBase(scene,config={})
{
    const { 
        text='---',
        options=[{text:'中文',value:'zh-TW'},{text:'English',value:'en'}],
        align='center',
        ext,
        onchange,
        multi=false,
        width=200,
        maxItems=10,
    }=config;

    let _menu=null,_cover=null,_scroll=null,_btns=[],_val;

    const parseOpt=(value)=>{
        if(!multi) {return value;}
        const opt={text:'', value:0};
        _btns.forEach((child)=>{
            if(child.value)
            {
                opt.value|=child.opt.value;
                opt.text+=child.opt.text+';';
            }
        })
        return opt;
    }

    const setValue=(opt)=>{
        dd._text.setText(opt.text===''?'---':opt.text);
        onchange?.(opt.value);
        if(!multi) {toggle();}
        return dd;
    }

    const setAll=(on)=>{
        _btns.forEach((child)=>{child.setValue(on)})
        const opt=parseOpt();
        setValue(opt);
    }

    const toggle=()=>{
        if(_menu)
        {
            if(_menu.visible)
            {
                _menu.hide();
                _cover.visible=false;
                _scroll?.mouseWheel(false);
            }
            else
            {
                _menu.show().repos();
                _cover.visible=true;
                _scroll?.mouseWheel(true);
            }
        }
    }

    const remove=()=>{
        _scroll?.mouseWheel(false);
        _menu?.destroy();
        _cover?.destroy();
        _menu=null;
        _cover=null;
        _scroll=null;
        _btns=[];
    }

    const repos=function(){if(this.bottom>GM.h){this.y-=(this.bottom-GM.h);}}

    const create=(btn)=>{
        // 1) create Cover
        _cover = uRect(scene,{x:0,y:0,width:GM.w,height:GM.h,
                        color:GM.COLOR.GRAY,alpha:0.1,
                        interactive:true,onup:toggle}).setOrigin(0);
        
        // 2) create Menu
        _menu = uPanel(scene,{x:btn.left,y:btn.bottom,
                        width:btn.width,
                        orientation:'y',
                        bg:UI.BG.DARK_BORDER,
                        space:UI.SPACE.LRTB_5})
                        .setOrigin(0)
        _menu.repos = repos;

        // 3) add options（超過 maxItems 改放進捲動清單）
        const addOpt = (opt)=>{
            const btn=uButton(scene,{
                                    text:opt.text,
                                    style:multi?UI.BTN.CHECK:UI.BTN.OPTION,
                                    onclick:(btn)=>{setValue(parseOpt(btn.opt));}})
            btn.opt=opt;
            if(multi) {btn.setValue((_val&opt.value)===opt.value);}
            return btn;
        }

        let list = _menu;
        if(options.length > maxItems)
        {
            // 捲動清單的感應區要排在選項底下，所以先量高度、建清單，再建選項
            const probe = addOpt(options[0]);
            const h = probe.layout().height;
            probe.destroy();
            _scroll = list = uScroll.call(_menu,scene,{width:btn.width, height:h*maxItems, bg:{}, space:{}});
            _scroll.mouseWheel(true);
        }
        _btns = options.map(addOpt);
        _btns.forEach((b)=>{list.add(b,{expand:true});})

        if(multi)
        {
            uDiv.call(_menu,scene)
            uButton.call(_menu,scene,{text:'clear'.lab(),
                                    style:UI.BTN.OPTION,
                                    ext:{expand:true},
                                    onclick:()=>setAll(false)})
            uButton.call(_menu,scene,{text:'select_all'.lab(),
                                    style:UI.BTN.OPTION,
                                    ext:{expand:true},
                                    onclick:()=>setAll(true)})
        }

        // 4) layout
        _menu.layout().repos();
    }

    const onclick=(btn)=>{
        if(_menu===null) {create(btn);}
        else {toggle();}
    }

    const dd = uButton(scene,{text:{text:text,fixedWidth:width,align:align},
                                style:UI.BTN.DROP,
                                onclick:onclick});
    dd.once('destroy', remove);
    if(this&&this.add) {this.add(dd,ext);}


    // 操作介面
    dd.setValue=(value)=>{
        _val=value;
        let option;
        if(multi)
        {
            option={text:'',value:value};
            options.forEach((opt)=>{
                if((value&opt.value)===opt.value)
                {
                    option.text+=opt.text+';';
                }
            })
        }
        else
        {
            option = options.find(item => item.value === value);
        }
        setValue(option);
        return dd;
    }

    return dd;
}

export function uDropdown(scene,config={})
{
    const {
        title,
        width,
        ext={expand:true},
        ...cfg
    }=config;

    let bbc,wid=width
    const p = uPanel(scene,{width:width,space:{item:10}});
    if(title) 
    {
        bbc=uIconText.call(p,scene,{icon:title,fontSize:40})
        if(wid) {wid-=bbc.width;}
    }

    const ddb = uDropdownBase.call(p,scene,{width:wid,...cfg,ext:{proportion:1}});

    if(this&&this.add) {this.add(p,ext)}

    // 操作介面
    p.setValue=(v)=>{ddb.setValue(v); return p;}

    return p;
}

export function uInput(scene, config={})
{
    const{
        width=100,
        height=36,
        bg=UI.BG.DARK,
        btn=true,
        onclick,
        onenter,
    }=config;
    
    const p = uPanel(scene)
    
    const input = uLabel.call(p,scene,{bg:bg,
                                text:{fixedWidth:width, 
                                        fixedHeight:height, 
                                        valign:'center'}})
    input.setInteractive()
        .on('pointerdown', function () {
            const config = {
                enterClose: btn?false:true,
                onTextChanged: (textObject, text) =>{textObject.text=text;},
                onClose: (textObject) => {onenter?.(textObject.text);}
            }
            scene.rexUI.edit(input._text, config);
        });

    if(btn)
    {
        p.addSpace();
        uButton.call(p, scene,{text:'submit'.lab(),
                                onclick: ()=>{
                                    onclick?.(p.getValue());
                                    p.clearInput();
                        }});
    }

    if(this&&this.add) {this.add(p,config.ext);}

    // 提供外界操作
    p.clearInput = ()=>{input._text.setText('');};
    p.getValue = ()=>{return input._text.text;};
    p.setValue = (value)=>{return input._text.text=value;};

    return p;
}

export function uFold(scene,config={})
{
    const {
        title='Title', 
        color=UI.TXT.GOLD, 
        prefix=true, 
        indent=0,//GM.FONT_SIZE,
        fontSize=GM.FONT_SIZE,
        ext={expand:true}
    } = config;

    const p = uPanel(scene,{orientation:'y'});

    const _btn = uButton.call(p,scene,{
                    text: {text:`[b]${title}[/b]`,color:color,fontSize:fontSize},
                    ext: {align:'left',expand:true},
                    style: UI.BTN.FOLD,
                    prefix: prefix,
                    onclick: (btn)=>{
                                    if(btn.value) {_content.show();}
                                    else {_content.hide();}
                                    config.onclick?.(btn);
                    }});

    const _content = uPanel.call(p,scene,{
                        orientation:'y',
                        ext:{expand:true,padding:{left:indent}}})
                    .hide();

    if(this&&this.add) {this.add(p,ext);}

    // 操作介面    
    p.addItem = (item,config)=>{
        config=config??{align:'left'};
        _content.add(item,config); return p;
    }

    p.clearAll = ()=>{_content.removeAll(true); return p;}

    p.getChildren = ()=>{return _content.getChildren();}

    p.fold = ()=>{_btn.setValue(true); _btn.emit('pointerup');}
    p.unfold = ()=>{_btn.setValue(false); _btn.emit('pointerup');}

    
    return p;
}

export function uGroup(scene,config={})
{
    const {
        title='Title',
        color=UI.TXT.GOLD,
        indent=0,
        fontSize=GM.FONT_SIZE,
        divider=true,
        ext={expand:true}
    } = config;

    const p = uPanel(scene,{orientation:'y'});

    uBbc.call(p,scene,{
                text: `[b]${title}[/b]`,
                color: color,
                fontSize: fontSize,
                ext: {align:'left',expand:true,padding:{top:10}},
            });

    if(divider) {uDiv.call(p,scene,{ext:{expand:true,padding:{top:0,bottom:10}}});}

    const _content = uPanel.call(p,scene,{
                        orientation:'y',
                        ext:{expand:true,padding:{left:indent}}})

    if(this&&this.add) {this.add(p,ext);}

    // 操作介面    
    p.addItem = (item,config)=>{
        config=config??{align:'left'};
        _content.add(item,config); 
        return p;
    }

    p.clearAll = ()=>{_content.removeAll(true); return p;}
    p.getChildren = ()=>{return _content.getChildren();}    
    
    return p;
}
