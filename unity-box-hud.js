(() => {
  'use strict';

  // Positions are relative to the top centre of the Unity screen.
  // UI_Gameplay overrides TrayGoalCard and centres seven 106-unit slots with 10-unit gaps.
  const goalCards=[
    {left:-476,top:172,progress:195.17},
    {left:-130,top:171,progress:188.1},
    {left:202,top:169,progress:195.17}
  ];
  const tray={left:-404,top:481,width:840,height:140};
  const slotSize=106,slotStep=116,playSlots=5,totalSlots=7;
  const slotInset=(tray.width-(slotSize+(totalSlots-1)*slotStep))/2;
  const slotTop=(tray.height-slotSize)/2;
  const assetRoot='./Art/UnityBoxHUD/';
  const atlas=window.TIDY_UNITY_CATEGORY_ICONS;
  const normalize=name=>name?.normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase();
  const byType=new Map(),byName=new Map();
  for(const [index,[id,name]] of atlas.entries.entries()){
    const entry={name,index};
    byType.set(id,entry);
    const key=normalize(name);
    byName.set(key,byName.has(key)?null:entry);
  }

  function element(tag,cls,text){
    const node=document.createElement(tag);
    node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function image(file,cls){
    const node=element('img',cls);
    node.src=assetRoot+file;node.alt='';node.draggable=false;
    return node;
  }
  function position(node,left,top){
    node.style.left=left+'px';node.style.top=top+'px';
  }

  function category(order){
    const entry=byType.get(Number(order.targetType??order.group));
    const label=normalize(order.label);
    if(entry&&(!label||normalize(entry.name)===label||order.targetType!=null&&order.targetType!==order.group||
      /^nhom \d+$/.test(label)))return entry;
    return byName.get(label);
  }
  function boxCard(entry,index,roomItems,thumb){
    const layout=goalCards[index];
    const card=element('div','unity-goal-card');
    position(card,layout.left,layout.top);
    if(index===2){
      const lock=element('div','unity-goal-lock');
      lock.dataset.unityHudHit='';
      lock.setAttribute('aria-label','Hộp khóa');
      lock.append(image('ingame_box_locked.png','unity-hud-art'),
        element('span','unity-goal-unlock','Unlock'),
        image('ingame_icon_ads_big.png','unity-goal-ad'));
      card.append(lock);
      return card;
    }
    if(!entry.order){card.hidden=true;return card;}
    const {order,count}=entry,icon=element('div','box-art');
    const info=category(order);
    if(info){
      const column=info.index%atlas.columns,row=Math.floor(info.index/atlas.columns);
      icon.style.backgroundSize=(atlas.columns*100)+'% '+(atlas.rows*100)+'%';
      icon.style.backgroundPosition=(100*column/(atlas.columns-1))+'% '+(100*row/(atlas.rows-1))+'%';
      icon.classList.add('unity-category-icon');
    }else{
      const item=roomItems.find(it=>it.group===order.group);
      if(item)icon.append(thumb(item.asset));
    }
    const progress=element('div','unity-box-progress',count+'/'+order.count);
    progress.style.left=layout.progress+'px';
    card.append(image('ingame_box_normal.png','unity-hud-art'),
      element('span','unity-goal-title',info?.name??order.label),icon,progress);
    return card;
  }
  function waitingSlot(item,index,warn,thumb){
    const cell=element('div','unity-waiting-slot');
    position(cell,slotInset+index*slotStep,slotTop);
    if(index>=playSlots){
      cell.title='Ô chờ khóa '+(index+1);cell.dataset.unityHudHit='';
      cell.append(image('ingame_frame_items_locked.png','unity-hud-art'),
        image('ingame_icon_ads_small.png','unity-waiting-ad'));
    }else{
      cell.title='Ô chờ '+(index+1);
      if(item){
        const sprite=thumb(item.asset);sprite.loading='eager';sprite.draggable=false;
        sprite.className='unity-waiting-item';cell.append(sprite);
      }
      if(warn&&index===playSlots-1)cell.classList.add('unity-waiting-warn');
    }
    return cell;
  }

  function render(boxes,waiting,orders,items,roomItems,thumb){
    boxes.replaceChildren(...goalCards.map((_,index)=>boxCard(orders[index],index,roomItems,thumb)));
    waiting.replaceChildren(...Array.from({length:totalSlots},(_,index)=>
      waitingSlot(items[index],index,items.length===playSlots-1,thumb)));
  }

  function place(hud,frame){
    hud.style.setProperty('--unity-hud-left',frame.cx+'px');
    hud.style.setProperty('--unity-hud-top',frame.top+'px');
    hud.style.setProperty('--unity-hud-scale',frame.scale);
  }

  function hit(frame,sx,sy){
    if(!frame||!UnityBoosterHUD.contains(frame,sx,sy))return null;
    const x=(sx-frame.cx)/frame.scale,y=(sy-frame.top)/frame.scale;
    const locked=goalCards[2];
    if(UnityBoosterHUD.contains({left:locked.left-9,top:locked.top+25.1,width:298,height:246},x,y))
      return 'Hộp khóa';
    const slotX=x-tray.left-slotInset,slot=Math.floor(slotX/slotStep);
    if(slot>=playSlots&&slot<totalSlots&&slotX-slot*slotStep<=slotSize&&y>=tray.top+slotTop&&y<=tray.top+slotTop+slotSize)
      return 'Ô chờ khóa '+(slot+1);
    return null;
  }

  window.UnityBoxHUD={render,place,hit};
})();
