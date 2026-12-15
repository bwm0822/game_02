import fs from 'fs'
import {checkFarm} from '../src/data/farmcheck.js'

// item.json 種子 grow 檢查：days／out.n 不是正整數、out 不在 item.json、img 少於兩張或不在 textures.json → 錯誤；有錯誤 exit code 1
const read = f => JSON.parse(fs.readFileSync(`./public/assets/json/${f}`, 'utf-8'));
const items = read('item.json');
const issues = checkFarm(items, {textures:read('textures.json')});
let errors = 0;
for(const x of issues)
{
    if(x.level === 'error') {errors++;}
    console[x.level === 'error' ? 'error' : 'warn'](`${x.level.toUpperCase()} ${x.where}：${x.msg}`);
}
const seeds = Object.values(items).filter(it=>it.grow).length;
console.log(`種子：${seeds} 種，${errors} 個錯誤、${issues.length - errors} 個警告`);
process.exitCode = errors ? 1 : 0;
