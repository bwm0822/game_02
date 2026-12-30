// 合成音效（anim.json 的 sfx、fx.json 的 zone.sfx、GM.SFX、ability.json 的 meteor／nova）：node scripts/sfx.mjs [key…] → public/assets/audios/sfx/<key>.wav
// 全部是濾過的雜訊＋短粒子聲，亂數種子固定（重跑內容一樣）；要調聲音改下面 SFX 的數字再重跑
import fs from 'fs';

const RATE = 22050, OUT = 'public/assets/audios/sfx';

function rng(seed)
{
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 帶通（RBJ biquad）；f 可以是 (秒)=>Hz，掃頻用
function band(src, f, q)
{
    const out = new Float32Array(src.length), at = typeof f === 'function' ? f : () => f;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < src.length; i++)
    {
        const w = 2 * Math.PI * at(i / RATE) / RATE, al = Math.sin(w) / (2 * q), a0 = 1 + al;
        const y = (al * src[i] - al * x2 + 2 * Math.cos(w) * y1 - (1 - al) * y2) / a0;
        [x2, x1, y2, y1] = [x1, src[i], y1, y];
        out[i] = y;
    }
    return out;
}

const noise = (sec, r) => Float32Array.from({length: Math.round(sec * RATE)}, () => r() * 2 - 1);
const env = (t, sec, a, d) => Math.min(1, t / a, Math.max(0, (sec - t) / d));

// 很短、快速衰減的正弦：水滴（往上滑）、種子落地（高頻）
function blip(out, at, {f, up = 0, len, v})
{
    let ph = 0;
    for (let i = 0, n = len * RATE, s = Math.round(at * RATE); i < n && s + i < out.length; i++)
    {
        const u = i / n;
        ph += 2 * Math.PI * f * (1 + up * u) / RATE;
        out[s + i] += Math.sin(ph) * v * Math.exp(-5 * u) * Math.min(1, i / 8);
    }
}

function impact(r, {f, sec, d, rocks})
{
    const n = noise(sec, r), low = band(n, t => 110 + 420 * Math.exp(-t * 16), 0.7), hiss = band(n, 1500, 0.6);
    const out = low.map((v, i) => {const t = i / RATE; return (v * 1.6 * Math.exp(-t * d) + hiss[i] * 0.35 * Math.exp(-t * d * 2.2)) * Math.min(1, t / 0.004) * env(t, sec, 0.001, 0.2);});
    blip(out, 0, {f, up: -0.45, len: 0.42, v: 0.95});
    for (let k = 0; k < rocks; k++) blip(out, 0.12 + r() * (sec - 0.3), {f: 260 + r() * 700, up: -0.3, len: 0.012 + r() * 0.02, v: 0.03 + r() * 0.08});
    return out;
}

const SFX = {
    // 澆水：細水聲＋水滴
    pour(r)
    {
        const sec = 0.65, n = noise(sec, r), hi = band(n, 3200, 0.8), lo = band(n, 900, 1.2);
        const out = hi.map((v, i) => {const t = i / RATE; return (v * 0.6 + lo[i] * 0.4) * env(t, sec, 0.05, 0.25) * (0.85 + 0.15 * Math.sin(2 * Math.PI * 11 * t));});
        for (let t = 0.05; t < sec - 0.1; t += 0.02 + r() * 0.035) blip(out, t, {f: 700 + r() * 1100, up: 0.6, len: 0.03, v: 0.12 + r() * 0.12});
        return out;
    },
    // 播種：抖一下袋子＋一小撮種子落下（動畫抖兩下＝播兩次）
    sow(r)
    {
        const sec = 0.28, out = band(noise(sec, r), 4500, 1).map((v, i) => v * 0.7 * Math.exp(-i / RATE * 22) * Math.min(1, i / 60));
        for (let k = 0; k < 22; k++) blip(out, 0.02 + r() * 0.2, {f: 2600 + r() * 2800, len: 0.008 + r() * 0.008, v: 0.08 + r() * 0.2});
        return out;
    },
    // 收成：抓住葉子沙沙兩下＋拔出來「啵」
    reap(r)
    {
        const sec = 0.4, n = noise(sec, r), leaf = band(n, 3800, 0.8);
        const puff = (t, at, d) => t < at ? 0 : Math.min(1, (t - at) / 0.01) * Math.exp(-(t - at) / d);
        const out = leaf.map((v, i) => {const t = i / RATE; return v * (0.5 * puff(t, 0, 0.04) + 0.8 * puff(t, 0.07, 0.07)) * (r() < 0.6 ? 1 : 0.4);});
        blip(out, 0.06, {f: 170, up: 1.6, len: 0.09, v: 0.8});
        return out;
    },
    // 施肥：低沉的「唰」，頻率先升後降
    fert(r)
    {
        const sec = 0.6, n = noise(sec, r), body = band(n, t => 700 + 1100 * Math.sin(Math.PI * t / sec), 0.9), grain = band(n, 3000, 1);
        return body.map((v, i) => {const t = i / RATE; return (v + grain[i] * 0.25 * (r() < 0.5 ? 1 : 0.3)) * Math.sin(Math.PI * t / sec) ** 1.3;});
    },
    // 放魚：噗通一聲＋濺起的水花、幾顆水滴
    splash(r)
    {
        const sec = 0.5, n = noise(sec, r), hi = band(n, 2600, 0.7), lo = band(n, 700, 1);
        const out = hi.map((v, i) => {const t = i / RATE; return (v * 0.5 * Math.exp(-t * 11) + lo[i] * 0.6 * Math.exp(-t * 16)) * Math.min(1, t / 0.012);});
        blip(out, 0, {f: 260, up: 1.2, len: 0.12, v: 0.7});
        for (let k = 0; k < 7; k++) blip(out, 0.12 + r() * 0.28, {f: 800 + r() * 1000, up: 0.6, len: 0.03, v: 0.08 + r() * 0.12});
        return out;
    },
    // 拋竿：竿子劃過空氣「咻」，頻率衝上去再掉下來
    'fish-cast'(r)
    {
        const sec = 0.32, n = noise(sec, r), hi = band(n, t => 900 + 2600 * Math.sin(Math.PI * Math.min(1, t / sec)) ** 2, 1.6);
        return hi.map((v, i) => v * Math.sin(Math.PI * Math.min(1, i / RATE / sec)) ** 2.5);
    },
    // 浮標落水：小小一聲「咕」
    'fish-plop'(r)
    {
        const sec = 0.22, out = band(noise(sec, r), 2200, 0.9).map((v, i) => v * 0.15 * Math.exp(-i / RATE * 30));
        blip(out, 0, {f: 330, up: 1.5, len: 0.1, v: 0.8});
        blip(out, 0.09, {f: 620, up: 0.8, len: 0.05, v: 0.25});
        return out;
    },
    // 咬鉤：魚拉著線在水面拍兩三下
    'fish-tug'(r)
    {
        const sec = 0.6, hits = [0, 0.17, 0.31], out = band(noise(sec, r), 1500, 0.8);
        out.forEach((v, i) => {const t = i / RATE; out[i] = v * 0.7 * hits.reduce((s, h) => s + (t < h ? 0 : Math.min(1, (t - h) / 0.01) * Math.exp(-(t - h) * 22)), 0);});
        hits.forEach(h => blip(out, h, {f: 240, up: 0.9, len: 0.09, v: 0.5}));
        return out;
    },
    // 收竿捲線：棘輪喀喀喀，越轉越快
    'fish-reel'(r)
    {
        const sec = 0.45, out = band(noise(sec, r), 3000, 1).map((v, i) => v * 0.05 * env(i / RATE, sec, 0.05, 0.15));
        for (let t = 0, gap = 0.038; t < sec - 0.04; t += gap, gap = Math.max(0.018, gap * 0.94)) blip(out, t, {f: 1900 + r() * 500, len: 0.012, v: 0.5 + r() * 0.15});
        return out;
    },
    // 暴風雪出場：一陣呼嘯，頻率衝上去再掉下來
    'gale-in'(r)
    {
        const sec = 1.3, n = noise(sec, r), up = t => Math.sin(Math.PI * Math.min(1, t / sec) ** 0.7);
        const body = band(n, t => 260 + 620 * up(t), 1.4), howl = band(n, t => 500 + 900 * up(t), 9), hiss = band(n, 3600, 0.7);
        return body.map((v, i) => {const t = i / RATE; return (v + howl[i] * 1.6 + hiss[i] * 0.12) * env(t, sec, 0.25, 0.7);});
    },
    // 暴風雪的低聲循環：起伏的週期整除長度＋頭尾交疊，接起來聽不出縫
    gale(r)
    {
        const sec = 5, lap = 0.6, w = (t, k, p) => Math.sin(2 * Math.PI * k * t / sec + p);
        const n = noise(sec + lap, r), body = band(n, t => 330 + 90 * w(t, 1, 0) + 50 * w(t, 3, 1), 1), howl = band(n, t => 640 + 160 * w(t, 2, 2), 8);
        const all = body.map((v, i) => {const t = i / RATE; return (v + howl[i] * (0.7 + 0.5 * w(t, 1, 3))) * (0.85 + 0.15 * w(t, 2, 0));});
        const len = Math.round(sec * RATE), m = Math.round(lap * RATE), out = all.slice(0, len);
        for (let i = 0; i < m; i++) {const k = i / m; out[i] = all[i] * Math.sqrt(k) + all[len + i] * Math.sqrt(1 - k);}
        return out;
    },
    // 火牆出場：轟一聲＝低頻先炸開，火聲跟著衝上去再散掉
    'flame-in'(r)
    {
        const sec = 0.95, n = noise(sec, r), up = t => Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.12) * 4.2);
        const body = band(n, t => 170 + 520 * up(t), 0.8), hiss = band(n, 2400, 0.7);
        const out = body.map((v, i) => {const t = i / RATE; return (v * 1.4 + hiss[i] * 0.22) * up(t) * env(t, sec, 0.01, 0.3);});
        blip(out, 0.02, {f: 95, up: -0.5, len: 0.3, v: 0.5});
        return out;
    },
    // 火牆的循環：低低的火聲＋疏密不一的劈啪；頭尾交疊接起來聽不出縫
    flame(r)
    {
        const sec = 5, lap = 0.5, w = (t, k, p) => Math.sin(2 * Math.PI * k * t / sec + p);
        const n = noise(sec + lap, r), low = band(n, t => 210 + 40 * w(t, 2, 0), 0.7), hiss = band(n, 1700, 0.6);
        const all = low.map((v, i) => {const t = i / RATE; return (v + hiss[i] * 0.16) * (0.8 + 0.12 * w(t, 3, 1) + 0.08 * w(t, 7, 2)) * 0.8;});
        const len = Math.round(sec * RATE), m = Math.round(lap * RATE), out = all.slice(0, len);
        for (let i = 0; i < m; i++) {const k = i / m; out[i] = all[i] * Math.sqrt(k) + all[len + i] * Math.sqrt(1 - k);}
        const pop = (at, v) => {for (let i = 0, s = Math.round(at * RATE), d = 40 + r() * 130; i < d * 4 && s + i < len; i++) out[s + i] += (r() * 2 - 1) * v * Math.exp(-i / d);};
        for (let t = 0.05; t < sec - 0.1; t += 0.03 + r() ** 2 * 0.35) pop(t, 0.12 + r() ** 3 * 0.6);
        return out;
    },
    // 流星雨落下：一段呼嘯，頻率一路往下掉、越近越大聲
    'meteor-fall'(r)
    {
        const sec = 1.7, n = noise(sec, r), down = t => Math.max(0, 1 - t / sec);
        const body = band(n, t => 240 + 900 * down(t) ** 1.4, 1.3), howl = band(n, t => 420 + 1500 * down(t) ** 1.2, 11);
        return body.map((v, i) => {const t = i / RATE; return (v + howl[i] * 1.3) * (0.35 + 0.65 * Math.min(1, t / 0.9)) * env(t, sec, 0.12, 0.6);});
    },
    // 隕石砸地：低低一聲悶爆＋碎石落下；兩種隨機放
    'meteor-hit-1': r => impact(r, {f: 78, sec: 0.8, d: 6.5, rocks: 16}),
    'meteor-hit-2': r => impact(r, {f: 62, sec: 0.95, d: 5, rocks: 24}),
    // 燃燒術聚氣：往上揚的吸氣聲，越來越大聲再突然收掉
    'nova-in'(r)
    {
        const sec = 0.32, n = noise(sec, r), body = band(n, t => 380 + 2300 * (t / sec) ** 2, 1.5);
        return body.map((v, i) => {const t = i / RATE; return v * (t / sec) ** 1.8 * env(t, sec, 0.01, 0.025);});
    },
    // 燃燒術爆開：低低的悶爆，接著火焰「呼」地往外散、越遠越悶
    nova(r)
    {
        const sec = 1.05, n = noise(sec, r), low = band(n, t => 95 + 380 * Math.exp(-t * 14), 0.7);
        const sweep = band(n, t => 260 + 900 * Math.exp(-Math.abs(t - 0.2) * 5), 0.9), hiss = band(n, 2600, 0.7);
        const out = low.map((v, i) => {const t = i / RATE, w = Math.min(1, t / 0.18) * Math.exp(-Math.max(0, t - 0.18) * 4.5); return (v * 1.6 * Math.exp(-t * 7) + (sweep[i] * 0.9 + hiss[i] * 0.14) * w) * env(t, sec, 0.003, 0.3);});
        blip(out, 0, {f: 72, up: -0.5, len: 0.45, v: 0.9});
        return out;
    },
};

function wav(data, peak = 0.6)
{
    const max = data.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6), b = Buffer.alloc(44 + data.length * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + data.length * 2, 4); b.write('WAVEfmt ', 8);
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
    b.write('data', 36); b.writeUInt32LE(data.length * 2, 40);
    data.forEach((v, i) => b.writeInt16LE(Math.round(v / max * peak * 32767), 44 + i * 2));
    return b;
}

fs.mkdirSync(OUT, {recursive: true});
const want = process.argv.slice(2);
for (const [i, [key, fn]] of Object.entries(SFX).entries())
{
    if (want.length && !want.includes(key)) continue;
    const data = fn(rng(1000 + i)), rms = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length) / data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    fs.writeFileSync(`${OUT}/${key}.wav`, wav(data));
    console.log(`${key}.wav　${(data.length / RATE).toFixed(2)} 秒　rms/峰值 ${rms.toFixed(2)}`);
}
