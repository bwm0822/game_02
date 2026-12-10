import fs from 'fs'
import {checkUi, scanUiSrc} from '../src/data/uicheck.js'

// ui.json 檢查（同介面分頁的 ⚠）：type／欄位／樣式名字／樣板／id 重複、面板 class 的 static need 不見 → 錯誤；
// lab 不在 local.json、沒人用的面板／樣板、不認識的欄位 → 警告；有錯誤 exit code 1
const read = f => JSON.parse(fs.readFileSync(f, 'utf-8'));
const ui = read('./public/assets/json/ui.json');
const local = read('./public/assets/json/local.json');
const dir = './src/ui';
const files = Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => [`src/ui/${f}`, fs.readFileSync(`${dir}/${f}`, 'utf-8')]));

const issues = checkUi(ui, {src:scanUiSrc(files), local});
let errors = 0;
for(const x of issues)
{
    if(x.level === 'error') {errors++;}
    const at = x.path.length ? ` 節點 ${x.path.join('.')}` : '';
    console[x.level === 'error' ? 'error' : 'warn'](`${x.level.toUpperCase()} ${x.where}${at}：${x.msg}`);
}
console.log(`ui.json：${Object.keys(ui.panels ?? {}).length} 個面板、${Object.keys(ui.templates ?? {}).length} 個樣板，${errors} 個錯誤、${issues.length - errors} 個警告`);
process.exitCode = errors ? 1 : 0;
