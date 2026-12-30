import {GM} from '../core/setting.js'

// UI 皮膚：九宮格圖(textures/ui/skin-*.png，scripts/uiskin.mjs 畫的)，b＝不變形的邊寬、tile＝中間重複鋪(不寫＝拉伸)
// 背景設定寫 skin:'<名字>' 就用(UI.BG 的名字都帶了)，圖沒載到退回純色 roundRectangle
export const SKIN = {
    panel:       {img:'skin-panel', b:24, tile:true},   // 面板：木框＋鉚釘＋皮革底
    popup:       {img:'skin-popup', b:9},               // 資訊框、右鍵選單、訊息
    page:        {img:'skin-page', b:9},                // 面板裡的內容頁
    inset:       {img:'skin-inset', b:9},               // 更深的凹槽：清單、捲軸
    frame:       {img:'skin-frame', b:9},               // 只有框
    btn:         {img:'skin-btn', b:10},
    'btn-over':  {img:'skin-btn-over', b:10},
    bar:         {img:'skin-bar', b:4},                 // 進度條外框(中間透明，蓋在條上面)
    slot:        {img:'skin-slot', b:9},
    'slot-over': {img:'skin-slot-over', b:9},
    'slot-drag': {img:'skin-slot-drag', b:9},
    'slot-bad':  {img:'skin-slot-bad', b:9},
    'slot-off':  {img:'skin-slot-off', b:9},
    'slot-sel':  {img:'skin-slot-sel', b:9},
};

const SLOT = {
    [GM.COLOR.SLOT_OVER]: 'slot-over',
    [GM.COLOR.SLOT_DRAG]: 'slot-drag',
    [GM.COLOR.SLOT_INVALID]: 'slot-bad',
    [GM.COLOR.SLOT_DISABLE]: 'slot-off',
    [GM.COLOR.SLOT_TRADE]: 'slot-off',
};

// 道具格的狀態色(GM.COLOR.SLOT_*) → 皮膚名
export const slotSkin = (color)=>SLOT[color] ?? 'slot';

const cut = (b)=>[b, undefined, b];

export function skinRect(scene, {skin, x=0, y=0, width=0, height=0, alpha})
{
    const s = SKIN[skin];
    if(!s || !scene.textures.exists(s.img)) {return null;}

    const mode = s.tile ? 1 : 0;
    const r = scene.rexUI.add.ninePatch2({x, y, width:width || 1, height:height || 1, key:s.img,
                                          columns:cut(s.b), rows:cut(s.b), stretchMode:{edge:mode, internal:mode}});
    // rexUI 的 Sizer 會寫 minWidth／minHeight，NinePatch 的只有 getter
    Object.defineProperty(r, 'minWidth', {value:width, writable:true, configurable:true});
    Object.defineProperty(r, 'minHeight', {value:height, writable:true, configurable:true});
    if(alpha !== undefined) {r.setAlpha(alpha);}

    r.skin = skin;
    r.setSkin = (name)=>{
        if(name === r.skin) {return r;}
        r.skin = name;
        r.setBaseTexture(SKIN[name].img, undefined, cut(SKIN[name].b), cut(SKIN[name].b));
        r.updateTexture();
        return r;
    };
    return r;
}
