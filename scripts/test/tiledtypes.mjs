// Tiled 自訂型別（scripts/tiledtypes.js）：game_02.tiled-project 的 propertyTypes 是最新的、enum 第一個是空字串、
// 每個 type 一個 class（成員照 caps.js）、地圖／template 的 enum 屬性都補了 propertytype、工具寫的 template 帶 propertytype；node scripts/test/tiledtypes.mjs
import fs from 'fs'
import {run as tt, propertyTypes, migrate} from '../tiledtypes.js'
import {ENUM, objTypes, classMembers} from '../../src/data/caps.js'
import {makeRole, setProp} from '../../tools/map/edit.js'

let failed = 0;
const ok = (msg, cond, detail = '') => {console.log(`  ${cond ? '✔' : '✘'} ${msg}${cond || !detail ? '' : `（${detail}）`}`); if (!cond) failed++;};
console.log('▶ tiledtypes');

const pt = propertyTypes();
const byName = Object.fromEntries(pt.map(t => [t.name, t]));
const usages = JSON.parse(fs.readFileSync(new URL('../../public/assets/json/usage.json', import.meta.url), 'utf8'));
ok('專案檔是最新的（跑過 node scripts/tiledtypes.js）', !tt({write: false}).changed);
ok('每個 enum 都在、第一個選項＝空字串', Object.values(ENUM).every(e => byName[e]?.type === 'enum' && byName[e].values[0] === ''));
ok('RoleId 不含玩家', !byName[ENUM.role].values.includes('mary') && byName[ENUM.role].values.includes('bandit-1'));
ok('MapName 有室內地圖', byName[ENUM.map].values.includes('m_04x05/house-01'));
ok('每個 type 一個 class（useAs object）', objTypes(usages).every(t => byName[t]?.type === 'class' && byName[t].useAs.join() === 'object'));
const mem = (t, n) => byName[t].members.find(m => m.name === n);
ok('port：能力成員、不列 prefab 設的（json_pts／量邊／weight／isBlock）', !!mem('port', 'entry') && ['json_pts', 'ab', 'weight', 'isBlock'].every(n => !mem('port', n)));
ok('bed／door：prefab 參數（sleepX／sleepY）跟拿掉的 blanket／door_open 不列', ['blanket', 'sleepX', 'sleepY'].every(n => !mem('bed', n)) && !mem('door', 'door_open'));
ok('deco：prefab 是 PrefabId 下拉', mem('deco', 'prefab')?.propertyType === ENUM.prefab);
const cm = classMembers(usages, {deco: new Set(['px'])});
ok('只列用過的共用成員、px 帶出 particle／py', ['particle', 'px', 'py'].every(n => cm.deco[n]) && !cm.deco.prefab && !cm.lamp.px);
ok('sign：read 能力的 text／title、deco 不列 text', !!mem('sign', 'text') && !!mem('sign', 'title') && !mem('deco', 'text'));
ok('lamp：沒用過的共用成員不列（prefab／al）、不列 flicker', !!mem('lamp', 'radius') && !mem('lamp', 'prefab') && !mem('lamp', 'al') && !mem('lamp', 'flicker_i'));
ok('port：map 是 MapName、entry 純字串', mem('port', 'map')?.propertyType === ENUM.map && !mem('port', 'entry')?.propertyType);
ok('npc：id 是 RoleId、沒有 plant', mem('npc', 'id')?.propertyType === ENUM.role && !byName.plant);
ok('chop／harvest：prefab 參數不列成 Tiled 成員', ['tool', 'hits', 'drop', 'yield', 'times', 'respawn'].every(n => !mem('chop', n) && !mem('harvest', n)));
ok('water 的數字預設 0（灰字＝沒填＝照範本）、不列水面的數字', ['count', 'respawn'].every(n => mem('water', n)?.value === 0) && ['speed', 'wave', 'shine'].every(n => !mem('water', n)));
ok('預設值照遊戲（count 1、radius 200）、不列 weight', mem('pickup', 'count')?.value === 1 && mem('lamp', 'radius')?.value === 200 && !mem('deco', 'weight'));
ok('沒有 occlude 成員（Tiled 實例不能寫）', !mem('deco', 'occlude'));
const m = migrate({write: false});
ok('地圖／template 的 enum 屬性都補了 propertytype', !m.changed.length, m.changed.join(','));

const map = {tilewidth: 32, tileheight: 32, layers: [{type: 'objectgroup', name: 'roles', objects: [{id: 1, properties: [{name: 'id', propertytype: ENUM.role, type: 'string', value: 'a'}]}]}]};
ok('地圖分頁新角色（點物件）：id 帶 RoleId', makeRole(map, 'x', 2, 'wolf', [0, 0], {}, null).properties[0].propertytype === ENUM.role);
setProp(map, 1, 'id', 'string', 'b');
ok('地圖分頁改屬性：保留 propertytype', map.layers[0].objects[0].properties[0].propertytype === ENUM.role);
const src = fs.readFileSync(new URL('../../tools/scene/tiled.js', import.meta.url), 'utf8');
ok('場景分頁產 template：prefab 帶 PrefabId', /name: 'prefab', propertytype: ENUM\.prefab/.test(src));
ok('場景分頁產 template：type＝prefab 的 usage', /type: usageOf\(null, pf\)/.test(src));

console.log(failed ? `✘ tiledtypes：${failed} 個失敗` : '✔ tiledtypes：全部通過');
process.exitCode = failed ? 1 : 0;
