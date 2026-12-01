// textures.json（scripts/textures.js 產生）排進 loader（路徑相對 assets/）；skip(key) 為 true 的不排，回傳排了幾個
// Preloader 全部排；sandbox 收到清單更新只補沒載過的
export function queueTextures(load, tex, skip = () => false)
{
    let n = 0;
    for (const [k, url] of Object.entries(tex.image ?? {})) {if (!skip(k)) {load.image(k, url); n++;}}
    for (const [k, s] of Object.entries(tex.sheet ?? {})) {if (!skip(k)) {load.spritesheet(k, s.url, {frameWidth: s.w, frameHeight: s.h, margin: s.margin, spacing: s.spacing}); n++;}}
    for (const [k, a] of Object.entries(tex.atlas ?? {})) {if (!skip(k)) {load.atlas(k, a.url, a.json); n++;}}
    return n;
}

// maps 區（textures/maps/，平常進地圖才照 tsj 載）只排 keys 裡有的：Preloader 排 prefab.json 用到的、sandbox 用到才排
export function queueMaps(load, tex, keys, skip = () => false)
{
    let n = 0;
    for (const k of keys)
    {
        if (skip(k)) continue;
        const u = tex.maps?.image?.[k], s = tex.maps?.sheet?.[k];
        if (u) {load.image(k, u); n++;}
        else if (s) {load.spritesheet(k, s.url, {frameWidth: s.w, frameHeight: s.h, margin: s.margin, spacing: s.spacing}); n++;}
    }
    return n;
}

// prefab.json（整份）png 零件用到的 texture key
export const prefabKeys = (pfs) => new Set(Object.values(pfs ?? {}).flatMap(pf => (pf?.parts ?? []).map(p => p.img?.split(':')[0]).filter(Boolean)));
