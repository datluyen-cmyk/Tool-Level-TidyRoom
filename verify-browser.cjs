const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL,fileURLToPath}=require('node:url');
const {gzipSync}=require('node:zlib');
const {chromium}=require(process.env.TIDY_PLAYWRIGHT || 'playwright');
const url=process.env.TIDY_TEST_URL || pathToFileURL(path.join(__dirname,'index.html')).href;

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.TIDY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:process.env.TIDY_HEADFUL!=='1'});
  try{
    const page=await browser.newPage({viewport:{width:1460,height:970}}),errors=[],network=[];
    await page.addInitScript(()=>{
      window.showOpenFilePicker=undefined;
      window.showSaveFilePicker=undefined;
      window.showDirectoryPicker=undefined;
    });
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>{network.push(r.request().url());return r.abort();});
    await page.goto(url);
    const wait=expr=>page.waitForFunction(expr);
    const waitArt=source=>page.waitForFunction(value=>!playingLoad&&document.getElementById("artSource").value===value,source);
    await wait(()=>document.querySelectorAll('.asset-card').length>0);
    assert(await page.evaluate(()=>level.items.length===0&&level.background.asset==='Art/RoomSortOffline/Rooms/1.jpg'));
    assert.equal(await page.locator('#artSource').inputValue(),'new');
    await page.locator('#toggleTheme').click();
    assert.equal(await page.locator('#toggleTheme').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#search').evaluate(el=>getComputedStyle(el).colorScheme),'dark');
    await page.reload();
    await wait(()=>document.querySelectorAll('.asset-card').length>0);
    assert.equal(await page.locator('#toggleTheme').getAttribute('aria-pressed'),'true');
    await page.locator('#toggleTheme').click();
    assert.equal(await page.locator('#toggleTheme').getAttribute('aria-pressed'),'false');
    const selectRoomTwo=async()=>{
      await page.locator('#bgTab').click();
      await page.locator('#search').fill('Background_2_');
      await page.locator('[data-path="Art/RoomSortOffline/Rooms/2.jpg"]').click();
      await page.locator('#search').clear();
      await page.locator('#itemsTab').click();
    };
    const resumeDraft=async()=>{
      await page.locator('#library').click();
      await page.locator('#resumeDraft').click();
      await page.locator('#loadDialog').waitFor({state:'hidden'});
    };
    assert.match(await page.locator('#assetTotal').innerText(),/2\.376 ảnh vật phẩm/);
    assert.equal(await page.locator('#assetList').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
    const divider=await page.locator('#resizeCatalog').boundingBox();
    const initialCatalog=await page.locator('.assets').boundingBox();
    await page.mouse.move(divider.x+divider.width/2,divider.y+80);
    await page.mouse.down();
    await page.mouse.move(divider.x+divider.width/2+84,divider.y+80,{steps:8});
    await page.mouse.up();
    assert((await page.locator('.assets').boundingBox()).width>initialCatalog.width+75);
    assert.equal(await page.locator('#assetList').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
    const narrowed=await page.locator('#resizeCatalog').boundingBox();
    await page.mouse.move(narrowed.x+narrowed.width/2,narrowed.y+80);
    await page.mouse.down();
    await page.mouse.move(narrowed.x+narrowed.width/2-84,narrowed.y+80,{steps:8});
    await page.mouse.up();
    assert.equal(await page.locator('#assetList').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
    const rightPanel=page.locator('#inspector'),rightWidth=(await rightPanel.boundingBox()).width;
    const rightDivider=page.locator('#resizeInspector'),rightStart=await rightDivider.boundingBox();
    await page.mouse.move(rightStart.x+4,rightStart.y+80);
    await page.mouse.down();await page.mouse.move(rightStart.x-76,rightStart.y+80,{steps:8});await page.mouse.up();
    assert((await rightPanel.boundingBox()).width>rightWidth+70);
    const shiftedRight=await rightDivider.boundingBox();
    await page.mouse.move(shiftedRight.x+4,shiftedRight.y+80);
    await page.mouse.down();await page.mouse.move(shiftedRight.x+84,shiftedRight.y+80,{steps:8});await page.mouse.up();
    assert.equal((await rightPanel.boundingBox()).width,rightWidth);
    await page.evaluate(()=>document.querySelector('.shell').style.removeProperty('--inspector-resized'));
    await page.locator('#jsonTab').click();
    assert.equal((await rightPanel.boundingBox()).width,rightWidth);
    await page.locator('#layerTab').click();
    for(const id of ['undo','redo','autoCheckSolvable','marqueeSelect'])assert.equal(await page.locator('#'+id).count(),0);
    assert.equal(await page.locator('#groupFilter option[value="11004"]').count(),0);
    await page.locator('#search').fill('11004');
    assert.equal(await page.locator('.asset-card').count(),0);
    await page.locator('#search').clear();
    await page.locator('#unusedTab').click();
    await page.locator('#groupFilter option[value="11004"]').waitFor({state:'attached'});
    assert.equal(await page.locator('#unusedTab').getAttribute('aria-pressed'),'true');
    await page.locator('#groupFilter').selectOption('11004');
    assert.equal(await page.locator('.asset-card').count(),5);
    await page.locator('#groupFilter').selectOption('');
    await page.locator('#search').fill('101-1');
    const usedBook=page.locator('[data-path="Art/RoomSortOffline/Items/101-1.png"]');
    assert.equal(await usedBook.count(),0);
    await page.locator('#itemsTab').click();
    assert.equal(await usedBook.count(),1);
    await page.locator('#search').clear();
    await page.locator('#levelAssetsTab').click();
    for(const [pack,count] of [['gdd',137],['gdd-updated',137],['gdd-redraw',10],['happy',65],['tidy',100],['roomsort',139],['roomsort-new',160]]){
      await page.locator('#assetLevelPack').selectOption(pack);
      await page.waitForFunction(count=>$('assetLevelNumber').options.length===count,count);
      const expected=await page.evaluate(()=>[...new Set(assetLevelPack.levels[0].items.map(it=>it.asset))].slice(0,48));
      assert.deepEqual(await page.locator('#assetList .asset-card').evaluateAll(cards=>cards.map(c=>c.dataset.path)),expected);
    }
    const redrawPaths=await page.evaluate(async()=>{
      const {levels:original}=await readAssetLevelPack('gdd');
      const {levels:redraw}=await readAssetLevelPack('gdd-redraw');
      return redraw.map((level,i)=>{
        const originalUnity=Offline.unity(original[i]),unity=Offline.unity(level);
        const preview=Offline.compact(level);
        return {
          bg:unity.bg,originalBg:originalUnity.bg,
          itemPathsMatch:unity.content.every((item,j)=>item.art===originalUnity.content[j].art),
          previewKeepsRedraw:preview.bgSet==='gdd-redraw'&&preview.itemSet==='gdd-redraw'&&
            Offline.artURL(level.background.asset).includes('/Redraw/Rooms/'),
          usesRedrawMask:unity.content[0].alpha.join()===Offline.shape(TidyGame.sorted(level.items)[0].asset).alpha.join(),
        };
      });
    });
    assert.deepEqual(redrawPaths.map(row=>row.bg),[
      ...[1,2,3,4,5].map(i=>`Art/RoomSortOffline/Rooms/${i}.jpg`),'Art/RoomSortOffline/Rooms/bg_tidy_1.jpg',
      ...[6,7,8,9].map(i=>`Art/RoomSortOffline/Rooms/${i}.jpg`),
    ]);
    assert(redrawPaths.every(row=>row.bg===row.originalBg&&row.itemPathsMatch&&row.previewKeepsRedraw&&row.usesRedrawMask));
    assert(await page.evaluate(async()=>{
      const {levels}=await readAssetLevelPack('gdd');
      const original=levels[5],exported=Offline.unity(original);
      const oldPath='Art/RoomSortOffline/Rooms/Tidy57/plant_studio.jpg';
      for(const bg of [exported.bg,oldPath]){
        const file=new File([JSON.stringify({...exported,bg})],'Level_6.json');
        const imported=await Offline.importFiles([file],'auto');
        if(imported.levels[0]?.background.asset!==original.background.asset)return false;
      }
      return true;
    }));
    const tidyNames=await page.evaluate(async()=>{
      const {levels}=await readAssetLevelPack('gdd');
      const examples=[[13,'62-9','ToteBag_9_Tidy'],[109,'22-6','PictureFrame_6_Tidy']];
      const paths=[];
      for(const [index,sourceId,id] of examples){
        const level=levels[index],exported=Offline.unity(level);
        const j=exported.content.findIndex(item=>item.sourceId===sourceId&&item.id===id);
        const item=exported.content[j];
        if(!item||item.art!==`Art/RoomSortOffline/Items/${id}.png`)return [];
        const source=TidyGame.sorted(level.items)[j].asset;
        if(Offline.artURL(source)!=='./'+item.art.replace('Art/','Art/Original/'))return [];
        const legacy=structuredClone(exported);
        legacy.content[j].id=sourceId;
        legacy.content[j].art=`Art/RoomSortOffline/Items/Tidy57/${sourceId}.png`;
        for(const doc of [exported,legacy]){
          const pack=await Offline.importFiles([new File([JSON.stringify(doc)],'level.json')],'auto');
          if(pack.levels[0]?.items[j].asset!==source)return [];
        }
        paths.push(new URL(Offline.artURL(source),location.href).href);
      }
      return paths;
    });
    assert.equal(tidyNames.length,2);
    assert(tidyNames.every(url=>fs.existsSync(fileURLToPath(url))));
    await page.locator('#assetLevelNumber').selectOption('1');
    assert(await page.evaluate(()=>{
      const groups=new Set(assetLevelPack.levels[1].items.map(it=>it.group));
      const options=[...$('groupFilter').options].slice(1);
      return options.length===groups.size&&options.every(option=>groups.has(Number(option.value)));
    }));
    await selectRoomTwo();
    await page.locator('#search').fill('11-1');
    const key='Art/RoomSortOffline/Items/11-1.png', room='Art/RoomSortOffline/Rooms/2.jpg';
    const sprite=page.locator(`[data-path="${key}"]`);
    await sprite.click();
    const board=page.locator('#board');
    const shortcut=async key=>{await board.focus();await page.keyboard.press(key);};
    const worldPoint=async(x,y)=>{
      const {x:left,y:top,width:w,height:h}=await board.boundingBox();
      const bg=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('qa-bg')));
      const s=Math.min(Math.max(1,w-44)/bg.w,Math.max(1,h-40)/bg.h);
      return [left+w/2+x*s,top+h/2-y*s];
    };
    const clickWorld=async(x,y)=>page.mouse.click(...await worldPoint(x,y));
    const bg=await page.evaluate(key=>Offline.catalog.backgrounds.find(a=>a.path===key),room);
    await page.evaluate(bg=>sessionStorage.setItem('qa-bg',JSON.stringify(bg)),bg);
    // Selecting the same asset again must not silently turn placement off.
    await sprite.click();assert.equal(await sprite.getAttribute('aria-pressed'),'true');
    await clickWorld(-140,120); await wait(()=>document.querySelectorAll('#layers .layer').length===1);
    const card=await sprite.boundingBox();
    await page.mouse.move(card.x+card.width/2,card.y+card.height/2);await page.mouse.down();
    await page.mouse.move(...await worldPoint(160,-90),{steps:16});await page.mouse.up();
    await wait(()=>document.querySelectorAll('#layers .layer').length===2);
    assert.equal(await sprite.getAttribute('aria-pressed'),'false');
    assert(Math.abs(Number(await page.inputValue('#x'))-160)<3);
    assert(Math.abs(Number(await page.inputValue('#y'))+90)<3);
    assert.deepEqual(await page.locator('#layers .layer small').allTextContents(),['L0','L0']);
    assert(await page.locator('#layerBack').isDisabled());
    // Reposition an existing item even while a sprite is selected for placement.
    await sprite.click();await page.mouse.move(...await worldPoint(160,-90));await page.mouse.down();
    await page.mouse.move(...await worldPoint(217,-155),{steps:10});await page.mouse.up();
    await wait(()=>Math.abs(+document.querySelector('#x').value-217)<3);
    assert.equal(await page.locator('#layers .layer').count(),2);
    assert.equal(await sprite.getAttribute('aria-pressed'),'false');
    const writeField=async(id,value)=>{await page.locator('#'+id).fill(value);await page.locator('#'+id).press('Tab');};
    await writeField('x','-140');await writeField('y','120');
    assert.deepEqual(await page.locator('#layers .layer small').allTextContents(),['L1','L0']);
    await page.locator('#layerBack').click();
    assert.match(await page.locator('#layers .layer.active').innerText(),/L0/);
    await shortcut('Control+z');
    assert.match(await page.locator('#layers .layer.active').innerText(),/L1/);
    await board.focus();
    await page.keyboard.press('[');
    assert.match(await page.locator('#layers .layer.active').innerText(),/L0/);
    await page.keyboard.press(']');
    assert.match(await page.locator('#layers .layer.active').innerText(),/L1/);
    const pile=page.locator('#layers .layer-stack');
    assert.equal(await pile.count(),1);
    const pileRows=pile.locator('.layer');
    const topUid=await pileRows.first().getAttribute('data-uid');
    await pileRows.first().dragTo(pileRows.last(),{targetPosition:{x:62,y:28}});
    assert.equal(await pileRows.last().getAttribute('data-uid'),topUid);
    assert.match(await pileRows.last().innerText(),/L0/);
    await shortcut('Control+z');
    assert.equal(await pileRows.first().getAttribute('data-uid'),topUid);
    await writeField('x','160');await writeField('y','-90');
    await page.locator('#angle').fill('20');await page.locator('#angle').press('Tab');
    await page.locator('#boxTab').click();await page.locator('#fillBoxes').click();
    await wait(()=>document.querySelector('#notice').textContent.includes('Đã kiểm tra đường thắng'));
    assert.match(await page.locator('#validation').innerText(),/Đủ chỗ/);
    await page.locator('#play').click();await page.locator('#playbar').waitFor({state:'visible'});
    await wait(()=>!playMotion);
    assert.equal(await board.evaluate(el=>getComputedStyle(el).cursor),'pointer');
    await board.focus();
    await page.keyboard.down('Space');
    assert.equal(await board.evaluate(el=>getComputedStyle(el).cursor),'grab');
    await page.keyboard.up('Space');
    assert.equal(await page.locator('#testBoxes .test-box').count(),2,await page.locator('#testBoxes').innerHTML());
    const shape=await page.evaluate(key=>Offline.shape(key),key);
    const [w,h]=[124.74,104.58]; // Source collider dimensions 99×83 at the room 2's scale of 1.26.
    let near=Infinity,pick;
    shape.alpha.forEach((opaque,i)=>{if(!opaque)return;const x=(i%shape.maskW+.5)/shape.maskW-.5,y=.5-(Math.floor(i/shape.maskW)+.5)/shape.maskH,d=x*x+y*y;if(d<near){pick=[x*w,y*h];near=d;}});
    await page.mouse.move(...await worldPoint(-140+pick[0],120+pick[1]));
    assert(await page.evaluate(()=>playHover!==null&&game.canPick(playHover.index)));
    await page.mouse.move(...await worldPoint(0,300));
    assert.equal(await page.evaluate(()=>playHover),null);
    await clickWorld(-140+pick[0],120+pick[1]);
    await page.locator('.play-flight').waitFor({state:'attached'});
    const a=20*Math.PI/180;await clickWorld(160+pick[0]*Math.cos(a)-pick[1]*Math.sin(a),-90+pick[0]*Math.sin(a)+pick[1]*Math.cos(a));
    await page.locator('#finish').waitFor({state:'visible'});assert.match(await page.locator('#finish').innerText(),/Đã dọn sạch!/);
    assert.equal(await page.locator('#testBoxes .empty-box-slot').count(),2);
    assert.equal(await page.locator('.play-flight').count(),0);
    await page.locator('#restart').click();
    const botBoardState=()=>page.evaluate(()=>({
      moves:game.moves,state:game.state,room:[...game.room],tray:game.tray,boxes:game.boxes,
      delivered:game.delivered,historyLength:history.length
    }));
    const beforeBot=await botBoardState();
    await page.locator('#runBot').click();
    await wait(()=>document.querySelector('#notice').textContent.includes('Đường thắng đã kiểm'));
    assert.match(await page.locator('#notice').innerText(),/Gỡ theo chuỗi 4\/4/);
    await page.locator('#stepBot').waitFor({state:'visible'});
    await page.waitForTimeout(700);
    assert.deepEqual(await botBoardState(),beforeBot);
    assert.equal(await page.evaluate(()=>botReplay.index),0);
    await page.locator('#stepBot').click();
    await wait(()=>!playMotion&&game.moves===1&&botReplay.index===1);
    const firstBotStep=await botBoardState();
    const preparedReplay=await page.evaluateHandle(()=>botReplay);
    const botBox=page.locator('#testBoxes button.test-box').first();
    await botBox.click();
    assert(await page.evaluate(()=>boxHint&&game.moves===1&&botReplay.index===1));
    await clickWorld(0,300);
    await page.locator('#runBot').click();
    assert.deepEqual(await botBoardState(),firstBotStep);
    assert(await page.evaluate(previous=>botReplay===previous&&botReplay.index===1,preparedReplay));
    await page.locator('#stepBot').click();
    await page.locator('#finish').waitFor({state:'visible'});
    assert.match(await page.locator('#finish').innerText(),/Đã dọn sạch!/);
    const wonByBot=await botBoardState();
    assert.equal(wonByBot.moves,2);
    assert.equal(await page.evaluate(()=>botReplay.index),2);

    await page.keyboard.press('Control+z');
    await page.locator('#finish').waitFor({state:'hidden'});
    assert.deepEqual(await botBoardState(),firstBotStep);
    assert.equal(await page.evaluate(()=>botReplay.index),1);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await botBoardState(),beforeBot);
    assert.equal(await page.evaluate(()=>botReplay.index),0);

    await page.locator('#runBot').click();
    assert.deepEqual(await botBoardState(),beforeBot);
    assert(await page.evaluate(previous=>botReplay===previous&&botReplay.index===0,preparedReplay));
    await page.locator('#stepBot').click();
    await wait(()=>!playMotion);
    assert.deepEqual(await botBoardState(),firstBotStep);
    await page.locator('#stepBot').click();
    await page.locator('#finish').waitFor({state:'visible'});
    assert.deepEqual(await botBoardState(),wonByBot);
    await preparedReplay.dispose();
    await page.locator('#exitPlay').click(); assert.match(await page.locator('#summary').innerText(),/2 món/);
    await page.locator('#checkSolvable').click();
    await page.locator('.workfoot #solveStatus[data-state="success"]').waitFor({state:'visible'});
    assert(await page.locator('#solvePopup').isHidden());
    assert(await page.locator('#playbar').isHidden());
    assert.notEqual(await board.evaluate(el=>getComputedStyle(el).cursor),'pointer');
    const namedRoundTrip=await page.evaluate(async()=>{
      const doc=Offline.compact(level);
      const imported=await Offline.importFiles([new File([JSON.stringify(doc)],'level.json',{type:'application/json'})],'auto');
      return {bg:doc.bg,id:doc.content[0].id,expected:assetLookup.get(level.items[0].asset).displayName,
        same:imported.levels[0]?.background.asset===level.background.asset&&imported.levels[0]?.items[0].asset===level.items[0].asset};
    });
    assert.match(namedRoundTrip.bg,/^Background_/);
    assert.equal(namedRoundTrip.id,namedRoundTrip.expected);
    assert(namedRoundTrip.same);
    const unityDownload=page.waitForEvent('download');await page.locator('#unity').click();
    const unity=JSON.parse(fs.readFileSync(await (await unityDownload).path(),'utf8'));
    const namedItemPath=await page.evaluate(item=>Offline.artURL(item).slice(2).replace('Art/Original/','Art/'),key);
    assert.equal(unity.bg,room);
    assert(unity.content.every(i=>i.art===namedItemPath&&i.id===namedRoundTrip.expected&&i.sourceId==='11-1'));
    if(process.env.TIDY_EXPORT_FIXTURE)fs.writeFileSync(process.env.TIDY_EXPORT_FIXTURE,JSON.stringify(unity));
    assert(Math.abs(unity.content[0].x+140)<3&&Math.abs(unity.content[0].y-120)<3);
    assert.deepEqual(unity.content.map(i=>[i.uid,i.angle]),[[0,0],[1,20]]);
    assert.deepEqual([unity.content[1].x,unity.content[1].y],[160,-90]);
    assert(unity.content.every(i=>Math.abs(i.width-w)<.001&&Math.abs(i.height-h)<.001));
    assert(unity.content.every(i=>i.alpha.length===i.maskW*i.maskH));
    await page.evaluate(()=>Object.defineProperty(crypto,'randomUUID',{configurable:true,value:undefined}));
    await sprite.click();await page.locator('#placeCenter').click();
    await page.locator('#layerTab').click();await wait(()=>document.querySelectorAll('#layers .layer').length===3);
    assert.equal(await page.inputValue('#x'),'0');assert.equal(await page.inputValue('#y'),'0');
    await page.locator('#scaleX').fill('-2');await page.locator('#scaleX').press('Tab');
    await page.locator('#fitAll').click();await wait(()=>document.querySelector('#scaleX').value==='-1');
    await shortcut('Control+z');assert.equal(await page.inputValue('#scaleX'),'-2');
    const rect=await board.boundingBox();await page.mouse.click(rect.x+6,rect.y+rect.height/2);
    await wait(()=>level.items.length===4);
    assert(await page.evaluate(()=>Math.abs(level.items.at(-1).x)>level.background.width/2));
    await shortcut('Control+z');
    await clickWorld(bg.w/2-10,0);
    await wait(()=>level.items.length===4);
    assert(await page.evaluate(()=>!TidyGame.fitsBackground(level.background,level.items.at(-1))));
    await shortcut('Control+z');
    await clickWorld(-140,120);await wait(()=>document.querySelectorAll('#layers .layer').length===4);
    await clickWorld(160,-90);await wait(()=>document.querySelectorAll('#layers .layer').length===5);
    assert.deepEqual((await page.locator('#layers .layer small').allTextContents()).sort(),['L0','L0','L0','L1','L1']);
    assert.match(await page.locator('#stackDepth').innerText(),/2 lớp/);
    assert.equal(await page.locator('#layers .layer-stack').count(),2);
    assert.equal(await page.locator('#layers .layer-singles .layer').count(),1);
    const beforeCrossPile=await page.evaluate(()=>level.items);
    const fromPile=page.locator('#layers .layer-stack').first().locator('.layer').first();
    const toPile=page.locator('#layers .layer-stack').last().locator('.layer').first();
    const crossUid=await fromPile.getAttribute('data-uid'),destinationUid=await toPile.getAttribute('data-uid');
    await fromPile.dragTo(toPile,{targetPosition:{x:62,y:6}});
    assert(await page.evaluate(([a,b])=>{
      const shifted=level.items.find(it=>it.uid===a),target=level.items.find(it=>it.uid===b);
      return layerView.get(a).stack===layerView.get(b).stack&&shifted.layer>target.layer&&shifted.x===target.x&&shifted.y===target.y;
    },[crossUid,destinationUid]));
    await shortcut('Control+z');
    assert.deepEqual(await page.evaluate(()=>level.items),beforeCrossPile);
    await page.locator('#search').focus();await page.keyboard.press('Escape');
    assert.equal(await sprite.getAttribute('aria-pressed'),'false');
    await clickWorld(160,-90);
    await writeField('x',String(bg.w));
    assert.equal(Number(await page.inputValue('#x')),bg.w);
    await shortcut('Control+z');
    await page.mouse.move(...await worldPoint(160,-90));await page.mouse.down();
    await page.mouse.move(rect.x+5,rect.y+rect.height/2,{steps:12});await page.mouse.up();
    assert(Number(await page.inputValue('#x')) < -bg.w/2);
    assert(await page.evaluate(async()=>{
      const data=Offline.compact(level),ordered=TidyGame.sorted(level.items);
      const pack=await Offline.importFiles([new File([JSON.stringify(data)],'Level_1.json')],'auto');
      return pack.levels[0]?.items.every((it,i)=>it.x===ordered[i].x&&it.y===ordered[i].y);
    }));
    await shortcut('Control+z');
    await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
    await page.mouse.wheel(0,320);
    await page.waitForFunction(()=>view.zoom<.7);
    await page.mouse.down({button:'right'});
    await page.mouse.move(rect.x+rect.width/2+165,rect.y+rect.height/2,{steps:8});
    await page.mouse.up({button:'right'});
    await page.waitForFunction(()=>view.dx>150);
    const cardAgain=await sprite.boundingBox();
    await page.mouse.move(cardAgain.x+cardAgain.width/2,cardAgain.y+cardAgain.height/2);
    await page.mouse.down();
    await page.mouse.move(rect.x+36,rect.y+rect.height/2,{steps:16});await page.mouse.up();
    await wait(()=>level.items.length===6);
    assert(await page.evaluate(()=>level.items.at(-1).x < -level.background.width/2));
    await page.locator('#library').click();
    assert.deepEqual(await page.locator('#allHappy,#allTidy,#allRoom').allTextContents(),
      ['Happy Tidy Room (Lumos)','Tidy Room Circle','Amochioom (Room Sort)']);
    await page.locator('#allHappy').click();await page.locator('#batchbar').waitFor({state:'visible'});
    assert.equal(await page.locator('#batchLevel option').count(),65);
    await page.selectOption('#batchLevel','1');await page.locator('#title').fill('Happy chỉnh thử');await page.locator('#title').press('Tab');
    await page.selectOption('#batchLevel','0');await page.selectOption('#batchLevel','1');assert.equal(await page.inputValue('#title'),'Happy chỉnh thử');
    const packDownload=page.waitForEvent('download');await page.locator('#savePack').click();
    const pack=JSON.parse(fs.readFileSync(await (await packDownload).path(),'utf8'));assert.equal(pack.levels[1].name,'Happy chỉnh thử');
    await page.locator('#library').click();
    const zipBytes=await page.evaluate(async unity=>{
      const zip=new JSZip();zip.file('valid.json',JSON.stringify(unity));zip.file('bad.json','{ broken');
      return [...await zip.generateAsync({type:'uint8array',compression:'DEFLATE'})];
    },unity);
    await page.locator('#files').setInputFiles([{name:'test.zip',mimeType:'application/zip',buffer:Buffer.from(zipBytes)},{name:'valid.json.gz',mimeType:'application/gzip',buffer:gzipSync(JSON.stringify(unity))}]);
    await page.locator('#reportDialog').waitFor({state:'visible'});assert.match(await page.locator('#reportSummary').innerText(),/2 màn nhập được · 1 lỗi đọc/);
    await page.locator('button[data-close="reportDialog"]').click();
    await page.locator('#library').click();await page.locator('#allRoom').click();await wait(()=>document.querySelectorAll('#batchLevel option').length===139);
    const originalName=await page.inputValue('#title');
    const count=await page.evaluate(()=>Offline.library('unity').levels.length);assert.equal(count,204);
    await page.locator('#layerTab').click();await page.locator('#layers .layer').first().click();
    if(process.env.TIDY_SCREENSHOT)await page.screenshot({path:process.env.TIDY_SCREENSHOT});
    await page.waitForTimeout(450);await page.reload();await wait(()=>level?.items.length===0);
    assert.equal(await page.evaluate(()=>level.background.asset),'Art/RoomSortOffline/Rooms/1.jpg');
    await resumeDraft();assert.equal(await page.inputValue('#title'),originalName);

    // Regenerate boxes on a large imported board without moving any original item.
    page.on('dialog',dialog=>dialog.accept());
    const largest=await page.evaluate(()=>batch.levels.reduce((best,l,i)=>l.items.length>batch.levels[best].items.length?i:best,0));
    await page.selectOption('#batchLevel',String(largest));
    const layoutBefore=await page.evaluate(()=>structuredClone(level.items));
    const queue=page.locator('#testBoxes');
    assert.deepEqual(await queue.locator('strong').allTextContents(),await page.evaluate(()=>level.boxes.map(box=>box.label)));
    await queue.hover();
    await page.mouse.wheel(0,600);
    await wait(()=>$('testBoxes').scrollLeft>0);
    assert(await queue.evaluate(row=>{
      row.scrollLeft=row.scrollWidth;
      const last=row.lastElementChild.getBoundingClientRect(),bounds=row.getBoundingClientRect();
      return last.right<=bounds.right+1&&last.left>=bounds.left&&row.scrollHeight<=row.clientHeight+1;
    }));
    await page.locator('#boxTab').click();
    await page.locator('#maxBox').fill('4');
    await page.locator('#fillBoxes').click();
    await wait(()=>document.querySelector('#notice').textContent.includes('Đã kiểm tra đường thắng'));
    assert.deepEqual(await page.evaluate(()=>level.items),layoutBefore);
    assert(await page.evaluate(()=>TidyGame.check(level).ok&&level.boxes.every(b=>b.count<=4)));
    await shortcut('Control+z');
    assert.deepEqual(await page.evaluate(()=>level.items),layoutBefore);

    await page.locator('#new').click();
    await selectRoomTwo();
    await page.locator('#generateTab').click();
    await page.locator('#scatterCount').fill('4');
    await page.locator('#scatterLayers').fill('1');
    await page.locator('#scatter').click();
    await page.locator('#variantPreviewBar').waitFor({state:'visible'});
    assert.match(await page.locator('#variantPreviewMetrics').innerText(),/Sinh mới cùng nền/);
    assert(await page.evaluate(async()=>{
      const pack=await readGddPack();
      const source=pack.levels.find(source=>source.background.asset===level.background.asset);
      return level.items.length===4&&variantPreview.editor.level.items.length===0&&level.items.every(it=>
        TidyGame.fitsBackground(level.background,it)&&source.items.every(slot=>Math.hypot(it.x-slot.x,it.y-slot.y)>8));
    }));
    await page.locator('#variantDiscard').click();
    assert.equal(await page.evaluate(()=>level.items.length),0);
    assert(await page.evaluate(async()=>{
      const pack=await readGddPack();
      const reference=pack.levels.find(doc=>doc.background.asset===level.background.asset);
      const zones=[{points:[[.01,.01],[.02,.01],[.02,.02],[.01,.02]]}];
      const model=TidyGenerator.learnLayout(reference,level.background,[],[],{masks,zones});
      try{
        TidyGenerator.synthesize(level.background,model,{count:4,layers:1,groups:new Set(),drape:false});
        return false;
      }catch(error){return error.message.includes('0/4 chỗ mới');}
    }));
    const templatePoint=(u,v)=>worldPoint((u-.5)*bg.w,(.5-v)*bg.h);
    const drawMark=async(from,to)=>{
      await page.mouse.move(...await templatePoint(...from));await page.mouse.down();
      await page.mouse.move(...await templatePoint(...to),{steps:8});await page.mouse.up();
    };
    await page.locator('#addZone').click();
    await drawMark([.06,.06],[.94,.94]);
    assert.equal(await page.locator('#addZone').getAttribute('aria-pressed'),'false');
    await page.selectOption('#scatterMode','reference');
    await page.locator('#scatter').click();
    await page.locator('#variantPreviewBar').waitFor({state:'visible'});
    assert(await page.evaluate(()=>{
      const {width,height}=level.background;
      return level.items.every(item=>{
        const {left,right,top,bottom}=TidyGame.itemBounds(item);
        // Allow for pointer rounding while drawing the polygon at 6% and 94%.
        return left>=-.441*width&&right<=.441*width&&bottom>=-.441*height&&top<=.441*height;
      });
    }));
    await page.locator('#variantDiscard').click();
    await page.selectOption('#scatterMode','auto');
    await page.locator('#addPolygon').click();
    await page.mouse.click(...await templatePoint(.25,.25));
    await page.locator('#undoTemplatePoint').click();
    assert.match(await page.locator('#templateHint').innerText(),/0 điểm/);
    await page.locator('#cancelTemplate').click();
    await page.locator('#addEdge').click();
    assert.match(await page.locator('#templateHint').innerText(),/Chọn ảnh đồ/);
    await page.locator('#search').fill('11-1');await sprite.click();
    assert(await page.locator('#edgeSpritePreview').isVisible());
    await drawMark([.38,.48],[.62,.52]);
    assert.equal(await page.locator('#templateList .template-row').count(),2);
    const secondGroup=await page.evaluate(key=>{
      const edgeGroup=Offline.catalog.items.find(a=>a.path===key).group;
      return Offline.catalog.items.find(a=>a.palette&&a.group!=null&&a.group!==edgeGroup).group;
    },key);
    await page.selectOption('#scatterGroup',String(secondGroup));await page.locator('#addScatterGroup').click();
    await page.locator('#scatterCount').fill('12');await page.locator('#scatterLayers').fill('3');
    await page.evaluate(()=>{
      const generateBoxes=TidyGenerator.boxesFromLayout;
      TidyGenerator.boxesFromLayout=async(...args)=>{
        const result=await generateBoxes(...args);
        window.qaWinningRoute=result.points;
        return result;
      };
    });
    await page.locator('#scatter').click();
    await page.locator('#variantPreviewBar').waitFor({state:'visible'});
    assert.match(await page.locator('#variantPreviewMetrics').innerText(),/Vùng và mép đã đánh dấu.*Đã kiểm tra đường thắng/);
    await page.locator('#variantSave').click();
    const generated=await page.evaluate(key=>{
      const depths=TidyGame.stackLayers(level.items,masks);
      const exported=Offline.unity(level), compact=Offline.compact(level);
      return {
        items:level.items.length, groups:new Set(level.items.map(it=>it.group)).size,
        boundary:level.items.every(it=>TidyGame.fitsBackground(level.background,it)),
        edge:level.items.filter(it=>it.asset===key).map(it=>it.angle),
        depth:Math.max(...[...depths.values()].map(it=>it.depth)),
        valid:TidyGame.check(level).ok,
        unity:exported.content.length,
        templateInJson:['zones','edges','templates'].some(k=>Object.hasOwn(compact,k)),
      };
    },key);
    assert.equal(generated.items,12);assert.equal(generated.groups,2);
    assert(generated.boundary&&generated.valid&&generated.edge.length===1&&Math.abs(generated.edge[0])>1);
    assert(generated.depth<=2);assert.equal(generated.unity,12);assert.equal(generated.templateInJson,false);
    const route=await page.evaluate(()=>window.qaWinningRoute);
    assert.equal(route.length,12);
    const originalGenerated=await page.evaluate(()=>structuredClone(level));
    await page.locator('#play').click();await page.locator('#testBoxes').waitFor({state:'visible'});
    // Replay exact world positions, as the bot does, independent of viewport rounding.
    await page.evaluate(points=>{for(const [x,y] of points)tap(x,y,true);},route);
    await page.locator('#finish').waitFor({state:'visible'});
    assert.match(await page.locator('#finish').innerText(),/Đã dọn sạch!/);
    await page.locator('#exitPlay').click();
    await page.locator('#scatterCount').fill('1');
    await page.locator('#scatter').click();
    assert.match(await page.locator('#notice').innerText(),/Tăng số món/);
    assert.deepEqual(await page.evaluate(()=>level),originalGenerated);
    await shortcut('Control+z');
    assert.equal(await page.evaluate(()=>level.items.length),0);
    await page.waitForFunction(async()=>{
      const [draft,marks]=await Promise.all([readDraft('current'),readDraft('templates')]);
      const bg=draft?.level.background.asset;
      return bg===level.background.asset&&draft.level.items.length===0&&marks?.[bg]?.zones.length===1&&marks[bg].edges.length===1;
    });
    await page.reload();await wait(()=>document.querySelectorAll('.asset-card').length>0);
    if(await page.evaluate(()=>level.background.asset)!==room){
      await page.locator('#bgTab').click();
      await page.locator('#search').fill('Background_2_');
      await page.locator(`[data-path="${room}"]`).click();
      await page.locator('#search').clear();
      await page.locator('#itemsTab').click();
    }
    await page.locator('#generateTab').click();
    await wait(()=>document.querySelectorAll('#templateList .template-row').length===2);

    // Add a layer-only copy, then export an alternate pack through the offline UI.
    const variantSource=await page.evaluate(asset=>{
      const source={...newLevel(),key:'variant-smoke',name:'Màn biến tấu mẫu'};
      const placements=[[-165,120,1],[-145,120,2],[-325,-60,1],[-140,-60,1],
        [25,-60,2],[190,-60,2],[-200,-210,3],[0,-210,3],[200,-210,3]];
      source.items=placements.map(([x,y,group],layer)=>({uid:`variant-${layer}`,asset,layer,group,targetType:group,
        x,y,width:120,height:100,angle:0,scaleX:1,scaleY:1}));
      source.boxes=[1,2,3].map(group=>({group,count:3,targetType:group,label:`Nhóm ${group}`}));
      const tutorial={...source,key:'variant-tutorial',name:'Màn một hộp',boxes:source.boxes.slice(0,1),
        items:source.items.filter(it=>it.group===1)};
      batch={key:'variant-smoke-pack',levels:[source,tutorial]};
      openLevel(source,0);
      return structuredClone(source);
    },key);
    assert.deepEqual(await page.locator('#viewport #testBoxes .test-box strong').allTextContents(),['Nhóm 1','Nhóm 2','Nhóm 3']);
    assert.deepEqual(await page.locator('#viewport #testBoxes .box-amount').allTextContents(),['1st - 3 slots','2nd - 3 slots','3rd - 3 slots']);
    assert.equal(await page.locator('#boxBalance .balance-ok').innerText(),'Đồ và hộp vừa đủ');
    await page.evaluate(()=>patch(()=>{level.boxes[0].count++;level.boxes[1].count--;}));
    assert.match(await page.locator('#boxBalance .balance-short').innerText(),/Cần thêm 1 món · Nhóm 1/);
    assert.match(await page.locator('#boxBalance .balance-extra').innerText(),/Thừa 1 món · Nhóm 2/);
    assert(await page.locator('#trimBoxes').isDisabled());
    await shortcut('Control+z');
    assert(await page.locator('#trimBoxes').isHidden());
    await page.evaluate(()=>setSelection(['variant-2','variant-6','variant-7','variant-8']));
    await shortcut('Delete');
    const remainingItems=await page.evaluate(()=>level.items);
    const trimBoxes=page.locator('#trimBoxes');
    await trimBoxes.click();
    await wait(()=>!generationBusy&&check(level).ok);
    assert(await trimBoxes.isHidden());
    assert.match(await page.locator('#notice').innerText(),/Đã giảm 4 ô · Bỏ 1 hộp/);
    assert.deepEqual(await page.evaluate(()=>level.boxes),[
      {...variantSource.boxes[0],count:2},variantSource.boxes[1],
    ]);
    assert.deepEqual(await page.evaluate(()=>level.items),remainingItems);
    assert(await page.evaluate(()=>{
      const path=Offline.proofRoute(level);
      return path&&TidyGenerator.verifyPlaytestRoute(makePlaytestBoard(playtestDocument()),path);
    }));
    await shortcut('Control+z');
    assert.deepEqual(await page.evaluate(()=>level.items),remainingItems);
    assert.deepEqual(await page.evaluate(()=>level.boxes),variantSource.boxes);
    await shortcut('Control+z');
    assert.deepEqual(await page.evaluate(()=>level.items),variantSource.items);
    const boxCards=page.locator('#testBoxes [data-box-index]');
    const lastBox=await boxCards.last().boundingBox();
    await boxCards.first().dragTo(boxCards.last(),{targetPosition:{x:lastBox.width-5,y:12}});
    assert.deepEqual(await page.evaluate(()=>level.boxes.map(box=>box.group)),[2,3,1]);
    await shortcut('Control+z');
    await page.locator('#boxTab').click();
    const orderRows=page.locator('#orders .sort-row');
    const lastRow=await orderRows.last().boundingBox();
    await orderRows.first().locator('.box-drag-grip').dragTo(orderRows.last(),{targetPosition:{x:42,y:lastRow.height-3}});
    assert.deepEqual(await page.evaluate(()=>level.boxes.map(box=>box.group)),[2,3,1]);
    await shortcut('Control+z');
    await page.locator('#generateTab').click();
    await page.locator('#toggleBoxes').click();
    assert(await page.locator('#testBoxes').isHidden());
    await page.locator('#toggleBoxes').click();
    await page.locator('#testBoxes .test-box').first().click();
    assert.match(await page.locator('#boxMatch').innerText(),/3\/3 món · Vừa đủ/);
    await page.evaluate(()=>patch(()=>level.boxes[0].count++));
    assert.match(await page.locator('#boxMatch').innerText(),/3\/4 món · Thiếu 1 món/);
    await page.evaluate(()=>patch(()=>level.boxes[0].count-=2));
    assert.match(await page.locator('#boxMatch').innerText(),/3\/2 món · Thừa 1 món/);
    await page.evaluate(()=>patch(()=>level.boxes[0].count++));
    await page.locator('#testBoxes .test-box').first().click();
    assert(await page.locator('#boxMatch').isHidden());
    await page.locator('#openVariants').click();
    await page.selectOption('#variantMode','layers');
    await page.selectOption('#variantSearch','extended');
    await page.evaluate(()=>{
      const make=TidyVariant.make;
      TidyVariant.make=async(source,masks,options)=>{
        TidyVariant.make=make;
        if(options.effort!=='extended')throw Error('Search mode was not forwarded');
        options.progress({stage:'layout',current:1,total:42,elapsed:0});
        while(!options.stopped())await new Promise(resolve=>setTimeout(resolve,25));
        return {cancelled:true};
      };
    });
    await page.locator('#variantOne').click();
    await wait(()=>$('variantStatus').textContent.includes('1/42'));
    await page.locator('#cancelVariants').click();
    await wait(()=>$('variantStatus').textContent==='Đã dừng biến tấu.');
    await page.evaluate(()=>{
      const make=TidyVariant.make;
      TidyVariant.make=async(...args)=>{
        TidyVariant.make=make;
        const result=await make(...args);
        if(!result.doc)return result;
        return {fallback:result,reason:'Có bản chơi thắng, nhưng chưa đạt độ khó đã chọn.'};
      };
    });
    await page.selectOption('#variantSearch','deep');await page.locator('#variantOne').click();
    await page.getByRole('button',{name:'Xem bản gần nhất đã thắng'}).click();
    await page.locator('#variantDialog').waitFor({state:'hidden'});
    assert.match(await page.locator('#variantPreviewTitle').innerText(),/lệch độ khó mục tiêu/);
    assert.match(await page.locator('#variantPreviewMetrics').innerText(),/món đổi lớp.*Điểm khó theo bot/);
    assert.equal(await page.evaluate(()=>batch.levels.length),2);
    const draftStart=await page.evaluate(()=>({x:level.items[0].x,uid:level.items[0].uid}));
    await page.locator('#variantEdit').click();
    await page.locator('#layerTab').click();
    await page.evaluate(uid=>setSelection([uid]),draftStart.uid);
    await page.locator('#x').fill(String(draftStart.x+10));
    await page.locator('#x').press('Tab');
    assert.match(await page.locator('#variantPreviewMetrics').innerText(),/bản nháp đã thay đổi/);
    await shortcut('Control+z');
    assert.equal(await page.evaluate(()=>level.items[0].x),draftStart.x);
    await shortcut('Control+Shift+z');
    assert.equal(await page.evaluate(()=>level.items[0].x),draftStart.x+10);
    await page.locator('#solveStatus[data-state="success"]').waitFor({state:'visible'});
    assert(await page.locator('#download').isDisabled());
    await page.locator('#variantCompare').click();
    assert.equal(await page.locator('#title').inputValue(),variantSource.name);
    assert(await page.locator('#variantEdit').isDisabled());
    await page.locator('#variantCompare').click();
    assert.equal(await page.evaluate(()=>level.items[0].x),draftStart.x+10);
    await page.locator('#variantEdit').click();
    assert.equal(await page.locator('#variantEdit').getAttribute('aria-pressed'),'false');
    await page.locator('#play').click();await page.locator('#playbar').waitFor({state:'visible'});
    assert.equal(await page.evaluate(uid=>game.items.find(it=>it.uid===uid).x,draftStart.uid),draftStart.x+10);
    await page.locator('#editPlay').click();
    assert(await page.locator('#retestLevel').isVisible());
    assert(await page.locator('#runBot').isHidden());
    await page.evaluate(uid=>setSelection([uid]),draftStart.uid);
    await page.locator('#x').fill(String(draftStart.x+20));
    await page.locator('#x').press('Tab');
    await page.locator('#retestLevel').click();
    await page.locator('#editPlay').waitFor({state:'visible'});
    assert(await page.evaluate(({uid,x})=>game.moves===0&&game.items.find(it=>it.uid===uid).x===x+20,draftStart));
    await page.locator('#hintToggle').click();
    assert.equal(await page.locator('#hintToggle').getAttribute('aria-pressed'),'false');
    const hintBox=page.locator('#testBoxes button.test-box').first();
    assert(await hintBox.isDisabled());
    await page.waitForTimeout(3100);
    assert.equal(await page.evaluate(()=>hintItem),null);
    await page.locator('#hintToggle').click();
    await page.waitForFunction(()=>hintItem!==null,{timeout:7000});
    assert(await page.evaluate(()=>game.box(game.items[hintItem].group)>=0&&!!game.pointFor(hintItem)));
    await page.evaluate(()=>{const [x,y]=game.pointFor(hintItem);tap(x,y);});
    assert.equal(await page.evaluate(()=>hintItem),null);
    await wait(()=>!playMotion);
    const boxState=await page.evaluate(()=>({moves:game.moves,group:game.order(game.boxes[0]).group}));
    await hintBox.click();
    assert(await page.evaluate(({moves,group})=>boxHint?.group===group&&game.moves===moves,boxState));
    await wait(()=>!boxHint);
    await page.locator('#variantDiscard').click();
    assert(await page.locator('#playbar').isHidden());
    assert.equal(await page.evaluate(()=>batch.levels.length),2);
    assert.deepEqual(await page.evaluate(()=>level),variantSource);
    await page.locator('#openVariants').click();await page.locator('#variantOne').click();
    await page.locator('#variantPreviewBar').waitFor({state:'visible'});
    const surface=await page.locator('#board').boundingBox();
    await page.mouse.move(surface.x+surface.width/2,surface.y+surface.height/2);
    await page.keyboard.down('Space');await page.mouse.down();
    await page.mouse.move(surface.x+surface.width/2+70,surface.y+surface.height/2+15,{steps:4});
    await page.mouse.up();await page.keyboard.up('Space');
    assert(await page.evaluate(()=>Math.abs(view.dx)>50&&!space));
    await page.locator('#variantSave').click();
    assert.equal(await page.locator('#batchLevel option').count(),2);
    const layerCopy=await page.evaluate(()=>{
      const board=new TidyGame.Playtest(level,masks);
      const proof=TidyGenerator.verifyRoute(level,masks,level.boxes,Offline.proofRoute(level),board.cache);
      return {copy:level,inPlace:batchPos===0&&batch.levels[0]===level,won:!!proof,exported:Offline.unity(level).proof.length};
    });
    assert(layerCopy.inPlace&&layerCopy.won);
    assert.equal(layerCopy.copy.key,variantSource.key);
    assert.deepEqual(layerCopy.copy.boxes,variantSource.boxes);
    assert.notEqual(layerCopy.copy.items.find(it=>it.uid==='variant-1').layer,1);
    assert.equal(layerCopy.exported,variantSource.items.length);
    await shortcut('Control+z');
    assert.deepEqual(await page.evaluate(()=>batch.levels[0]),variantSource);
    await shortcut('Control+Shift+z');
    assert.deepEqual(await page.evaluate(()=>batch.levels[0]),layerCopy.copy);

    await page.locator('#openVariants').click();
    await page.selectOption('#variantMode','boxes');
    await page.evaluate(()=>{
      const make=TidyVariant.make;
      TidyVariant.make=async(source,masks,options)=>{
        if(source.key!=='variant-smoke')return {reason:'Không có bản dự phòng trong fixture.'};
        const candidate=await make(source,masks,options);
        if(!candidate.doc)return candidate;
        return {fallback:{...candidate,repacked:true},reason:'Có bản chia lại hộp đã kiểm đường thắng.'};
      };
      window.restoreVariantMake=()=>{TidyVariant.make=make;};
    });
    await page.locator('#variantAll').click();
    await wait(()=>$('variantStatus').textContent.startsWith('Có 0/2'));
    assert(await page.locator('#downloadVariants').isHidden());
    await page.locator('#variantChanges summary').click();await page.locator('#variantChangeRows button').click();
    assert.match(await page.locator('#variantPreviewTitle').innerText(),/Bản chia lại hộp/);
    await page.locator('#variantEdit').click();
    await page.locator('#layerTab').click();
    const queuedEdit=await page.evaluate(()=>{
      const it=level.items[0];
      setSelection([it.uid]);
      return {uid:it.uid,x:it.x};
    });
    await page.locator('#x').fill(String(queuedEdit.x+10));
    await page.locator('#x').press('Tab');
    await page.locator('#variantSave').click();
    await page.locator('#downloadVariants').waitFor({state:'visible'});
    assert.equal(await page.evaluate(uid=>variantPack.levels[0].items.find(it=>it.uid===uid).x,queuedEdit.uid),queuedEdit.x+10);
    assert.deepEqual(await page.evaluate(()=>batch.levels[0]),layerCopy.copy);
    assert.match(await page.locator('#variantStatus').innerText(),/1\/2 bản biến tấu/);
    await page.locator('#variantChangeRows button').click();
    await page.locator('#variantApplySlot').click();
    const appliedBatchLevel=await page.evaluate(()=>batch.levels[0]);
    assert.equal(appliedBatchLevel.key,variantSource.key);
    assert.equal(appliedBatchLevel.items.find(it=>it.uid===queuedEdit.uid).x,queuedEdit.x+10);
    assert.match(await page.locator('#variantChangeRows').innerText(),/Đã áp dụng vào nháp/);
    await page.evaluate(()=>window.restoreVariantMake());
    await page.locator('#closeVariants').click();

    await page.locator('#openVariants').click();
    await page.selectOption('#variantMode','boxes');await page.locator('#variantAll').click();
    await page.locator('#downloadVariants').waitFor({state:'visible'});
    assert.match(await page.locator('#variantStatus').innerText(),/1\/2 bản biến tấu · 1 màn giữ bản gốc/);
    const variantDownload=page.waitForEvent('download');await page.locator('#downloadVariants').click();
    const alternate=JSON.parse(fs.readFileSync(await (await variantDownload).path(),'utf8'));
    assert.equal(alternate.levels.length,2);
    assert.equal(alternate.levels[1].key,'variant-tutorial');
    assert.notDeepEqual(alternate.levels[0].order.map(b=>b.type),appliedBatchLevel.boxes.map(b=>b.group));
    assert.equal(alternate.levels[0].proof.length,variantSource.items.length);
    await page.locator('#variantChanges summary').click();await page.locator('#variantChangeRows button').click();
    await page.locator('#variantDiscard').click();
    assert.match(await page.locator('#variantStatus').innerText(),/0\/2 bản biến tấu/);
    assert.deepEqual(await page.evaluate(()=>batch.levels[0]),appliedBatchLevel);
    await page.locator('#closeVariants').click();
    await page.waitForFunction(async ()=>(await readDraft('current').catch(()=>null))?.level.name.includes('Biến tấu 1'));
    await page.reload();await wait(()=>level?.items.length===0);await resumeDraft();
    await wait(()=>document.querySelector('#batchLevel').options.length===2);
    assert.match(await page.locator('#title').inputValue(),/Biến tấu 1/);
    await page.locator('#library').click();
    await page.locator('#files').setInputFiles({name:'alternates.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(alternate))});
    await page.waitForFunction(key=>batch?.key===key,alternate.key);
    assert.equal(await page.evaluate(()=>Offline.proofRoute(batch.levels[0])?.length),variantSource.items.length);

    const movedVariant=await page.evaluate(async source=>{
      let seed=201746;
      const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
      const result=await TidyVariant.make(source,masks,{mode:'positions',random});
      if(!result.doc)return {reason:result.reason};
      const {doc}=result;
      const board=new TidyGame.Playtest(doc,masks);
      const proof=TidyGenerator.verifyRoute(doc,masks,doc.boxes,Offline.proofRoute(doc),board.cache);
      const replay=await TidySolvable.analyze(board,()=>true);
      const before=new Map(source.items.map(it=>[it.uid,it]));
      const anchors=items=>items.map(it=>`${it.x},${it.y}`).sort().join('|');
      return {
        positions:result.positions,clusters:result.clusters,layerItems:result.layerItems,boxPositions:result.boxPositions,
        moved:doc.items.filter(it=>it.x!==before.get(it.uid).x||it.y!==before.get(it.uid).y).length,
        boundary:doc.items.every(it=>TidyGame.fitsBackground(doc.background,it)),won:!!proof,
        anchorsPreserved:anchors(doc.items)===anchors(source.items),difficultyDelta:result.difficulty.delta,
        peaks:[proof?.peak,replay?.selected?.proof.peak,result.difficulty.measured.winningPeak,result.difficulty.routePeaks?.after],
      };
    },variantSource);
    assert(movedVariant.positions>=Math.ceil(variantSource.items.length*.35),JSON.stringify(movedVariant));
    assert.equal(movedVariant.positions,movedVariant.moved);
    assert(movedVariant.won&&movedVariant.boundary&&movedVariant.anchorsPreserved&&Math.abs(movedVariant.difficultyDelta)<=7);
    assert(movedVariant.peaks.every(peak=>peak===movedVariant.peaks[0]));
    const pileVariant=await page.evaluate(async ()=>{
      const source=newLevel(),assets=['11-1','11-2'].map(id=>`Art/RoomSortOffline/Items/${id}.png`);
      const solid=new Map(assets.map(asset=>[asset,{maskW:1,maskH:1,alpha:[1]}]));
      source.items=[[-160,10],[-151,21],[150,10],[167,18],[156,28]].map(([x,y],layer)=>({
        uid:`pile-${layer}`,asset:assets[layer<2?0:1],group:11,targetType:11,x,y,layer,
        width:100,height:80,angle:0,scaleX:1,scaleY:1,
      }));
      source.boxes=[{group:11,targetType:11,count:5,label:'Đồ'}];
      const result=await TidyVariant.make(source,solid,{mode:'piles',effort:'quick',random:()=>.6});
      if(!result.doc)return {reason:result.reason};
      const shifts=result.doc.items.map((it,i)=>[it.x-source.items[i].x,it.y-source.items[i].y]);
      return {
        exchanged:shifts[0][0]>250&&shifts[2][0]<-250,
        offsets:shifts[0].every((n,i)=>n===shifts[1][i]&&n===-shifts[2][i]&&n===-shifts[3][i]&&n===-shifts[4][i]),
        layers:result.doc.items.every((it,i)=>it.layer===source.items[i].layer),
        proof:!!TidyGenerator.verifyRoute(result.doc,solid,result.doc.boxes,Offline.proofRoute(result.doc),new Map()),
        count:result.wholeClusters,trials:result.difficulty.measured.trials,peak:result.difficulty.measured.meanPeak,
      };
    });
    assert(pileVariant.exchanged&&pileVariant.offsets&&pileVariant.layers&&pileVariant.proof,JSON.stringify(pileVariant));
    assert.equal(pileVariant.count,2);
    assert.equal(pileVariant.trials,32);
    assert.equal(pileVariant.peak,0);

    const tighterRoutes=await page.evaluate(async asset=>{
      const doc=newLevel(),solid=new Map([[asset,{maskW:1,maskH:1,alpha:[1]}]]);
      doc.items=[1,2,3,4,5].map((group,layer)=>({uid:`refine-${layer}`,asset,group,targetType:group,
        x:[0,0,0,-300,-150][layer],y:0,layer,width:80,height:80,angle:0,scaleX:1,scaleY:1}));
      doc.boxes=doc.items.map(({group})=>({group,targetType:group,count:1,label:`Nhóm ${group}`}));
      const board=new Playtest(doc,solid,'unity');
      const verify=path=>TidyGenerator.verifyPlaytestRoute(board.copy(),path);
      const cases=[[2,4,1,0,3],[2,1,4,0,3]];
      const results=[];
      for(const path of cases){
        const bot=TidyBot.fromPlaytest(board),proof=verify(path);
        const {selected,minimumPeak}=await TidySolvable.refineWinningRoute(board,bot,{route:{path},proof},()=>true);
        const replay=verify(selected.route.path);
        results.push([proof.peak,proof.waits,replay.peak,replay.waits,replay.points.length,minimumPeak]);
      }
      return results;
    },key);
    assert.deepEqual(tighterRoutes,[[2,2,1,1,5,true],[1,2,1,1,5,true]]);

    const heldTray=await page.evaluate(async()=>{
      const groups=[...Array(12).fill(1),...Array(10).fill(2),3];
      const boxes=[{group:1,count:12},{group:2,count:10},{group:3,count:1}];
      const layout=groups.map(()=>({samples:1,covers:[]}));
      const regular=Array.from({length:22},(_,index)=>index);
      const measure=async path=>{
        const bot=new TidyBot.Board(groups,boxes,layout);
        bot.casualMove=state=>path[state.picked];
        const replay=bot.run.bind(bot);
        const run=replay({policy:'casual'});
        bot.run=()=>replay({policy:'casual'});
        const rating=await TidyVariant.scorePlaytest(null,{peak:run.peak},{model:bot});
        return {peak:run.peak,waits:run.waits,holding:run.holdingRun,score:rating.score,wins:rating.won};
      };
      return [await measure([...regular.slice(0,11),22,...regular.slice(11)]),await measure([22,...regular])];
    });
    assert(heldTray.every(result=>result.peak===1&&result.waits===1&&result.wins===32));
    assert.deepEqual(heldTray.map(result=>result.holding),[1,12]);
    assert(heldTray[1].score>heldTray[0].score);

    const queueVariants=await page.evaluate(async asset=>{
      const source=newLevel(),solid=new Map([[asset,{maskW:1,maskH:1,alpha:[1]}]]);
      source.items=[1,2,3,3,3].map((group,layer)=>({uid:`queue-${layer}`,asset,group,targetType:group,
        x:0,y:0,layer,width:100,height:80,angle:0,scaleX:1,scaleY:1}));
      source.boxes=[3,1,2].map(group=>({group,targetType:group,count:group===3?3:1,label:`Nhóm ${group}`}));
      const options={mode:'boxes',effort:'quick',random:()=>.31};
      const check=async(doc,difficulty)=>{
        const result=await TidyVariant.make(doc,solid,{...options,difficulty});
        if(!result.doc)return {reason:result.reason};
        const proof=TidyGenerator.verifyRoute(result.doc,solid,result.doc.boxes,Offline.proofRoute(result.doc),new Map());
        const before=await TidySolvable.analyze(new Playtest(doc,solid),()=>true);
        const after=await TidySolvable.analyze(new Playtest(result.doc,solid),()=>true);
        if(result.difficulty.queuePeaks.before!==before.selected.proof.peak||result.difficulty.queuePeaks.after!==after.selected.proof.peak)
          throw Error('Variant and CheckSolvable should agree on the verified tray peaks');
        return {peaks:result.difficulty.queuePeaks,mean:[result.difficulty.baseline.meanPeak,result.difficulty.measured.meanPeak],
          peak:proof?.peak,scoredPeak:result.difficulty.measured.winningPeak,delta:result.difficulty.delta,
          itemsPreserved:JSON.stringify(result.doc.items)===JSON.stringify(doc.items),
          boxesPreserved:result.doc.boxes.every(box=>doc.boxes.includes(box)),doc:result.doc};
      };
      const harder=await check(source,'harder');
      const easier=harder.doc&&await check({...harder.doc,rule:'strict'},'easier');
      const floor=await TidyVariant.make(source,solid,{...options,difficulty:'easier'});
      const independent={...source,items:source.items.map((item,i)=>({...item,x:i*140-280}))};
      const noHard=await TidyVariant.make(independent,solid,{...options,difficulty:'harder'});
      return {source,harder,easier,floor:floor.reason,independentRejected:!noHard.doc};
    },key);
    assert.deepEqual(queueVariants.harder.peaks,{before:0,after:3},JSON.stringify(queueVariants.harder));
    assert.equal(queueVariants.harder.peak,3);
    assert.equal(queueVariants.harder.scoredPeak,3);
    assert(queueVariants.harder.delta>=3&&queueVariants.harder.mean[0]<queueVariants.harder.mean[1]);
    assert.deepEqual(queueVariants.easier?.peaks,{before:3,after:0},JSON.stringify(queueVariants.easier));
    assert.equal(queueVariants.easier.peak,0);
    assert.equal(queueVariants.easier.scoredPeak,0);
    assert(queueVariants.easier.delta<=-3&&queueVariants.easier.mean[0]>queueVariants.easier.mean[1]);
    assert([queueVariants.harder,queueVariants.easier].every(result=>result.itemsPreserved&&result.boxesPreserved));
    assert.match(queueVariants.floor,/0\/5/);
    assert(queueVariants.independentRejected);
    await page.evaluate(source=>openLevel(source),queueVariants.source);
    await page.locator('#generateTab').click();
    await page.locator('#openVariants').click();
    await page.selectOption('#variantMode','boxes');
    await page.selectOption('#variantSearch','quick');
    await page.selectOption('#variantDifficulty','harder');
    await page.locator('#variantOne').click();
    await page.locator('#variantPreviewBar').waitFor({state:'visible'});
    assert.match(await page.locator('#variantPreviewMetrics').innerText(),/Đỉnh khay đường thắng đã kiểm 0 → 3\/5/);
    await page.locator('#variantDiscard').click();
    await page.evaluate(()=>{$('variantDifficulty').value='same';$('variantSearch').value='deep';});

    const skewedSwap=await page.evaluate(async asset=>{
      const source=newLevel(),solid=new Map([[asset,{maskW:1,maskH:1,alpha:[1]}]]);
      source.items=[[100,120,0],[120,100,90]].map(([width,height,angle],layer)=>({
        uid:`size-${layer}`,asset,group:1,targetType:1,x:layer*220-110,y:0,layer,width,height,angle,scaleX:1,scaleY:1,
      }));
      source.boxes=[{group:1,targetType:1,count:2,label:'Đồ'}];
      const options={mode:'positions',effort:'quick',random:()=>.32};
      const blocked=await TidyVariant.make(source,solid,options);
      Object.assign(source.items[1],{width:108,height:116,angle:0});
      const allowed=await TidyVariant.make(source,solid,options);
      return {blocked:!blocked.doc&&!blocked.fallback,allowed:allowed.positions===2};
    },key);
    assert.deepEqual(skewedSwap,{blocked:true,allowed:true});

    await page.locator('#library').click();await page.locator('#allTidy').click();
    await page.waitForFunction(()=>batch?.key==='tidy57-original-100');
    assert.equal(await page.locator('#batchLevel option').count(),100);
    assert.match(await page.locator('#referenceInfo').innerText(),/Tidy Room 57 · Normal · 90s/);
    await page.selectOption('#batchLevel','99');
    assert(await page.evaluate(()=>batch.rejected.length===0&&TidyGame.check(level).ok&&!!TidyGame.sourceGeometry(level)));
    const originalTidy=await page.evaluate(()=>{
      const used=new Set(batch.levels.flatMap(l=>[l.background.asset,...l.items.map(it=>it.asset)]));
      const families=new Map([...Offline.catalog.items,...Offline.catalog.backgrounds].map(row=>[row.path,row.family]));
      return {
        tags:batch.levels.reduce((rows,l)=>(rows[l.reference.difficulty]++,rows),[0,0,0]),
        valid:batch.levels.every(l=>TidyGame.check(l).ok&&!!TidyGame.sourceGeometry(l)&&Offline.proofRoute(l)?.length===l.items.length),
        assets:[...used].map(asset=>new URL(assetURL(asset),location.href).href),
        originalArt:[...used].every(asset=>families.get(asset)==='tidy'),
      };
    });
    assert.deepEqual(originalTidy.tags,[80,10,10]);
    assert(originalTidy.valid&&originalTidy.originalArt&&originalTidy.assets.every(url=>fs.existsSync(fileURLToPath(url))));

    // A draped slot can trade with another compatible edge but not with a flat slot.
    const edgeCheck=await page.evaluate(async()=>{
      const source=newLevel();
      const rows=[
        ['11-1',11,-250,104,0],['11-2',11,250,104,0],
        ['611-1',611,0,435,0],['11-3',11,225,-225,0],['11-4',11,-225,-225,0],
        ['74-1',74,-125,-455,0],['74-2',74,125,-455,0],
      ];
      source.items=rows.map(([id,group,x,y,angle],i)=>({uid:`edge-${i}`,asset:`Art/RoomSortOffline/Items/${id}.png`,
        group,targetType:group,x,y,angle,width:120,height:100,scaleX:1,scaleY:1,layer:i}));
      source.boxes=[{group:11,targetType:11,count:4,label:'Đồ ghim mép'},{group:611,targetType:611,count:1,label:'Khăn phủ'},
        {group:74,targetType:74,count:2,label:'Khăn vắt'}];
      await Promise.all(source.items.map(it=>getMask(it.asset)));
      const uv=(x,y)=>[x/source.background.width+.5,.5-y/source.background.height];
      const template={zones:[],edges:[
        {asset:source.items[0].asset,points:[uv(-325,120),uv(-175,120)]},
        {asset:source.items[1].asset,points:[uv(175,120),uv(325,120)]},
      ]};
      const statuses=[];
      const options={mode:'positions',strength:2,effort:'extended',template,random:()=>.51,progress:p=>statuses.push(p.stage)};
      const result=await TidyVariant.make(source,masks,options);
      const cancelled=await TidyVariant.make(source,masks,{...options,stopped:()=>true});
      const auto=await TidyVariant.make(source,masks,{...options,strength:1,template:{zones:[],edges:[]},progress:()=>{}});
      const twoBoxes={...source,items:source.items.filter(it=>it.group!==611),boxes:source.boxes.filter(box=>box.group!==611)};
      const combined=await TidyVariant.make(twoBoxes,masks,{...options,mode:'both',progress:()=>{}});
      const shortQueue=combined.doc&&combined.boxPositions===0&&combined.positions>=3&&
        !!TidyGenerator.verifyRoute(combined.doc,masks,combined.doc.boxes,Offline.proofRoute(combined.doc),new Map());
      if(!result.doc)return {reason:result.reason};
      const a=result.doc.items.find(it=>it.uid==='edge-0'),b=result.doc.items.find(it=>it.uid==='edge-1');
      const pinned=result.doc.items.find(it=>it.uid==='edge-2');
      return {draped:result.draped,pinned:result.pinned,statuses,cancelled:cancelled.cancelled,shortQueue,
        exchanged:a.x===250&&b.x===-250&&a.y===104&&b.y===104&&a.layer===1&&b.layer===0,
        autowrap:auto.doc?.items.find(it=>it.uid==='edge-5')?.x===125&&auto.doc?.items.find(it=>it.uid==='edge-6')?.x===-125,
        protected:pinned.x===0&&pinned.y===435&&pinned.layer===2};
    });
    assert.equal(edgeCheck.draped,4,JSON.stringify(edgeCheck));
    assert.equal(edgeCheck.pinned,1);
    assert(edgeCheck.exchanged&&edgeCheck.protected&&edgeCheck.autowrap&&edgeCheck.cancelled&&edgeCheck.shortQueue,JSON.stringify(edgeCheck));
    assert.deepEqual(edgeCheck.statuses.slice(0,2),['baseline','layout']);

    await page.evaluate(([asset,room])=>{
      const doc=newLevel();batch=null;inspector='layer';
      const bg=Offline.catalog.backgrounds.find(a=>a.path===room);
      doc.background={asset:room,width:bg.w,height:bg.h,cameraX:0};
      doc.items=[[-145,115],[145,115],[220,-265]].map(([x,y],layer)=>({uid:`select-${layer}`,asset,group:11,
        targetType:11,x,y,layer,width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      openLevel(doc);
    },[key,room]);
    const state=()=>page.evaluate(()=>({items:level.items.map(({uid,x,y,angle,scaleX,scaleY})=>[uid,x,y,angle,scaleX,scaleY]),selection:[...selection],edits:history.length}));
    const boxSelect=async(a,b)=>{
      await page.mouse.move(...await worldPoint(...a));await page.mouse.down();
      await page.mouse.move(...await worldPoint(...b),{steps:12});await page.mouse.up();
    };
    await board.focus();await page.keyboard.press('m');
    await boxSelect([-225,205],[220,40]);
    assert(await page.evaluate(()=>!marqueeMode));
    const original=await state();
    assert.deepEqual(original.selection,['select-0','select-1']);
    assert.match(await page.locator('#selectionCount').innerText(),/2 món/);
    await page.keyboard.down('Shift');await clickWorld(220,-265);await page.keyboard.up('Shift');
    assert.equal((await state()).selection.length,3);
    await page.keyboard.down('Shift');await clickWorld(220,-265);await page.keyboard.up('Shift');
    assert.deepEqual((await state()).selection,original.selection);

    await page.mouse.move(...await worldPoint(-145,115));await page.mouse.down();
    await page.mouse.move(...await worldPoint(-78,78),{steps:12});
    assert.deepEqual(await state(),original);
    assert(await page.evaluate(()=>drag?.projects?.size===2&&!queuedSolve));
    await page.mouse.up();
    await page.locator('#solveStatus[data-state="error"]').waitFor({state:'visible'});
    assert.match(await page.locator('#solveStatus').innerText(),/Đồ và hộp chưa khớp/);
    const moved=await state();
    assert.equal(moved.edits,1);
    assert(Math.abs(moved.items[0][1]+78)<3&&Math.abs(moved.items[1][1]-212)<3);
    assert.deepEqual(moved.items[2],original.items[2]);
    await page.keyboard.press('Control+z');assert.deepEqual(await state(),original);
    await page.keyboard.press('Control+Shift+z');assert.deepEqual(await state(),moved);
    const boardEdge=await board.boundingBox();
    await page.mouse.move(...await worldPoint(-78,78));await page.mouse.down();
    await page.mouse.move(boardEdge.x+boardEdge.width+15,boardEdge.y+boardEdge.height/2,{steps:10});await page.mouse.up();
    assert.deepEqual(await state(),moved);
    await page.mouse.move(...await worldPoint(-78,78));await page.mouse.down();
    await page.mouse.move(...await worldPoint(-25,160),{steps:8});await page.keyboard.press('Escape');await page.mouse.up();
    assert.deepEqual(await state(),moved);

    const dragResize=async factor=>{
      const {x,y,tx,ty}=await page.evaluate(factor=>{
        const {point:[x,y],pivot}=resizeHandles(currentBounds())[2];
        const [px,py]=screen(pivot.x,pivot.y),r=canvas.getBoundingClientRect();
        return {x:r.left+x,y:r.top+y,tx:r.left+px+(x-px)*factor,ty:r.top+py+(y-py)*factor};
      },factor);
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(tx,ty,{steps:10});await page.mouse.up();
    };
    await dragResize(1.4);
    const resized=await state();
    assert.equal(resized.edits,moved.edits+1);
    assert(Math.abs(resized.items[0][4]-1.4)<.03&&resized.items[0][4]===resized.items[1][4]);
    assert.deepEqual(resized.items[2],moved.items[2]);
    await page.keyboard.press('Control+z');assert.deepEqual(await state(),moved);
    await clickWorld(220,-265);
    await dragResize(.65);
    assert(Math.abs((await state()).items[2][4]-.65)<.04);
    await page.keyboard.press('Control+z');
    await page.evaluate(uids=>setSelection(uids),moved.selection);
    assert.deepEqual(await state(),moved);

    const gizmo=await page.evaluate(()=>{
      const bounds=currentBounds(),[x,y]=rotationHandle(bounds),[px,py]=screen(bounds.x,bounds.y),rect=canvas.getBoundingClientRect();
      return {x:x+rect.left,y:y+rect.top,tx:px+rect.left+Math.abs(py-y),ty:py+rect.top};
    });
    await page.keyboard.down('Shift');
    await page.mouse.move(gizmo.x,gizmo.y);await page.mouse.down();
    await page.mouse.move(gizmo.tx,gizmo.ty,{steps:12});await page.mouse.up();await page.keyboard.up('Shift');
    const turned=await state();
    assert.equal(Math.abs(turned.items[0][3]),90);
    assert.equal(turned.items[0][3],turned.items[1][3]);
    assert(Math.abs(turned.items[0][1]-turned.items[1][1])<1);
    await page.keyboard.press('Control+z');assert.deepEqual(await state(),moved);
    await page.locator('#turnLeft').click();
    assert.deepEqual((await state()).items.map(it=>it[3]),[15,15,0]);
    await shortcut('Control+z');assert.deepEqual(await state(),moved);
    await page.locator('#alignGroup').selectOption('left');
    const aligned=await state();assert.equal(aligned.items[0][1],aligned.items[1][1]);
    await shortcut('Control+z');assert.deepEqual(await state(),moved);
    await board.focus();await page.keyboard.press('Shift+ArrowUp');
    assert.equal((await state()).items[0][2],moved.items[0][2]+10);
    await page.keyboard.press('Control+c');await page.keyboard.press('Control+v');
    assert.equal((await state()).items.length,5);
    await page.keyboard.press('Delete');assert.equal((await state()).items.length,3);
    await page.keyboard.press('Control+z');assert.equal((await state()).selection.length,2);
    assert.equal((await state()).items.length,5);
    await page.keyboard.press('Control+a');assert.equal((await state()).selection.length,5);
    await page.locator('#editHelp').click();assert(await page.locator('#editorHelp').isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#portrait').getAttribute('aria-pressed'),'false');
    await page.locator('#portrait').click();assert.equal(await page.locator('#portrait').getAttribute('aria-pressed'),'true');
    await page.locator('#portrait').click();assert.equal(await page.locator('#portrait').getAttribute('aria-pressed'),'false');
    await page.locator('#center').click();
    const centered=await page.evaluate(()=>({height:canvas.clientHeight,backgroundHeight:level.background.height*makeTransform(canvas.clientWidth,canvas.clientHeight).s,dx:view.dx,dy:view.dy}));
    assert(Math.abs(centered.backgroundHeight-centered.height)<1);
    assert.equal(centered.dx,0);assert.equal(centered.dy,0);
    {
      await page.evaluate(()=>{
        const doc=newLevel(),asset=Offline.catalog.items.find(row=>row.path.endsWith('/101-1.png'));
        doc.name='Level_6';
        doc.items=[{uid:'hud-pick',asset:asset.path,x:-421,y:-1020,group:101,
          layer:0,width:70,height:70,angle:0,scaleX:1,scaleY:1}];
        doc.background={...doc.background,width:1080,height:2400};
        doc.boxes=[{group:101,count:1,label:'Books'}];
        openLevel(doc);
      });
      const toggle=page.locator('#boosterUI');
      assert.equal(await toggle.getAttribute('aria-pressed'),'false');
      await toggle.click();
      await wait(()=>dims.preview&&Math.abs(dims.preview.width/dims.preview.height-.45)<1e-8);
      const buttonPoint=await page.evaluate(()=>{
        const frame=dims.preview;
        const point=(x,y)=>[frame.cx+x*frame.scale,frame.bottom+y*frame.scale];
        const at=(lv,x,y)=>UnityBoosterHUD.at(frame,lv,false,...point(x,y));
        const board=canvas.getBoundingClientRect(),[x,y]=point(-421,-180);
        return {x:board.left+x,y:board.top+y,hit:at(2,-506,-180)?.name,outer:at(2,-510,-180)?.name,
          badge:[at(2,500,-244)?.name,at(6,500,-244)?.name]};
      });
      assert.equal(buttonPoint.hit,'Vacuum');
      assert.equal(buttonPoint.outer,undefined);
      assert.deepEqual(buttonPoint.badge,[undefined,'Clear']);
      await page.mouse.click(buttonPoint.x,buttonPoint.y);
      assert.deepEqual(await page.evaluate(()=>[...selection]),['hud-pick']);
      await page.locator('#boosterBanner').click();
      await wait(()=>showBoosterBanner);
      assert.equal(await page.evaluate(()=>{
        const p=dims.preview;
        return boosterAt(p.cx-421*p.scale,p.bottom-(180+131.25)*p.scale)?.name;
      }),'Vacuum');
      await page.locator('#boosterBanner').click();
      await page.locator('#portrait').click();
      await wait(()=>dims.preview&&Math.abs(dims.preview.width/dims.preview.height-9/16)<1e-8);
      await page.locator('#portrait').click();
      await wait(()=>dims.preview&&Math.abs(dims.preview.width/dims.preview.height-.45)<1e-8);
      await page.locator('#play').click();
      await wait(()=>game?.state==='playing'&&game.canPick(0));
      const manual=await page.evaluate(()=>{
        const worldPoint=game.pointFor(0);
        const [x,y]=screen(...worldPoint),r=canvas.getBoundingClientRect();
        return {x:r.left+x,y:r.top+y,boost:boosterAt(x,y)?.name};
      });
      assert.equal(manual.boost,'Vacuum');
      await page.mouse.click(manual.x,manual.y);
      assert.equal(await page.evaluate(()=>game.moves),0);
      assert.match(await page.locator('#notice').innerText(),/Booster Vacuum nhận lượt bấm/);
      const initialScale=await page.evaluate(()=>dims.s);
      const boardCenter=await page.locator('#board').boundingBox();
      await page.mouse.move(boardCenter.x+boardCenter.width/2,boardCenter.y+boardCenter.height/2);
      await page.mouse.wheel(0,-250);
      await page.waitForFunction(scale=>dims.s>scale,initialScale);
      assert.equal(await page.evaluate(({x,y})=>{
        const r=canvas.getBoundingClientRect();
        return boosterAt(x-r.left,y-r.top)?.name;
      },manual),'Vacuum');
      await page.locator('#center').click();
      await wait(()=>dims.zoom===1);
      await toggle.click();
      await wait(()=>!dims.preview);
      const clickThrough=await page.evaluate(()=>{
        const [x,y]=screen(...game.pointFor(0)),r=canvas.getBoundingClientRect();
        return {x:r.left+x,y:r.top+y};
      });
      await page.mouse.click(clickThrough.x,clickThrough.y);
      await wait(()=>game.state==='win');
      await page.locator('#exitPlay').click();
      const unityBoxes=page.locator('#unityBoxUI');
      assert.equal(await unityBoxes.getAttribute('aria-pressed'),'false');
      await unityBoxes.click();
      await page.locator('#play').click();
      await wait(()=>game?.state==='playing'&&dims.preview);
      assert.equal(await unityBoxes.getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('.unity-waiting-slot').count(),7);
      assert.equal(await page.locator('[data-unity-hud-hit]').count(),3);
      assert.equal(await page.locator('.unity-box-progress').first().innerText(),'0/1');
      const lock=await page.locator('.unity-goal-lock').boundingBox();
      await page.mouse.click(lock.x+lock.width/2,lock.y+lock.height/2);
      assert.equal(await page.evaluate(()=>game.moves),0);
      assert.match(await page.locator('#notice').innerText(),/Hộp khóa nhận lượt bấm/);
      await page.locator('#portrait').click();
      await wait(()=>dims.preview&&Math.abs(dims.preview.width/dims.preview.height-9/16)<1e-8);
      await page.locator('#portrait').click();
      await wait(()=>dims.preview&&Math.abs(dims.preview.width/dims.preview.height-9/20)<1e-8);
      await unityBoxes.click();
      await wait(()=>!dims.preview);
      assert.equal(await page.locator('#testTray .slot').count(),5);
      await page.locator('#exitPlay').click();
    }
    await page.evaluate(([asset,room])=>{
      const doc=newLevel();
      const bg=Offline.catalog.backgrounds.find(a=>a.path===room);
      doc.background={asset:room,width:bg.w,height:bg.h,cameraX:0};
      doc.items=[-200,0,200].map((x,i)=>({uid:`motion-${i}`,asset,x,y:0,group:11+i,targetType:11+i,layer:i,
        width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      doc.boxes=[11,12,13].map((group,i)=>({group,targetType:group,count:1,label:`Hộp ${i+1}`}));
      openLevel(doc);
    },[key,room]);
    await page.locator('#play').click();
    await page.locator('#testTray').waitFor({state:'visible'});
    const hoverRules=await page.evaluate(()=>{
      const target=game.items[0];
      updatePlayHover(target.x,target.y);
      const selectable=playHover?.index===0;
      const higher=game.items[2];higher.x=target.x;higher.y=target.y;
      game.geom[2].item=higher;
      const original=game.covered.bind(game);game.covered=j=>j===2||original(j);
      updatePlayHover(target.x,target.y);
      const blocked=playHover===null;
      game.covered=original;
      higher.x=200;
      game.tray=[0,0,0,0,0];
      updatePlayHover(higher.x,higher.y);
      const fullTray=playHover===null;
      game.tray=[];
      return {selectable,blocked,fullTray};
    });
    assert.deepEqual(hoverRules,{selectable:true,blocked:true,fullTray:true});
    const tapGameItem=async j=>{
      const [x,y]=await page.evaluate(j=>game.pointFor(j),j);
      await clickWorld(x,y);
    };
    await tapGameItem(2);
    await page.locator('#testTray img').waitFor({state:'visible'});
    await tapGameItem(0);
    await page.waitForFunction(()=>playMotion?.queue.some(effect=>effect.kind==='box'&&effect.fromTray===0));
    await wait(()=>!playMotion&&game.delivered===2);
    assert.equal(await page.locator('#testTray img').count(),0);
    await tapGameItem(1);await page.locator('.play-flight').waitFor({state:'attached'});
    await page.locator('#exitPlay').click();
    assert.equal(await page.locator('.play-flight').count(),0);
    await page.locator('#jsonTab').click();
    for(const format of ['tool','unity']){
      await page.locator('#jsonFormat').selectOption(format);
      const expected=await page.locator('#jsonContent').inputValue();
      const download=page.waitForEvent('download');
      await page.locator('#saveJson').click();
      const file=await download;
      assert.equal(file.suggestedFilename(),'Level_1.json');
      assert.equal(fs.readFileSync(await file.path(),'utf8'),expected);
      const chooser=page.waitForEvent('filechooser');
      await page.locator(format==='unity'?'#openLevelFile':'#openJson').click();
      await (await chooser).setFiles({name:file.suggestedFilename(),mimeType:'application/json',buffer:Buffer.from(expected)});
      await wait(()=>!busyImport&&$('notice').textContent.includes('Đã nhập 1 màn'));
      assert.equal(await page.locator('#jsonContent').inputValue(),expected);
    }
    await page.evaluate(()=>{
      window.qaFileWrites={};
      window.qaSavePrompts=[];
      window.qaHandle=(name,folder='')=>{
        const path=folder+name;
        return {
          name,path,
          async isSameEntry(other){return other.path===path;},
          async createWritable(){return {async write(value){window.qaFileWrites[path]=value;},async close(){}};},
        };
      };
      window.showSaveFilePicker=async({id,suggestedName})=>{
        window.qaSavePrompts.push(suggestedName);
        return window.qaHandle(suggestedName,id+'/');
      };
    });
    for(const [id,format] of [['download','JSON'],['unity','Unity']]){
      const control=page.locator('#'+id);
      assert.match(await control.innerText(),/^Xuất/);
      await control.click();
      await wait(()=>!fileSaveBusy);
      assert.equal(await control.innerText(),'Lưu Data '+format);
      await control.click();
      await wait(()=>!fileSaveBusy);
    }
    assert.deepEqual(await page.evaluate(()=>window.qaSavePrompts),['Level_1.json','Level_1.json']);
    assert(await page.evaluate(()=>
      Object.values(window.qaFileWrites).some(value=>JSON.parse(value).schema==='tidy-level/2')&&
      Object.values(window.qaFileWrites).some(value=>JSON.parse(value).coverageMode==='art')));
    await page.evaluate(()=>{
      const data=window.qaFileWrites['tidy-level-tool/Level_1.json'];
      const handle=window.qaHandle('opened.tidy.json');
      handle.getFile=async()=>new File([data],handle.name);
      window.showOpenFilePicker=async()=>[handle];
    });
    await page.locator('#openJson').click();
    await wait(()=>fileTargets.tool?.name==='opened.tidy.json');
    await page.locator('#download').click();
    await wait(()=>Object.hasOwn(window.qaFileWrites,'opened.tidy.json'));
    assert.equal(await page.evaluate(()=>window.qaSavePrompts.length),2);
    assert.equal(await page.evaluate(()=>{
      const original=batchPos;
      try{batchPos=4;return levelExportName();}
      finally{batchPos=original;}
    }),'Level_5.json');
    const grades=await page.evaluate(async asset=>{
      const doc=newLevel();
      doc.rule='strict';
      doc.items=Array.from({length:6},(_,i)=>({uid:`difficulty-${i}`,asset,x:0,y:0,group:i+1,targetType:i+1,
        layer:i,width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      const mask=await getMask(asset);
      const result=[];
      for(const difficulty of ['easy','medium','hard']){
        const sample=await TidyGenerator.boxesFromLayout(doc,new Map([[asset,mask]]),{maxBox:1,difficulty});
        result.push([sample.difficulty,sample.peak,sample.points.length]);
      }
      return result;
    },key);
    assert.deepEqual(grades.map(([grade])=>grade),['easy','medium','hard']);
    assert(grades[0][1]<grades[1][1]&&grades[1][1]<grades[2][1]&&grades.every(row=>row[2]===6));
    const overlapPoint=await page.evaluate(async asset=>{
      const doc=newLevel();
      doc.items=[0,0,80].map((x,layer)=>({uid:`overlap-${layer}`,asset,group:11,targetType:11,
        x,y:0,layer,width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      await getMask(asset);
      openLevel(doc);inspector='layer';render();setSelection(['overlap-0']);
      const probes=[[10,10],[-10,10],[10,-10],[-10,-10],[7,6],[-7,-6]];
      return probes.find(([x,y])=>TidyGame.itemAt(level.items,x,y,masks)?.uid==='overlap-1');
    },key);
    assert(overlapPoint);
    const beforeOverlapClick=await state();
    await clickWorld(...overlapPoint);
    assert.deepEqual((await state()).selection,['overlap-1']);
    assert.deepEqual((await state()).items,beforeOverlapClick.items);
    await page.evaluate(()=>setSelection(['overlap-0']));
    await page.keyboard.down('Control');await clickWorld(...overlapPoint);await page.keyboard.up('Control');
    assert.deepEqual((await state()).selection,['overlap-0','overlap-1']);
    await page.keyboard.down('Alt');await clickWorld(...overlapPoint);await page.keyboard.up('Alt');
    const picker=page.locator('#layerPicker');
    await picker.waitFor({state:'visible'});
    assert.equal(await picker.getByRole('checkbox').count(),2);
    await picker.locator('[data-pick-uid="overlap-0"]').uncheck();
    await picker.getByRole('button',{name:'Đóng'}).click();
    assert.deepEqual((await state()).selection,['overlap-1']);
    await page.locator('#layers [data-pick-uid="overlap-0"]').check();
    assert.deepEqual((await state()).selection,['overlap-1','overlap-0']);

    await page.evaluate(()=>setSelection(['overlap-2']));
    const beforeQuet=await state();
    const opposite=overlapPoint.map(coordinate=>coordinate>0?-35:35);
    await page.keyboard.down('Control');await boxSelect(overlapPoint,opposite);await page.keyboard.up('Control');
    assert.deepEqual((await state()).selection,['overlap-2','overlap-0','overlap-1']);
    assert.deepEqual((await state()).items,beforeQuet.items);
    await shortcut('m');
    await boxSelect([43,-22],[-33,28]);
    assert.deepEqual((await state()).selection,['overlap-0','overlap-1']);
    assert(await page.evaluate(()=>!marqueeMode));
    await page.evaluate(()=>{
      patch(()=>{level.items.find(it=>it.uid==='overlap-2').x=180;});
      setSelection(['overlap-0','overlap-2']);
    });
    const clusterCheck=page.locator('#layers .layer-stack-check');
    assert(await clusterCheck.evaluate(input=>input.indeterminate&&!input.checked));
    await clusterCheck.click();
    assert.deepEqual([...((await state()).selection)].sort(),['overlap-0','overlap-1','overlap-2']);
    assert(await clusterCheck.evaluate(input=>input.checked&&!input.indeterminate));
    await clusterCheck.press('Space');
    assert.deepEqual((await state()).selection,['overlap-2']);
    assert(await clusterCheck.evaluate(input=>!input.checked&&!input.indeterminate));
    await page.evaluate(async asset=>{
      const doc=newLevel();
      doc.items=Array.from({length:5},(_,layer)=>({uid:`step-${layer}`,asset,group:11,targetType:11,
        x:0,y:0,layer,width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      await getMask(asset);
      openLevel(doc);setSelection(['step-1','step-2']);
    },key);
    const layerOrder=()=>page.evaluate(()=>drawOrder().map(it=>it.uid));
    await board.focus();
    await page.keyboard.press(']');
    assert.deepEqual(await layerOrder(),['step-0','step-3','step-1','step-2','step-4']);
    await page.keyboard.press('[');
    assert.deepEqual(await layerOrder(),['step-0','step-1','step-2','step-3','step-4']);
    await page.keyboard.press('[');
    assert.deepEqual(await layerOrder(),['step-1','step-2','step-0','step-3','step-4']);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await layerOrder(),['step-0','step-1','step-2','step-3','step-4']);

    await page.evaluate(async asset=>{
      const doc=newLevel();
      doc.items=Array.from({length:48},(_,layer)=>{
        const stack=Math.floor(layer/2);
        return {uid:`jump-${layer}`,asset,group:11,targetType:11,layer,
          x:(stack%6-2.5)*165,y:(Math.floor(stack/6)-1.5)*160,width:100,height:85,angle:0,scaleX:1,scaleY:1};
      });
      await getMask(asset);
      openLevel(doc);
    },key);
    await page.locator('#boxTab').click();
    const stackPoint=await page.evaluate(()=>level.items.find(it=>it.uid==='jump-19'));
    await clickWorld(stackPoint.x+overlapPoint[0],stackPoint.y+overlapPoint[1]);
    assert.deepEqual((await state()).selection,['jump-19']);
    assert.equal(await page.locator('#layerTab').getAttribute('aria-pressed'),'true');
    assert(await page.evaluate(()=>{
      const panel=$('layerPanel'),row=$('layers').querySelector('[data-uid="jump-19"]');
      const header=row.closest('.layer-stack').querySelector('.layer-stack-header');
      return row.closest('.layer-stack').classList.contains('has-selection')&&panel.scrollTop>0&&
        Math.abs(header.getBoundingClientRect().top-panel.getBoundingClientRect().top)<3;
    }));

    const initialEditItems=await page.evaluate(asset=>{
      const doc=newLevel();
      const placements=[['delivered',1,-230,100],['waiting',3,-40,120],['edited',1,150,-80],
        ['cover',2,150,-80],['other',2,-230,-150]];
      doc.items=placements.map(([uid,group,x,y],layer)=>({uid,asset,group,targetType:group,x,y,layer,
        width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      doc.boxes=[1,2,3].map(group=>({group,targetType:group,count:group===3?1:2,label:`Hộp ${group}`}));
      openLevel(doc);
      return doc.items;
    },key);
    await page.locator('#play').click();
    await page.locator('#editPlay').waitFor({state:'visible'});
    const pickByUid=uid=>page.evaluate(uid=>{
      const index=game.items.findIndex(it=>it.uid===uid),point=game.pointFor(index);
      return point?tap(...point,false,false).kind:null;
    },uid);
    assert.equal(await pickByUid('delivered'),'box');
    assert.equal(await pickByUid('waiting'),'tray');
    const playProgress=()=>page.evaluate(()=>{
      const board=game??editingPlaytest.board;
      return {
        room:[...board.room].map(i=>board.items[i].uid).sort(),tray:board.tray.map(i=>board.items[i].uid),
        log:board.log.map(({j,kind})=>[board.items[j].uid,kind]),boxes:board.boxes,next:board.next,
        moves:board.moves,delivered:board.delivered,peak:board.peak,state:board.state
      };
    });
    const beforeEdit=await playProgress();
    assert.deepEqual(beforeEdit.tray,['waiting']);
    assert.equal(beforeEdit.boxes[0].count,1);
    assert.equal(beforeEdit.moves,2);
    await page.locator('#editPlay').click();
    assert.equal(await page.locator('#retestLevel').innerText(),'Tiếp tục Playtest');
    assert.equal(await page.locator('#checkSolvable').innerText(),'Check từ lượt 3');
    await page.locator('#checkSolvable').click();
    await wait(()=>solveFeedback?.state==='success'&&solveFeedback.playtest===editingPlaytest);
    assert.match(await page.locator('#solveStatus').innerText(),/Giải tiếp được từ lượt 3/);
    assert.equal(await page.evaluate(()=>solveFeedback.path.length),beforeEdit.room.length);
    assert.deepEqual(await playProgress(),beforeEdit);
    await page.locator('#layerTab').click();
    const editRows=page.locator('#layers .layer[data-uid]');
    assert.deepEqual((await editRows.evaluateAll(rows=>rows.map(row=>row.dataset.uid))).sort(),beforeEdit.room);
    assert.deepEqual(await page.evaluate(()=>drawOrder().map(it=>it.uid).sort()),beforeEdit.room);
    const editHintToggle=page.locator('#hintToggle');
    const editHintBox=page.locator('#testBoxes button.test-box').first();
    assert(await editHintToggle.isVisible());
    assert.equal(await editHintToggle.getAttribute('aria-pressed'),'true');
    await editHintBox.click();
    assert.equal(await page.evaluate(()=>boxHint?.group),1);
    const highlightedSprites=await page.evaluate(asset=>{
      const sprite=getImage(asset),drawImage=ctx.drawImage;
      let count=0;
      ctx.drawImage=function(image,...args){
        if(image===sprite&&this.shadowBlur>0)count++;
        return drawImage.call(this,image,...args);
      };
      try{draw();}finally{ctx.drawImage=drawImage;}
      return count;
    },key);
    assert.equal(highlightedSprites,1);
    assert.deepEqual(await playProgress(),beforeEdit);
    await editHintToggle.click();
    assert(await editHintBox.isDisabled());
    assert.equal(await page.evaluate(()=>boxHint),null);
    await editHintToggle.click();
    await editHintBox.press('Enter');
    assert.equal(await page.evaluate(()=>boxHint?.group),1);
    await wait(()=>!boxHint);
    assert.deepEqual(await playProgress(),beforeEdit);
    await page.locator('#layers .layer[data-uid="edited"]').click();
    await page.locator('#layerFront').click();
    await page.locator('#x').fill('170');
    await page.locator('#x').press('Tab');
    await page.locator('#retestLevel').click();
    await page.locator('#editPlay').waitFor({state:'visible'});
    assert.deepEqual(await playProgress(),beforeEdit);
    assert.equal(await page.locator('#testTray .slot img').count(),1);
    assert.equal(await page.locator('#testBoxes .box-amount').first().innerText(),'1/2');
    assert(await page.evaluate(()=>{
      const edited=game.items.findIndex(it=>it.uid==='edited');
      return game.items[edited].x===170&&edited>game.items.findIndex(it=>it.uid==='cover');
    }));
    assert.equal(await pickByUid('edited'),'box');
    const afterEditPick=await playProgress();
    assert.deepEqual(afterEditPick.tray,[]);
    assert.equal(afterEditPick.delivered,3);
    assert.equal(afterEditPick.moves,3);
    await page.locator('#runBot').click();
    await page.locator('#stepBot').waitFor({state:'visible'});
    assert.deepEqual(await playProgress(),afterEditPick);
    await page.locator('#stepBot').click();
    await page.waitForFunction(()=>!playMotion&&botReplay?.index===1);
    const afterEditedBotStep=await playProgress();
    assert.equal(afterEditedBotStep.moves,afterEditPick.moves+1);
    assert.equal(afterEditedBotStep.room.length,afterEditPick.room.length-1);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await playProgress(),afterEditPick);
    await page.locator('#exitPlay').click();
    assert.equal(await page.evaluate(()=>drawOrder().length),initialEditItems.length);
    assert.deepEqual(await page.evaluate(()=>level.items.filter(it=>it.uid==='delivered'||it.uid==='waiting')),
      initialEditItems.filter(it=>it.uid==='delivered'||it.uid==='waiting'));

    await page.evaluate(async asset=>{
      const doc=newLevel();
      doc.rule='direct';
      doc.items=[1,2,3,3,3,3,3].map((group,layer)=>({uid:`stall-${layer}`,asset,group,targetType:group,
        x:0,y:0,layer,width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      doc.boxes=[1,2,3].map(group=>({group,targetType:group,count:group===3?5:1,label:`Hộp ${group}`}));
      await getMask(asset);
      const directRoute=[6,5,4,3,2,1,0];
      if(!TidyGenerator.verifyRoute(doc,masks,doc.boxes,directRoute,new Map()))throw Error('Expected direct rule to clear a full tray');
      Offline.attachProof(doc,directRoute);
      batch={key:'route-tags',levels:[doc,{...clone(doc),key:'other-level',name:'Màn khác'}],rejected:[]};
      batchFileTargets=[];
      openLevel(doc,0);
    },key);
    await page.locator('#checkSolvable').click();
    const solveSuccess=page.locator('.workfoot #solveStatus[data-state="success"]');
    await solveSuccess.waitFor({state:'visible'});
    assert.match(await solveSuccess.innerText(),/Khay cao nhất 5\/5/);
    assert(await page.locator('#resumeStalled').isHidden());
    await page.locator('#boxTab').click();
    await page.locator('#rule').selectOption('strict');
    assert(await page.evaluate(()=>!!queuedSolve||!!editorSolveJob));
    const solveError=page.locator('.workfoot #solveStatus[data-state="error"]');
    const solvePopup=page.locator('#viewport #solvePopup[role="alert"]');
    await solveError.waitFor({state:'visible'});
    await solvePopup.waitFor({state:'visible'});
    assert.match(await solveError.innerText(),/Chưa tìm thấy đường giải/);
    assert.match(await solveError.getAttribute('title'),/4\/7 lượt/);
    assert.match(await solvePopup.innerText(),/Chưa tìm thấy đường giải/);
    assert.equal(await solvePopup.evaluate(el=>getComputedStyle(el).color),'rgb(171, 39, 37)');
    const failedOption=page.locator('#batchLevel option').first();
    assert.match(await failedOption.textContent(),/\[Chưa tìm thấy đường giải\]/);
    assert.doesNotMatch(await page.locator('#batchLevel option').last().textContent(),/Chưa tìm thấy đường giải/);
    assert.equal(await failedOption.evaluate(el=>getComputedStyle(el).color),'rgb(171, 39, 37)');
    const normalOption=page.locator('#batchLevel option').last();
    assert.equal(await normalOption.evaluate(el=>getComputedStyle(el).color),'rgb(32, 47, 42)');
    assert.equal(await page.locator('#batchLevel').evaluate(el=>getComputedStyle(el).color),'rgb(32, 47, 42)');
    assert(await page.evaluate(()=>!Object.hasOwn(Offline.compactPack(batch),'routeFailures')));
    await page.locator('#checkSolvable').click();
    await solvePopup.waitFor({state:'visible'});
    await page.locator('#resumeStalled').click();
    assert(await solvePopup.isHidden());
    assert(await page.evaluate(()=>game?.state==='playing'&&game.level.rule==='strict'&&game.moves===4&&game.tray.length===4&&game.room.size===3&&level.rule==='strict'&&level.items.length===7));
    await page.evaluate(()=>{const point=game.pointFor(2);tap(...point,false,false);});
    assert(await page.evaluate(()=>game.state==='lose'&&game.moves===5));
    await page.locator('#runBot').click();
    await wait(()=>$('notice').textContent.includes('Chưa tìm thấy đường giải'));
    await page.locator('#resumeStalled').click();
    assert(await page.evaluate(()=>game.state==='playing'&&game.moves===4));
    await page.locator('#exitPlay').click();
    await page.selectOption('#batchLevel','1');
    assert.match(await failedOption.textContent(),/\[Chưa tìm thấy đường giải\]/);
    await page.locator('#batchLevel').press('0');
    await waitArt('new');
    await page.locator('#batchLevel').press('9');
    await waitArt('original');
    assert.equal(await page.locator('#batchLevel').inputValue(),'1');
    await page.selectOption('#batchLevel','0');
    await page.locator('#rule').selectOption('direct');
    await solveSuccess.waitFor({state:'visible'});
    assert.doesNotMatch(await failedOption.textContent(),/Chưa tìm thấy đường giải/);
    assert(await page.locator('#resumeStalled').isHidden());
    const coverageFixture=await page.evaluate(key=>{
      window.restorePreviewShape=()=>{
        Offline.previewShape=window.fixturePreviewShape;
        delete window.fixturePreviewShape;
      };
      window.fixturePreviewShape=Offline.previewShape;
      Offline.previewShape=()=>null;
      const old='Art/RoomSortOffline/Items/103-2.png';
      const redraw=catalog.items.find(a=>a.family==='gdd-redraw'&&a.replaces.includes(old)).path;
      const solid={maskW:20,maskH:20,alpha:Array(400).fill(1)};
      const half=side=>({...solid,alpha:solid.alpha.map((_,i)=>Number((i%20<10)===side))});
      const assets=[key,'Art/RoomSortOffline/Items/11-2.png',redraw];
      const banks=[catalogMasks,...Object.values(artMasks)];
      window.coverageFixtureMasks=banks.map(bank=>[bank,new Map([...assets,old].map(asset=>[asset,bank.get(asset)]))]);
      for(const bank of banks){
        bank.set(assets[0],solid);bank.set(assets[1],solid);bank.set(old,half(false));bank.set(redraw,half(true));
      }
      const room=newLevel();
      room.items=[[0,100],[-42,24],[63,40]].map(([x,width],layer)=>({
        uid:'audit-'+layer,asset:assets[layer],group:11,targetType:11,layer,x,y:0,width,height:100,angle:0,scaleX:1,scaleY:1
      }));
      room.boxes=[{group:11,targetType:11,count:3,label:'Hộp'}];
      openLevel(room);

      const tiny=[{...room.items[0]},{...room.items[1],x:-47.5,y:0,width:5,height:50},
        {...room.items[2],asset:assets[1],x:47.5,y:0,width:5,height:50}];
      const earlier={...room,items:[...tiny.slice(0,2),{...tiny[2],x:85}]};
      const joined=TidyCoverage.compare(earlier,{...room,items:tiny},masks,masks,'roomsort').rows.find(row=>row.index===0);
      return {room,joined:joined?.added};
    },key);
    assert.deepEqual(coverageFixture.joined,['1,2']);
    const pairedRepair=await page.evaluate(async()=>{
      const board=newLevel(),solid={maskW:20,maskH:20,alpha:Array(400).fill(1)};
      const half={...solid,alpha:solid.alpha.map((_,i)=>Number(i%20>=10))};
      const testMasks=new Map([['solid',solid],['half',half]]);
      board.items=[0,64.5].map((x,layer)=>({uid:`paired-${layer}`,asset:'solid',layer,group:1,
        x,y:0,width:layer?40:100,height:100,angle:0,scaleX:1,scaleY:1}));
      const original={...board,items:[board.items[0],{...board.items[1],asset:'half'}]};
      const nudges={canMove:(from,next)=>Math.abs(next.x-from.x)<=2.3&&next.y===from.y};
      const before=TidyCoverage.compare(original,board,testMasks,testMasks,'roomsort');
      const repaired=await TidyCoverage.repair(original,board,testMasks,{...nudges,rule:'roomsort'});
      return {before:before.rows.length,after:repaired.audit.rows.length,
        amounts:repaired.items.map((it,i)=>Math.abs(it.x-board.items[i].x))};
    });
    assert.equal(pairedRepair.before,1);
    assert.equal(pairedRepair.after,0);
    assert(pairedRepair.amounts.every(value=>value>1.4&&value<1.7),JSON.stringify(pairedRepair));
    const protectedRepair=await page.evaluate(async()=>{
      const room=newLevel(),mask={maskW:20,maskH:20,alpha:Array(400).fill(1)},shapes=new Map([['solid',mask]]);
      room.items=[0,64.5].map((x,layer)=>({uid:`route-${layer}`,asset:'solid',layer,group:1,
        x,y:0,width:layer?40:100,height:100,angle:0,scaleX:1,scaleY:1}));
      const current={...room,items:[room.items[0],{...room.items[1],x:69.5}]};
      const ordinary=await TidyCoverage.repair(room,current,shapes,{rule:'roomsort'});
      const guarded=await TidyCoverage.repair(room,current,shapes,{rule:'roomsort',protectedPaths:[[0,1]]});
      return [ordinary.audit.rows.length,guarded.audit.rows.length,guarded.items[1].x];
    });
    assert.deepEqual(protectedRepair,[0,1,69.5]);
    const alignedRepair=await page.evaluate(async()=>{
      const room=newLevel(),mask={maskW:20,maskH:20,alpha:Array(400).fill(1)},shapes=new Map([['solid',mask]]);
      room.items=[0,19,38,57].map((x,layer)=>({uid:`aligned-${layer}`,asset:'solid',layer,group:1,
        x,y:0,width:20,height:20,angle:layer===1?180:0,scaleX:layer===1?-1:1,scaleY:1}));
      const current={...room,items:room.items.map((item,i)=>i===3?{...item,x:59}:item)};
      const result=await TidyCoverage.repair(room,current,shapes,{rule:'roomsort',
        align:(_,item)=>item.layer<3?[.1,0]:null,canMove:item=>item.layer<3,
      });
      return {remaining:result.audit.rows.length,aligned:result.aligned,
        recheck:TidyCoverage.compare(room,{...current,items:result.items},shapes,shapes,'roomsort').rows.length,
        shifts:result.items.map((item,i)=>item.x-current.items[i].x)};
    });
    assert.equal(alignedRepair.remaining,0);
    assert.equal(alignedRepair.aligned,3);
    assert.equal(alignedRepair.recheck,0);
    assert(alignedRepair.shifts.slice(0,3).every(shift=>shift>0&&shift<=2));
    assert.equal(alignedRepair.shifts[3],0);
    const peakProof=await page.evaluate(async()=>{
      const doc=newLevel(),mask={maskW:20,maskH:20,alpha:Array(400).fill(1)};
      const shapes=new Map([['solid',mask]]);
      doc.items=[1,2,3].map((group,layer)=>({uid:`peak-${group}`,asset:'solid',layer,group,
        x:(layer===0?-1:layer===1?1:0)*30,y:0,width:layer===2?80:28,height:32,angle:0,scaleX:1,scaleY:1}));
      doc.boxes=[1,2,3].map(group=>({group,count:1}));
      const draft={...doc,items:doc.items.map((item,i)=>i===0?{...item,layer:1}:i===1?{...item,layer:0}:item)};
      const board=new Playtest(doc,shapes,'roomsort'),deadline=()=>performance.now()+1000;
      const zero=await TidySolvable.searchReplayPeak(board,0,deadline(),()=>true);
      const one=await TidySolvable.searchReplayPeak(board,1,deadline(),()=>true);
      const noWaits=await TidySolvable.searchReplayPeak(board,1,deadline(),()=>true,0);
      return {zero,one:TidyGenerator.verifyPlaytestRoute(board.copy(),one.path),noWaits,
        reordered:TidyCoverage.compare(doc,draft,shapes,shapes,'roomsort').rows.length};
    });
    assert.equal(peakProof.reordered,0);
    assert.equal(peakProof.zero.exhausted,true);
    assert.equal(peakProof.one.peak,1);
    assert.equal(peakProof.one.waits,1);
    assert.equal(peakProof.noWaits.exhausted,true);
    const openCoverageUnder=async rule=>{
      if(await page.locator('#coverageDialog').isVisible())await page.locator('#coverageDialog [data-close]').click();
      await page.locator('#boxTab').click();
      await page.locator('#colliderRule').selectOption(rule);
      await page.locator('#layerTab').click();
      await page.locator('#coverageAudit').click();
      await wait(()=>!!coverageReview?.audit);
      assert.equal(await page.evaluate(()=>coverageReview.rule),rule);
    };
    await openCoverageUnder('unity');
    assert.equal(await page.locator('#coverageMaskSource').inputValue(),'unity-art');
    await openCoverageUnder('roomsort');
    assert(await page.locator('#coverageMaskSource').isHidden());
    assert(await page.locator('#coverageImpactOnly').isChecked());
    await page.locator('#coverageImpactOnly').uncheck();
    await page.locator('#coverageRows .coverage-added').waitFor({state:'visible'});
    assert.match(await page.locator('#coverageStatus').innerText(),/1 món bị che khác so với ảnh cũ/);
    const coverageRow=page.locator('#coverageDialog .coverage-row');
    assert.match(await coverageRow.innerText(),/Ảnh cũ\s+Bị che bởi[^\n]+\s+Ảnh mới\s+Bị che bởi/);
    assert.match(await coverageRow.locator('.coverage-added').innerText(),/Che thêm\s+Clothes_2 \(lớp 1\)/);
    await coverageRow.getByRole('button',{name:'So sánh thay đổi'}).click();
    assert(await page.locator('#coverageBefore').isVisible());
    assert(await page.locator('#coverageAfter').isVisible());
    assert(await page.evaluate(()=>coverageComparison.cluster.roles.get('audit-0')==='target'&&
      coverageComparison.cluster.roles.get('audit-2')==='added'&&
      coverageComparison.cluster.before.length===2&&coverageComparison.cluster.after.length===2));
    assert.match(await page.locator('#coverageBeforeNote').innerText(),/Chưa đủ ngưỡng che/);
    assert.match(await page.locator('#coverageAfterNote').innerText(),/Món này che/);
    assert.equal(await page.locator('#coverageBeforePercent').getAttribute('data-blocked'),'false');
    assert.equal(await page.locator('#coverageAfterPercent').getAttribute('data-blocked'),'true');
    assert.match(await page.locator('#coveragePairExplanation').innerText(),/đủ ngưỡng che 4,5% ở ảnh mới/);
    assert(await page.evaluate(()=>coverageComparison.overlays.after.covered.some(Boolean)));
    const coverageSummary=page.locator('#coverageSolveSummary');
    const compareRoutes=async()=>{
      await page.locator('#coverageSolve').click();
      await wait(()=>coverageReview?.solutions?.every(column=>column.done));
    };
    await openCoverageUnder('unity');
    await compareRoutes();
    assert.match(await coverageSummary.getByRole('row').filter({hasText:'Luật đồ bị che'}).innerText(),/Unity hiện tại/);
    await openCoverageUnder('roomsort');
    assert(await page.locator('#coverageSolutions').isHidden());
    await compareRoutes();
    assert.match(await coverageSummary.getByRole('row').filter({hasText:'Luật đồ bị che'}).innerText(),/RoomSort · viền ảnh 4,5%/);
    assert.deepEqual(await coverageSummary.locator('thead th').allTextContents(),['Chỉ số','Ảnh cũ','Ảnh mới']);
    assert.deepEqual(await coverageSummary.getByRole('row').filter({
      has:page.getByRole('rowheader',{name:'Đỉnh khay',exact:true}),
    }).locator('td').allTextContents(),['0/5','0/5']);
    assert(await page.evaluate(()=>coverageReview.solutions.every(column=>column.difficulty?.trials===32)));
    assert.equal(await page.locator('#coverageSolveMoves tbody tr').count(),3);
    assert(await page.evaluate(()=>coverageReview.audit.rows.length===1&&coverageReview.solutions.every(column=>column.selected)));
    await page.locator('#coveragePairOnBoard').click();
    await page.locator('#coverageDialog').waitFor({state:'hidden'});
    assert(await page.locator('#coverageFocusBar').isVisible());
    assert(await page.evaluate(()=>coverageFocus.cluster.roles.has('audit-2')&&selection.has('audit-0')));
    await page.locator('#coverageReopen').click();
    assert.equal(await coverageRow.getByRole('button',{name:'So sánh thay đổi'}).getAttribute('aria-pressed'),'true');
    await page.locator('#coverageDialog [data-close]').click();
    await page.locator('#coverageClear').click();
    assert(await page.locator('#coverageFocusBar').isHidden());
    await page.locator('#coverageAudit').click();
    await page.locator('#coverageRepair').waitFor({state:'visible'});
    await page.locator('#coverageRepair').click();
    await page.locator('#variantPreviewBar').waitFor({state:'visible'});
    assert.match(await page.locator('#variantPreviewMetrics').innerText(),/Đã dịch 1 món\. Cách đồ che nhau giống ảnh cũ\..*Đã kiểm đường thắng/);
    assert.match(await page.locator('#variantPreviewMetrics').innerText(),/Dịch xa nhất [\d.]+ đơn vị/);
    await page.locator('#coverageRemaining').click();
    await compareRoutes();
    assert.deepEqual(await coverageSummary.locator('thead th').allTextContents(),['Chỉ số','Ảnh cũ','Ảnh mới trước chỉnh','Bản nháp']);
    assert.match(await page.locator('#coverageStatus').innerText(),/Cách đồ che nhau giống ảnh cũ.*Trước khi chỉnh có 1 món/);
    assert.match(await coverageSummary.getByRole('row').filter({hasText:'Chạy lại thứ tự giải của ảnh cũ'}).innerText(),/Thắng · Khay 0\/5/);
    await page.locator('#coverageDialog [data-close]').click();
    await page.locator('#variantEdit').click();
    const beforeDraftEdit=await page.evaluate(()=>level.items[2].x);
    const moveDraftItem=async x=>{
      await page.evaluate(()=>setSelection(['audit-2']));
      await page.locator('#x').fill(String(x));
      await page.locator('#x').press('Tab');
    };
    await moveDraftItem(63);
    await page.locator('#coverageRemaining').click();
    await compareRoutes();
    assert.match(await page.locator('#coverageStatus').innerText(),/Có 1 món bị che khác so với ảnh cũ/);
    assert(await page.evaluate(()=>coverageReview.current.items[2].x===63&&coverageReview.solutions[2].doc.items[2].x===63));
    await page.locator('#coverageDialog [data-close]').click();
    await moveDraftItem(beforeDraftEdit);
    await page.locator('#variantEdit').click();
    const coverageBoard=mode=>page.locator(`#coverageBoardModes [data-board-mode="${mode}"]`);
    await coverageBoard('original').click();
    assert.equal(await page.evaluate(()=>level.items[2].x),63);
    assert.equal(await page.locator('#artSource').inputValue(),'original');
    assert(await page.locator('#variantEdit').isDisabled());
    await coverageBoard('new-art').click();
    assert.equal(await page.locator('#artSource').inputValue(),'new');
    assert.equal(await page.evaluate(()=>level.items[2].x),63);
    assert(await page.evaluate(()=>level===variantPreview.result.coverage.beforeRepair));
    assert(await page.locator('#variantEdit').isDisabled());
    await page.locator('#coverageRemaining').click();
    await compareRoutes();
    assert.deepEqual(await coverageSummary.locator('thead th').allTextContents(),['Chỉ số','Ảnh cũ','Ảnh mới trước chỉnh','Bản nháp']);
    assert(await page.evaluate(()=>coverageReview.solutions[2].doc.items[2].x===variantPreview.draft.items[2].x));
    await page.locator('#coverageDialog [data-close]').click();
    await coverageBoard('draft').click();
    assert.equal(await coverageBoard('draft').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>level.items[2].x),beforeDraftEdit);
    await page.locator('#variantSave').click();
    assert(await page.evaluate(()=>level.items[2].x>63&&level.items.every((it,i)=>it.layer===i)&&level.boxes[0].count===3));
    await shortcut('Control+z');
    assert.deepEqual(await page.evaluate(()=>level.items),coverageFixture.room.items);
    await page.evaluate(()=>{
      window.restorePreviewShape();
      for(const [bank,entries] of window.coverageFixtureMasks)for(const [asset,previous] of entries){
        if(previous)bank.set(asset,previous);else bank.delete(asset);
      }
    });
    await page.locator('#library').click();
    await page.locator('#allGddUpdated').click();
    await wait(()=>batch?.key===gddUpdatedKey);
    assert.equal(await page.locator('#batchLevel option').count(),137);
    assert.equal(await page.locator('#artSource').inputValue(),'original');
    await openCoverageUnder('unity');
    await page.locator('#coverageMaskSource').selectOption('unity');
    assert.match(await page.locator('#coverageHelp').innerText(),/bản Unity Android đã lưu/);
    assert.equal(await page.locator('#coverageRows .coverage-row').count(),0);
    await openCoverageUnder('roomsort');
    await wait(()=>!!coverageReview?.impact);
    assert(await page.locator('#coverageImpactOnly').isChecked());
    assert.match(await page.locator('#coverageImpactStatus').innerText(),/Đang hiện 0\/1 món/);
    assert.equal(await page.locator('#coverageRows .coverage-row').count(),0);
    await page.locator('#coverageImpactOnly').uncheck();
    assert.match(await page.locator('#coverageRows').innerText(),/Clothes_2 \(lớp 0\)/);
    assert.match(await page.locator('#coverageRows .coverage-added').innerText(),/Electronics_6 \(lớp 3\)/);
    await page.locator('#coverageImpactOnly').check();
    assert.equal(await page.locator('#coverageRows .coverage-row').count(),0);
    await page.locator('#coverageDialog [data-close]').click();
    await shortcut('0');
    await waitArt('new');
    await page.selectOption('#batchLevel','1');
    assert.match(await page.locator('#title').inputValue(),/Biến tấu/);
    await page.locator('#jsonTab').click();
    await page.selectOption('#jsonFormat','unity');
    const unityWithNewArt=await page.locator('#jsonContent').inputValue();
    assert.equal(JSON.parse(unityWithNewArt).bg,'Art/RoomSortOffline/Rooms/2.jpg');
    await page.evaluate(()=>{window.showDirectoryPicker=undefined;window.showSaveFilePicker=undefined;});
    await page.locator('#exportUnityPack').click();
    assert(await page.locator('#unityPackWithArt').isChecked());
    await page.locator('#unityPackWithArt').uncheck();
    await page.locator('#unityPackSelection').selectOption('range');
    await page.locator('#unityPackRange').fill('2, 9, 137');
    const bundleDownload=page.waitForEvent('download');
    await page.locator('#unityPackSubmit').click();
    const unityZip=await require('./vendor/jszip.min.js').loadAsync(fs.readFileSync(await (await bundleDownload).path()));
    const unityIndex=JSON.parse(await unityZip.file('index.json').async('string'));
    assert.deepEqual(unityIndex.levels.map(row=>row.file),['Levels/Level_2.json','Levels/Level_9 Hard.json','Levels/Level_137.json']);
    assert.deepEqual(JSON.parse(await unityZip.file('Levels/Level_2.json').async('string')),JSON.parse(unityWithNewArt));
    assert(Object.keys(unityZip.files).every(name=>!name.startsWith('Art/')));
    await page.locator('#closeUnityPack').click();
    await wait(()=>getImage(level.background.asset).complete&&getImage(level.background.asset).naturalWidth>0);
    const currentArt=()=>page.evaluate(()=>[getImage(level.background.asset).src,getImage(level.items[0].asset).src]);
    const newArtPaths=await currentArt();
    assert(newArtPaths.every(url=>url.includes('/Art/New/RoomSortOffline/')));
    await page.selectOption('#artSource','original');
    await waitArt('original');
    await wait(()=>getImage(level.background.asset).complete&&getImage(level.background.asset).naturalWidth>0);
    const originalArtPaths=await currentArt();
    assert(originalArtPaths.every(url=>url.includes('/Art/Original/RoomSortOffline/')));
    assert.notDeepEqual(fs.readFileSync(fileURLToPath(newArtPaths[0])),fs.readFileSync(fileURLToPath(originalArtPaths[0])));
    assert.equal(await page.locator('#jsonContent').inputValue(),unityWithNewArt);
    await board.focus();
    await page.keyboard.press('0');
    await waitArt('new');
    await page.keyboard.press('9');
    await waitArt('original');
    await page.keyboard.press('0');
    await waitArt('new');
    await page.locator('#reloadArt').click();
    await wait(()=>artRevision>0&&!playingLoad&&getImage(level.background.asset).complete&&getImage(level.background.asset).naturalWidth>0);
    assert.match(await page.locator('#notice').innerText(),/dữ liệu viền đóng gói/);
    assert((await currentArt()).every(url=>url.includes('?art=')));
    assert.equal(await page.locator('#jsonContent').inputValue(),unityWithNewArt);
    await openCoverageUnder('unity');
    await page.locator('#coverageMaskSource').selectOption('unity-art');
    assert(await page.evaluate(()=>{
      const {current,oldUnityMasks,newUnityMasks,audit}=coverageReview;
      return audit.rows.length>0&&audit.limited.length===0&&current.items.every(it=>{
        const old=oldUnityMasks.get(it.asset)?.unityPixels,fresh=newUnityMasks.get(it.asset)?.unityPixels;
        return old&&fresh&&old!==fresh;
      });
    }));
    await openCoverageUnder('roomsort');
    await compareRoutes();
    assert(await page.evaluate(()=>{
      const {original,current,oldMasks,newMasks,audit,solutions}=coverageReview;
      return original.items.every((it,i)=>it.asset===current.items[i].asset)&&
        current.items.every(it=>oldMasks.get(it.asset)!==newMasks.get(it.asset))&&
        audit.rows.length>0&&solutions.every(column=>column.selected)&&
        solutions[1].oldReplay.won;
    }));
    assert.match(await coverageSummary.getByRole('row').filter({hasText:'Lượt khác ảnh cũ'}).innerText(),/0\/80/);
    assert.match(await page.locator('#coverageSolveStatus').innerText(),/cùng thứ tự/);
    await openCoverageUnder('unity');
    await page.locator('#coverageMaskSource').selectOption('unity');
    await compareRoutes();
    assert(await page.evaluate(()=>coverageReview.audit.rows.length===0&&coverageReview.audit.limited.length===0));
    assert.match(await coverageSummary.getByRole('row').filter({hasText:'Lượt khác ảnh cũ'}).innerText(),/0\/80/);
    assert.match(await page.locator('#coverageSolveStatus').innerText(),/bản Unity Android đã lưu/);
    await page.locator('#coverageDialog [data-close]').click();
    await page.locator('#jsonTab').click();
    assert.equal(await page.locator('#jsonContent').inputValue(),unityWithNewArt);
    await page.selectOption('#batchLevel','3');
    await page.locator('#layerTab').click();
    await page.locator('#compareCoverRules').click();
    await wait(()=>!!ruleCoverage?.detail);
    assert(await page.evaluate(()=>canAdvanceBatchScan()));
    const beer=page.locator('#coverRulesRows tr').filter({hasText:'BeerBottle_7'});
    assert.match(await beer.innerText(),/Bấm được\s+Bị chặn/);
    await beer.getByRole('button').click();
    assert(await page.evaluate(()=>{
      const {room,unity,detail:{row}}=ruleCoverage;
      return room.covered(row.index)&&unity.copy().tapAt(...row.unity.point).j===row.index;
    }));
    await page.locator('#coverRulesAll').check();
    assert(await page.locator('#coverRulesRows tr').count()>2);
    await page.locator('#coverRulesLocate').click();
    assert(await page.evaluate(()=>selection.size===1&&getCoverageRule()==='unity'));
    await page.locator('#library').click();
    await page.locator('#allGdd').click();
    await wait(()=>batch?.key==='roomsort-tidy57-gdd-137');
    assert.equal(await page.locator('#batchLevel option').count(),137);
    await page.selectOption('#batchLevel','1');
    assert.equal(await page.evaluate(()=>level.key),'room_002');
    assert.equal(await page.locator('#artSource').inputValue(),'new');
    assert.notEqual(await page.locator('#jsonContent').inputValue(),unityWithNewArt);
    await page.locator('#solveStatus').waitFor({state:'visible'});
    const checkLine=await page.locator('#solveStatus').boundingBox();
    await page.mouse.click(checkLine.x+2,checkLine.y+checkLine.height/2);
    const progressRows=page.locator('#levelProgressRows tr');
    assert.equal(await progressRows.count(),137);
    assert.match(await progressRows.nth(1).innerText(),/Đang xem/);
    await page.keyboard.press('Escape');

    const folder=fs.mkdtempSync(path.join(os.tmpdir(),'tidy-level-folder-'));
    const testFiles={
      'index.json':'{}','assets-used.json':'{}','preview.png':'ignored',
      'Level_10.json':unityWithNewArt,'Level_2.json':unityWithNewArt,'Level_1.json':unityWithNewArt,
    };
    try{
      for(const [name,body] of Object.entries(testFiles)){
        const doc=name==='Level_10.json'
          ?await page.evaluate(name=>({...Offline.compact(level),name}),name)
          :name.startsWith('Level_')?{...JSON.parse(body),name}:null;
        fs.writeFileSync(path.join(folder,name),doc?JSON.stringify(doc):body);
      }
      const importLevelFolder=async()=>{
        const chooser=page.waitForEvent('filechooser');
        await page.locator('#openLevelFolder').click();
        await (await chooser).setFiles(folder);
        await wait(()=>!busyImport&&batch?.fromFolder&&$('notice').textContent.includes('Đã nhập 3 màn'));
        await wait(()=>$('batchSolveStatus').textContent==='Đã kiểm 3/3'&&!currentBatchScan()?.hydrating);
      };
      await importLevelFolder();
      assert.deepEqual(await page.evaluate(()=>batch.levels.map(doc=>doc.name)),['Level_1.json','Level_2.json','Level_10.json']);
      assert.equal(await page.evaluate(()=>batch.rejected.length),0);
      await wait(()=>$('batchSolveStatus').textContent==='Đã kiểm 3/3');
      assert(await page.evaluate(()=>[...$('batchLevel').options].every(option=>option.dataset.solveState)));
      assert.equal(await page.locator('#batchLevel').inputValue(),'0');
      const initialArt=await page.locator('#artSource').inputValue();
      const otherArt=initialArt==='new'?'original':'new';
      await page.locator('#artSource').selectOption(otherArt);
      await waitArt(otherArt);
      await wait(()=>currentBatchScan()?.results.size===3);
      await page.locator('#artSource').selectOption(initialArt);
      await waitArt(initialArt);
      assert(await page.evaluate(()=>currentBatchScan()?.results.size===3&&currentBatchScan().pending.size===0));
      assert.equal(await page.locator('#batchSolveStatus').innerText(),'Đã kiểm 3/3');
      await wait(async()=>{
        const keys=[...currentBatchScan().cache.values()].map(entry=>entry.key);
        return keys.length===6&&(await Promise.all(keys.map(key=>readDraft(folderCheckStoreKey(key))))).every(Boolean);
      });

      await page.reload();
      await wait(()=>level?.items.length===0&&document.querySelectorAll('.asset-card').length>0);
      await page.locator('#artSource').selectOption(initialArt);
      await waitArt(initialArt);
      await page.evaluate(()=>{
        const analyze=TidySolvable.analyze;
        window.folderChecks=[];
        TidySolvable.analyze=(board,...args)=>{
          window.folderChecks.push(board.level.name);
          return analyze(board,...args);
        };
        window.restoreFolderSolver=()=>{TidySolvable.analyze=analyze;};
      });
      await importLevelFolder();
      await page.locator('#artSource').selectOption(otherArt);
      await waitArt(otherArt);
      await wait(()=>currentBatchScan()?.results.size===3);
      assert.deepEqual(await page.evaluate(()=>window.folderChecks),[]);
      const changed=JSON.parse(fs.readFileSync(path.join(folder,'Level_2.json'),'utf8'));
      changed.content[0].x+=13;
      fs.writeFileSync(path.join(folder,'Level_2.json'),JSON.stringify(changed));
      await importLevelFolder();
      assert.deepEqual(await page.evaluate(()=>window.folderChecks),['Level_2.json']);
      await page.evaluate(()=>window.restoreFolderSolver());
      const recheck=page.locator('#checkFolderSolvable');
      assert(await recheck.isEnabled());
      await page.evaluate(()=>{
        const analyze=TidySolvable.analyze;
        window.recheckedBoards=[];
        TidySolvable.analyze=(board,...args)=>{
          window.recheckedBoards.push({name:board.level.name,rule:board.level.rule,coverage:board.coverageRule,
            currentArt:board.geom.every(({item,mask})=>mask===artMasks[previewArtChoice].get(item.asset))});
          return analyze(board,...args);
        };
        window.restoreFolderSolver=()=>{TidySolvable.analyze=analyze;};
      });
      await recheck.click();
      await wait(()=>currentBatchScan()?.recheck&&currentBatchScan().results.size===3&&!currentBatchScan().pending.size);
      assert.deepEqual(await page.evaluate(()=>window.recheckedBoards),await page.evaluate(()=>batch.levels.map(doc=>({
        name:doc.name,rule:doc.rule,coverage:getCoverageRule(),currentArt:true,
      }))));
      assert(await recheck.isEnabled());
      await page.evaluate(()=>window.restoreFolderSolver());
      await page.evaluate(()=>{window.showOpenFilePicker=undefined;});
      const singleChooser=page.waitForEvent('filechooser');
      await page.locator('#openLevelFile').click();
      const selected=await singleChooser;
      assert(!selected.isMultiple());
      await selected.setFiles(path.join(folder,'Level_2.json'));
      await wait(()=>!busyImport&&$('notice').textContent.includes('Đã nhập 1 màn'));
      assert.deepEqual(await page.evaluate(()=>batch.levels.map(doc=>doc.name)),['Level_2.json']);
      assert(await page.locator('#overwriteLevel').isHidden());
      assert(await recheck.isHidden());
      await page.evaluate(async unityText=>{
        const unity=JSON.parse(unityText);
        const [first,second]=(await readAssetLevelPack('gdd-updated')).levels;
        const pack={schema:'tidy-level-pack/1',levels:[Offline.compact(first),Offline.compact(second)]};
        const zip=stream=>stream.pipeThrough(new CompressionStream('gzip'));
        const gzip=await new Response(zip(new Blob([JSON.stringify(pack)]).stream())).blob();
        let version=0;
        const files={};
        const put=(path,data)=>{files[path]=new File([data],path.split('/').at(-1),{lastModified:++version});};
        put('0.json','invalid');
        put('A/Level_1.json',unityText);
        put('B/Level_1.json',unityText);
        put('C.json.gz',gzip);
        const file=path=>({kind:'file',getFile:async()=>files[path],requestPermission:async()=> 'granted',
          createWritable:async()=>{
            let payload;
            return {write:async data=>{payload=data;},close:async()=>put(path,payload),abort:async()=>{}};
          }});
        const folder=children=>({kind:'directory',async *entries(){yield* Object.entries(children);}});
        window.showDirectoryPicker=async()=>folder({
          B:folder({'Level_1.json':file('B/Level_1.json')}),
          'C.json.gz':file('C.json.gz'),
          '0.json':file('0.json'),
          A:folder({'Level_1.json':file('A/Level_1.json')}),
        });
        window.folderWrites={files,put,unityText,pack};
      },unityWithNewArt);
      await page.locator('#openLevelFolder').click();
      await page.locator('#reportDialog').waitFor({state:'visible'});
      await page.locator('[data-close="reportDialog"]').first().click();
      assert.equal(await page.locator('#batchLevel option').count(),4);
      assert.equal(await page.locator('#overwriteLevel').getAttribute('title'),'A/Level_1.json');
      const unsavedOptions=page.locator('#batchLevel option[data-unsaved="true"]');
      assert.equal(await unsavedOptions.count(),0);
      const overwrite=async(position,title,file)=>{
        await page.selectOption('#batchLevel',String(position));
        assert.equal(await page.locator('#overwriteLevel').getAttribute('title'),file);
        await page.locator('#title').fill(title);
        await page.locator('#overwriteLevel').click();
        await wait(()=>$('notice').textContent.startsWith('Đã lưu đè '));
      };
      await page.selectOption('#batchLevel','1');
      const draftX=await page.evaluate(()=>{
        const draft=clone(level);
        TidyGame.sorted(draft.items)[0].x+=20;
        draft.name='Màn đã chỉnh';
        beginVariantPreview(level,{doc:draft,description:'Fixture chỉnh tự động'},{generated:true});
        return TidyGame.sorted(draft.items)[0].x;
      });
      assert(await page.locator('#overwriteLevel').isHidden());
      assert.equal(await page.locator('#variantSave').innerText(),'Áp dụng vào bản nháp');
      await page.locator('#variantSave').click();
      assert.match(await page.locator('#notice').innerText(),/bản nháp.*Lưu đè file gốc/);
      assert.deepEqual(await unsavedOptions.evaluateAll(options=>options.map(option=>option.value)),['1']);
      assert.match(await unsavedOptions.first().textContent(),/\[Chưa lưu\]/);
      await page.keyboard.press('Control+z');
      assert.equal(await unsavedOptions.count(),0);
      await page.keyboard.press('Control+Shift+z');
      await page.evaluate(async()=>{
        for(const target of batchFileTargets)delete target.overwrite.savedRevision;
        await restoreFolderRevisions(batch,batchFileTargets);
      });
      assert.deepEqual(await unsavedOptions.evaluateAll(options=>options.map(option=>option.value)),['1']);
      await page.locator('#openLevelProgress').click();
      assert(await page.locator('#levelProgressRows tr').nth(1).getByText('Chưa lưu',{exact:true}).isVisible());
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(async()=>window.folderWrites.files['B/Level_1.json'].text()),unityWithNewArt);
      await page.selectOption('#batchLevel','0');
      await page.selectOption('#batchLevel','1');
      assert.equal(await page.locator('#title').inputValue(),'Màn đã chỉnh');
      assert.deepEqual(await unsavedOptions.evaluateAll(options=>options.map(option=>option.value)),['1']);
      await page.locator('#overwriteLevel').click();
      await wait(()=>$('notice').textContent==='Đã lưu đè B/Level_1.json.');
      assert.equal(await unsavedOptions.count(),0);
      const unitySaved=await page.evaluate(async()=>{
        const {files,unityText}=window.folderWrites;
        return {untouched:await files['A/Level_1.json'].text()===unityText,
          doc:JSON.parse(await files['B/Level_1.json'].text())};
      });
      assert(unitySaved.untouched);
      assert.equal(unitySaved.doc.key,JSON.parse(unityWithNewArt).key);
      assert.equal(unitySaved.doc.levelName,'Màn đã chỉnh');
      assert.equal(unitySaved.doc.content[0].x,draftX);
      assert.equal(unitySaved.doc.content.length,JSON.parse(unityWithNewArt).content.length);
      await page.selectOption('#batchLevel','2');
      await page.locator('#title').fill('Màn 1 trong gói');
      await page.locator('#title').press('Tab');
      assert.deepEqual(await unsavedOptions.evaluateAll(options=>options.map(option=>option.value)),['2']);
      await overwrite(3,'Màn 2 trong gói','C.json.gz');
      assert.deepEqual(await unsavedOptions.evaluateAll(options=>options.map(option=>option.value)),['2']);
      await overwrite(2,'Màn 1 trong gói','C.json.gz');
      assert.equal(await unsavedOptions.count(),0);
      assert.deepEqual(await page.evaluate(async()=>{
        const {files,pack}=window.folderWrites;
        const saved=await new Response(files['C.json.gz'].stream().pipeThrough(new DecompressionStream('gzip'))).json();
        return [saved.schema,...saved.levels.map((doc,i)=>[doc.key===pack.levels[i].key,doc.name])];
      }),['tidy-level-pack/1',[true,'Màn 1 trong gói'],[true,'Màn 2 trong gói']]);
      await page.locator('#title').fill('Bản nháp chưa ghi được');
      await page.locator('#title').press('Tab');
      await page.evaluate(()=>window.folderWrites.put('C.json.gz','external edit'));
      await page.locator('#overwriteLevel').click();
      await wait(()=>$('notice').textContent.includes('đã thay đổi trên đĩa'));
      assert.deepEqual(await unsavedOptions.evaluateAll(options=>options.map(option=>option.value)),['2']);
      assert.equal(await page.evaluate(()=>window.folderWrites.files['C.json.gz'].text()),'external edit');
    }finally{
      for(const name of Object.keys(testFiles)){
        const file=path.join(folder,name);
        if(fs.existsSync(file))fs.unlinkSync(file);
      }
      fs.rmdirSync(folder);
    }
    await page.evaluate(asset=>{
      const doc=newLevel();
      doc.items=[1,2,3].map((group,layer)=>({uid:`auto-bot-${layer}`,asset,group,targetType:group,
        x:(layer-1)*140,y:0,layer,width:100,height:85,angle:0,scaleX:1,scaleY:1}));
      doc.boxes=[1,2,3].map(group=>({group,targetType:group,count:1,label:`Hộp ${group}`}));
      const first=TidyGenerator.verifyPlaytestRoute(new Playtest(doc,masks),[2,0,1]);
      const best=TidyGenerator.verifyPlaytestRoute(new Playtest(doc,masks),[0,1,2]);
      if(first?.peak!==1||best?.peak!==0)throw Error('Fixture must have two different verified peaks');
      openLevel(doc);
      const fromPlaytest=TidyBot.fromPlaytest;
      TidyBot.fromPlaytest=board=>{
        const model=fromPlaytest(board);
        const run=model.run.bind(model);
        model.run=opts=>opts.policy==='visible'&&opts.seed===41
          ?{...run(opts),path:[2,0,1],won:true,peak:1,waits:1}
          :{...run(opts),path:[0,1,2],won:true,peak:0,waits:0};
        return model;
      };
      window.restoreAutoBotFixture=()=>{TidyBot.fromPlaytest=fromPlaytest;};
    },key);
    await page.locator('#checkSolvable').click();
    await page.locator('.workfoot #solveStatus[data-state="success"]').waitFor({state:'visible'});
    assert.match(await page.locator('#solveStatus').innerText(),/Khay cao nhất 0\/5/);
    await page.locator('#play').click();
    const autoBot=page.locator('#autoStepBot');
    await autoBot.click();
    await wait(()=>game?.moves===1&&!!autoBotJob);
    assert.equal(await autoBot.innerText(),'Dừng tự chạy');
    assert.equal(await page.evaluate(()=>game.peak),0);
    await autoBot.click();
    await wait(()=>!playMotion);
    assert.equal(await page.evaluate(()=>game.moves),1);
    await autoBot.click();
    await page.locator('#finish').waitFor({state:'visible'});
    assert.match(await page.locator('#finish').innerText(),/Khay cao nhất 0\/5/);
    assert.equal(await page.evaluate(()=>game.moves),3);
    assert.equal(await autoBot.getAttribute('aria-pressed'),'false');
    await page.evaluate(()=>window.restoreAutoBotFixture());
    await page.locator('#exitPlay').click();
    await page.setViewportSize({width:420,height:880});
    await wait(()=>canvas.clientHeight>550);
    const phoneCanvas=await board.boundingBox();
    assert(phoneCanvas.height>phoneCanvas.width);

    const hiddenScan=await page.evaluate(async()=>{
      const pack=await readAssetLevelPack('gdd-updated');
      const raf=window.requestAnimationFrame,analyze=TidySolvable.analyze;
      let checkedWhileHidden=0;
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      window.requestAnimationFrame=()=>0;
      TidySolvable.analyze=async(...args)=>{
        const result=await analyze(...args);
        if(document.hidden&&result)checkedWhileHidden++;
        return result;
      };
      document.dispatchEvent(new Event('visibilitychange'));
      try{
        await importPack(()=>clone({...pack,levels:pack.levels.slice(0,4)}));
        const deadline=performance.now()+12000;
        while(currentBatchScan()?.pending.size&&performance.now()<deadline)
          await new Promise(resolve=>setTimeout(resolve,50));
        return {checkedWhileHidden,progress:$('batchSolveStatus').textContent};
      }finally{
        TidySolvable.analyze=analyze;
        window.requestAnimationFrame=raf;
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      }
    });
    assert.deepEqual(hiddenScan,{checkedWhileHidden:4,progress:'Đã kiểm 4/4'});
    await page.selectOption('#batchLevel','3');
    await expectSavedFooter();
    const optionLabels=await page.locator('#batchLevel option').allTextContents();
    const batchMetrics=await page.evaluate(()=>batch.levels.map((_,index)=>{
      const result=currentBatchScan().results.get(index);
      return 'Độ khó '+difficultyScoreLabel(result.score)+' · Khay đỉnh '+result.peak+'/5';
    }));
    assert(optionLabels.every((label,index)=>label.includes(batchMetrics[index])));
    await page.locator('#openLevelProgress').click();
    assert.match(await page.locator('#levelProgressSummary').innerText(),/Đã kiểm 4\/4/);
    const entries=await page.evaluate(()=>[...$('levelProgressRows').rows].map(row=>({
      score:row.cells[2].textContent,peak:row.cells[3].textContent,current:!!row.querySelector('[aria-current="true"]'),
    })));
    assert.deepEqual(entries,await page.evaluate(()=>batch.levels.map((_,index)=>{
      const result=currentBatchScan().results.get(index);
      return {score:difficultyScoreLabel(result.score),peak:result.peak+'/5',current:index===3};
    })));
    await progressRows.nth(0).getByRole('button').click();
    assert(await page.locator('#levelProgressDialog').isHidden());
    assert.equal(await page.locator('#batchLevel').inputValue(),'0');
    await expectSavedFooter();
    async function expectSavedFooter(){
      const footer=page.locator('#solveStatus[data-state="success"]');
      await footer.waitFor({state:'visible'});
      const saved=await page.evaluate(()=>currentBatchScan().results.get(batchPos));
      assert(Number.isFinite(saved.score));
      assert.match(await footer.innerText(),new RegExp(`Có đường giải · Khay cao nhất ${saved.peak}/5 · Độ khó [\\d,]+/100`));
      assert(await page.evaluate(()=>!editorSolveJob&&!queuedSolve));
    }

    await page.evaluate(async()=>{
      const reference=level,asset=reference.items[0].asset;
      const fixture=(rule)=>{
        const doc={...newLevel(),key:'queue-repair-'+rule,name:'Thử sửa hộp '+rule,rule,background:reference.background};
        doc.items=[1,2,3,3,3,3,3,3].map((group,layer)=>({uid:'queue-'+layer,asset,group,targetType:group,
          x:0,y:0,layer,width:100,height:100,angle:0,scaleX:1,scaleY:1}));
        doc.boxes=[1,2,3].map(group=>({group,targetType:group,count:group===3?6:1,label:'Hộp '+group}));
        return doc;
      };
      const direct=fixture('direct'),strict=fixture('strict'),invalid=clone(direct);
      invalid.key='queue-repair-invalid';
      invalid.boxes.pop();
      const levels=[direct,strict,reference,invalid];
      window.queueRepairFixture=clone(levels);
      await importPack(()=>({levels,rejected:[]}));
    });
    await wait(()=>currentBatchScan()?.results.size===4);
    const queueStates=()=>page.evaluate(()=>batch.levels.map((_,i)=>currentBatchScan().results.get(i).state));
    assert.deepEqual(await queueStates(),['unsolved','unsolved','solved','invalid']);
    const repairCurrent=page.locator('#repairCurrentQueue');
    for(const index of [2,3]){
      await page.selectOption('#batchLevel',String(index));
      assert(await repairCurrent.isHidden());
    }
    await page.selectOption('#batchLevel','0');
    await repairCurrent.click();
    await page.locator('#solveStatus[data-state="success"]').waitFor({state:'visible'});
    assert(await repairCurrent.isHidden());
    assert.deepEqual(await queueStates(),['solved','unsolved','solved','invalid']);
    assert(await page.evaluate(()=>{
      const original=window.queueRepairFixture[0];
      return JSON.stringify(level.items)===JSON.stringify(original.items)&&
        JSON.stringify(level.boxes)!==JSON.stringify(original.boxes)&&
        TidyGenerator.verifyPlaytestRoute(makePlaytestBoard(playtestDocument()),Offline.proofRoute(level));
    }));
    await shortcut('Control+z');
    await page.waitForFunction(()=>currentBatchScan()?.results.get(0)?.state==='unsolved'&&!editorSolveJob);
    assert(await repairCurrent.isVisible());
    await page.locator('#openLevelProgress').click();
    await page.getByRole('button',{name:'Sửa nhanh (2 màn)',exact:true}).click();
    await wait(()=>!queueRepairJob&&$('queueRepairStatus').textContent.includes('2/2 màn'));
    assert.deepEqual(await queueStates(),['solved','solved','solved','invalid']);
    assert(await page.evaluate(async()=>{
      const original=window.queueRepairFixture;
      const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      for(const [index,doc] of batch.levels.slice(0,2).entries()){
        const source=original[index],asset=doc.items[0].asset;
        if(!same(doc.items,source.items)||same(doc.boxes,source.boxes)||doc.rule!==source.rule)return false;
        const boxKeys=boxes=>boxes.map(box=>JSON.stringify(box)).sort();
        if(!same(boxKeys(doc.boxes),boxKeys(source.boxes)))return false;
        const masks=new Map([[asset,await loadArtMask(asset,previewArtChoice)]]);
        if(!TidyGenerator.verifyPlaytestRoute(new Playtest(doc,masks),Offline.proofRoute(doc)))return false;
      }
      return batch.levels.slice(2).every((doc,i)=>same(doc,original[i+2]));
    }));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    assert(await page.evaluate(()=>JSON.stringify(level.boxes)===JSON.stringify(window.queueRepairFixture[0].boxes)));

    const repaired104=await page.evaluate(async()=>{
      const source=(await readAssetLevelPack('gdd-updated')).levels[103];
      const assets=[...new Set(source.items.map(item=>item.asset))];
      const masks=new Map(await Promise.all(assets.map(async asset=>[asset,await loadArtMask(asset,'original')])));
      const originalRule=getCoverageRule();
      setCoverageRule('unity');
      try{
        const repaired=await TidyVariant.repairBoxQueue(source,masks,()=>true,()=>.5);
        if(!repaired)return null;
        const {board,selected}=repaired;
        const specs=boxes=>boxes.map(box=>JSON.stringify(box)).sort();
        return {
          sameItems:JSON.stringify(board.level.items)===JSON.stringify(source.items),
          sameBoxes:JSON.stringify(specs(board.level.boxes))===JSON.stringify(specs(source.boxes)),
          proof:TidyGenerator.verifyPlaytestRoute(board.copy(),selected.route.path)?.points.length,
          moved:board.level.boxes.some((box,i)=>box!==source.boxes[i]),
        };
      }finally{setCoverageRule(originalRule);}
    });
    assert.deepEqual(repaired104,{sameItems:true,sameBoxes:true,proof:209,moved:true});

    await page.bringToFront();
    await page.selectOption('#artSource','new');
    await waitArt('new');
    await page.evaluate(async()=>{
      const rows=Offline.catalog.items.filter(a=>a.displayName&&Offline.artURL(a.path,'new').includes('/New/')).slice(0,2);
      const make=async(color,inset=0)=>{
        const c=document.createElement('canvas');c.width=c.height=64;
        const g=c.getContext('2d');g.fillStyle=color;g.fillRect(inset,0,64-inset,64);
        return new Promise(resolve=>c.toBlob(resolve));
      };
      let version=1;
      const files=new Map();
      function folder(prefix){
        return {name:prefix.split('/').at(-1),getDirectoryHandle:async q=>folder([prefix,q].filter(Boolean).join('/')),
          getFileHandle:async name=>{
            const key=prefix+'/'+name;
            if(!files.has(key))throw new DOMException('missing','NotFoundError');
            return {getFile:async()=>files.get(key)};
          }};
      }
      const path=asset=>Offline.artURL(asset,'new').slice('./Art/'.length).split('/').map(decodeURIComponent).join('/');
      window.putTestArt=async(i,color,inset)=>{
        const key=path(rows[i].path);
        files.set(key,new File([await make(color,inset)],key.split('/').at(-1),{type:'image/png',lastModified:version++}));
      };
      await window.putTestArt(0,'#f00',0);await window.putTestArt(1,'#0f0',0);
      window.showDirectoryPicker=async()=>({...folder(''),name:'Art'});
      const levels=rows.map(asset=>{
        const doc=newLevel();doc.key='art-test-'+asset.id;
        doc.items=[{uid:'1',asset:asset.path,x:0,y:0,group:1,width:100,height:100,angle:0,scaleX:1,scaleY:1,layer:0}];
        doc.boxes=[{group:1,count:1,label:'Test'}];
        return doc;
      });
      await importPack(()=>({key:'live-art-test',levels,rejected:[]}));
    });
    await page.waitForFunction(()=>batchScan?.results.size===2&&!batchScan.pending.size);
    await page.locator('#reloadArt').click();
    await page.waitForFunction(()=>liveArt&&!playingLoad&&batchScan?.results.size===2&&!batchScan.pending.size);
    const keys=()=>page.evaluate(()=>batch.levels.map(batchSolveKey));
    const previous=await keys();
    await page.evaluate(()=>{window.keepCached=batchScan.results.get(1);});
    await page.evaluate(async()=>{await window.putTestArt(0,'#fff',36);window.dispatchEvent(new Event('focus'));});
    await page.waitForFunction(previous=>!liveArtJob&&batch.levels.map(batchSolveKey)[0]!==previous[0]&&batchScan?.results.size===2&&!batchScan.pending.size,previous);
    assert.equal((await keys())[1],previous[1]);
    assert(await page.evaluate(()=>batchScan.results.get(1)===window.keepCached));
    assert(await page.evaluate(()=>{const art=liveArt.mask(level.items[0].asset,'new');return art?.shape.unityPixels.alpha(0,32)===0&&art.shape.unityPixels.alpha(48,32)===255}));
    const changed=await keys();
    const rev=await page.evaluate(()=>artRevision);
    await page.evaluate(async()=>{await window.putTestArt(0,'#00f',36);window.dispatchEvent(new Event('focus'));});
    await page.waitForFunction(rev=>!liveArtJob&&artRevision>rev,rev);
    assert.deepEqual(await keys(),changed);

    assert.deepEqual(errors,[]);
    assert.deepEqual(network,[]);
    console.log(`PASS: offline workflows, variant review, original Tidy Room 57, canvas marquee and multi-drag, group rotation, transform history, shortcuts and vertical layout`);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
