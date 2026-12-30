// ability.json 的欄位定義：表單、檢查都看這份；沒列到的 key 不會被丟掉（進「其他欄位」原始 JSON）
// type 同道具編輯器（tools/item/schema.js），另外 cards＝物件陣列（每筆一張卡片）；refs 不在這裡，在樹畫布上拉線
import {EFF_FIELDS as ITEM_EFF, EFF_BY_TYPE, STATS, effSummary} from '../item/schema.js';

export {STATS, effSummary};

export const ELM_NAMES = {phy: '物理', fire: '火', ice: '冰', poison: '毒'};

export const HIT_FIELDS = {
    elm: {label: '元素', type: 'enum', options: ['', 'phy', 'fire', 'ice', 'poison'], names: ELM_NAMES},
    pow: {label: '倍率 pow', type: 'num'},
    flat: {label: '固定 flat', type: 'num'},
    src: {label: '屬性 src', type: 'list', suggest: STATS},
};

// 一行人話摘要，例如「火 10+1.5×int」；沒寫 src 的照遊戲預設（治療用 int、其他 atk）
export function hitSummary(hit, tag)
{
    const {pow = 1, flat = 0} = hit;
    const src = hit.src ?? (tag === 'heal' ? 'int' : 'atk');
    return `${ELM_NAMES[hit.elm ?? 'phy'] ?? hit.elm} ${flat ? `${flat}+` : ''}${pow !== 1 ? `${pow}×` : ''}${src}`;
}

// 技能的 effects 跟道具一樣，多一個 reqClass（拿對的武器才生效）
export const EFF_FIELDS = {
    ...ITEM_EFF,
    reqClass: {label: '需要武器', type: 'list', suggest: ['sword', 'bow']},
    moveEvery: {label: '每隔幾回合不能移動', type: 'int'},
    consume: {label: '消耗狀態', type: 'list', suggest: ['chill']},
    bonusDur: {label: '消耗後增加回合', type: 'int'},
};

export function effFields(eff)
{
    const keys = new Set(['type', ...(EFF_BY_TYPE[eff.type ?? ''] ?? []), ...Object.keys(eff).filter(k => EFF_FIELDS[k])]);
    return Object.keys(EFF_FIELDS).filter(k => keys.has(k));
}

export const CARDS = {
    hits: {label: '傷害', add: '＋ 新增傷害', fields: HIT_FIELDS, fieldsOf: () => Object.keys(HIT_FIELDS), blank: () => ({elm: 'phy', pow: 1}),
           summary: (x, ab) => hitSummary(x, ab.tag)},
    effects: {label: '效果', add: '＋ 新增效果', fields: EFF_FIELDS, fieldsOf: effFields, blank: () => ({type: 'mod'}),
              summary: (x) => effSummary(x)},
};

export const FIELDS = {
    lab: {label: '名稱', type: 'text'},
    icon: {label: 'icon', type: 'icon'},
    mode: {label: '模式', type: 'enum', options: ['active', 'passive'], names: {active: '主動', passive: '被動'}},
    tag: {label: '標籤', type: 'list', suggest: ['atk', 'buff', 'heal', 'summon', 'steal', 'lockpick', 'butcher']},
    des: {label: '說明', type: 'textarea'},
    scope: {label: '範圍', type: 'enum', options: ['', 'single', 'arc', 'cone', 'area', 'dash', 'group', 'line', 'leap'],
            names: {single: '單體', arc: '弧形', cone: '錐形', area: '區域', dash: '衝刺', group: '群體', line: '直線（重招）', leap: '撲擊（重招）'}},
    windup: {label: '蓄力回合（敵人重招）', type: 'int'},
    rush: {label: '直線：自己衝過去', type: 'bool'},
    cd: {label: '冷卻', type: 'int'},
    range: {label: '射程', type: 'int'},
    minRange: {label: '最近幾格才用（重招）', type: 'int'},
    w: {label: '寬 w', type: 'int'},
    h: {label: '高 h', type: 'int'},
    angle: {label: '角度', type: 'num'},
    minCount: {label: '最少目標', type: 'int'},
    knock: {label: '擊退格數', type: 'int'},
    reqClass: {label: '需要武器', type: 'list', suggest: ['sword', 'bow']},
    weapon: {label: '武器攻擊', type: 'bool'},
    roles: {label: '被角色擋', type: 'bool'},
    zoneW: {label: '區域寬', type: 'int'},
    zoneH: {label: '區域高', type: 'int'},
    outdoor: {label: '只能在室外用', type: 'bool'},
    zoneDur: {label: '區域回合', type: 'int'},
    zoneBlock: {label: '區域阻擋移動與攻擊', type: 'bool'},
    detonate: {label:'引爆狀態（id／每層加成／擴散寬高）', type:'nums', keys:['id','bonus','w','h'], types:{id:'text'}},
    hits: {label: '傷害', type: 'cards'},
    effects: {label: '效果', type: 'cards'},
};

// ---------- 特效框：照播放順序 動畫 → 施法 → 飛行 → 命中 → 痕跡 → 區域 ----------
const STAGE_ICON = {label: 'icon', type: 'stageIcon'};
const PARTICLE = {label: '粒子', type: 'particle'};

export const TRAVEL_TYPES = ['spell', 'fall', 'ranged', 'melee'];
export const TRAVEL_NAMES = {spell: '法術飛行', fall: '從天落下', ranged: '遠程武器', melee: '近戰武器'};
export const TRAVEL_FIELDS = {
    img: STAGE_ICON,
    size: {label: '大小', type: 'num', ph: 25},
    deg: {label: '圖的角度', type: 'num', ph: -90},
    angle: {label: '落下角度', type: 'num', ph: 90},
    dist: {label: '落下高度', type: 'num', ph: 300},
    scale: {label: '隨機縮放', type: 'range'},
    particle: {label: '拖尾粒子', type: 'particle'},
    randomDelay: {label: '隨機延遲 ms', type: 'int'},
    parallel: {label: '依序', type: 'seq'},
};
const TRAVEL_COMMON = ['randomDelay', 'parallel'];
export const TRAVEL_BY_TYPE = {
    spell: ['img', 'size', 'deg', 'particle', ...TRAVEL_COMMON],
    fall: ['img', 'size', 'deg', 'angle', 'dist', 'scale', 'particle', ...TRAVEL_COMMON],
    ranged: ['particle', ...TRAVEL_COMMON],
    melee: [...TRAVEL_COMMON],
};
export const travelFields = (t) => TRAVEL_BY_TYPE[t?.type] ?? Object.keys(TRAVEL_FIELDS);

// type：obj＝子欄位物件（加出來是 blank()）、travel 另外照 type 列欄位
export const FX = {
    anim: {label: '動畫', type: 'list', des: '施法者揮武器的動畫（anim.json）'},
    cast: {label: '施法', type: 'obj', fields: {particle: PARTICLE, img: STAGE_ICON, wait: {label: '先聚氣 ms', type: 'int'}}, blank: () => ({}), des: '施法者身上噴粒子、icon 跳一下'},
    travel: {label: '飛行', type: 'travel', blank: () => ({type: 'spell'}), des: '從施法者飛到目標'},
    meteor: {label: '隕石', type: 'obj', blank: () => ({}), des: '從天落下的投射物換成火球包著石頭（飛行的 icon＝石頭），落地炸開',
             fields: {launch: {label: '施法時火光衝天', type: 'bool'}, particle: {label: '碎石粒子', type: 'particle'},
                      light: {label: '閃光半徑（大小的幾倍）', type: 'num', ph: 0}, shake: {label: '震動（最大那顆）', type: 'num', ph: 0},
                      sfxIn: {label: '落下音效', type: 'text'}, sfxHit: {label: '爆炸音效', type: 'list'}}},
    nova: {label: '火浪', type: 'obj', blank: () => ({}), des: '一圈立著的火從施法者腳下掃到 w×h 的邊緣，掃到誰誰才扣血、竄起火柱（範圍要是群體）',
           fields: {h: {label: '火浪高 px', type: 'num', ph: 46}, ms: {label: '掃完要幾 ms', type: 'int', ph: 520}, pillar: {label: '火柱高 px', type: 'num', ph: 84},
                    particle: {label: '火柱粒子', type: 'particle'}, light: {label: '火光半徑 px', type: 'num', ph: 190}, shake: {label: '震動', type: 'num', ph: 0.005},
                    sfxIn: {label: '聚氣音效', type: 'text'}, sfxHit: {label: '爆開音效', type: 'text'}, vol: {label: '音量', type: 'num', ph: 0.8}}},
    fx: {label: '命中', type: 'obj', fields: {particle: PARTICLE, img: STAGE_ICON}, blank: () => ({}), des: '命中點噴粒子、icon 跳一下'},
    mark: {label: '痕跡', type: 'obj', blank: () => ({}), des: '法術飛行／從天落下打到空地留下的坑、火浪掃過的零散焦痕（純視覺）',
           fields: {img: STAGE_ICON, glow: {label: '餘燼（第 1 回合）', type: 'stageIcon'}, dur: {label: '留幾回合', type: 'int', ph: 5}, scale: {label: '寬＝飛行大小（火浪＝格子）的幾倍', type: 'num', ph: 1}}},
    zoneFx: {label: '區域特效', type: 'list', des: '地面區域的外觀（fx.json）'},
};

// 存檔前：travel 只留這個 type 讀得到的欄位（切 type 藏起來的在這時候清掉）；回傳有沒有動
export function cleanTravel(ab)
{
    const t = ab.travel;
    if (!t || typeof t !== 'object' || !TRAVEL_BY_TYPE[t.type]) return false;
    const keep = new Set(['type', ...TRAVEL_BY_TYPE[t.type]]);
    const drop = Object.keys(t).filter(k => TRAVEL_FIELDS[k] && !keep.has(k));
    drop.forEach(k => delete t[k]);
    return drop.length > 0;
}

export const BASE = ['lab', 'icon', 'mode', 'tag', 'des'];

// 表單要顯示的欄位：基本＋已經有值的已知欄位
export function shownFields(ab)
{
    const keys = new Set([...BASE, ...Object.keys(ab).filter(k => FIELDS[k])]);
    return Object.keys(FIELDS).filter(k => keys.has(k));
}

// 表單另外處理、不進「其他欄位」的 key
export const SPECIAL = ['refs', ...Object.keys(FX)];

export const template = () => ({icon: '❓', mode: 'active', lab: '新技能', des: ''});
