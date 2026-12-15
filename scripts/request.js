import fs from 'fs'
import {checkOrgs, checkRequests, spawnGroups} from '../src/data/requestcheck.js'

// org.json／request.json 檢查（docs/guild-plan.md §2）：有錯誤 exit code 1
const read = f => JSON.parse(fs.readFileSync(`./public/assets/json/${f}`, 'utf-8'));
const orgs = read('org.json'), requests = read('request.json'), story = read('story.json');
const ctx = {orgs, items:read('item.json'), roles:read('role.json'), qualities:story.qualities ?? {}, groups:spawnGroups(story)};
const issues = [...checkOrgs(orgs, ctx), ...checkRequests(requests, ctx)];
let errors = 0;
for(const x of issues)
{
    if(x.level === 'error') {errors++;}
    console[x.level === 'error' ? 'error' : 'warn'](`${x.level.toUpperCase()} ${x.where}：${x.msg}`);
}
console.log(`org.json：${Object.keys(orgs).length} 個組織；request.json：${Object.keys(requests).length} 個委託，${errors} 個錯誤、${issues.length - errors} 個警告`);
process.exitCode = errors ? 1 : 0;
