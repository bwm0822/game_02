// prefab → Tiled（docs/prefab.md 第 5 步）：每筆 prefab 產生
//   縮圖 textures/prefabs/prefab-<id>.png（預設狀態的 png 零件合成，大小＝thumb＝所有狀態 png 的外框）
//   tilesets/prefabs.tsj 一格（圖片集合型；tile id 一旦給了就不換，地圖裡的 gid 才不會跑掉）
//   templates/prefabs/<id>.tj（gid＝那格、寬高＝thumb、屬性 prefab，type＝prefab 的 usage（沒寫＝deco）；已有的保留其他屬性）
// 遊戲裡 ItemView 有 prefab 就不畫 gid 那張縮圖，錨點用 thumb 從 tile 物件左下角換回來
import * as IC from '../common/icons.js';
import {roleRefs, renameRoleRefs, refsWith} from '../common/maproles.js';
import {tiledSet, mkdirs, tryPath} from '../common/tiledset.js';
import {defaultImgs} from '../../src/core/prefab.js';
import {ENUM, usageOf} from '../../src/data/caps.js';

const ASSETS = 'public/assets';
export const thumbKey = (id) => `prefab-${id}`;
const DEF_THUMB = {x: -16, y: -32, w: 32, h: 32};
const FILE = 'file:';

const loadImg = (url) => new Promise(res => {const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url;});

// 零件的圖：file: 圖（原圖、照 pct 縮）或 texture key（sheet／atlas 取那格）
export async function partImg(img)
{
    if (img.startsWith(FILE))
    {
        const i = await loadImg(`/${img.slice(FILE.length).replace(/^public\//, '')}`);
        return i && {img: i, f: {x: 0, y: 0, w: i.naturalWidth, h: i.naturalHeight}};
    }
    return IC.frameOf(img);
}

// 預設狀態（沒寫 look＋look 等於 prefab 的 look）的 png 零件照 depth 合成進 thumb 框；一張都畫不出來＝半透明底＋外框
export async function renderThumb(pf, thumb = pf.thumb ?? DEF_THUMB)
{
    const cv = Object.assign(document.createElement('canvas'), {width: Math.max(1, thumb.w), height: Math.max(1, thumb.h)});
    const g = cv.getContext('2d');
    let n = 0;
    for (const p of defaultImgs(pf))
    {
        const r = await partImg(p.img);
        if (!r) continue;
        n++;
        const k = p.img.startsWith(FILE) ? (p.pct ?? 100) / 100 : 1;
        g.save();
        g.translate((p.x ?? 0) - thumb.x, (p.y ?? 0) - thumb.y);
        g.rotate((p.angle ?? 0) * Math.PI / 180);
        g.scale((p.flip ? -1 : 1) * (p.sx ?? 1) * k, (p.sy ?? 1) * k);
        g.drawImage(r.img, r.f.x, r.f.y, r.f.w, r.f.h, -(p.ox ?? 0.5) * r.f.w, -(p.oy ?? 1) * r.f.h, r.f.w, r.f.h);
        g.restore();
    }
    if (!n)
    {
        g.fillStyle = 'rgba(128,128,128,0.3)';
        g.fillRect(0, 0, cv.width, cv.height);
        g.strokeStyle = 'rgba(220,220,220,0.9)';
        g.lineWidth = 1;
        g.strokeRect(0.5, 0.5, cv.width - 1, cv.height - 1);
    }
    return cv;
}

const TS = tiledSet({png: 'textures/prefabs', tsj: 'prefabs.tsj', tpl: 'templates/prefabs', key: thumbKey});
const assetsOf = (root) => mkdirs(root, ASSETS);

// 產生／更新一筆：縮圖 png、tsj 那格、template；回傳 tile id
export async function syncPrefab(root, id, pf)
{
    const cv = await renderThumb(pf, pf.thumb ?? DEF_THUMB);
    return TS.sync(await assetsOf(root), id, cv, (obj) => {
        obj ??= {id: 1, name: '', type: 'deco', rotation: 0, visible: true};
        const props = (obj.properties ?? []).filter(p => p.name !== 'prefab');
        return Object.assign(obj, {type: usageOf(null, pf), properties: [{name: 'prefab', propertytype: ENUM.prefab, type: 'string', value: id}, ...props]});
    });
}

// 地圖／template 裡的引用（自己那個 template 沒有地圖在用就不算）
export async function prefabRefs(root, id)
{
    const assets = await tryPath(root, ASSETS);
    if (!assets) return {maps: [], tpls: []};
    const refs = await roleRefs(assets, id, 'prefab');
    return refs;
}

// 地圖／template 上自己寫了 json_pts（相對錨點）的這個 prefab 的物件：搬錨點後會偏
export async function ptsUsers(root, id)
{
    const assets = await tryPath(root, ASSETS);
    return assets ? refsWith(assets, id, 'prefab', 'json_pts') : [];
}

export const own = (id) => `templates/prefabs/${id}.tj`;
export const usedBy = (refs, id) => [...refs.maps.map(m => `${m.rel}：物件 ${m.oids.join('、')}`),
    ...refs.tpls.filter(t => t.rel !== own(id) || t.maps.length).map(t => (t.rel === own(id) ? `${t.maps.join('、')}（用 template）` : `${t.rel}（template）`))];

// 刪除：縮圖 png、tsj 那格、自己的 template（地圖有用的話呼叫端先擋）
export async function dropPrefab(root, id)
{
    await TS.drop(await assetsOf(root), id);
}

// 改名：地圖物件／template 的 prefab 屬性、自己的 template 檔名（地圖裡指到它的路徑跟著改）、縮圖 png、tsj 那格的圖；回傳改了哪些檔
export async function renamePrefab(root, from, to)
{
    const assets = await tryPath(root, ASSETS);
    if (!assets) return [];
    const done = await renameRoleRefs(assets, await roleRefs(assets, from, 'prefab'), from, to, 'prefab');
    return [...done, ...await TS.rename(assets, from, to)];
}
