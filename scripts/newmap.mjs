// 加世界地圖：node scripts/newmap.mjs 01_00 [00_-01 …]（名字＝欄_列，村莊＝00_00，往左／往上是負的；座標照名字算）
// 抄 scripts/newmap/ 的空白圖＋縮圖、加進 main.world、更新 Tiled 的地圖下拉；已經有的跳過
import fs from 'fs';
import { execFileSync } from 'child_process';

const ASSETS = './public/assets', WORLD = `${ASSETS}/maps/main.world`, SIZE = 3200;

const names = process.argv.slice(2).map(s => s.replace(/^(m\/)?m_/, '').replace(/\.json$/, ''));
const bad = names.filter(n => !/^(-(?!00))?\d\d_(-(?!00))?\d\d$/.test(n));
if (!names.length || bad.length)
{
    console.error(bad.length ? `名字要像 01_00、-01_00：${bad.join(', ')}` : '用法：node scripts/newmap.mjs 01_00 [00_-01 …]');
    process.exit(1);
}

const world = JSON.parse(fs.readFileSync(WORLD, 'utf8'));
let n = 0;
for (const name of new Set(names))
{
    const id = `m/m_${name}`, fileName = `${id}.json`, file = `${ASSETS}/maps/${fileName}`;
    if (fs.existsSync(file) || world.maps.some(m => m.fileName === fileName)) {console.log(`跳過 ${id}（已經有了）`); continue;}
    fs.copyFileSync('./scripts/newmap/blank.json', file);
    fs.mkdirSync(`${ASSETS}/textures/minimap/m`, {recursive: true});
    fs.copyFileSync('./scripts/newmap/blank.png', `${ASSETS}/textures/minimap/${id}.png`);
    const [cx, cy] = name.split('_').map(Number);
    world.maps.push({fileName, height: SIZE, width: SIZE, x: cx * SIZE, y: cy * SIZE});
    console.log(`新增 ${id}`);
    n++;
}
if (n)
{
    world.maps.sort((a, b) => a.y - b.y || a.x - b.x);
    fs.writeFileSync(WORLD, JSON.stringify(world, null, 4) + '\n');
    execFileSync(process.execPath, ['scripts/tiledtypes.js'], {stdio: 'inherit'});
}
