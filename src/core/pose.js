// 武器動畫(anim.json)的姿勢數學(純函式、不碰 Phaser)：COM_Anim 用 tween 推時間，tools/fit 用滑桿推，兩邊算出來一樣
// 座標都是 rig 本地(面向右，rig＝body 的 x/y/a，見 equip.js 的 rigOf)，面向左時 shape 已鏡像；姿勢是拿武器那隻手的手腕節點(equip.hand，空手／沒寫＝wristF 前手腕，弓＝wristB 後手腕，見 equip.js 的 handOf)的 {x, y, angle}，手、武器、手套掛在上面一起動，待機＝body 的那個支點（位置＋靜止角度 a），影格是絕對姿勢，前後手共用
// anim: {follow, pivot:{x,y}, ready, hit, back, hold, keys:[{t, x, y, a, ease, path}], otherKeys?:[同 keys], fx?:[{particle, from?, to?}], sfx?:[{key, from?}]}，t/ready/hit/back/from/to 單位 ms
// otherKeys＝另一隻手(不拿武器那隻)的影格，同樣是 rig 座標、follow 一樣繞 pivot 轉；沒寫＝另一隻手不動。兩條各自成一條 track，end 取兩條最晚的那格

export const BACK_EASE = 'Quad.Out';

// 普攻動畫：武器 item.json 的 anim，沒寫就照近戰／遠程退回預設；item 也可以是 root.total(有 type/anim)
export const DEFAULT_ANIM = {melee:'chop', ranged:'aim'};
export const weaponAnim = (item)=>item?.anim ?? DEFAULT_ANIM[item?.type==='ranged' ? 'ranged' : 'melee'];

const rad = (deg)=>deg*Math.PI/180;
const deg = (r)=>r*180/Math.PI;
const lerp = (a, b, t)=>a + (b - a)*t;

// 曲線名稱跟公式照 Phaser.Math.Easing，fx.json(直接給 Phaser tween)跟 anim.json 共用同一份清單
const pow = (p)=>({In:(t)=>t**p, Out:(t)=>1 - (1 - t)**p, InOut:(t)=>t<0.5 ? (2*t)**p/2 : 1 - (2 - 2*t)**p/2});
const bounceOut = (t)=>
{
    if(t < 1/2.75) {return 7.5625*t*t;}
    if(t < 2/2.75) {t -= 1.5/2.75; return 7.5625*t*t + 0.75;}
    if(t < 2.5/2.75) {t -= 2.25/2.75; return 7.5625*t*t + 0.9375;}
    t -= 2.625/2.75; return 7.5625*t*t + 0.984375;
};
const BK = 1.70158, BK2 = BK*1.525, EP = 0.1, ES = EP/4;
const elastic = (t)=>Math.sin((t - ES)*2*Math.PI/EP);
const FAMILY = {
    Quad: pow(2), Cubic: pow(3), Quart: pow(4), Quint: pow(5),
    Sine: {In:(t)=>1 - Math.cos(t*Math.PI/2), Out:(t)=>Math.sin(t*Math.PI/2), InOut:(t)=>(1 - Math.cos(Math.PI*t))/2},
    Expo: {In:(t)=>2**(10*(t - 1)) - 0.001, Out:(t)=>1 - 2**(-10*t),
        InOut:(t)=>t<0.5 ? 2**(10*(2*t - 1))/2 : (2 - 2**(-10*(2*t - 1)))/2},
    Circ: {In:(t)=>1 - Math.sqrt(1 - t*t), Out:(t)=>Math.sqrt(1 - (t - 1)**2),
        InOut:(t)=>t<0.5 ? (1 - Math.sqrt(1 - 4*t*t))/2 : (Math.sqrt(1 - (2*t - 2)**2) + 1)/2},
    Back: {In:(t)=>t*t*((BK + 1)*t - BK), Out:(t)=>(t - 1)**2*((BK + 1)*(t - 1) + BK) + 1,
        InOut:(t)=>t<0.5 ? (2*t)**2*((BK2 + 1)*2*t - BK2)/2 : ((2*t - 2)**2*((BK2 + 1)*(2*t - 2) + BK2) + 2)/2},
    Elastic: {In:(t)=>t<=0 || t>=1 ? t : -(2**(10*(t - 1))*elastic(t - 1)),
        Out:(t)=>t<=0 || t>=1 ? t : 2**(-10*t)*elastic(t) + 1,
        InOut:(t)=>t<=0 || t>=1 ? t : t<0.5 ? -(2**(10*(2*t - 1))*elastic(2*t - 1))/2 : 2**(-10*(2*t - 1))*elastic(2*t - 1)/2 + 1},
    Bounce: {In:(t)=>1 - bounceOut(1 - t), Out:bounceOut, InOut:(t)=>t<0.5 ? (1 - bounceOut(1 - 2*t))/2 : (bounceOut(2*t - 1) + 1)/2},
};
const linear = (t)=>t;
export const EASE = {
    Linear: linear, Stepped: (t)=>t<=0 ? 0 : 1,
    Power0: linear, Power1: FAMILY.Quad.Out, Power2: FAMILY.Cubic.Out, Power3: FAMILY.Quart.Out, Power4: FAMILY.Quint.Out,
    ...Object.fromEntries(Object.entries(FAMILY).flatMap(([n, f])=>Object.entries(f).map(([d, fn])=>[`${n}.${d}`, fn]))),
};

// 同 Phaser.Math.Angle.ShortestBetween：b-a 換到 [-180, 180)
export function shortest(a, b)
{
    const d = b - a;
    if(d===0) {return 0;}
    return d - Math.floor((d + 180)/360)*360;
}

// 目標方向(度)；sign 是 shape.scaleX 的正負
export const dirTo = (dx, dy, sign=1)=>Math.atan2(dy, dx*sign)*180/Math.PI;

export const animEnd = (anim)=>Math.max(anim.keys.at(-1)?.t ?? 0, anim.otherKeys?.at(-1)?.t ?? 0);

// anim.fx：[{particle, from?, to?}]＝動畫期間從動的那隻手上道具的噴發點(equip.tip，空手＝手腕)噴粒子；
// from 沒寫＝hit、to 沒寫＝end(開始收回)，hold 動畫沒寫 to＝噴到放開(anim_end)；到 to 停止發射(噴出去的落完)，burst 只在 from 噴一次
export function animFx(anim)
{
    const end = animEnd(anim), hit = anim.hit ?? end;
    return (anim.fx ?? []).map((f, src)=>({particle:f?.particle, from:f?.from ?? hit, to:f?.to ?? end, release:f?.to==null && !!anim.hold, src}))
                          .filter((f)=>f.particle);
}

// anim.sfx：[{key, from?}]＝時間軸到 from(沒寫＝hit)播一次音效 audios/sfx/<key>.wav；動畫被打斷就停，正常播完讓尾音放完
export function animSfx(anim)
{
    const hit = anim.hit ?? animEnd(anim);
    return (anim.sfx ?? []).map((s)=>({key:s?.key, from:s?.from ?? hit})).filter((s)=>s.key);
}

// 把動畫攤成一串影格：第 0 格是 from(當下姿勢)，最後補一格收回 rest；follow 的影格繞 pivot 轉 dir 度
// 進第一格跟收回用最短角度(兩端不是編輯出來的姿勢)，中間影格照數字 lerp，所以轉向由數字決定
// list＝要攤的影格(另一隻手傳 anim.otherKeys)；比 end 早結束的那條補一格停在最後姿勢等到 end
export function animTrack(anim, from, rest=from, dir=0, list=anim.keys)
{
    const pivot = anim.pivot ?? {x:0, y:0};
    const rot = anim.follow ? dir : 0;
    const [c, s] = [Math.cos(rad(rot)), Math.sin(rad(rot))];
    const keys = list.map((k)=>{
        const [dx, dy] = [k.x - pivot.x, k.y - pivot.y];
        return {t:k.t, x:pivot.x + dx*c - dy*s, y:pivot.y + dx*s + dy*c, angle:k.a + rot, ease:k.ease, path:k.path};
    });
    if(keys.length)
    {
        const off = from.angle + shortest(from.angle, keys[0].angle) - keys[0].angle;
        keys.forEach((k)=>{k.angle += off;});
    }
    const end = animEnd(anim), last = keys.at(-1);
    if(last && last.t < end) {keys.push({t:end, x:last.x, y:last.y, angle:last.angle, wait:true});}
    const track = {pivot, end, frames:[{t:0, x:from.x, y:from.y, angle:from.angle}, ...keys, {t:end + (anim.back ?? 0), ease:BACK_EASE}]};
    return setRest(track, rest);
}

// 改收回的姿勢(播到一半換了武器，手腕的靜止位置變了)
export function setRest(track, rest)
{
    const [last, back] = [track.frames.at(-2), track.frames.at(-1)];
    Object.assign(back, {x:rest.x, y:rest.y, angle:last.angle + shortest(last.angle, rest.angle)});
    return track;
}

export const trackEnd = (track)=>track.frames.at(-1).t;

// arc：握把繞 pivot 做極座標補間，繞的方向跟武器角度變化同向(角度沒變就走最短)
function arcAt(p, k0, k1, e)
{
    const a0 = deg(Math.atan2(k0.y - p.y, k0.x - p.x));
    let d = shortest(a0, deg(Math.atan2(k1.y - p.y, k1.x - p.x)));
    const turn = k1.angle - k0.angle;
    if(turn>0 && d<0) {d += 360;}
    else if(turn<0 && d>0) {d -= 360;}
    const r = lerp(Math.hypot(k0.x - p.x, k0.y - p.y), Math.hypot(k1.x - p.x, k1.y - p.y), e);
    const a = rad(a0 + d*e);
    return {x:p.x + Math.cos(a)*r, y:p.y + Math.sin(a)*r};
}

export function poseAt(track, ms)
{
    const fs = track.frames;
    let i = 1;
    while(i < fs.length - 1 && ms > fs[i].t) {i++;}
    const [k0, k1] = [fs[i-1], fs[i]];
    const u = k1.t > k0.t ? Math.min(1, Math.max(0, (ms - k0.t)/(k1.t - k0.t))) : 1;
    const e = (EASE[k1.ease] ?? EASE.Linear)(u);
    const pos = k1.path==='arc' ? arcAt(track.pivot, k0, k1, e) : {x:lerp(k0.x, k1.x, e), y:lerp(k0.y, k1.y, e)};
    return {...pos, angle:lerp(k0.angle, k1.angle, e)};
}
