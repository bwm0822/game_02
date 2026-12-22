// services/inventoryService.js
import {GM} from '../core/setting.js'
import Story from '../systems/story.js'

function sameItem(a, b) {return a?.content && b?.content && a.content.id === b.content.id;}

function mergePossible(from, to) 
{
    return sameItem(from, to) && (to.dat?.cps ?? 1) > 1 && (to.content?.count ?? 0) < to.dat.cps;
}

function doMerge(from, to) 
{
    const toCount = to.content.count ?? 0;
    const dragged = from.content.count ?? 0;
    const cps = to.dat.cps;
    const merged = Math.min(toCount + dragged, cps);
    const remain = dragged - (merged - toCount);
    to.content.count = merged;
    from.content.count = remain;
    if(from.owner!==to.owner) {Story.onItem();}
    return 'merged';
}

// 游標上那疊超過 cps（工作站拿出來的）：只能放空格（放 cps 個、剩下留在游標）或合併，不能互換
function overCps(from) {return (from.content?.count ?? 0) > (from.dat?.cps ?? 1);}

function doPart(from, to)
{
    const cps = from.dat?.cps ?? 1;
    to.content = {...from.content, count:cps};
    from.content.count -= cps;
    return 'merged';
}

function doSwap(from, to)
{
    const ret = to.isEmpty ? 'moved' : 'swapped';
    const trigger = from.owner!==to.owner;  // 要先判斷，因為下面會改變from.owner 
    const tmp = from.content;
    from.content = to.content;
    to.content = tmp;
    if(trigger) {Story.onItem();}
    return ret;
}

// function trading(from, to) {return from.owner.tradeType !== to.owner.tradeType;}
function trading(from, to) {return from.owner.info?.act===GM.TRADE && from.owner!==to.owner;}

export default class InventoryService 
{
    // 入口：處理放下
    static handleDrop({ from, to }={}) 
    {
        if (!to.enabled) {return 'blocked';}

        // 交易
        if (trading(from, to)) 
        {
            if (!to.isEmpty) {return 'blocked';}
            const ok = from.owner.sell(from, to.i, to.isEquip);
            return ok ? 'traded' : 'blocked';
        }
        // 合併
        else if (mergePossible(from, to)) {return doMerge(from, to);}
        else if (overCps(from)) {return to.isEmpty ? doPart(from, to) : 'blocked';}
        // 移動 / 互換 
        else {return doSwap(from, to);}
    }

    // 分堆（給 Option.split 呼叫）
    static split(slot, count)
    {
        if (!slot?.content?.count || count <= 0 || count >= slot.content.count) return false;
        slot.owner.split(slot, count);
        return true;
    }

    // 供 openbag 使用：把 ent（背包裡的包包 Slot）包裝成擁有 storage 的虛擬 owner，
    // 讓 UiStorage 可以顯示、寫入這個包包的內容，而不需要讓 Slot 本身混入 owner 專屬介面
    static asOwner(ent)
    {
        const storage = ent.storage;
        return {
            info: {},
            storage,
            receive(content, i)
            {
                storage.items[i] = content;
                Story.onItem();
                return 0;
            },
            close: () => ent.setEnable(true),
            drop: (dragged) => GM.player.drop(dragged),
        };
    }
}
