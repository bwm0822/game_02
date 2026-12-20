// 睡覺／訂房的時間規則（純函式，docs/sleep.md）；時間都是絕對分鐘（TimeSystem.toTotalMinutes）
export const DAY = 1440;
export const MAX_SLEEP = DAY;       // 最多睡多久
const SNAP = 30;                    // 起床時刻對齊半小時
const MIN_SLEEP = 10;               // 離現在太近的整點不列
const MORNING = 6 * 60;             // 晚上睡覺預設睡到幾點；在這之前訂房算前一晚
const NAP = 60;                     // 白天預設小睡多久
const CHECKOUT = 12 * 60;           // 退房時間

// 能選的起床時刻：對齊半小時的每一格＋最後一格（剛好 24 小時後／退房時間 limit）
export function wakeTimes(now, limit = Infinity)
{
    const end = Math.min(now + MAX_SLEEP, limit);
    const out = [];
    for(let t = Math.ceil((now + MIN_SLEEP) / SNAP) * SNAP; t < end; t += SNAP) {out.push(t);}
    out.push(end);
    return out;
}

export const nearest = (times, t)=>times.reduce((a, b)=>Math.abs(b - t) < Math.abs(a - t) ? b : a);

// 預設：18:00～5:00 睡到早上 6:00，其他時候小睡 1 小時
export function defaultWake(now, times)
{
    const m = now % DAY, day = now - m;
    const want = m >= 18 * 60 ? day + DAY + MORNING : m < 5 * 60 ? day + MORNING : now + NAP;
    return nearest(times, want);
}

// 現在訂房能用到什麼時候：隔天中午；半夜（6:00 前）訂的算前一晚＝當天中午
export function checkoutAt(now)
{
    const m = now % DAY, day = now - m;
    return day + CHECKOUT + (m < MORNING ? 0 : DAY);
}
