import TimeSystem from '../systems/time.js'
import {DAY} from '../data/sleepplan.js'

// 絕對分鐘的顯示文字（睡覺面板、訂房）
const _pad = (n)=>String(n).padStart(2, '0');

export const hhmm = (t)=>`${_pad(Math.floor(t % DAY / 60))}:${_pad(t % 60)}`;

// 今天／明天 HH:MM
export function clockText(t)
{
    const d = Math.floor(t / DAY) - TimeSystem.time.d;
    return `${(d > 0 ? 'tomorrow' : 'today').lab()} ${hhmm(t)}`;
}

export function durText(min)
{
    const h = Math.floor(min / 60), m = min % 60;
    return (!m ? 'dur_h' : !h ? 'dur_m' : 'dur_hm').lab({h, m});
}
