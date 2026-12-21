// services/dragService.js
// import { Ui, UiInv, UiCover, UiMain, UiDragged, UiInfo } from '../ui.js';
import InventoryService from './inventoryService.js'
import {GM} from '../core/setting.js'
import Ui from '../ui/uicommon.js'
import UiInv from '../ui/uiinv.js'
import UiMain from '../ui/uimain.js'
import UiInfo from '../ui/uiinfo.js'
import UiCover from '../ui/uicover.js'
import UiDragged from '../ui/uidragged.js'
import UiMessage from '../ui/uimessage.js'


export default class DragService 
{
    static _downOnSlot = false;
    
    // ---  拖曳 Slot ---
    static _tryPickFromSlot(slot, pointerX, pointerY)
    {
        if (slot.isEmpty || !slot.enabled) {return false;}
        // 1. 顯示拖曳影像
        UiDragged.set(slot);           
        UiDragged.setPos(pointerX, pointerY);
        // 2. 取出：把原格子清空
        if(!slot.deferredDrag) {slot.empty();}
        // 3. 設定裝備欄位的背景顏色
        UiInv.checkEquipSlots(slot.cat, UiDragged.dat);
        return true;
    }

    static _dropOnSlot(slot) 
    {
        const from = UiDragged.obj;
        if(from.deferredSource)
        {
            if(slot.enabled && from.deferredSource.takeDragged(slot))
            {
                UiDragged.empty();
                Ui.refreshAll();
            }
            return;
        }
        if(slot.acceptDragged)
        {
            if(slot.enabled && slot.acceptDragged(from))
            {
                UiDragged.empty();
                Ui.refreshAll();
            }
            return;
        }
        if (!slot.isValid)
        {
            const o = UiDragged.checkCat(slot.cat) && slot.handBlock?.(UiDragged.dat);
            if (o) { UiMessage.push('_hand_busy'.lab({item:o.lab})); }
            return;
        }
        // 由外部移到player時，觸發
        const result = InventoryService.handleDrop({ from, to: slot });
        this._finish(result, slot);
    }

    // --- 拖曳 Ability ---
    static _startAbilityDrag(abilitySlot) 
    {
        const p = abilitySlot.scene.input.activePointer;
        // 1. 顯示拖曳影像
        UiDragged.set(abilitySlot);
        UiDragged.setPos(p.x, p.y);
        // 2. 取出：把原格子清空
        abilitySlot.empty?.();
    }

    static _dropOrClickOnAbilitySlot(abilitySlot) 
    {
        const owner = abilitySlot.owner;
        if(UiDragged.on)    // 放下技能格
        {
            const src = UiDragged.obj;

            // // 1. 清除重複
            // owner.skill.getSlots().find((slotId, i) => {
            //         if (slotId === src.id) {owner.skill.clearSlotAt(i);}
            //     }
            // );
            // // 2. 如果 skillSlot 不是空的，要交換位置
            // !skillSlot.isEmpty && owner.skill.setSlotAt(src.i, skillSlot.id);
            // // 3. 設定新的技能
            // owner.skill.setSlotAt(skillSlot.i, src.id);

            owner.setSlot(abilitySlot.i, src.id, src.i);

            // 4. 清空拖曳
            src.empty();
            // 5. 更新畫面
            Ui.refreshAll();
        }
        else if(!abilitySlot.isEmpty) // 點擊 AbilitySlot
        {
            abilitySlot.toggle();  // 進入選取狀態(group技能會在_select()裡立刻生效，其餘等待點擊目標)
        }
    }

    static _finish(result, slot) 
    {
        if(result === 'moved')
        {
            UiCover.close();
            UiMain.enable(true);
            slot.over();
        }
        else if(result === 'traded')
        {
            UiCover.close();
            UiMain.enable(true);
            Ui.refreshAll();    // 更新 gold
            slot.over();
        }
        else if(result === 'merged')
        {
            UiDragged.update();
            slot.update();
        }
    }

    // 跟著滑鼠移動拖曳影像
    static _onpointermove(pointer)
    {
        if (!UiDragged.on) return;
        const x = pointer.x, y = pointer.y;
        UiDragged.setPos(x, y);
    }

    static _onpointerup(pointer) 
    {
        if(UiDragged.isAbility) // 在 AbilitySlot 以外的地方放開，就會清除
        {
            UiDragged.empty();
        }
    }

    static _onpointerdown(pointer)
    {
        if(this._downOnSlot) // 代表按在 slot 上，_downOnSlot 設 false
        {
            this._downOnSlot = false;
        }
        else if(UiDragged.isSlot) // 按在 Slot 以外的地放，就會 drop
        {
            UiDragged.drop();
        }
    }

    ////////////////////////////////////////////////////////////////
    // public
    ////////////////////////////////////////////////////////////////
    static init(scene) 
    {
        // 切換場景時，scene.input會被清除，所以 scene.input 要再設一次
        scene.input.on('pointermove', (pointer) => {this._onpointermove(pointer);});

        scene.input.on('pointerup', (pointer) => {this._onpointerup(pointer);});

        scene.input.on('pointerdown', (pointer) => {this._onpointerdown(pointer);});

        // scene.events.once('shutdown', () => { this._cancel(); });
    }

    // --- 小工具給 Slot/AbilitySlot 呼叫 ---
    static onSlotDown(slot, x, y) 
    {
        UiInfo.close(); 
        
        this._downOnSlot = true;    // 按在 slot 上時，_downOnSlot 設 true
        if (Ui.mode === GM.UI_MODE_FILL) 
        {
            slot.fill('capacity');
            Ui.refreshAll();
            return;
        }

        if (UiDragged.on) // 目前有拖曳 => 視為放下
        {
            this._dropOnSlot(slot);     
        } 
        else if (!slot.isEmpty) // 無拖曳，且 slot 不為空 => 視為選取
        {
            this._tryPickFromSlot(slot, slot.left + x, slot.top + y);
        }
    }

    static onAbilityDown(abilitySlot, x, y, pressIdHolder) 
    {
        this._startAbilityDrag(abilitySlot);
    }

    static onAbilityUp(abilitySlot) 
    {
        this._dropOrClickOnAbilitySlot(abilitySlot);
    }
}
