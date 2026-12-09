// 角色 → Tiled（比照 prefab 的 tools/scene/tiled.js）：每個非玩家角色產生
//   縮圖 textures/roles/thumbs/role-<id>.png（照遊戲第一眼：部位＋身上裝備＋手上的，1:1 遊戲單位）
//   tilesets/roles.tsj 一格、templates/roles/<id>.tj（type npc、屬性 id）
// 縮圖框＝role.json 的 thumb（相對錨點）：左下角對齊格線、錨點＝框裡某一格的中心；
// 左／下超出錨點那格：每滿一格擴一格，零頭超過 1/4 格也擴、沒超過裁掉；右／上有多少畫多少（至少到錨點那格）
// 遊戲／地圖分頁照 thumb 從 Tiled 物件左下角反推錨點（mapcheck.js 的 roleFoot），所以框的左／下變了要把地圖上的物件反向挪
import * as FS from '../common/fs.js';
import * as IC from '../common/icons.js';
import {tiledSet, eachMap, mapObjects, tplOfObj, readJson} from '../common/tiledset.js';
import {partsOf} from './preview.js';
import {roleFoot} from '../../src/data/mapcheck.js';
import {ENUM} from '../../src/data/caps.js';

const TILE = 32, MARGIN = TILE / 4, ALPHA_T = 16;
export const thumbKey = (id) => `role-${id}`;
export const TS = tiledSet({png: 'textures/roles/thumbs', tsj: 'roles.tsj', tpl: 'templates/roles', key: thumbKey});
export const hasTiled = (r) => !!r && r.kind !== 'player';

// 超出 over px 要擴幾格
export const cellsFor = (over) => (over <= 0 ? 0 : Math.floor(over / TILE) + (over % TILE > MARGIN ? 1 : 0));

// 不透明範圍（像素）
function opaque(cv)
{
    const {width: w, height: h} = cv, d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
        if (d[(y * w + x) * 4 + 3] >= ALPHA_T) {x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);}
    return x1 < 0 ? null : {x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1};
}

const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: Math.max(1, w), height: Math.max(1, h)});

// 不透明範圍（相對錨點，右／下不含）→ thumb
export function frameOf({L, T, R, B})
{
    const left = -TILE / 2 - TILE * cellsFor(-TILE / 2 - L);
    const bottom = TILE / 2 + TILE * cellsFor(B - TILE / 2);
    const right = Math.max(R, TILE / 2), top = Math.min(T, -TILE / 2);
    return {x: left, y: top, w: right - left, h: bottom - top};
}

// → {cv, thumb}；一張都畫不出來＝null
export async function renderRole(r, items, parts)
{
    const ps = partsOf(r, items, parts, true);
    const frames = await Promise.all(ps.map(p => IC.frameOf(p.sprite)));
    const place = [];
    ps.forEach(({p}, i) => {
        const fr = frames[i];
        if (!fr) return;
        const s = p.scale ?? 1, w = fr.f.w * s, h = fr.f.h * s, rad = (p.a ?? 0) * Math.PI / 180;
        const px = p.x ?? 0, py = p.y ?? 0, lx = -(p.ox ?? 0.5) * w, ly = -(p.oy ?? 1) * h;
        const pts = [[lx, ly], [lx + w, ly], [lx, ly + h], [lx + w, ly + h]]
            .map(([x, y]) => [px + x * Math.cos(rad) - y * Math.sin(rad), py + x * Math.sin(rad) + y * Math.cos(rad)]);
        place.push({fr, w, h, rad, px, py, lx, ly, pts});
    });
    if (!place.length) return null;
    const all = place.flatMap(o => o.pts);
    const X0 = Math.floor(Math.min(...all.map(([x]) => x))) - 1, Y0 = Math.floor(Math.min(...all.map(([, y]) => y))) - 1;
    const X1 = Math.ceil(Math.max(...all.map(([x]) => x))) + 1, Y1 = Math.ceil(Math.max(...all.map(([, y]) => y))) + 1;
    const c = canvas(X1 - X0, Y1 - Y0), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    for (const o of place)
    {
        g.save();
        g.translate(o.px - X0, o.py - Y0);
        g.rotate(o.rad);
        g.drawImage(o.fr.img, o.fr.f.x, o.fr.f.y, o.fr.f.w, o.fr.f.h, o.lx, o.ly, o.w, o.h);
        g.restore();
    }
    const b = opaque(c);
    if (!b) return null;
    const thumb = frameOf({L: X0 + b.x, T: Y0 + b.y, R: X0 + b.x + b.w, B: Y0 + b.y + b.h});
    const cv = canvas(thumb.w, thumb.h);
    cv.getContext('2d').drawImage(c, X0 - thumb.x, Y0 - thumb.y);
    return {cv, thumb};
}

// 縮圖 png、tsj 那格、template
export const syncRole = (assets, id, cv) => TS.sync(assets, id, cv, (obj) => {
    obj ??= {id: 1, name: '', rotation: 0, visible: true};
    const props = (obj.properties ?? []).filter(p => p.name !== 'id');
    return Object.assign(obj, {type: 'npc', properties: [{name: 'id', propertytype: ENUM.role, type: 'string', value: id}, ...props]});
});

// thumb 的左／下變了：地圖上用這個 template 的物件反向挪，錨點留在原地；回傳寫了哪些地圖
export async function shiftMaps(assets, id, from, to)
{
    const a = roleFoot({thumb: from}), b = roleFoot({thumb: to});
    const dx = a.x - b.x, dy = b.y - a.y;
    if (!from || (!dx && !dy)) return [];
    return eachMap(assets, (map, rel) => {
        let hit = false;
        for (const o of mapObjects(map)) if (tplOfObj(o, rel) === TS.own(id)) {o.x += dx; o.y += dy; hit = true;}
        return hit;
    });
}

// 一次性：地圖上還沒用新 template 的角色物件（舊 template／點物件／自己寫 id 的圖塊物件）全換成 templates/roles/<id>.tj，錨點不動（舊規則：有大小＝左下角那一格的中心、點＝點本身）
// roles＝role.json（要先有 thumb）；回傳 {maps: 寫了哪些, n: 換了幾個, skip: 沒 thumb 的角色}
export async function migrate(assets, roles)
{
    const tpls = new Map(), skip = new Set();
    const tplOf = async (p) => {
        if (!tpls.has(p)) {const {dir, file} = await FS.resolveFile(assets, p).catch(() => ({})); tpls.set(p, file ? (await readJson(dir, file.name))?.data : null);}
        return tpls.get(p);
    };
    let n = 0;
    const maps = await eachMap(assets, async (map, rel) => {
        let hit = false;
        const up = '../'.repeat(rel.split('/').length - 1);
        for (const l of map.layers.filter(x => x.type === 'objectgroup'))
        {
            for (let i = 0; i < l.objects.length; i++)
            {
                const o = l.objects[i], tp = tplOfObj(o, rel);
                const base = tp ? (await tplOf(tp))?.object ?? {} : {};
                const idp = (o.properties ?? []).find(p => p.name === 'id') ?? (base.properties ?? []).find(p => p.name === 'id');
                if ((o.type ?? base.type) !== 'npc' || !idp?.value) continue;
                const rid = String(idp.value);
                if (tp === TS.own(rid)) continue;
                if (!roles[rid]?.thumb) {skip.add(rid); continue;}
                const w = o.width ?? base.width ?? 0, hh = o.height ?? base.height ?? 0, gid = o.gid ?? base.gid;
                const bottom = gid ? o.y : o.y + hh;
                const at = w > 0 ? {x: o.x + TILE / 2, y: bottom - TILE / 2} : {x: o.x, y: o.y};
                const f = roleFoot(roles[rid]);
                const props = (o.properties ?? []).filter(p => p.name !== 'id');
                const no = {id: o.id, ...(o.name ? {name: o.name} : {}), ...(props.length ? {properties: props} : {}),
                            template: `${up}${TS.own(rid)}`, x: at.x - f.x, y: at.y + f.y};
                l.objects[i] = Object.fromEntries(Object.entries(no).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
                hit = true;
                n++;
            }
        }
        return hit;
    });
    return {maps, n, skip: [...skip]};
}

// 地圖有沒有在用這個角色（物件自己寫 id、或用的 template 有地圖在用；自己的新 template 沒地圖用不算）
export const mapUsed = (refs) => refs.maps.length > 0 || refs.tpls.some(t => t.maps.length);
