import fs from 'fs'
import {flattenStory, mergeDialog} from '../src/data/storydata.js'
import {extract, analyze} from '../src/data/langdata.js'

// 翻譯檔 public/assets/lang/<lang>.json 是手寫來源檔（用工具殼的「翻譯」分頁編），這裡只做檢查、印統計，不寫檔
// 設計見 docs/i18n-architecture.md §11
//   node scripts/lang.js

const JSON_DIR = './public/assets/json';
const LANG_DIR = './public/assets/lang';

const MAP_DIR = './public/assets/maps';

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const data = f => read(`${JSON_DIR}/${f}.json`);

// maps/ 底下的地圖（不含 _ 開頭的，同工具 pointedit.js 的 listMaps），名稱＝相對 maps/、不含 .json
function readMaps(dir = MAP_DIR, pre = '', out = {})
{
    for (const f of fs.readdirSync(dir, {withFileTypes: true}))
    {
        if (f.name.startsWith('_') || f.name.startsWith('.')) continue;
        if (f.isDirectory()) readMaps(`${dir}/${f.name}`, `${pre}${f.name}/`, out);
        else if (f.name.endsWith('.json')) out[pre + f.name.slice(0, -5)] = read(`${dir}/${f.name}`);
    }
    return out;
}

const entries = extract({
    local: data('local'), item: data('item'), role: data('role'), ability: data('ability'), prefab: data('prefab'),
    request: data('request'), org: data('org'),
    dialog: mergeDialog(data('dialog'), data('role')),
    story: flattenStory(data('story')),
    maps: readMaps(),
    ui: data('ui'),
});
const langs = fs.existsSync(LANG_DIR) ? fs.readdirSync(LANG_DIR).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)) : [];
for (const lang of langs)
{
    const {rows, stat} = analyze(read(`${LANG_DIR}/${lang}.json`), entries);
    console.log(`${lang}: ${stat.ok} ok / ${stat.new} new / ${stat.orphan} orphan / ${stat.error} error`);
    for (const r of rows) if (r.check === 'error') console.log(`  error ${r.ctx} 「${r.src}」：${r.err}`);
}
if (!langs.length) console.log('還沒有任何翻譯檔，到工具殼的「翻譯」分頁新增語言');
