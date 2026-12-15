import fs from 'fs'
import {checkRecipes} from '../src/data/recipecheck.js'

// recipe.json 檢查：成品／材料不在 item.json、數量不是正整數、at 不是工作站、tool 沒有道具對得到、if 用到沒宣告的 quality、grp 沒有 local → 錯誤；
// 沒寫 grp、不認識的欄位 → 警告；有錯誤 exit code 1
const read = f => JSON.parse(fs.readFileSync(`./public/assets/json/${f}`, 'utf-8'));
const recipes = read('recipe.json');
const issues = checkRecipes(recipes, {items:read('item.json'), usages:read('usage.json'), local:read('local.json'), qualities:read('story.json').qualities ?? {}});
let errors = 0;
for(const x of issues)
{
    if(x.level === 'error') {errors++;}
    console[x.level === 'error' ? 'error' : 'warn'](`${x.level.toUpperCase()} ${x.where}：${x.msg}`);
}
console.log(`recipe.json：${Object.keys(recipes).length} 個配方，${errors} 個錯誤、${issues.length - errors} 個警告`);
process.exitCode = errors ? 1 : 0;
