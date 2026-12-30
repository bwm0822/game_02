import {handOf} from './equip.js';

export let player=null;     // 全域玩家物件

export const GM =
{
    COLOR:{
        PRIMARY : 0x4e342e,
        LIGHT : 0x7b5e57,
        DARK : 0x260e04,
        SLOT : 0x666666,//0xa4d4ff,
        SLOT_OVER : 0x909090,//0x4f9ef7,
        SLOT_DRAG : 0x557755,
        SLOT_INVALID : 0x773333,
        SLOT_DISABLE : 0x333333,
        SLOT_TRADE : 0x555555,
        COUNT : 0xff0000,//0x260e04;
        WHITE : 0xffffff,
        GRAY : 0x777777,
        LIGHTGRAY : 0xAAAAAA,
        RED : 0xAA0000,
        GREEN : 0x00AA00,
        YELLOW : 0xAAAA00,
        PURPLE : 0xAA00AA,
        CYAN : 0x00AAAA,
        BLUE : 0x0000AA,
        BLACK : 0x010101,
        BAR_GREEN : 0x7fb04a,
        HP : 0xa32a22,          // 血條
        HP_GHOST : 0xe0b98a,    // 扣血時留在後面的殘影
        EXP : 0x5c8a35,
        BRASS : 0xdcae5c,       // 黃銅：強調的框線
        EDGE : 0x7a5a2c,        // 暗銅：分隔線、選中分頁的框
        TAB : 0x2b1b12,         // 選中的分頁鈕
        HOVER : 0x6a4b33,       // 選單列、屬性列滑過
        SUB : 0xc4ad8c,         // 沒選中的字（同 UI.TXT.SUB）
        TITLE : 0xf0cf86,       // 選中的字（同 UI.TXT.TITLE）
        TARGET : 0xff4040,
    },
    HOVER_FILL: 0.3,    // prefab hover:"fill" 半透明填色的透明度（顏色跟外框同色）

    // 程式直接放的音效(不在 anim.json 裡)：audios/sfx/ 的檔名，Preloader 一起載
    SFX: {FISH_PLOP:'fish-plop', FISH_TUG:'fish-tug'},

    // 敵人(LOOT_KINDS 的 kind)死掉時，每件裝備留在屍體上的機率，再乘玩家的幸運；role.json 的 loot 一定留
    LOOT_EQUIP: 0.2,
    LOOT_KINDS: ['rogue', 'monster', 'boss'],

    // 水面的漣漪(core/watersurf.js)，都是暫定值
    RIPPLE: {
        MAX: 16,            // 同時最多幾圈，超過蓋掉最舊的
        BIG: 42, SMALL: 18, BOAT: 30,   // 擴散到多大 px
        MS: 1400,           // 一圈從出現到消失
        STEP: 16,           // 船每走幾 px 留一圈
        IDLE: 0.12,         // 等魚時每回合浮標冒小圈的機率
    },

    // 遮擋：前景蓋住角色時挖剪影洞(docs/occlusion.md)，都是暫定值
    HOLE: {
        COLS: 6, ROWS: 8,   // 被蓋者框上撒的取樣點(只留剪影上的)
        ON: 0.8,            // 剪影上被前景蓋住的比例 ≥ 這個開洞
        OFF: 0.65,          // 開著的洞掉到 < 這個才關(遲滯)
        ALPHA: 128,         // 像素 alpha ≥ 這個＝實心(0～255)
        PAD: 4,             // 洞＝被蓋者剪影往外擴幾 px(全透明)
        SOFT: 6,            // 再往外幾 px 淡回前景(柔邊)
        MS: 150,            // 洞長大／縮回的時間
        RANGE: 5,           // 玩家周圍幾格內的角色才算(快篩)
    },

    // 原文語言(zh-TW)的字型；其他語言由翻譯檔 _meta.font 覆蓋（Lang.load）
    FONT : 'Arial, "Microsoft JhengHei", sans-serif',

    FONT_SIZE: 20,

    ICON:{
        MARK : 'buffs:108',

        CLOSE : 'cursors:46',
        NONE : 'cursors:47',
        AIM : 'cursors:169',
        ATTACK : 'cursors:179',
        PICKUP : 'cursors:90',
        TALK : 'cursors:117',
        READ : 'cursors:78',
        TRADE : 'cursors:118',
        ENTER : 'cursors:72',
        EXIT : 'cursors:73',
        OPEN : 'cursors:87',
        TOOL : 'cursors:58',
        DOOR : 'cursors:70',
        LOCK : 'cursors:36',
        UNLOCK : 'cursors:50',
        // CROSS : 'cursors:150',
        CROSS : 'cursors:32',
        AXE : 'cursors:170',
        BUTCHER : 'cursors:170',

        WEAPON : 'icons:80',
        HELMET : 'icons:113',
        CHESTPLATE : 'icons:119',
        GLOVES : 'icons:128',
        BOOTS : 'icons:130',
        NECKLACE : 'icons:134',
        RING : 'icons:133',
        EQUIP : 'icons:170',
        BAG : 'icons:137',
    },

    CAT:{
        ALL         :   0b1111_1111_1111_1111,
        ARMOR       :   0b0000_0000_0001_1110,
        WEAPON      :   0b0000_0000_0000_0001,
        HELMET      :   0b0000_0000_0000_0010,
        CHESTPLATE  :   0b0000_0000_0000_0100,
        GLOVES      :   0b0000_0000_0000_1000,
        BOOTS       :   0b0000_0000_0001_0000,
        NECKLACE    :   0b0000_0000_0010_0000,
        RING        :   0b0000_0000_0100_0000,
        EQUIP       :   0b0000_0000_1000_0000,
        BAG         :   0b0000_0001_0000_0000,
        FOOD        :   0b0000_0010_0000_0000,
        ITEM        :   0b0000_0100_0000_0000,
        DEVICE      :   0b0000_1000_0000_0000,
    },

    PART:{
        HEAD       :   0b0000_1000_0000_0000,
        BODY       :   0b0001_0000_0000_0000,
        HAND_F     :   0b0010_0000_0000_0000,
        EXT        :   0b0100_0000_0000_0000,
        HAIR       :   0b1000_0000_0000_0000,
        BACK       : 0b1_0000_0000_0000_0000,
        CLOTH      : 0b10_0000_0000_0000_0000,
        SHOES      : 0b100_0000_0000_0000_0000,
        HAND_B     : 0b1000_0000_0000_0000_0000,
        HAT        : 0b1_0000_0000_0000_0000_0000,
    },

    FAV:{
        LOVE    : 100,
        LIKE    : 75,   // 交易打8折
        NEUTRAL : 50,   // 預設值
        DISLIKE : 25,   // 無法交易
        HATE    : 10,   // 主動攻擊
    },
    
    SLOT_SIZE : 80,     // slot 的寬、高
    ABSLOT_PAD : 4,     // 技能格的圖示離邊，不蓋到框
    ABSLOT_SIZE : 50,   // 主畫面技能格的寬、高，拖曳技能時的圖示也用它
    OVER_DELAY : 100,   // 註解延遲時間 (unit:ms)
    PRESS_DELAY : 250,  // 按壓技能延遲時間 (unit:ms)
    CAM_CENTER : 0b000,

    // Camera mode
    CAM_LEFT        : 0b0_0001,
    CAM_RIGHT       : 0b0_0010,
    CAM_LEFT_TOP    : 0b0_0100,
    CAM_TOP         : 0b0_1000,
    CAM_BOTTOM      : 0b1_0000,

    SELLER : 'seller',
    BUYER : 'buyer',
    VICTIM : 'victim',
    THIEF: 'thief',

    BTN_NORMAL : 'normal',
    BTN_NOBG : 'nobg',
    BTN_TEXT : 'text',   

    UI_LEFT :       0b000001,
    UI_LEFT_P :     0b000010,
    UI_RIGHT :      0b000100,
    UI_CENTER :     0b000111,
    UI_BOTTOM :     0b001000,
    UI_TOP :        0b010000,
    UI_MSG :        0b010000,
    UI_ALL :        0b111111,

    T_CHANGE_SCENE : 500, // 轉場漸暗時間 ms

    LIGHT : 1.0,    // 火炬光源強度

    HUNGER_INC : 0.1, // 飢餓每分鐘增加量
    THIRST_INC : 0.1, // 口渴每分鐘增加量

    CRAFT_SPEED : 30, // 製作中每回合(1 分鐘)停幾 ms

    UI_MODE_NORMAL : 0, //
    UI_MODE_FILL : 1, //  

    // 動作
    TALK: 'talk',
    TRADE : 'trade',
    OBSERVE : 'observe',
    READ : 'read',
    ATTACK : 'attack',
    PICKUP : 'pickup',
    OPEN : 'open',
    ENTER : 'enter',
    INV : 'inv',
    PROFILE : 'profile',
    CRAFT : 'craft',    // 工作站：開製作面板
    BOARD : 'board',    // 委託板：開委託面板
    DRINK : 'drink',
    FILL : 'fill',      // 裝滿水
    OPEN_DOOR: 'open_door',
    CLOSE_DOOR: 'close_door',
    TURN_ON: 'turn_on',
    TURN_OFF: 'turn_off',
    REST : 'rest',
    WAKE : 'wake',
    STEAL : 'steal',
    LOCK : 'lock',
    UNLOCK : 'unlock',
    BUTCHER : 'butcher',
    CHOP : 'chop',
    MINE : 'mine',
    HARVEST : 'harvest',
    FISH : 'fish',
    REAP : 'reap',      // 種植格：收成
    SOW : 'sow',        // 種植格：播種(開包包選種子)
    WATER : 'water',    // 種植格：澆水
    FERT : 'fert',      // 種植格：施肥
    TILL : 'till',      // 空地：開墾成田(右鍵空地，com_till.js)
    LEVEL : 'level',    // 開墾的田：剷平
    DIG : 'dig',        // 空地：挖水池(右鍵空地，com_dig.js)
    STOCK : 'stock',    // 挖的水池：放魚(開包包選魚)
    BURY : 'bury',      // 挖的水池：填平這一格
    BRIDGE : 'bridge',  // 挖的水池：在這格水上蓋橋
    UNBRIDGE : 'unbridge',  // 挖的水池：拆橋
    SAIL : 'sail',      // 船：上船
    UNSAIL : 'unsail',  // 玩家在船上：下船
    HELM : 'helm',      // 玩家在大船甲板上：去掌舵
    UNHELM : 'unhelm',  // 玩家在掌大船的舵：離開舵
    RESTORE : 'restore',
    // for slot
    BUY : 'buy',
    SELL : 'sell',
    TRANSFER : 'transfer',
    USE : 'use',
    DROP : 'drop',
    SPLIT : 'split',
    OPENBAG : 'openbag',
    PLACE : 'place',
    MOVE: 'move',

    P:  //屬性
    {
        // 基礎屬性
        BASE:["str", "dex", "con", "int", "luk"],
        STR: "str",
        DEX: "dex",
        CON: "con",
        INT: "int",
        LUK: "luk",

        // 戰鬥屬性 
        COMBAT: ["atk","def","range","acc","eva","cri","crid","type"],
        HPMAX : "hpMax",        // 生命上限
        ATK : "atk",            // 攻擊
        DEF : "def",            // 防禦
        RANGE: "range",         // 攻擊半徑
        ACC : "acc",            // 準確
        EVA : "eva",            // 閃避
        CRI : "cri",            // 暴率
        CRID : "crid",          // 暴傷
        PEN : "pen",            // 穿透
        TYPE : "type",          // 攻擊類型: ranged/melee

        // 抗性 (Resists)
        RESIST : ["phy_res", "fire_res", "ice_res", "poison_res"],
        PHY_RES : "phy_res",        // 物抗
        FIRE_RES : "fire_res",      // 火炕
        ICE_RES : "ice_res",        // 冰抗
        POISON_RES : "poison_res",  // 毒抗

        // 元素
        ELM : "elm",            // 元素
        PHY : "phy",            // 物理
        FIRE : "fire",          // 火焰
        ICE : "ice",            // 冰凍  
        POISON : "poison",      // 毒藥

        // 生存屬性
        SURVIVAL : ["hp", "hunger", "thirst"],
        HP      : 'hp',         // 生命
        HUNGER  : 'hunger',     // 飢餓
        THIRST  : 'thirst',     // 口渴

        // 
        BUFF : 'buff',
        HEAL : 'heal',
        DOT : 'dot',
        HOT : 'hot',
        CRIT : "crit",          // 暴擊
        MISS : "miss",          // 失誤

        META : ['type', 'atk','def','range'],

        // 物品屬性
        ITEMS : ['endurance','storage','capacity','times'],
        ENDURANCE : 'endurance',
        STORAGE : 'storage',
        CAPACITY : 'capacity',
    },

    // 基礎屬性
    BASE : ["str", "dex", "con", "int", "luk"],
    BASE_DEF : {str:5, dex:5, con:5, int:5, luk:5},     // 1 級的五圍；角色照 level.js 的 innate()
    STR: "str",
    DEX: "dex",
    CON: "con",
    INT: "int",
    LUK: "luk",

    // 戰鬥屬性 
    COMBAT: ["atk","def","range","acc","eva","cri","crd","type"],
    HPMAX : "hpMax",        // 生命上限
    ATK : "atk",            // 攻擊
    DEF : "def",            // 防禦
    RANGE: "range",         // 攻擊半徑
    ACC : "acc",        // 準確
    EVA : "eva",        // 閃避
    CRI : "cri",        // 暴率
    CRD : "crd",        // 暴傷
    PEN : "pen",        // 穿透
    TYPE : "type",      // 攻擊類型: ranged/melee
    ANIM : "anim",      // 武器普攻動畫(anim.json 的 id)，不在 COMBAT 裡(COMBAT 會顯示在面板)
    // 攻擊類型
    RANGED : 'ranged',
    MELEE : 'melee',
    
    PCT: [  "acc","eva","cri","pen",
            "phy_res","fire_res","ice_res","poison_res"],

    // 抗性 (Resists)
    RESIST : ["phy_res", "fire_res", "ice_res", "poison_res"],
    PHY_RES : "phy_res",        // 物抗
    FIRE_RES : "fire_res",      // 火炕
    ICE_RES : "ice_res",        // 冰抗
    POISON_RES : "poison_res",  // 毒抗

    // 元素
    ELM : "elm",            // 元素
    PHY : "phy",            // 物理
    FIRE : "fire",          // 火焰
    ICE : "ice",            // 冰凍  
    POISON : "poison",      // 毒藥

    // 狀態
    HP : 'hp',              // 生命
    CTRL : 'ctrl',          // 被控制(無法行動)
    // 生存相關屬性
    SURVIVAL : ["hunger", "thirst"],    
    HUNGER : 'hunger',      // 飢餓
    THIRST : 'thirst',      // 口渴

    // eff 類型
    DEBUFF : 'debuff',
    BUFF : 'buff',
    HEAL : 'heal',
    SUMMON : 'summon',     // 技能 tag：召喚類(如放置持續存在的地面區域)
    DOT : 'dot',
    HOT : 'hot',
    // 其他
    CRIT : "crit",          // 暴擊
    MISS : "miss",          // 失誤

    META : ['type', 'atk','def','range'],

    // 物品屬性
    ITEMS : ['endurance','storage','capacity','times'],
    ENDURANCE : 'endurance',
    STORAGE : 'storage',
    CAPACITY : 'capacity',
    TIMES : 'times',
    DFT: 'dft',     // 預設值
    KEEP: 'keep',   // 
    
    // 屬性
    P_ATTACK : 'attack',
    P_DEFENSE : 'defense',
    P_RANGE : 'range',
    P_STORAGE : 'storage',
    P_CAPACITY : 'capacity',
    P_TIMES : 'times',
    P_ENDURANCE : 'endurance',
    P_KEEP : 'keep',

    // UiInfo Type
    IF_SLOT : 0,
    IF_PROP : 1,
    IF_BTN : 2,
    IF_ABILITY : 3,
    IF_ABILITY_TB : 4,
    IF_ACTIVE : 5,
    IF_ACTIVE_TB : 6,

    // 任務類型
    KILL : 'kill',
    TALK : 'talk',
    FIND : 'find',
    REPORT : 'report',
    //
    INV : 'inv',

    // 頭像大小
    PORTRAITS_W : 80,
    PORTRAITS_H : 80,
    PORTRAITS: {W:80,H:80},

    // state
    ST:{
        IDLE : 'idle',
        NEXT : 'next',
        MOVING : 'moving',
        SLEEP : 'sleep',
        ATTACK : 'attack',
        DEATH : 'death',
        ABILITY : 'ability',
        UNDERATTACK : 'underattack',
        ACTION : 'action',
        BUSY : 'busy',          // 持續動作(com_busy.js)：不等輸入，回合自動跑
        AIM : 'aim',            // 點一個位置(com_aim.js，拋竿瞄準)
    },

    // weight
    W:
    {
        BLOCK : 1000,   
        DOOR : 20,
        NODE : 10,
        EMPTY : 1,
    },

    // schedule 延遲
    SH_LATENCY : 5, // 5 m

    // tile size
    TILE_W : 32,
    TILE_H : 32,

    // ability type
    ACTIVE : 'active',
    PASSIVE : 'passive',
    SPELL : 'spell',
    ATTACK : 'attack',
    SELF : 'self',
    ENEMY : 'enemy',

    // ability scope
    SCOPE : 'scope',
    SINGLE : 'single',
    GROUP : 'group',
    AREA : 'area',
    CONE : 'cone',
    DASH : 'dash',
    ARC : 'arc',
    LINE : 'line',     // 直線、撲擊：只有敵人的重招用(core/heavy.js)
    LEAP : 'leap',

    // path
    PATH_NONE : -1, // 找不到路徑
    PATH_BLK : 0,   // 有阻擋
    PATH_OK : 1,    // 無阻擋
    PATH:
    {
        NONE : -1, // 找不到路徑
        BLK : 0,   // 有阻擋
        OK : 1,    // 無阻擋
    },

    // 
    DIS: 'dis',
    EN: 'en',
    HIDE: 'hide',

    MODE:
    {
        NORMAL : 'normal',
        COMBAT : 'combat',
    },

    EVT:{
        REFRESH:'refresh',
        ONDEAD:'ondead',
        ONREVIVE:'onrevive',
        UNDERATK:'underatk',
        STOLEN:'stolen',
        DAMAGE:'damage',
        TURNSTART:'turnstart',
        TURNEND:'turnend',
        PASSTIME:'passtime',    // 睡覺快轉(分鐘)
        UPDATETIME:'updatetime',
        UPDATEEQUIP:'updatequip',
        ONPICKUP:'onpickup',
    },

}

export const UI =
{
    MODE:{NORMAL:0,FILL:1,PLACE:2,SOW:3},
    // 字分四層：面板標題 TITLE 26 粗體、小節標題 GOLD 20 粗體(uicomponents 的 headText)、內文 TEXT 20、補充說明 SUB 16
    TXT:{TITLE:'#f0cf86', GOLD:'#dcae5c', TEXT:'#efe4d2', SUB:'#c4ad8c'},
    TONE:{title:{color:'#f0cf86',fontSize:26,bold:true}, head:{color:'#dcae5c',bold:true}, sub:{color:'#c4ad8c',fontSize:16}},
    ICON_SIZE: 24,      // 按鈕裡的 ui-* 圖示
    // skin＝九宮格圖(ui/skin.js)，其他欄位是圖沒載到時的純色底
    BG:{
        PANEL:{color:GM.COLOR.PRIMARY,skin:'panel'},
        BORDER:{strokeColor:GM.COLOR.GRAY,strokeWidth:2,skin:'frame'},
        BORDER_DARK:{strokeColor:GM.COLOR.DARK,strokeWidth:2,skin:'panel'},
        SLOT:{color:GM.COLOR.SLOT,strokeColor:GM.COLOR.WHITE,strokeWidth:2,skin:'slot'},
        SLOT_NB:{color:GM.COLOR.SLOT,skin:'slot'},
        PRIMARY:{color:GM.COLOR.PRIMARY,skin:'page'},
        CLEAR:{alpha:0},
        BLACK:{color:GM.COLOR.BLACK},
        DARK:{color:GM.COLOR.DARK,skin:'inset'},
        LIGHT:{color:GM.COLOR.LIGHT,skin:'page'},
        DARK_DIM:{color:GM.COLOR.DARK,alpha:0.5},
        DARK_BORDER:{color:GM.COLOR.DARK,strokeColor:GM.COLOR.GRAY,strokeWidth:2,skin:'popup'},
        DARK_BORDER3:{color:GM.COLOR.DARK,strokeColor:GM.COLOR.GRAY,strokeWidth:3,skin:'popup'},
        DIM:{color:GM.COLOR.BLACK,alpha:0.5},
        DIM_L:{color:GM.COLOR.BLACK,alpha:0.5,radius:{tl:10,bl:10}},
    },
    BTN:{
        DEF:'def',ITEM:'itm',OPTION:'option',
        CHECK:'check',FOLD:'fold',DROP:'drop',
    },
    SPACE:{
        FRAME: {left:10, right:10, top:10, bottom:10, item:10},
        HUD: {left:12, right:12, top:12, bottom:12},
        LRTB: { p5:{left:5, right:5, top:5, bottom:5},
                p10:{left:10, right:10, top:10, bottom:10}},
        
        LRTBI: { p5:{left:5, right:5, top:5, bottom:5, item:5},
                p10:{left:10, right:10, top:10, bottom:10, item:10}},

        LRTBIL: {p5:{left:5, right:5, top:5, bottom:5, item:5, line:5}},

        TBIL: {p5:{top:5, bottom:5, item:5, line:5}},

        LRTB_5: {left:5, right:5, top:5, bottom:5},
        LRTBI_5: {left:5, right:5, top:5, bottom:5, item:5},
        
        LRTB_10: {left:10, right:10, top:10, bottom:10},
        LRTBI_10: {left:10, right:10, top:10, bottom:10, item:10},
    },
    TAG:{
        MAIN:'main',
        PROFILE:'profile',
        INV:'inv',
        DIALOG:'dialog',
        STORAGE:'storage',
        OPTION:'option',
        TRADE:'trade',
        INFO:'info',
        OBSERVE:'observe',
        CONFIRM:'confirm',
        COUNT:'count',
        ABILITY:'ability',
        DEBUGER:'debuger',
        EFFECT:'effect',
        MESSAGE:'message',
        CHANGESCENE:'changescene',
        GAMEOVER:'gameover',
        SETTING:'setting',
        SELECT:'select',
        CRAFT:'craft',
        BOARD:'board',
        SLEEP:'sleep',
        SLEEPING:'sleeping',
        COVER:'cover',
        DRAGGED:'dragged',
        MISC:'misc',
        MAPLEGEND:'maplegend',
        BUTTONS:'buttons',
        CURSOR:'cursor',
        STEAL:'steal',
        POPUP:'popup',
    },
    INFO:{
        SLOT:'slot',
        PROP:'prop',
        BTN:'btn',
        ABILITY:{LR:'ablr',TB:'abtb'},
        ACTIVE:{LR:'aclr',TB:'actb'},
        NODE:'node',
    },
    SCROLL:{
        DEF: 'def',
        CON: 'con'
    },
    SLIDER:{
        NV:'nv',    // no value
        VL:'vl',    // value left
        VR:'vr',    // value right
    },
    PROGRESS:{
        BGNV:'bgnv',    // bg + no value
        NBNV:'nbnv',    // no bg + no value
        BGV:'bgv',      // bg + value
        NBV:'nbv',      // no bg + value    
    },
    
}

export const ROLE_ATTRS = {
    [GM.P_ATTACK]: 0,
    [GM.P_DEFENSE]: 0,
    [GM.P_RANGE]: 1,
};

export const RESIST_MAP = { 
    [GM.PHY]: GM.PHY_RES, 
    [GM.FIRE]: GM.FIRE_RES, 
    [GM.ICE]: GM.ICE_RES, 
    [GM.POISON]: GM.POISON_RES, 
};

export const ACT_TYPE = {
    [GM.DOT] : 'act_dot',
    [GM.HOT] : 'act_hot',
    [GM.BUFF] : 'act_buff',
};

export const CAT2ICON = {
    [GM.CAT.WEAPON] : GM.ICON.WEAPON,
    [GM.CAT.HELMET] : GM.ICON.HELMET,
    [GM.CAT.CHESTPLATE] : GM.ICON.CHESTPLATE,
    [GM.CAT.GLOVES] : GM.ICON.GLOVES,
    [GM.CAT.BOOTS] : GM.ICON.BOOTS,
    [GM.CAT.NECKLACE] : GM.ICON.NECKLACE,
    [GM.CAT.RING] : GM.ICON.RING,
    [GM.CAT.EQUIP|GM.CAT.BAG] : GM.ICON.BAG,
};

export const PART_DEPTH = Object.freeze({
    [GM.PART.BODY] : 0,
    [GM.PART.HEAD] : 2,
    [GM.PART.HAIR] : 2.5,
    [GM.PART.HAND_F] : 5,
    [GM.PART.HAND_B] : 5,
    [GM.PART.EXT] : 6,
    [GM.PART.BACK] : 1.5,
    [GM.PART.CLOTH] : 0.7,
    [GM.PART.SHOES] : 0.2,
    [GM.PART.HAT] : 3,
    [GM.CAT.HELMET] : 3,
    [GM.CAT.CHESTPLATE] : 1,
    [GM.CAT.GLOVES] : 5,
    [GM.CAT.BOOTS] : 0.5,
    [GM.CAT.WEAPON] :4,
    [GM.CAT.EQUIP] :4,
    [GM.CAT.ITEM] :4,
    [GM.CAT.FOOD] :4,   // 暫拿的魚(放進水池)
});

// role.json 的部位欄位 → GM.PART
export const ROLE_PART = Object.freeze({
    body : GM.PART.BODY,
    shoes : GM.PART.SHOES,
    cloth : GM.PART.CLOTH,
    head : GM.PART.HEAD,
    hair : GM.PART.HAIR,
    hat : GM.PART.HAT,
    handF : GM.PART.HAND_F,
    handB : GM.PART.HAND_B,
});

// 結構：_shape(翻面、執行期動畫) → rig(body 的 x/y/a，資料擺放層) → 身體圖(0,0)、衣服鞋子護甲靴子、三個支點節點
// 支點節點(看不見的子 container，位置寫在 body 的 part.json：neck/wristF/wristB {x,y}，相對 rig)：
// 掛在節點的部位跟著節點轉，depth 只在節點裡排，節點整組用 NODE_DEPTH 跟其他部位排
// neckB：頭髮後片用，位置同 neck(資料沒有自己的支點，NODE_PIVOT)，整組排在身體跟後手後面
export const NODE_DEPTH = Object.freeze({neckB:-2, neck:1.5, wristF:4, wristB:-1});
export const NODE_PIVOT = Object.freeze({neckB:'neck'});
// 武器動畫在動這個節點時整組暫時搬到的 depth(後手射箭：舉到頭、身體前面，前手後面)，收回後回 NODE_DEPTH
export const NODE_DEPTH_ANIM = Object.freeze({wristB:3});
export const PART_NODE = Object.freeze({
    [GM.PART.HEAD] : 'neck',
    [GM.PART.HAIR] : 'neck',
    [GM.PART.HAT] : 'neck',
    [GM.CAT.HELMET] : 'neck',
    [GM.PART.HAND_F] : 'wristF',
    [GM.CAT.WEAPON] : 'wristF',
    [GM.CAT.GLOVES] : 'wristF',
    [GM.PART.HAND_B] : 'wristB',
});
// back 後片預設跟本體同節點、depth 用 PART_DEPTH[BACK]（手、手套的後片在武器後面，前片在武器前面）；頭髮後片進 neckB
export const BACK_NODE = Object.freeze({[GM.PART.HAIR] : 'neckB'});

// 部位／裝備掛的節點：手持道具(武器、CAT_EQUIP 如火把、暫拿的 CAT_ITEM 如種子袋)照 equip.hand(後手＝wristB)，其他照 PART_NODE
export const nodeFor = (type, equip)=>type===GM.CAT.WEAPON || type===GM.CAT.EQUIP || type===GM.CAT.ITEM ? handOf(equip) : PART_NODE[type];

// 靜態合成(角色面板、ghost)不建節點、攤成一層時的 depth：節點整組的 depth＋節點裡的 depth/100
const _flat = (node, d)=>node ? NODE_DEPTH[node] + d/100 : d;
export function flatDepth(type, node=PART_NODE[type])
{
    const back = BACK_NODE[type];
    return {
        sprite: _flat(node, PART_DEPTH[type]),
        ext: _flat(node, PART_DEPTH[GM.PART.EXT]),
        back: back ? _flat(back, PART_DEPTH[type]) : _flat(node, PART_DEPTH[GM.PART.BACK]),
        // 手套的 handB＝後手那組前後片，進 wristB
        rear: _flat('wristB', PART_DEPTH[type]),
        rearBack: _flat('wristB', PART_DEPTH[GM.PART.BACK]),
    };
}

export const ORDER = [
    GM.TALK,
    GM.TRADE,
    GM.OBSERVE,
    GM.READ,
    GM.ATTACK,
    GM.OPEN,
    GM.ENTER,
    GM.OPEN_DOOR,
    GM.CLOSE_DOOR,
    GM.INV,
    GM.PROFILE,
    GM.CRAFT,
    GM.BOARD,
    GM.DRINK,
    GM.FILL,
    GM.CHOP,
    GM.MINE,
    GM.HARVEST,
    GM.FISH,
    GM.REAP,
    GM.SOW,
    GM.WATER,
    GM.FERT,
    GM.LEVEL,
    GM.STOCK,
    GM.BRIDGE,
    GM.UNBRIDGE,
    GM.BURY,
    GM.BUTCHER,
    GM.SAIL,
    GM.REST,
    GM.WAKE,
    GM.BUY,
    GM.SELL,
    GM.TRANSFER,
    GM.USE,
    GM.DROP,
    GM.SPLIT,
    GM.OPENBAG,
    GM.PLACE,
    GM.LOCK,
    GM.UNLOCK,
    GM.UNSAIL,
    GM.HELM,
    GM.UNHELM,
    GM.RESTORE,
    GM.PICKUP,
];

export const GS = {
    mode: GM.MODE.NORMAL
};






