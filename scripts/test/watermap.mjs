// 水的測試地圖（water.mjs、flow.mjs 共用）：m_04x06.json 的水換成指定的格子
import fs from 'fs'

const json = f => JSON.parse(fs.readFileSync(new URL(f, new URL('../../public/assets/', import.meta.url)), 'utf8'));

// rects＝[[x, y, w, h],…]、objs＝[{tx, ty, props}]
// bridges＝[[x, y, 圖塊 id],…]（bridge_wood，疊在水上面的圖層）；decor＝[[x, y, terrain_tiles_v2 圖塊 id],…]（水跟橋中間的圖層）；dbl＝再疊一層水的格子
export function testMap(rects, objs, bridges = [], decor = [], dbl = [])
{
    const d = json('maps/m/m_04x06.json');
    const gid = d.tilesets.find(t => t.source.endsWith('terrain_tiles_v2.tsj')).firstgid + 153;
    const buf = Buffer.alloc(d.width * d.height * 4);
    for (const [x0, y0, w, h] of rects) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) buf.writeUInt32LE(gid, (y * d.width + x) * 4);
    d.layers.find(l => l.name === 'water').data = buf.toString('base64');
    const bg = Math.max(...d.tilesets.map(t => t.firstgid)) + 10000, deck = Buffer.alloc(buf.length);
    d.tilesets.push({firstgid: bg, source: '../../tilesets/bridge_wood.tsj'});
    for (const [x, y, id, flip = 0] of bridges) deck.writeUInt32LE((bg + id + flip) >>> 0, (y * d.width + x) * 4);
    const wi = d.layers.findIndex(l => l.name === 'water');
    d.layers.splice(wi + 1, 0, {...d.layers[wi], id: 99, name: 'bridge', data: deck.toString('base64')});
    const extra = (name, id, cells) => {
        const b = Buffer.alloc(buf.length);
        for (const [x, y, tid] of cells) b.writeUInt32LE(gid - 153 + tid, (y * d.width + x) * 4);
        return {...d.layers[wi], id, name, data: b.toString('base64')};
    };
    d.layers.splice(wi + 1, 0, extra('water2', 97, dbl.map(([x, y]) => [x, y, 153])), extra('decor', 98, decor));
    d.layers.find(l => l.name === 'obj').objects = objs.map(({tx, ty, props}, i) => ({id: 101 + i, name: '', type: 'water', point: true, x: tx*32 + 16, y: ty*32 + 16, width: 0, height: 0, rotation: 0, visible: true,
        properties: Object.entries(props).map(([name, value]) => ({name, value, type: {number: 'int', boolean: 'bool', string: 'string'}[typeof value]}))}));
    return d;
}

// 攔截那張地圖的請求
export async function useMap(page, map)
{
    await page.setRequestInterception(true);
    page.on('request', r => (/maps\/m\/m_04x06\.json/.test(r.url()) ? r.respond({status: 200, contentType: 'application/json', body: JSON.stringify(map)}) : r.continue()));
}
