const {Playtest, sorted, check, itemBounds, stackLayers, itemAt, ROUND, getCoverageRule, setCoverageRule} = TidyGame;

const $=id=>document.getElementById(id), canvas=$('board'), ctx=canvas.getContext('2d');
const create=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
const btn=(label,fn,title)=>{const b=create('button',label);b.onclick=fn;if(title)b.title=title;return b};
const option=(value,label)=>{const o=create('option',label);o.value=value;return o};
const clone=obj=>structuredClone(obj);
const inPalette=asset=>asset.palette || asset.tidy57Addon || asset.family==='custom';
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').replaceAll('đ','d');
const slug=s=>normalize(s).replace(/[^a-z0-9_-]+/g,'-').replace(/^[-_]+|[-_]+$/g,'').slice(0,65)||'level';
const gddUpdatedKey='roomsort-tidy57-gdd-updated-137';
let previewArtChoice='new',artRevision=0;
function activeArtSource(){
  if(variantPreview?.result.coverage)return variantPreview.coverageArtOverride??(variantPreview.boardMode==='original'?'original':'new');
  return previewArtChoice;
}
const revisionURL=url=>url+(artRevision?`?art=${artRevision}`:'');
const assetURL=(key,mode=activeArtSource())=>revisionURL(Offline.artURL(key,mode));
const say=s=>{$('notice').textContent=s};
const canvasDropMessage='Thả món đồ trong vùng canvas.';
const coveragePreference='tidy-collider-rule';
const themePreference='tidy-editor-theme';
const coverageRuleKey=art=>JSON.stringify([getCoverageRule(),'art-alpha',art,artRevision]);
const coverageSolveRule=()=>coverageRuleKey(activeArtSource());
const coordinateMessage='Tọa độ vượt phạm vi lưu của level.';
const validItemPosition=({x,y})=>Math.abs(x)<=1e7&&Math.abs(y)<=1e7;
let catalog,level=null,assetLookup=new Map(),groupNames=new Map(),batch=null,batchPos=-1,pending=null,game=null,playingLoad=false;
let listedBatch=null,batchScan=null,batchScanJob=false,batchScanWake=null,batchCheckSaveTimer=null,queueRepairJob=null;
let standardGroups=[];
let selection=new Set(),clipboard=[],pasteOffset=0,marqueeMode=false,showPortrait=false;
let showBoosterUI=false,showBoosterBanner=false,showUnityBoxUI=false;
let history=[],future=[],kind='items',assetPage=0,showGrid=true,showBoxes=true,inspector='layer',space=false,drag=null,flash=null;
let paletteGesture=null,ghost=null,idSerial=0;
let assetTab='itemsTab',gddItemPaths=null,gddCatalogError='';
let assetLevelPack=null,assetLevelError='';
const redrawPackKey='gdd-redraw-10',redrawLegacy=new Map();
let layerView=null,editorOrder=null,selectionBounds=null;
let draggedLayer=null,layerDrop=null;
const inspectorTabs=['layer','box','generate','json'];
let templates={},templateDrawing=null,scatterGroups=new Set(),generationBusy=false;
let variantJob=null,variantPack=null,variantPreview=null;
let coverageReview=null,coverageComparison=null,coverageFocus=null;
let ruleCoverage=null;
let fileTargets={},batchFileTargets=[],fileSaveBusy=false;
let unityPackArt=null,unityPackFolder=null,unityPackExporting=false,unityPackFolderUnavailable=false;
let levelCaptureReader=null,levelCaptureArtName='',levelCaptureJob=null;
const jsonFileType={description:'JSON level',accept:{'application/json':['.json']}};
let botJob=null,botReplay=null,autoBotJob=null,editorSolveJob=null,botStall=null;
let queuedSolve=null,solveTimer=null,solveFeedback=null,solvePopupTimer=null;
let playHover=null;
let editingPlaytest=null;
let showHitArea=false,hitProbe=null,legacyHitActive=false;
let playMotion=null;
let hintEnabled=true,hintTimer=null,hintItem=null,boxHint=null;
let boxPreviewLevel=null,selectedBox=null;
let view={zoom:1,dx:0,dy:0}, dims={w:0,h:0,s:1,cx:0,cy:0},savedTimer,frame=0,busyImport=false;
const images=new Map(),catalogMasks=new Map();
const liveArtDirectoryKey='live-art-directory';
let liveArt=null,liveArtJob=null,liveArtPermissionLost=false;
let savedArtDirectory=null;
const artMasks={original:new Map(),new:new Map()};
const pendingArtMasks=new WeakMap();
let masks=artMasks.new;
const boundsOnly=new Map();
const ready=()=>!!level;

function setEditorTheme(dark){
  document.documentElement.dataset.theme=dark?'dark':'light';
  const toggle=$('toggleTheme');
  toggle.setAttribute('aria-pressed',String(dark));
  toggle.title=dark?'Bật giao diện sáng':'Bật giao diện tối';
  toggle.firstElementChild.textContent=dark?'☀':'☾';
}
try{setEditorTheme(localStorage.getItem(themePreference)==='dark');}catch{}

function getImage(key,mode){
  const url=assetURL(key,mode);
  if(!images.has(url)){const img=new Image();img.onload=schedule;setArtImage(img,key,mode);images.set(url,img)}
  return images.get(url);
}
function setArtImage(img,key,mode=activeArtSource()){
  const urls=Offline.artURLs(key,mode).map(revisionURL);
  const liveURL=liveArt?.imageURL(key,mode);
  if(liveURL)urls.unshift(liveURL);
  function next(){
    const url=urls.shift();
    img.onerror=urls.length?next:null;
    img.src=url;
  }
  next();
}
function thumb(key,alt=''){const i=create('img');i.alt=alt;i.loading='lazy';setArtImage(i,key);return i}
function catalogMask(key){
  if(!catalogMasks.has(key))catalogMasks.set(key,Offline.shape(key));
  return catalogMasks.get(key);
}
function activateArtMasks(){
  const bank=artMasks[activeArtSource()];
  if(masks===bank)return false;
  masks=bank;
  return true;
}
const getMask=key=>loadArtMask(key,activeArtSource());
async function loadArtMask(key,mode){
  const bank=artMasks[mode];
  if(!pendingArtMasks.has(bank))pendingArtMasks.set(bank,new Map());
  const pending=pendingArtMasks.get(bank);
  if(pending.has(key))return pending.get(key);
  if(bank.has(key))return bank.get(key);
  const base=catalogMask(key),live=liveArt?.mask(key,mode);
  if(live){const shape={...base,...live.shape};bank.set(key,shape);return shape;}
  const preview=Offline.previewShape(key,mode);
  const silhouette=preview??base;
  const interim={...base,...silhouette,unityPixels:UnityCoverage.forSprite(undefined,silhouette)};
  bank.set(key,interim);
  if(!preview)return interim;
  const load=Offline.previewUnityShape(key,mode).then(pixels=>{
    const shape={...base,...pixels,artAlpha:true};
    bank.set(key,shape);
    return shape;
  }).catch(()=>interim).finally(()=>pending.delete(key));
  pending.set(key,load);
  return load;
}
async function scanLiveArt(docs,mode,force=false,includeCatalog=false){
  while(liveArtJob)await liveArtJob.catch(()=>{});
  const source=liveArt;
  if(!source)return null;
  const job=source.scan(docs,mode,force,includeCatalog?customArt:[]);
  liveArtJob=job;
  try{
    const result=await job;
    return source===liveArt?result:null;
  }finally{if(liveArtJob===job)liveArtJob=null;}
}
function liveArtDocs(){
  const docs=batch?[...batch.levels]:[];
  if(level&&!docs.includes(level))docs.push(level);
  return docs;
}
function applyLiveArt(result,mode,force=false){
  result?.apply();
  if(force||result?.alphaChanged)artMasks[mode]=new Map();
  if(!force&&!result?.alphaChanged&&!result?.filesChanged)return false;
  artRevision=Math.max(Date.now(),artRevision+1);
  images.clear();layerView=null;solveFeedback=null;botStall=null;listedBatch=null;
  return true;
}
function refreshArtButton(){
  $('reloadArt').title=liveArt&&!liveArtPermissionLost?'Đang theo dõi thư mục Art. Bấm để quét lại ngay.':
    'Chọn thư mục Art để tự phát hiện sprite thay đổi và chấm lại level';
}
async function connectLiveArt(){
  const directory=await window.showDirectoryPicker({id:'tidy-live-art',mode:'read',
    ...(savedArtDirectory&&{startIn:savedArtDirectory})});
  const root=await TidyLiveArt.open(directory);
  savedArtDirectory=root;
  liveArt?.dispose();
  liveArt=TidyLiveArt.create(root);
  artMasks.original=new Map();artMasks.new=new Map();
  liveArtPermissionLost=false;
  refreshArtButton();
  try{
    const db=await openStore;
    db.transaction('draft','readwrite').objectStore('draft').put(root,liveArtDirectoryKey);
  }catch{}
}
function liveArtReadError(error){
  if(error.name==='NotAllowedError'||error.name==='SecurityError'){
    liveArtPermissionLost=true;
    refreshArtButton();
    return 'Quyền đọc thư mục Art đã bị chặn. Bấm Nạp lại ảnh để cấp quyền đọc lại.';
  }
  return 'Không đọc được bộ art đang theo dõi. '+error.message;
}
// Ảnh hoàn toàn mới: quét thư mục Art, đăng ký vào catalog (tab Chưa dùng / Ảnh nền) rồi nhớ lại ở IndexedDB.
const customArtKey='custom-art-v1';
let customArt=[],newArtState=null,newArtObjectURL='';
const newArtStatus=text=>{$('newArtStatus').textContent=text};
const stripArtExtension=name=>name.replace(/\.[^.]+$/,'');
const artSourceLabel=sources=>sources.map(s=>s==='New'?'Art mới':'Art gốc').join(' + ');
async function saveCustomArt(){
  try{
    const db=await openStore;
    db.transaction('draft','readwrite').objectStore('draft').put(customArt,customArtKey);
  }catch{}
}
function guessGroupFrom(prefixGroups,fileName){
  const stem=stripArtExtension(fileName).replace(/[_-]?\d+$/,'').toLowerCase();
  return stem&&prefixGroups.get(stem)||0;
}
function buildPrefixGroups(){
  const groups=new Map();
  for(const a of catalog.items){
    if(!a.group||a.family==='custom')continue;
    const stem=String(a.id).replace(/[_-]?\d+$/,'').toLowerCase();
    if(stem&&!groups.has(stem))groups.set(stem,a.group);
  }
  return groups;
}
async function scanCustomArt(){
  const button=$('scanNewArt'),kind=assetTab==='bgTab'?'Rooms':'Items';
  button.disabled=true;
  try{
    if(!liveArt||liveArtPermissionLost){
      if(!window.showDirectoryPicker){say('Trình duyệt này chưa cho chọn thư mục Art. Hãy mở tool bằng Chrome hoặc Edge.');return;}
      await connectLiveArt();
    }
    say('Đang quét thư mục Art để tìm ảnh mới…');
    const found=await TidyLiveArt.listNew(liveArt.root,Offline.knownArtNames());
    const candidates=found.filter(c=>c.kind===kind);
    if(!candidates.length){
      const other=found.length-candidates.length;
      say(other
        ?`Không có ${kind==='Items'?'vật phẩm':'ảnh nền'} mới. Có ${other} ảnh ${kind==='Items'?'nền':'vật phẩm'} mới, mở tab ${kind==='Items'?'Ảnh nền':'Chưa dùng'} để thêm.`
        :'Không có ảnh mới nào trong thư mục Art. Chép ảnh vào Art/…/RoomSortOffline/Items (hoặc Rooms) rồi quét lại. Nếu vừa thay ảnh cùng tên, bấm Nạp lại ảnh.');
      return;
    }
    openNewArtDialog(kind,candidates);
    say(`Tìm thấy ${candidates.length} ảnh mới.`);
  }catch(error){
    if(error.name!=='AbortError')say(liveArtReadError(error));
  }finally{button.disabled=false;}
}
function openNewArtDialog(kind,candidates){
  const isItems=kind==='Items';
  newArtState={kind,candidates,prefixGroups:isItems?buildPrefixGroups():null,token:0};
  $('newArtTitle').textContent=isItems?'Thêm vật phẩm mới vào catalog':'Thêm ảnh nền mới vào catalog';
  $('newArtGroupLine').hidden=!isItems;
  $('newArtGroup').replaceChildren(...[...groupNames].sort(([a,x],[b,y])=>a===0?-1:b===0?1:x.localeCompare(y,'vi'))
    .map(([id,name])=>option(id,`${name} · ${id}`)));
  newArtStatus('');
  renderNewArtDialog();
  $('newArtDialog').showModal();
}
function renderNewArtDialog(){
  const {candidates,kind}=newArtState,empty=!candidates.length,isItems=kind==='Items';
  $('newArtFile').replaceChildren(...candidates.map((c,i)=>option(i,`${c.name} · ${artSourceLabel(c.sources)}`)));
  for(const id of ['newArtFile','newArtName','newArtGroup','addNewArt','addAllNewArt'])$(id).disabled=empty;
  $('newArtHelp').textContent=empty?'Đã thêm hết ảnh mới.':
    `${candidates.length} ảnh ${isItems?'vật phẩm':'nền'} trong thư mục Art chưa có trong catalog. Thêm xong ảnh nằm ở tab ${isItems?'Chưa dùng':'Ảnh nền'}, kéo vào level như ảnh thường.`;
  if(empty){$('newArtThumb').removeAttribute('src');$('newArtName').value='';return;}
  void showNewArtCandidate();
}
async function showNewArtCandidate(){
  const candidate=newArtState?.candidates[+$('newArtFile').value];
  if(!candidate)return;
  const token=++newArtState.token;
  $('newArtName').value=stripArtExtension(candidate.name);
  if(newArtState.kind==='Items')$('newArtGroup').value=String(guessGroupFrom(newArtState.prefixGroups,candidate.name));
  try{
    const file=await candidate.handles[candidate.sources.includes('New')?'New':'Original'].getFile();
    if(token!==newArtState.token)return;
    URL.revokeObjectURL(newArtObjectURL);
    newArtObjectURL=URL.createObjectURL(file);
    $('newArtThumb').src=newArtObjectURL;
  }catch(error){newArtStatus(liveArtReadError(error));}
}
async function registerNewArt(candidate,name,group){
  const isItems=candidate.kind==='Items';
  const file=await candidate.handles[candidate.sources.includes('New')?'New':'Original'].getFile();
  const row={
    path:`Art/RoomSortOffline/${candidate.kind}/${candidate.name}`,id:stripArtExtension(candidate.name),family:'custom',
    ...(isItems&&{group}),label:isItems?(groupNames.get(group)??`Nhóm ${group}`):name,displayName:name,
    ...await TidyLiveArt.measure(file,isItems),sources:[...candidate.sources],
  };
  Offline.addLocalArt(row);
  if(isItems)assetLookup.set(row.path,row);
  customArt.push(row);
  return row;
}
function afterNewArtAdded(){
  newArtState.token++;
  void saveCustomArt();
  drawPalette(true);
  renderNewArtDialog();
}
async function addSelectedNewArt(){
  const index=+$('newArtFile').value,candidate=newArtState?.candidates[index],name=$('newArtName').value.trim();
  if(!candidate)return;
  if(!name){newArtStatus('Nhập tên hiển thị trước khi thêm.');return;}
  $('addNewArt').disabled=true;
  try{
    await registerNewArt(candidate,name,+$('newArtGroup').value||0);
    newArtState.candidates.splice(index,1);
    afterNewArtAdded();
    newArtStatus(`Đã thêm “${name}”.`);
  }catch(error){
    newArtStatus(error.message);
    $('addNewArt').disabled=false;
  }
}
async function addAllNewArt(){
  const pending=[...newArtState.candidates],failed=[];
  let added=0;
  for(const id of ['addNewArt','addAllNewArt'])$(id).disabled=true;
  for(const candidate of pending){
    try{
      await registerNewArt(candidate,stripArtExtension(candidate.name),
        newArtState.kind==='Items'?guessGroupFrom(newArtState.prefixGroups,candidate.name):0);
      newArtState.candidates.splice(newArtState.candidates.indexOf(candidate),1);
      added++;
    }catch(error){failed.push(`${candidate.name}: ${error.message}`);}
  }
  afterNewArtAdded();
  newArtStatus(`Đã thêm ${added} ảnh.${failed.length?` Bỏ qua ${failed.length}: ${failed.slice(0,3).join('; ')}`:''}`);
}
async function preflightLiveArt(docs,mode=previewArtChoice){
  if(liveArtPermissionLost)return 'Bấm Nạp lại ảnh để tiếp tục theo dõi thay đổi trong thư mục Art.';
  if(!liveArt)return;
  try{applyLiveArt(await scanLiveArt(docs,mode),mode);}
  catch(error){return liveArtReadError(error);}
}
async function watchLiveArt(){
  const canRefresh=()=>liveArt&&!liveArtPermissionLost&&!document.hidden&&!game&&!playingLoad&&!drag&&!busyImport&&
    !generationBusy&&!variantJob&&!variantPreview&&!queueRepairJob&&!$('coverageDialog').open&&!$('coverRulesDialog').open;
  if(!canRefresh()||liveArtJob)return;
  const target=level,pack=batch,mode=previewArtChoice;
  try{
    const result=await scanLiveArt(liveArtDocs(),mode,false,true);
    if(!canRefresh()||level!==target||batch!==pack||previewArtChoice!==mode)return;
    if(!applyLiveArt(result,mode))return;
    render();drawPalette();
    if(batch&&batchScan?.pack===batch)startBatchScan();
    if(level.items.length)queueSolvabilityCheck();
    say(result.alphaChanged?'Viền sprite đã đổi. Đang chấm lại các màn dùng sprite đó.':'Đã cập nhật ảnh vừa thay.');
  }catch(error){
    say(liveArtReadError(error));
  }
}
function warmMasks(){
  activateArtMasks();
  const context=level,bank=masks;
  const loaded=Promise.all([...new Set(level.items.map(it=>it.asset))].map(getMask));
  loaded.then(()=>{
    if(level!==context||masks!==bank)return;
    layerView=null;
    renderPanel();renderCoverageRule();schedule();
  }).catch(()=>{});
  return loaded;
}

const openStore=new Promise((resolve,reject)=>{const q=indexedDB.open('tidy-html5-level-tool',1);q.onupgradeneeded=()=>q.result.createObjectStore('draft');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
async function readDraft(key){const db=await openStore;return new Promise((resolve,reject)=>{const q=db.transaction('draft').objectStore('draft').get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});}
function saveSoon(){
  clearTimeout(savedTimer);
  savedTimer=setTimeout(async()=>{
    try{
      const db=await openStore;
      if(drag||paletteGesture?.moved){saveSoon();return;}
      const tx=db.transaction('draft','readwrite');
      tx.objectStore('draft').put({level:variantPreview?.editor.level??level,batch,batchPos,fileTargets,batchFileTargets},'current');
    }catch{}
  },350);
}
function downloadBlob(name,file){const url=URL.createObjectURL(file),a=create('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function download(name,doc,indent){downloadBlob(name,new Blob([Offline.formatJson(doc,indent)],{type:'application/json'}));}

function newLevel(){
  const bg=catalog.backgrounds.find(b=>b.palette&&b.id==='1')||catalog.backgrounds.find(b=>b.palette);
  return {schema:'tidy-level-tool/1',key:'man-moi',name:'Màn mới',rule:'direct',background:{asset:bg.path,width:bg.w,height:bg.h,cameraX:0},items:[],boxes:[]};
}
function openLevel(doc,position=-1,targets={},persist=true){
  endDrag(null,true);
  fileTargets=position<0?targets:(batchFileTargets[position]??={});
  hitProbe=null;legacyHitActive=false;
  clearTimeout(solveTimer);solveTimer=null;queuedSolve=null;solveFeedback=null;
  $('solvePopup').hidden=true;
  level=doc;batchPos=position;selection=new Set();pending=null;paletteGesture=null;ghost=null;game=null;history=[];future=[];drag=null;flash=null;view={zoom:1,dx:0,dy:0};
  editingPlaytest=null;clearBotReplay();botStall=null;selectedBox=null;
  templateDrawing=null;scatterGroups.clear();
  $('title').value=level.name;warmMasks();render();if(persist)saveSoon();
}
function patch(fn){
  if(!canEdit()||drag)return;
  const before=snapshot(),beforeRule=legacyHitActive;fn();
  const changed=Object.keys(level).some(key=>key==='items'||key==='boxes'
    ? JSON.stringify(before.level[key])!==JSON.stringify(level[key])
    : before.level[key]!==level[key]);
  if(!changed)return;
  stash(before);render();saveSoon();
  if(solveKey(before.level,beforeRule)!==solveKey())queueSolvabilityCheck();
}
function snapshot(){
  return {level:{...level,items:level.items.map(i=>({...i})),boxes:level.boxes.map(b=>({...b}))},selection};
}
function canEdit(){
  return level&&!game&&!playingLoad&&(!variantPreview||(variantPreview.editing&&variantPreview.boardMode==='draft'));
}
function stash(before){history.push(before);if(history.length>75)history.shift();future=[]}
function rewind(back){
  if(!canEdit()||drag)return;const src=back?history:future,dest=back?future:history;if(!src.length)return;
  if(editingPlaytest&&!canContinuePlaytest(src.at(-1).level)){
    say('Mốc hoàn tác này thay đổi đồ đã dọn hoặc hộp đã mở.');return;
  }
  const before=solveKey();
  dest.push(snapshot());({level,selection}=src.pop());$('title').value=level.name;
  if(editingPlaytest)selection=new Set([...selection].filter(uid=>!editingPlaytest.pickedGroups.has(uid)));
  templateDrawing=null;warmMasks();render();saveSoon();
  if(before!==solveKey())queueSolvabilityCheck();
}
function setSelection(ids){
  const next=new Set(ids);
  const uid=next.size===1?next.values().next().value:null;
  const showStack=uid!==null&&canEdit()&&!templateDrawing&&(inspector!=='layer'||selection.size!==1||!selection.has(uid));
  selection=next;selectionBounds=null;
  if(showStack)inspector='layer';
  renderPanel();
  if(showStack){
    const panel=$('layerPanel'),row=$('layers').querySelector(`.layer[data-uid="${CSS.escape(uid)}"]`);
    const target=row?.closest('.layer-stack')?.querySelector('.layer-stack-header')??row;
    if(target)panel.scrollTop+=target.getBoundingClientRect().top-panel.getBoundingClientRect().top-panel.clientTop;
  }
  schedule();
}
function setMarquee(active){
  marqueeMode=active;
  canvas.classList.toggle('marquee-ready',active);
  if(active)cancelPlacement();
}
function selectItem(uid,multi){
  const next=multi?new Set(selection):new Set();
  if(multi&&next.has(uid))next.delete(uid);else next.add(uid);
  setSelection(next);
}
const chosen=()=>level.items.filter(i=>selection.has(i.uid));
const item=()=>selection.size===1?level?.items.find(i=>selection.has(i.uid)):null;
const editorItems=()=>editingPlaytest?level.items.filter(it=>!editingPlaytest.pickedGroups.has(it.uid)):level.items;
const drawOrder=()=>editorOrder??(editorOrder=sorted(editorItems()));
const lockedBoxCount=()=>editingPlaytest?.board.moves?editingPlaytest.board.next:0;
function syncBatch(){if(!variantPreview&&batch&&batchPos>=0)batch.levels[batchPos]=level;}
function newItemId(){
  let id;
  do{ id=globalThis.crypto?.randomUUID?.()??`local-${Date.now().toString(36)}-${++idSerial}`; }
  while(level.items.some(it=>it.uid===id));
  return id;
}

function renderPlacement(){
  const drawing=templateDrawing&&inspector==='generate'&&!game;
  const active=!drawing&&pending&&!game&&kind==='items';
  $('modeTip').hidden=!active&&!drawing;
  $('placeCenter').hidden=!active;
  canvas.classList.toggle('placing',!!(active||drawing));
  if(drawing)$('modeTip').textContent=templateInstructions();
  else if(active)$('modeTip').textContent=`Đang đặt ${pending.id} · Bấm vị trí hoặc nhấn Esc`;
  for(const tile of $('assetList').querySelectorAll('[data-sprite]')){
    const isSelected=tile.dataset.path===(drawing?templateDrawing.asset:pending?.path);
    tile.classList.toggle('active',isSelected);tile.setAttribute('aria-pressed',String(isSelected));
  }
}

function drawPalette(reset=false){
  if(reset)assetPage=0;
  const search=normalize($('search').value.trim());
  const isItems=kind==='items';
  for(const id of ['itemsTab','bgTab','unusedTab','levelAssetsTab']){
    const active=id===assetTab;
    $(id).classList.toggle('active',active);
    $(id).setAttribute('aria-pressed',String(active));
  }
  $('scanNewArt').hidden=!['unusedTab','bgTab'].includes(assetTab);
  const byLevel=assetTab==='levelAssetsTab';
  $('assetLevelFilters').hidden=!byLevel;
  const selectedLevel=byLevel?assetLevelPack?.levels[Number($('assetLevelNumber').value)]:null;
  const groupsByAsset=new Map(),groupLabels=new Map();
  for(const box of selectedLevel?.boxes??[])groupLabels.set(box.group,box.label);
  for(const it of selectedLevel?.items??[]){
    if(!groupsByAsset.has(it.asset))groupsByAsset.set(it.asset,new Set());
    groupsByAsset.get(it.asset).add(it.group);
  }
  let coll;
  if(byLevel)coll=[...groupsByAsset.keys()].map(path=>assetLookup.get(path)).filter(Boolean);
  else if(isItems)coll=catalog.items.filter(a=>gddItemPaths&&
    (assetTab==='unusedTab'?inPalette(a)&&!gddItemPaths.has(a.path):gddItemPaths.has(a.path)));
  else coll=catalog.backgrounds.filter(inPalette);
  $('assetTotal').textContent=isItems
    ? ((byLevel?selectedLevel:gddItemPaths)?`${coll.length.toLocaleString('vi')} ảnh vật phẩm`:'Catalog vật phẩm')
    : `${coll.length.toLocaleString('vi')} ảnh nền`;
  const filter=$('groupFilter'), old=filter.value;
  filter.hidden=!isItems;
  if(isItems){
    const groups=byLevel
      ? new Map([...groupsByAsset.values()].flatMap(ids=>[...ids].map(id=>[id,groupLabels.get(id)??label(id)])))
      : new Map(coll.filter(a=>a.group!==null).map(a=>[a.group,a.label]));
    filter.replaceChildren(option('','Tất cả nhóm'),...[...groups].sort((a,b)=>a[1].localeCompare(b[1],'vi')).map(([key,label])=>option(key,`${label} · ${key}`)));
    if(groups.has(Number(old))&&old!=='')filter.value=old;
  }
  const entries=coll.filter(a=>{
    const ids=groupsByAsset.get(a.path);
    const groupMatches=!isItems||!filter.value||(byLevel?ids.has(+filter.value):+filter.value===a.group);
    const names=ids?[...ids].map(id=>groupLabels.get(id)??label(id)).join(' '):'';
    return groupMatches&&normalize(`${a.id} ${a.label} ${a.displayName||''} ${names}`).includes(search);
  });
  const pages=Math.max(1,Math.ceil(entries.length/48));assetPage=Math.min(assetPage,pages-1);
  const list=$('assetList');list.replaceChildren();
  for(const a of entries.slice(assetPage*48,assetPage*48+48)){
    const tile=btn('',e=>{if(!e.detail||!tile.suppressClick)chooseArt(a);},`${a.displayName||a.id} · ${a.id} · ${a.label}${isItems?' · Kéo vào phòng hoặc chọn rồi bấm vị trí':''}`);
    tile.className='asset-card'+(!isItems&&level?.background.asset===a.path?' active':'');
    const icon=thumb(a.path);icon.draggable=false;
    tile.dataset.path=a.path;tile.append(icon,create('span',isItems?(a.displayName||a.id):a.label));list.append(tile);
    if(isItems){
      tile.dataset.sprite='';tile.onpointerdown=e=>{
        if(e.button!==0||!e.isPrimary||!ready()||game||playingLoad||templateDrawing)return;
        tile.suppressClick=false;
        paletteGesture={a,tile,target:level,id:e.pointerId,sx:e.clientX,sy:e.clientY,moved:false};
        tile.setPointerCapture(e.pointerId);
      };
      tile.ondragstart=e=>e.preventDefault();
    }
  }
  if(!entries.length)list.append(create('span',byLevel&&!assetLevelPack
    ? assetLevelError||'Đang nạp bộ level…'
    : isItems&&!byLevel&&!gddItemPaths
    ? gddCatalogError||'Đang đối chiếu bộ 137 level…'
    : 'Không tìm thấy asset.','empty'));
  $('assetPage').textContent=`${assetPage+1}/${pages} · ${entries.length}`;$('assetPrev').disabled=assetPage===0;$('assetNext').disabled=assetPage+1>=pages;
  renderPlacement();
}

function chooseArt(a){
  if(!ready()||playingLoad)return;
  if(game){say('Bấm Về xếp đồ để thay đổi level.');return}
  if(templateDrawing?.shape==='edge'&&kind==='items'){
    if(a.group==null){say('Chọn một vật phẩm có nhóm.');return;}
    templateDrawing.asset=a.path;getImage(a.path);refreshTemplate();return;
  }
  if(kind==='backgrounds'){
    const background={asset:a.path,width:a.w,height:a.h,cameraX:0};
    pending=null;ghost=null;templateDrawing=null;patch(()=>{level.background=background;});view={zoom:1,dx:0,dy:0};drawPalette();schedule();say('Đã đổi nền.');return;
  }
  if(marqueeMode)setMarquee(false);
  pending=a;getImage(a.path);getMask(a.path).catch(()=>{});renderPlacement();schedule();
  say(`Đã chọn ${a.id}. Bấm vị trí trên nền hoặc kéo thẻ đồ vào phòng. Esc để dừng đặt.`);
}
function referenceSize(a,bg,imageSize){
  if(a.native){
    const [sx,sy]=a.roomScale?.[assetLookupBgId(bg.asset)] ?? [1,1];
    return {w:ROUND(a.native[0]*sx),h:ROUND(a.native[1]*sy)};
  }
  const p=catalog.placement,ref=p?.sizes[a.path],ratio=ref?.rooms[bg.asset]||ref?.default;
  if(ratio)return {w:ROUND(bg.height*ratio[0]),h:ROUND(bg.height*ratio[1])};
  const d=imageSize||masks.get(a.path)||(()=>{const img=getImage(a.path);return img.naturalWidth?{w:img.naturalWidth,h:img.naturalHeight}:null;})();
  if(!d)return null;
  const src=p?.roomShapes[a.id];
  const k=a.family==='happy'?(p?.happyScales[assetLookupBgId(bg.asset)]?.[a.group]??1)*bg.height/2640:
    (src?Math.min(src[0]/d.w,src[1]/d.h):a.family==='tidy'?.48:.50)*bg.height/1560;
  return {w:ROUND(d.w*k),h:ROUND(d.h*k)};
}
const assetLookupBgId=asset=>asset.split('/').at(-1).replace(/\.[^.]+$/,'');
async function sizeFor(a,bg){return referenceSize(a,bg)||referenceSize(a,bg,await getMask(a.path));}
function placementAt(point, size){
  return {...point,width:size.w,height:size.h,angle:0,scaleX:1,scaleY:1};
}
async function place(p,a,targetLevel){
  try{
    if(level!==targetLevel||game||playingLoad)return;
    const background=level.background;
    const size=referenceSize(a,background)||await sizeFor(a,background);
    if(level!==targetLevel||level.background!==background||game||playingLoad)return;
    const transform=placementAt(p,size);
    if(!validItemPosition(transform)){say(coordinateMessage);return;}
    const group=a.group??0;const linked=level.boxes.find(o=>o.group===group);
    const same=level.items.find(i=>i.group===group);
    patch(()=>{
      const uid=newItemId();level.items.push({uid,asset:a.path,group,targetType:linked?.targetType??same?.targetType??group,layer:Math.max(-1,...level.items.map(i=>i.layer))+1,...transform});selection=new Set([uid]);
    });
    say(`Đã đặt ${a.id} · X ${p.x} / Y ${p.y}. ${pending?'Bấm để đặt tiếp hoặc nhấn Esc.':'Kéo đồ trên canvas để chỉnh vị trí.'}`);
  }catch(e){say(`Không đặt được ${a.id}: ${e.message}`)}
}
async function resetSize(items){
  if(!items.length||game||playingLoad)return;
  const target=level,bg=level.background;
  try{
    const sizes=await Promise.all(items.map(async it=>[it,await sizeFor(assetLookup.get(it.asset),bg)]));
    if(level!==target||level.background!==bg||game)return;
    const live=new Set(level.items);
    patch(()=>{for(const [it,d] of sizes)if(live.has(it)){
      it.width=d.w;it.height=d.h;it.scaleX=Math.sign(it.scaleX);it.scaleY=Math.sign(it.scaleY);
    }});
    say(`Đã đưa ${items.length} món về cỡ tham chiếu. Có thể Hoàn tác.`);
  }catch(e){say(`Không lấy được cỡ đồ: ${e.message}`);}
}
const batchRouteLabels={
  unsolved:'Chưa tìm thấy đường giải',
  invalid:'Đồ và hộp chưa khớp',
  error:'Không kiểm tra được',
};
const sourceGeometryCheckKeys=new WeakMap();
function batchSolveKey(doc){
  const art=previewArtChoice,rule=getCoverageRule();
  const geometry=rule==='roomsort'&&TidyGame.sourceGeometry(doc);
  let artwork=null;
  if(!geometry)artwork=[...new Set(doc.items.map(item=>item.asset))].sort()
    .map(asset=>{
      const live=liveArt?.mask(asset,art);
      return live?(rule==='unity'?live.unityKey:live.tapKey):Offline.coverageMaskKey(asset,art,rule);
    });
  else if(batch?.fromFolder){
    if(!sourceGeometryCheckKeys.has(geometry))
      sourceGeometryCheckKeys.set(geometry,Offline.contentKey(JSON.stringify(geometry)));
    artwork=sourceGeometryCheckKeys.get(geometry);
  }
  return Offline.contentKey(JSON.stringify([
    1,solveKey(doc,false,JSON.stringify([rule,art])),artwork,
  ]));
}
function batchOptionState(index){
  const scan=currentBatchScan();
  if(scan)return scan.results.get(index)?.state??'';
  const failure=batch.routeFailures?.[index];
  return failure?.rule===coverageRuleKey(previewArtChoice)?'unsolved':'';
}
function folderLevelRevision(doc,format){
  const {asset,width,height,cameraX=0}=doc.background,full=format==='full';
  const items=(full?doc.items:sorted(doc.items)).map(item=>{
    const {asset,group,targetType=group,x,y,width,height,angle,scaleX,scaleY,uid,layer}=item;
    const fields=[asset,group,targetType,x,y,width,height,angle,scaleX,scaleY];
    if(full)fields.push(uid,layer);
    return fields;
  });
  const boxes=doc.boxes.map(({group,targetType=group,label,count})=>[group,targetType,label,count]);
  return Offline.contentKey(JSON.stringify([doc.name,doc.rule,[asset,width,height,cameraX],items,boxes,
    !!TidyGame.sourceGeometry(doc),Offline.proofRoute(doc),format!=='unity'?doc.reference:null]));
}

function updateBatchOption(node,doc,index){
  if(!node)return;
  const result=currentBatchScan()?.results.get(index);
  const state=batchOptionState(index),tag=batchRouteLabels[state];
  const parts=[`${index+1}. ${doc.name}`,`${doc.items.length} món`];
  if(hasCurrentDifficulty(result))parts.push(`Độ khó ${difficultyScoreLabel(result.score)}`);
  if(Number.isFinite(result?.peak))parts.push(`Khay đỉnh ${result.peak}/5`);
  if(tag)parts.push(`[${tag}]`);
  const target=batchFileTargets[index]?.overwrite;
  const unsaved=!!target?.savedRevision&&target.savedRevision!==folderLevelRevision(doc,target.format);
  if(unsaved)parts.push('[Chưa lưu]');
  node.dataset.unsaved=String(unsaved);
  node.textContent=parts.join(' · ');
  node.dataset.solveState=state;
}
function renderFolderCheckButton(){
  const button=$('checkFolderSolvable'),scan=currentBatchScan();
  button.hidden=!batch?.fromFolder;
  button.disabled=!canEdit()||busyImport||generationBusy||!!editingPlaytest||!!queueRepairJob||!!variantJob||
    !!editorSolveJob||fileSaveBusy||unityPackExporting||!!(scan?.recheck&&scan.pending.size);
}
function renderBatchScanProgress(index){
  const scan=currentBatchScan(),status=$('batchSolveStatus');
  status.hidden=!scan;
  if(scan)status.textContent=`${scan.recheck&&scan.pending.size?'Đang kiểm lại':'Đã kiểm'} ${scan.results.size}/${batch.levels.length}`;
  renderFolderCheckButton();
  renderLevelProgress(index);
}

function selectBatchLevel(position){
  if(position===batchPos||!batch?.levels[position])return;
  syncBatch();
  openLevel(clone(batch.levels[position]),position);
  drawPalette();
  say(`Đang sửa màn ${position+1}/${batch.levels.length}.`);
}

function canOpenLevelProgress(){
  return !!batch?.levels.length&&batchPos>=0&&canEdit()&&!variantPreview&&!busyImport&&!queueRepairJob?.level;
}

function openLevelProgress(){
  const dialog=$('levelProgressDialog'),rows=$('levelProgressRows');
  if(!canOpenLevelProgress()||dialog.open)return;
  $('queueRepairStatus').hidden=true;
  rows.replaceChildren(...batch.levels.map((doc,index)=>{
    const row=create('tr'),number=create('th',String(index+1));
    number.scope='row';
    const name=create('td');
    const open=btn(doc.name,()=>{
      dialog.close();
      selectBatchLevel(index);
    });
    open.type='button';
    const unsaved=create('small','Chưa lưu','level-progress-unsaved');
    unsaved.hidden=true;
    name.append(open,unsaved);
    if(index===batchPos){
      open.setAttribute('aria-current','true');
      row.classList.add('level-progress-current');
      name.append(create('small','Đang xem'));
    }
    row.append(number,name,create('td'),create('td'),create('td'));
    return row;
  }));
  dialog.showModal();
  renderLevelProgress();
  rows.rows[batchPos]?.scrollIntoView({block:'center'});
}

function renderLevelProgress(index){
  if(!$('levelProgressDialog').open||!batch)return;
  const scan=currentBatchScan(),rows=$('levelProgressRows').rows;
  const art=previewArtChoice==='new'?'Art mới':'Art gốc';
  const rule=getCoverageRule()==='unity'?'Unity hiện tại':'RoomSort';
  $('levelProgressSummary').textContent=`Đã kiểm ${scan?.results.size??0}/${batch.levels.length} · ${art} · ${rule}`;
  function update(row,position){
    const result=scan?.results.get(position);
    const state=result?.state??'pending';
    const [,name,score,peak,status]=row.cells;
    name.querySelector('.level-progress-unsaved').hidden=$('batchLevel').options[position]?.dataset.unsaved!=='true';
    score.textContent=hasCurrentDifficulty(result)?difficultyScoreLabel(result.score):
      state==='solved'||state==='unsolved'?'Chờ chấm':'—';
    const mean=hasCurrentDifficulty(result)&&Number.isFinite(result.meanPeak)?` · TB ${result.meanPeak.toLocaleString('vi-VN')}`:'';
    peak.textContent=Number.isFinite(result?.peak)?`${result.peak}/5${mean}`:'—';
    peak.title=mean?'Đỉnh khay của đường giải · TB: đỉnh khay trung bình của các lượt bot thắng':'';
    status.dataset.state=state;
    status.textContent=state==='solved'?'Có đường giải':batchRouteLabels[state]??'Chờ kiểm tra';
  }
  if(index===undefined)[...rows].forEach(update);
  else if(rows[index])update(rows[index],index);
  renderQueueRepairControls();
}

// File name with the tier as suffix: "Level_12 Hard.json". Easy and Normal get no suffix.
const tierSuffix=/(?:[ _-]+(?:super[ _-]?hard|hard|normal|easy))+$/i;
function suggestedLevelFile(fileName,tier){
  const match=fileName.match(/^(.*?)((?:\.json)?(?:\.gz)?)$/i);
  const stem=match[1].replace(tierSuffix,'');
  const suffix=tier?.key==='hard'||tier?.key==='super-hard'?` ${tier.name}`:'';
  return stem+suffix+(match[2]||'.json');
}
function exportDifficultyTable(){
  if(!batch?.levels.length)return;
  const scan=currentBatchScan();
  const cell=value=>{const text=String(value??'');return /[",\n;]/.test(text)?`"${text.replaceAll('"','""')}"`:text;};
  const lines=[['STT','File','Tên level','Điểm','Bậc','Bậc (EN)','Tên file đề xuất','Khay đỉnh','Khay đỉnh TB (lượt thắng)','Bot thắng','Trạng thái']];
  let missing=0;
  for(const [index,doc] of batch.levels.entries()){
    const result=scan?.results.get(index),scored=hasCurrentDifficulty(result);
    const tier=scored?TidyVariant.difficultyTier(result.score):null;
    const file=batchFileTargets[index]?.overwrite?.file?.path?.split('/').at(-1)??'';
    if(!scored)missing++;
    lines.push([index+1,file,doc.name,scored?result.score:'',tier?.label??'',tier?.name??'',
      file&&tier?suggestedLevelFile(file,tier):'',Number.isFinite(result?.peak)?`${result.peak}/5`:'',scored&&Number.isFinite(result.meanPeak)?result.meanPeak:'',
      scored&&result.trials?`${result.won}/${result.trials}`:'',
      result?.state==='solved'?'Có đường giải':batchRouteLabels[result?.state]??'Chờ kiểm tra']);
  }
  const csv='﻿'+lines.map(row=>row.map(cell).join(',')).join('\r\n');
  downloadBlob(`${batch.key||'levels'}-do-kho.csv`,new Blob([csv],{type:'text/csv;charset=utf-8'}));
  say(missing?`Đã xuất bảng độ khó. Còn ${missing} màn chưa chấm xong, cột điểm để trống.`:'Đã xuất bảng độ khó.');
}

function unsolvedQueuePositions(scan){
  return [...(scan?.results??[])].filter(([,result])=>result.state==='unsolved').map(([index])=>index).sort((a,b)=>a-b);
}

function canRepairQueue(){
  return canEdit()&&!queueRepairJob&&!editorSolveJob&&!generationBusy&&!editingPlaytest&&!fileSaveBusy&&!variantJob&&!drag&&!busyImport;
}

function renderQueueRepairControls(){
  if(!$('levelProgressDialog').open)return;
  const scan=currentBatchScan(),count=unsolvedQueuePositions(scan).length,repair=$('repairLevelQueues');
  repair.textContent=count?`Sửa nhanh (${count} màn)`:'Sửa nhanh';
  repair.disabled=!count||!canRepairQueue();
  $('closeLevelProgress').disabled=!!queueRepairJob;
  $('stopQueueRepair').hidden=!queueRepairJob;
  $('stopQueueRepair').disabled=!!queueRepairJob?.cancelled;
}

async function findQueueRepair(source,art,isCurrent){
  const assets=[...new Set(source.items.map(item=>item.asset))];
  const shapes=await Promise.all(assets.map(asset=>loadArtMask(asset,art)));
  if(!isCurrent())return;
  const masks=new Map(assets.map((asset,i)=>[asset,shapes[i]]));
  const result=await TidyVariant.repairBoxQueue(source,masks,isCurrent);
  if(!result||!isCurrent())return;
  const {board}=result;
  const analysis=await TidySolvable.analyze(board,isCurrent,{checkedPath:result.selected.route.path,checkpoint:false});
  if(!isCurrent())return;
  const selected=analysis?.selected??result.selected;
  const difficulty=await TidyVariant.scorePlaytest(board,selected.proof,analysis,isCurrent);
  if(!difficulty||!isCurrent())return;
  return {doc:Offline.attachProof(board.level,selected.route.path),selected,difficulty};
}

async function repairUnsolvedQueues(){
  const dialog=$('levelProgressDialog'),scan=currentBatchScan();
  if(!dialog.open||$('repairLevelQueues').disabled||!scan)return;
  const targets=unsolvedQueuePositions(scan),job={cancelled:false};
  const isCurrent=()=>queueRepairJob===job&&!job.cancelled&&dialog.open&&scan===currentBatchScan();
  const status=$('queueRepairStatus'),links=$('levelProgressRows').querySelectorAll('button');
  queueRepairJob=job;
  links.forEach(link=>link.disabled=true);
  renderQueueRepairControls();
  status.hidden=false;
  let fixed=0,attempted=0;
  try{
    for(const index of targets){
      if(!isCurrent())break;
      const source=batch.levels[index],before=scan.results.get(index);
      status.textContent=`Đang thử đổi hộp màn ${index+1} · ${attempted+1}/${targets.length} · Đã sửa ${fixed}`;
      try{
        const result=await findQueueRepair(source,previewArtChoice,isCurrent);
        if(!isCurrent())break;
        if(result&&batch.levels[index]===source&&scan.results.get(index)===before){
          const {doc,selected,difficulty}=result;
          applyVariantToDraft(doc,index);
          renderBatch();
          if(index===batchPos&&!legacyHitActive){queuedSolve=null;solveFeedback=null;botStall=null;}
          recordBatchScanResult(scan,index,{key:batchSolveKey(doc),state:'solved',peak:selected.proof.peak,
            path:selected.route.path,...difficultyFields(difficulty)});
          fixed++;
        }
      }catch(error){
        console.warn(`Sửa nhanh màn ${index+1}: ${error.message}`);
      }
      attempted++;
    }
  }finally{
    queueRepairJob=null;
    links.forEach(link=>link.disabled=false);
    status.textContent=(job.cancelled?'Đã dừng. ':'')+
      `Đã sửa ${fixed}/${targets.length} màn vào bản nháp.${attempted>fixed?` Chưa tìm được thứ tự hộp cho ${attempted-fixed} màn.`:''}`;
    renderQueueRepairControls();
    renderSolveControls();
    rescheduleBatchScan();
  }
}

async function repairCurrentQueue(){
  const button=$('repairCurrentQueue');
  if(button.hidden||button.disabled||!canRepairQueue())return;
  const context=level,key=solveKey(),job={level:context};
  const isCurrent=()=>queueRepairJob===job&&level===context&&canEdit()&&
    !editingPlaytest&&!drag&&!busyImport&&!generationBusy&&!variantJob&&solveKey()===key;
  queueRepairJob=job;
  $('play').disabled=true;
  renderSolveControls();
  say('Đang thử đổi thứ tự hộp cho màn này…');
  let failure='';
  try{
    const result=await findQueueRepair(playtestDocument(),activeArtSource(),isCurrent);
    if(!isCurrent())return;
    if(!result){
      failure='Chưa tìm được thứ tự hộp có đường giải cho màn này.';
      return;
    }
    const {doc,selected,difficulty}=result;
    patch(()=>{
      level.boxes=doc.boxes;
      selectedBox=null;
      Offline.attachProof(level,selected.route.path);
    });
    queuedSolve=null;botStall=null;
    const repairedKey=solveKey(),message=withDifficulty(winningRouteMessage(selected.proof),difficulty.score);
    solveFeedback={context:level,key:repairedKey,state:'success',message,path:selected.route.path};
    recordBatchRoute(repairedKey,'solved',selected,difficulty);
    say(`Đã đổi thứ tự hộp · ${message}`);
  }catch(error){if(isCurrent())failure=error.message;}
  finally{
    queueRepairJob=null;
    $('play').disabled=false;
    renderSolveControls();
    rescheduleBatchScan();
    if(failure){say(failure);showSolveError(failure);}
  }
}

function stopQueueRepair(){
  if(!queueRepairJob)return;
  queueRepairJob.cancelled=true;
  renderQueueRepairControls();
}

function renderBatch(){
  $('batchbar').hidden=!batch||game!==null||!!variantPreview;
  if(!batch){listedBatch=null;batchScan=null;return;}
  if(variantPreview||game)return;
  const scan=currentBatchScan(),select=$('batchLevel');
  if(scan){
    for(let i=scan.length;i<batch.levels.length;i++)restoreBatchCheck(scan,i);
    scan.length=batch.levels.length;
    if(batchPos>=0)restoreBatchCheck(scan,batchPos);
  }
  if(batchPos>=0){
    const failure=batch.routeFailures?.[batchPos];
    if(failure&&failure.key!==solveKey(level,false,coverageRuleKey(previewArtChoice)))delete batch.routeFailures[batchPos];
  }
  if(listedBatch!==batch||select.options.length!==batch.levels.length){
    select.replaceChildren(...batch.levels.map((doc,i)=>{
      const node=option(i,'');
      updateBatchOption(node,doc,i);
      return node;
    }));
    listedBatch=batch;
  }
  if(batchPos>=0){
    select.value=batchPos;
    updateBatchOption(select.options[batchPos],level,batchPos);
  }
  select.dataset.solveState=batchPos>=0?batchOptionState(batchPos):'';
  renderBatchScanProgress();
  scheduleBatchScan();
}
function label(group){return groupNames.get(group)??`Nhóm ${group}`}
function knownGroups(){
  const keys=new Set([...standardGroups,...level.items.map(i=>i.group),...level.boxes.map(b=>b.group)]);
  return [...keys].sort((a,b)=>label(a).localeCompare(label(b),'vi')||a-b);
}
function groupSelect(select,preset,prefer,preserve=false){
  const activeGroups=[...new Set([...level.items.map(i=>i.group),...level.boxes.map(b=>b.group)])];
  const ids=prefer?[...activeGroups,...knownGroups().filter(k=>!activeGroups.includes(k))]:knownGroups();
  const signature=ids.join(',');
  if(select.dataset.signature!==signature){select.replaceChildren(...ids.map(k=>option(k,`${label(k)} · ${k}`)));select.dataset.signature=signature;}
  if(preset!==undefined&&(!preserve||!select.value))select.value=preset;
}
const emptyTemplate=()=>({zones:[],edges:[]});
const currentTemplate=()=>templates[level.background.asset]??emptyTemplate();
const edgeSprite=()=>pending??assetLookup.get(item()?.asset);
function usesMarkedZones(template){
  const mode=$('scatterMode').value;
  return mode==='zones'||(mode==='auto'&&(template.zones.length>0||template.edges.length>0));
}

function renderGenerator(){
  const drawing=templateDrawing?.shape, disabled=!!game||generationBusy;
  $('generateFields').disabled=$('scatterFields').disabled=disabled;
  $('scatter').disabled=disabled||!!drawing;
  $('openVariants').disabled=disabled||!!drawing||(!check(level).ok&&(batch?.levels.length??0)<2);
  $('templateActions').hidden=!drawing;
  $('saveZone').hidden=drawing!=='polygon';
  $('saveZone').disabled=(templateDrawing?.points.length??0)<3;
  $('undoTemplatePoint').hidden=drawing!=='polygon';
  $('undoTemplatePoint').disabled=!templateDrawing?.points.length;
  for(const [id,mode] of [['addZone','rect'],['addEdge','edge'],['addPolygon','polygon']]){
    $(id).classList.toggle('active',drawing===mode);
    $(id).setAttribute('aria-pressed',String(drawing===mode));
  }
  $('templateGuide').hidden=!drawing;
  $('templateHint').textContent=drawing?templateInstructions():'';
  const sprite=$('edgeSpritePreview');
  sprite.hidden=drawing!=='edge'||!templateDrawing?.asset;
  if(!sprite.hidden)setArtImage(sprite,templateDrawing.asset);
  const list=$('templateList');list.replaceChildren();
  const template=currentTemplate();
  const useZones=usesMarkedZones(template);
  $('scatterMode').disabled=disabled||!!drawing;
  $('zoneSettings').hidden=!useZones;
  $('autoDrapeSetting').hidden=useZones||!!template.zones.length;
  $('scatterModeHelp').textContent=useZones
    ? `${template.zones.length} vùng đặt · ${template.edges.length} mép vắt trên nền này.`
    : template.zones.length?`Mọi món được giới hạn trong ${template.zones.length} vùng đã vẽ.`
      :'Đặt chân vật phẩm dọc các mặt tựa đã quan sát trong màn cùng nền.';
  for(const [key,heading] of [['zones','Vùng'],['edges','Mép vắt']]){
    template[key].forEach((entry,index)=>{
      const name=`${heading} ${index+1}${entry.asset?' · '+assetLookup.get(entry.asset)?.id:''}`;
      const remove=btn('×',()=>editTemplate(t=>t[key].splice(index,1)),`Xóa ${name}`);
      const row=create('div',undefined,'template-row');
      row.append(create('span',name),remove);list.append(row);
    });
  }
  const select=$('scatterGroup');
  if(!select.options.length||select.dataset.gdd!==String(!!gddItemPaths)){
    const groups=[...new Set(catalog.items.filter(a=>(inPalette(a)||gddItemPaths?.has(a.path))&&a.group!==null).map(a=>a.group))];
    groups.sort((a,b)=>label(a).localeCompare(label(b),'vi')||a-b);
    const old=select.value;
    select.replaceChildren(...groups.map(id=>option(id,`${label(id)} · ${id}`)));
    if(groups.includes(Number(old))&&old!=='')select.value=old;
    select.dataset.gdd=String(!!gddItemPaths);
  }
  const groups=$('scatterGroups');groups.replaceChildren();
  for(const id of scatterGroups){
    const row=create('div',undefined,'template-row');
    row.append(create('span',label(id)),btn('×',()=>{scatterGroups.delete(id);renderGenerator();},`Bỏ ${label(id)}`));
    groups.append(row);
  }
  if(!groups.childElementCount)groups.append(create('p','Dùng nhóm có sẵn trong bố cục hoặc ở mép vắt.','generator-help'));
  $('clearScatterGroups').disabled=!scatterGroups.size;
}

function openVariants(){
  if(game||playingLoad||generationBusy||variantPreview)return;
  variantPack=null;
  $('variantOne').disabled=!check(level).ok;
  $('variantAll').hidden=!batch||batch.levels.length<2;
  if(!$('variantAll').hidden)$('variantAll').textContent=`Biến tấu cả ${batch.levels.length} màn`;
  $('variantStatus').textContent='';$('variantProgress').hidden=true;
  $('variantSkipped').hidden=true;$('variantSkipped').open=false;
  $('variantChanges').hidden=true;$('variantChanges').open=false;
  $('variantRows').replaceChildren();$('downloadVariants').hidden=true;
  $('variantAlternative').hidden=true;$('variantAlternative').replaceChildren();
  $('variantDialog').showModal();
}
function describeVariant(source,result){
  const share=(n,total)=>`${n}/${total} (${Math.round(100*n/total)}%)`;
  return [
    result.positions&&`${share(result.positions,source.items.length)} món hoán đổi vị trí`,
    result.wholeClusters&&`Đổi nguyên ${result.wholeClusters} cụm`,
    result.clusters&&`${result.clusters} cụm đổi theo từng món`,
    result.draped&&`${result.draped} món đổi giữa vị trí vắt tương thích`,
    result.pinned&&`${result.pinned} món vắt giữ nguyên vị trí`,
    result.layerItems&&`${share(result.layerItems,source.items.length)} món đổi lớp`,
    result.repacked?`Chia lại ${source.boxes.length} → ${result.doc.boxes.length} hộp`:
      result.boxPositions&&`${share(result.boxPositions,source.boxes.length)} hộp đổi lượt mở`,
  ].filter(Boolean).join(' · ');
}
function describeDifficulty({baseline,measured,queuePeaks,routePeaks=queuePeaks,holdout}){
  const proof=routePeaks?` · Đỉnh khay đường thắng đã kiểm ${routePeaks.before} → ${routePeaks.after}/5`:'';
  const waits=baseline.winningWaits!=null&&measured.winningWaits!=null?
    ` · Lượt vào khay ${baseline.winningWaits} → ${measured.winningWaits}`:'';
  const tier=score=>TidyVariant.difficultyTier(score)?.label;
  const check=holdout?` · Thử lại với lượt bot khác ${holdout.before} → ${holdout.after}`:'';
  return `Điểm khó theo bot ${baseline.score} (${tier(baseline.score)}) → ${measured.score}/100 (${tier(measured.score)})${check} · Bot thắng ${baseline.won}/${baseline.trials} → ${measured.won}/${measured.trials} · Đỉnh khay trung bình khi thắng ${baseline.meanPeak??'—'} → ${measured.meanPeak??'—'}/5${proof}${waits}.`;
}
function showVariantBoard(doc){
  editingPlaytest=null;
  level=doc;selection=new Set();pending=null;paletteGesture=null;ghost=null;layerView=null;selectedBox=null;
  $('title').value=doc.name;warmMasks();render();
}
function switchVariantBoard(mode){
  const preview=variantPreview;
  if(!preview||game||playingLoad||generationBusy||drag||mode===preview.boardMode)return;
  const doc=mode==='original'?preview.source:mode==='new-art'?preview.result.coverage?.beforeRepair:preview.draft;
  if(!doc)return;
  preview.boardMode=mode;
  preview.coverageArtOverride=null;
  setMarquee(false);
  showVariantBoard(doc);
  drawPalette();
}
function beginVariantPreview(source,result,{rowIndex=-1,generated=false}={}){
  const draft=clone(result.doc);
  variantPreview={source,result,draft,rowIndex,generated,boardMode:'draft',editing:false,
    editor:{level,selection,selectedBox,pending,ghost,templateDrawing,view,history,future,marqueeMode,inspector}};
  templateDrawing=null;view={...view};history=[];future=[];setMarquee(false);
  showVariantBoard(draft);
}
function previewVariant(source,result,rowIndex=-1){
  if(variantPreview||game||playingLoad)return;
  $('variantDialog').close();
  beginVariantPreview(source,result,{rowIndex});
  say(result.edited?'Đang xem bản nháp đã chỉnh tay.':`Bản xem trước chưa lưu. Đường thắng đã kiểm, khay tối đa ${result.peak}/5.`);
}
function hasDraftGameplayEdits(preview){
  const {draft,result}=preview;
  return !!result.edited||!Offline.proofRoute(draft)||draft.verifiedProof.key!==result.doc.verifiedProof?.key||
    JSON.stringify(draft.background)!==JSON.stringify(result.doc.background);
}
function renderVariantPreview(){
  const preview=variantPreview;
  $('variantPreviewBar').hidden=!preview;
  if(!preview)return;
  const edited=hasDraftGameplayEdits(preview);
  const coverage=preview.result.coverage;
  const viewingDraft=preview.boardMode==='draft';
  const viewingOriginal=preview.boardMode==='original';
  const auditCurrent=coverage&&solveKey(preview.draft,false)===solveKey(preview.result.doc,false)&&
    JSON.stringify(preview.draft.background)===JSON.stringify(preview.result.doc.background)&&
    preview.draft.items.every((item,i)=>item.uid===preview.result.doc.items[i].uid);
  $('coverageRemaining').hidden=(!coverage&&!viewingDraft)||!!game;
  $('coverageRemaining').disabled=playingLoad||generationBusy;
  $('variantPreviewTitle').textContent=viewingOriginal?'Đang xem màn gốc':!viewingDraft?'Đang xem art mới trước chỉnh':
    preview.editing?'Đang chỉnh bản nháp':coverage?'Xem trước vị trí đã chỉnh':edited?'Bản nháp đã chỉnh tay':preview.generated?'Bản sinh chưa áp dụng':
      preview.result.repacked?'Bản chia lại hộp · đã kiểm đường thắng':
        preview.result.offTarget?(preview.result.difficulty.queuePeaks?
          'Bản gần nhất · chưa xác nhận độ khó mục tiêu':'Bản đã kiểm đường thắng · lệch độ khó mục tiêu'):'Bản biến tấu chưa lưu';
  $('variantPreviewMetrics').textContent=auditCurrent?preview.result.description:
    edited?'Bố cục bản nháp đã thay đổi. Kiểm tra đường giải trên thanh công cụ.':
    preview.generated?preview.result.description:
      `${describeVariant(preview.source,preview.result)} · ${describeDifficulty(preview.result.difficulty)}`;
  $('variantCompare').hidden=!!coverage;
  $('variantCompare').textContent=viewingOriginal?(preview.generated?'Xem bản sinh':'Xem bản biến tấu'):'Xem màn gốc';
  $('variantCompare').setAttribute('aria-pressed',String(viewingOriginal));
  const fromBatchReview=preview.rowIndex>=0;
  $('variantSave').textContent=fromBatchReview?'Giữ trong bộ biến tấu':'Áp dụng vào bản nháp';
  $('variantSave').classList.toggle('primary',!fromBatchReview);
  $('variantApplySlot').hidden=!fromBatchReview;
  if(fromBatchReview)$('variantApplySlot').textContent=`Áp dụng vào nháp màn ${preview.rowIndex+1}`;
  const unavailable=playingLoad||generationBusy;
  const editing=preview.editing&&viewingDraft&&!game;
  $('variantEdit').textContent=editing?'Xong chỉnh sửa':'Edit mode';
  $('variantEdit').setAttribute('aria-pressed',String(editing));
  $('variantEdit').disabled=unavailable||!!game||!viewingDraft;
  $('variantCompare').disabled=unavailable||!!game;
  const modes=$('coverageBoardModes');
  modes.hidden=!coverage;
  for(const button of modes.querySelectorAll('button')){
    const selected=button.dataset.boardMode===preview.boardMode;
    button.setAttribute('aria-pressed',String(selected));
    button.classList.toggle('active',selected);
    button.disabled=unavailable||!!game;
  }
  $('variantSave').disabled=$('variantDiscard').disabled=$('variantApplySlot').disabled=unavailable;
}

function applyVariantToDraft(draft,position=batchPos){
  const current=position===batchPos?level:batch.levels[position];
  const doc=clone(draft);
  doc.key=current.key;
  if(current.origin?.unityFilename)doc.origin={...doc.origin,unityFilename:current.origin.unityFilename};
  if(position===batchPos){
    patch(()=>{
      level=doc;
      $('title').value=level.name;
      selection=new Set();selectedBox=null;pending=null;ghost=null;
    });
    warmMasks();
  }else{
    batch.levels[position]=doc;
    if(batch.routeFailures)delete batch.routeFailures[position];
    const scan=currentBatchScan();
    if(scan)restoreBatchCheck(scan,position);
    listedBatch=null;
    saveSoon();
  }
}

function finishVariantPreview(save,applyBatchSlot=false){
  const preview=variantPreview;
  if(!preview||playingLoad||generationBusy||drag)return;
  const row=preview.rowIndex>=0?variantPack?.rows.find(row=>row.i===preview.rowIndex):null;
  if(applyBatchSlot&&(!row||variantPack.target!==batch||batch.levels[row.i]!==row.source)){
    say('Level trong bộ đang mở đã thay đổi. Hãy tạo bản biến tấu mới để áp dụng.');
    return;
  }
  const {draft}=preview;
  const target=applyBatchSlot?batchFileTargets[row.i]:fileTargets;
  const draftLabel=applyBatchSlot?`bản nháp màn ${row.i+1}`:'bản nháp của màn đang mở';
  const appliedMessage=`Đã áp dụng vào ${draftLabel}.`+
    (target?.overwrite?' Bấm Lưu đè file gốc để cập nhật file.':'');
  clearHint();game=null;clearBotReplay();flash=null;paletteGesture=null;
  editingPlaytest=null;
  variantPreview=null;
  ({level,selection,selectedBox,pending,ghost,templateDrawing,view,history,future,marqueeMode,inspector}=preview.editor);
  setMarquee(marqueeMode);
  $('title').value=level.name;
  if(preview.rowIndex<0){
    if(save)applyVariantToDraft(draft);
    render();
    drawPalette();
    say(save?appliedMessage:'Đã bỏ bản xem trước.');
    return;
  }
  if(save){
    const edited=hasDraftGameplayEdits(preview);
    row.result={...row.result,doc:draft,edited};
    if(edited)row.summary='Đã chỉnh tay';
    if(applyBatchSlot)applyVariantToDraft(draft,row.i);
  }
  variantPack.levels[row.i]=save?draft:preview.source;
  row.decision=applyBatchSlot?'applied':save?'kept':'discarded';
  render();drawPalette();renderVariantPackReview();$('variantDialog').showModal();
  say(applyBatchSlot?appliedMessage:
    save?'Đã giữ trong bộ biến tấu riêng.':'Đã bỏ bản xem trước.');
}
function renderVariantPackReview(){
  const pack=variantPack;
  const kept=pack.rows.filter(row=>pack.levels[row.i]===row.result.doc).length;
  $('variantStatus').textContent=`Có ${kept}/${pack.levels.length} bản biến tấu · ${pack.levels.length-kept} màn giữ bản gốc.`;
  $('variantChanges').hidden=!pack.rows.length;
  $('variantChangeRows').replaceChildren(...pack.rows.map(row=>{
    const line=create('div',undefined,'report-row variant-review-row');
    const decision=row.decision==='applied'?' · Đã áp dụng vào nháp':row.decision==='kept'?' · Đã giữ':row.decision==='discarded'?' · Đã xóa':
      row.result.repacked?' · Chia lại hộp, chờ duyệt':row.result.offTarget?' · Lệch độ khó mục tiêu, chờ duyệt':'';
    line.append(create('span',`${row.i+1}. ${row.source.name} · ${row.summary}${decision}`));
    if(row.decision!=='discarded'&&row.decision!=='applied')line.append(btn('Xem trước',()=>previewVariant(row.source,row.result,row.i)));
    return line;
  }));
  $('downloadVariants').hidden=!kept;
}
function variantName(source,doc,keys,keepName){
  const base=source.key.replace(/-bt-\d+$/,'').slice(0,68);
  let number=1,key=`${base}-bt-${number}`;
  while(keys.has(key))key=`${base}-bt-${++number}`;
  keys.add(key);doc.key=key;
  if(!keepName){
    const suffix=` · Biến tấu ${number}`;
    doc.name=source.name.replace(/ · Biến tấu \d+$/,'').slice(0,120-suffix.length)+suffix;
  }
}
async function createVariants(all){
  if(variantJob||game||generationBusy||variantPreview)return;
  syncBatch();
  const active=level,activeBatch=batch;
  if(all&&!activeBatch)return;
  const levels=all?activeBatch.levels.slice():[active];
  const keys=new Set((activeBatch?.levels??levels).map(doc=>doc.key));
  const prefix=active.key.replace(/-bt-\d+$/,'').slice(0,68)+'-bt-';
  const exclude=all?new Set():new Set((activeBatch?.levels??[])
    .filter(doc=>doc.key.startsWith(prefix)).map(TidyVariant.signature));
  const status=$('variantStatus'),progress=$('variantProgress'),job={cancelled:false};
  const controls=['closeVariants','variantOne','variantAll','variantMode','variantStrength','variantDifficulty','variantSearch'];
  variantJob=job;variantPack=null;renderCoverageRule();
  controls.forEach(id=>$(id).disabled=true);
  $('cancelVariants').hidden=false;$('cancelVariants').disabled=false;
  $('downloadVariants').hidden=true;$('variantSkipped').hidden=true;$('variantRows').replaceChildren();
  $('variantAlternative').hidden=true;$('variantAlternative').replaceChildren();
  $('variantChanges').hidden=true;$('variantChangeRows').replaceChildren();
  progress.max=levels.length;progress.value=0;progress.hidden=!all;
  const options={mode:$('variantMode').value,strength:Number($('variantStrength').value),difficulty:$('variantDifficulty').value,
    effort:$('variantSearch').value,exclude,stopped:()=>job.cancelled};
  const output=[],skipped=[],changes=[];
  try{
    for(const [i,source] of levels.entries()){
      if(job.cancelled)break;
      status.textContent=all?`Đang kiểm tra đường thắng · ${i+1}/${levels.length} màn`:'Đang thử các cách đổi thứ tự và kiểm tra đường thắng…';
      await new Promise(resolve=>requestAnimationFrame(resolve));
      if(job.cancelled)break;
      let result;
      try{
        const assets=[...new Set(source.items.map(it=>it.asset))],art=previewArtChoice;
        const shapes=await Promise.all(assets.map(asset=>loadArtMask(asset,art)));
        const sourceMasks=new Map(assets.map((asset,index)=>[asset,shapes[index]]));
        const index=all?i:batchPos,legacy=!all&&legacyHitActive;
        const checkedPath=(source===level&&matchesEditorSolve(solveFeedback)?solveFeedback.path:null)??
          (legacy?undefined:batchWinningPath(source,index));
        const sourceDoc=legacy?playtestDocument():source;
        const template=templates[source.background.asset];
        const rails=window.TIDY_SURFACE_RAILS?.[source.key]??[];
        const onBaseline=(selected,difficulty)=>{
          const scan=currentBatchScan(),{route,proof}=selected;
          if(scan&&index>=0&&!legacy&&batch.levels[index]===source)
            recordBatchScanResult(scan,index,{key:batchSolveKey(source),state:'solved',peak:proof.peak,path:route.path,...difficultyFields(difficulty)});
          if(source===level){
            const message=withDifficulty(winningRouteMessage(proof),difficulty.score);
            solveFeedback={context:level,key:solveKey(),state:'success',path:route.path,message,details:`${message} · ${trayPressureLabel(difficulty)}`};
            renderSolveControls();
          }
        };
        result=await TidyVariant.make(sourceDoc,sourceMasks,{...options,template,rails,checkedPath,onBaseline,progress:({stage,current,total,elapsed})=>{
          if(job.cancelled)return;
          const task=stage==='baseline'?'Đo độ khó màn gốc':stage==='layout'?`Thử phương án ${current}/${total}`:
            stage==='repack'?'Thử chia lại hộp':stage==='queue'?`Tinh chỉnh thứ tự hộp ${current}/${total}`:`Dò đường thắng sâu ${current}/${total}`;
          const prefix=all?`Màn ${i+1}/${levels.length} · `:'';
          status.textContent=`${prefix}${task} · ${Math.floor(elapsed/1000)} giây`;
        }});
      }catch(error){result={reason:error.message};}
      if(job.cancelled||result.cancelled)break;
      if(result.doc){
        variantName(source,result.doc,keys,all);
        if(!all){
          if(level!==active||batch!==activeBatch)throw Error('Màn đang mở đã thay đổi. Hãy thử lại.');
          previewVariant(source,result);
        }else{
          output.push(result.doc);
          changes.push({i,source,result,summary:describeVariant(source,result)});
        }
      }else{
        if(result.fallback){
          const alternative={...result.fallback,offTarget:!result.fallback.repacked};
          variantName(source,alternative.doc,keys,all);
          if(!all){
            status.textContent=result.reason;
            const caption=alternative.repacked?'Xem bản chia lại hộp':'Xem bản gần nhất đã thắng';
            $('variantAlternative').append(btn(caption,()=>previewVariant(source,alternative)));
            $('variantAlternative').hidden=false;
            return;
          }
          changes.push({i,source,result:alternative,summary:describeVariant(source,alternative)});
        }else if(!all){status.textContent=result.reason;return;}
        output.push(source);
        if(!result.fallback)skipped.push({i,name:source.name,reason:result.reason});
      }
      progress.value=i+1;
    }
    if(job.cancelled){status.textContent='Đã dừng biến tấu.';return;}
    if(!all)return;
    $('variantRows').replaceChildren(...skipped.map(row=>create('div',`${row.i+1}. ${row.name} · ${row.reason}`,'report-row')));
    $('variantSkipped').hidden=!skipped.length;
    variantPack={key:`${slug(activeBatch.key||'tidy-level-pack')}-variants`,levels:output,rows:changes,target:activeBatch};
    renderVariantPackReview();
  }catch(error){status.textContent=error.message;}
  finally{
    variantJob=null;
    rescheduleBatchScan();
    renderCoverageRule();
    controls.forEach(id=>$(id).disabled=false);
    $('variantOne').disabled=!check(level).ok;
    $('cancelVariants').hidden=true;
  }
}

function refreshTemplate(){
  renderPlacement();renderGenerator();schedule();
}
async function editTemplate(fn){
  const key=level.background.asset, template=clone(currentTemplate());
  fn(template);
  templates[key]=template;
  refreshTemplate();
  try{
    const db=await openStore;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('draft','readwrite');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      tx.objectStore('draft').put(templates,'templates');
    });
  }catch{say('Vùng và mép đang có trong phiên này. Trình duyệt chưa lưu được cho lần mở sau.');}
}
function templateInstructions(){
  const {shape,asset,points}=templateDrawing;
  if(shape==='rect')return 'Kéo từ góc này sang góc đối diện rồi thả.';
  if(shape==='polygon')return `Bấm từng góc rồi chọn Lưu vùng · ${points.length} điểm.`;
  return asset?'Kéo dọc mép vắt rồi thả.':'Chọn ảnh đồ cần vắt trong Catalog.';
}
function beginTemplate(shape){
  if(drag||!canEdit())return;
  const asset=shape==='edge'?(edgeSprite()??assetLookup.get(templateDrawing?.asset)):null;
  templateDrawing={shape,kind:shape==='edge'?'edges':'zones',points:[],asset:asset?.group!=null?asset.path:undefined};
  if(shape==='edge'&&kind==='backgrounds')$('itemsTab').click();
  pending=null;ghost=null;
  refreshTemplate();
}
function templatePoint(x,y){
  const {width,height}=level.background;
  return [x/width+.5,.5-y/height];
}
function templateDragPoints(g){
  const [u,v]=g.start,[x,y]=g.end;
  return templateDrawing.shape==='rect'?[[u,v],[x,v],[x,y],[u,y]]:[g.start,g.end];
}
function addTemplatePoint(x,y){
  const point=templatePoint(x,y);
  if(point.some(v=>v<0||v>1)){say('Bấm một điểm bên trong ảnh nền.');return;}
  templateDrawing.points.push(point);
  refreshTemplate();
}
function finishTemplate(){
  if(!templateDrawing)return;
  const {kind,points,asset}=templateDrawing;
  if(kind==='zones'&&!TidyGenerator.polygonValid(points)){
    if(templateDrawing.shape==='rect'){
      templateDrawing.points=[];refreshTemplate();say('Kéo rộng hơn để khoanh vùng đặt.');return;
    }
    say('Vùng cần ít nhất ba góc, có diện tích và các cạnh không cắt nhau. Hủy vẽ để thử lại.');return;
  }
  if(kind==='edges'&&Math.hypot(points[1][0]-points[0][0],points[1][1]-points[0][1])<.015){
    templateDrawing.points=[];refreshTemplate();say('Kéo một đường dài hơn để đặt mép vắt.');return;
  }
  templateDrawing=null;
  editTemplate(t=>t[kind].push(asset?{points,asset}:{points}));
  say(kind==='zones'?'Đã lưu vùng đặt cho nền này.':'Đã lưu mép vắt cho nền này.');
}
function drawTemplate(){
  const template=currentTemplate();
  const paths=[...template.zones.map((entry,i)=>({...entry,kind:'zones',label:`Vùng ${i+1}`})),
    ...template.edges.map((entry,i)=>({...entry,kind:'edges',label:`Mép ${i+1}`}))];
  if(templateDrawing?.points.length)paths.push({...templateDrawing,draft:true});
  if(templateDrawing&&drag?.type==='template'&&drag.moved)paths.push({...templateDrawing,points:templateDragPoints(drag),draft:true});
  for(const {kind,points,draft,shape,label,asset} of paths){
    const zone=kind==='zones';
    const positions=points.map(p=>screen(...TidyGenerator.toWorld(p,level.background)));
    ctx.save();ctx.strokeStyle=zone?'#228453':'#a6530a';ctx.fillStyle=zone?'#5bea9c38':'#a6530a';ctx.lineWidth=3;
    ctx.beginPath();
    positions.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    if(zone&&(!draft||shape==='rect')){ctx.closePath();ctx.fill();}
    if(draft)ctx.setLineDash([5,4]);
    ctx.stroke();
    ctx.fillStyle=ctx.strokeStyle;
    for(const [x,y] of positions){ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();}
    if(label){
      const [x,y]=positions[0];ctx.font='600 12px sans-serif';
      ctx.fillRect(x+5,y-20,ctx.measureText(label).width+10,19);
      ctx.fillStyle='#fff';ctx.fillText(label,x+10,y-6);
    }
    ctx.restore();
    if(draft&&!zone){
      const art=assetLookup.get(asset), size=art&&referenceSize(art,level.background), img=art&&getImage(asset);
      if(!size||!img.naturalWidth)continue;
      const frame=TidyGenerator.edgeFrame(points.map(point=>TidyGenerator.toWorld(point,level.background)));
      const {point,angle}=TidyGenerator.edgePose(frame,.5,size.h);
      const [x,y]=screen(...point),w=size.w*dims.s,h=size.h*dims.s;
      ctx.save();ctx.translate(x,y);ctx.rotate(-angle*Math.PI/180);ctx.globalAlpha=.65;
      ctx.drawImage(img,-w/2,-h/2,w,h);ctx.restore();
    }
  }
}

function generationNumber(id,description){
  const control=$(id), value=Number(control.value);
  if(!Number.isInteger(value)||value<Number(control.min)||value>Number(control.max))
    throw Error(`${description} phải từ ${control.min} đến ${control.max}.`);
  return value;
}
async function scatterPieces(snapshot, template, groups){
  const records=new Map();
  for(const id of groups){
    const available=catalog.items.filter(a=>a.group===id&&(inPalette(a)||gddItemPaths?.has(a.path)));
    for(let i=0;i<Math.min(12,available.length);i++){
      const index=i+Math.floor(Math.random()*(available.length-i));
      [available[i],available[index]]=[available[index],available[i]];
      const a=available[i];records.set(a.path,a);
    }
  }
  for(const {asset} of template.edges){const a=assetLookup.get(asset);if(a?.group!=null)records.set(asset,a);}
  const pieces=[];
  for(const a of records.values()){
    const size=await sizeFor(a,snapshot.background);
    const targetType=snapshot.items.find(i=>i.group===a.group)?.targetType??a.group;
    if(size?.w>0&&size?.h>0)pieces.push({asset:a.path,group:a.group,targetType,width:size.w,height:size.h});
  }
  if([...groups].some(id=>!pieces.some(p=>p.group===id)))throw Error('Có nhóm chưa có sprite để rải. Chọn lại nhóm đồ.');
  return pieces;
}
async function scatterReference(snapshot,groups){
  const capacity=doc=>doc.items.filter(it=>!groups.size||groups.has(it.group)).length;
  const valid=doc=>[...groups].every(group=>doc.items.some(it=>it.group===group));
  const pack=await readGddPack();
  const matching=pack.levels.filter(doc=>doc.background.asset===snapshot.background.asset&&valid(doc));
  if(!matching.length&&snapshot.items.length&&valid(snapshot))matching.push(snapshot);
  matching.sort((a,b)=>capacity(b)-capacity(a));
  if(!matching.length)throw Error('Chưa có bố cục mẫu cùng nền cho các nhóm này. Hãy khoanh vùng đặt hoặc đổi nhóm đồ.');
  return matching[0];
}
async function generate(scatterLayout){
  if(!canEdit()||generationBusy||templateDrawing||drag||(scatterLayout&&variantPreview))return;
  const target=level,snapshot=clone(level),before=JSON.stringify(level);
  try{
    const maxBox=generationNumber(scatterLayout?'scatterMaxBox':'maxBox','Sức chứa hộp');
    const difficulty=scatterLayout?undefined:$('boxDifficulty').value;
    let template,groups,count,layers,useZones,angleRange,stackBias,neatopia=false,drape=false,attempts=1;
    if(scatterLayout){
      template=clone(currentTemplate());
      count=generationNumber('scatterCount','Số món');
      layers=generationNumber('scatterLayers','Số lớp');
      attempts=Number($('scatterAttempts').value);
      neatopia=$('scatterBoxStyle').value==='neatopia';drape=$('autoDrape').checked&&!template.zones.length;
      angleRange=Number($('scatterAngle').value);stackBias=Number($('scatterStack').value);
      useZones=usesMarkedZones(template);
      groups=new Set(scatterGroups);
      if(useZones){
        if(!template.zones.length&&!template.edges.length)throw Error('Khoanh vùng đặt hoặc vẽ mép vắt trên nền trước.');
        if(!groups.size)for(const it of snapshot.items)groups.add(it.group);
        for(const edge of template.edges)groups.add(assetLookup.get(edge.asset)?.group);
        if(!groups.size)throw Error('Thêm ít nhất một nhóm đồ trước khi rải.');
      }
      if(groups.size>count||(useZones&&template.edges.length>count))throw Error('Tăng số món để đủ cho các nhóm và mép vắt đã chọn.');
    }else{
      if(!snapshot.items.length)throw Error('Đặt ít nhất một món đồ trước khi sinh hộp.');
      if(snapshot.boxes.length&&!confirm('Tạo lại hàng đợi hộp từ bố cục hiện tại? Có thể Hoàn tác sau khi sinh.'))return;
    }
    generationBusy=true;renderPanel();renderVariantPreview();renderSolveControls();$('play').disabled=true;
    say(scatterLayout?'Đang rải đồ và kiểm tra đường thắng…':'Đang sinh hộp và kiểm tra đường thắng…');
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const pieces=useZones?await scatterPieces(snapshot,template,groups):null;
    const reference=scatterLayout&&!useZones?await scatterReference(snapshot,groups):null;
    const rails=reference&&reference!==snapshot?window.TIDY_SURFACE_RAILS[reference.key]??[]:[];
    if(reference)await Promise.all([...new Set(reference.items.map(it=>it.asset))].map(getMask));
    const model=reference?TidyGenerator.learnLayout(reference,snapshot.background,rails,reference===snapshot?[]:[snapshot],{masks,zones:template.zones}):null;
    let result, error;
    let generated;
    for(let attempt=0;attempt<attempts&&!result;attempt++){
      try{
        if(useZones)snapshot.items=TidyGenerator.scatter(snapshot.background,template,pieces,{count,layers,angleRange,stackBias});
        if(model){
          generated=TidyGenerator.synthesize(snapshot.background,model,{count,layers,groups,neatopia,drape});
          snapshot.items=generated.items;
        }
        await Promise.all([...new Set(snapshot.items.map(i=>i.asset))].map(getMask));
        result=await TidyGenerator.boxesFromLayout(snapshot,masks,{maxBox,label,neatopia,difficulty});
        Offline.validate({...snapshot,boxes:result.boxes},true);
      }catch(e){error=e;result=null;}
    }
    if(level!==target||drag||JSON.stringify(level)!==before){say('Màn đã thay đổi trong lúc sinh. Bấm sinh lại để dùng bố cục mới.');return;}
    if(!result)throw error;
    const small=result.small?` · ${result.small} hộp dưới ${Math.min(3,maxBox)} món`:'';
    const verified=`${result.boxes.length} hộp · Đã kiểm tra đường thắng trong ${result.points.length} lượt${small}.`;
    if(scatterLayout){
      const doc=Offline.attachProof({...snapshot,boxes:result.boxes},result.order);
      const backgroundSource=useZones?'Vùng và mép đã đánh dấu':template.zones.length
        ? `Sinh mới trong ${template.zones.length} vùng đã vẽ`:`Sinh mới cùng nền · ${generated.draped} món vắt`;
      beginVariantPreview(target,{doc,description:`${backgroundSource} · ${count} món · ${verified}`},{generated:true});
      say('Bản sinh chưa áp dụng. Có thể Playtest hoặc xem lại màn gốc.');
    }else{
      patch(()=>{
        level.boxes=result.boxes;
        Offline.attachProof(level,result.order);
      });
      const actual=result.difficulty;
      const targetLabel=difficulty[0].toUpperCase()+difficulty.slice(1);
      const actualLabel=actual[0].toUpperCase()+actual.slice(1);
      say(`${verified} ${actual===difficulty?actualLabel:`Mục tiêu ${targetLabel}, bản gần nhất ${actualLabel}`} · Khay cao nhất ${result.peak}/5 · ${result.waits} lượt vào khay.`);
    }
  }catch(e){say(e.message);}
  finally{generationBusy=false;$('play').disabled=false;renderPanel();renderVariantPreview();renderSolveControls();}
}

function renderLayerStacks(layers){
  const stacks=new Map();
  for(const it of [...drawOrder()].reverse()){
    const key=layers.get(it.uid).stack;
    if(!stacks.has(key))stacks.set(key,[]);
    stacks.get(key).push(it);
  }
  const list=$('layers'),scroll=$('layerPanel').scrollTop;
  list.replaceChildren();
  let number=0;
  const singles=[];
  for(const [key,items] of stacks){
    if(items.length===1){singles.push(items[0]);continue;}
    const section=create('section',undefined,'layer-stack');
    section.dataset.stack=key;
    section.dataset.color=number%6;
    const stackNumber=++number;
    const header=create('label',undefined,'layer-stack-label layer-stack-header');
    const checkbox=create('input',undefined,'layer-check layer-stack-check');
    const selected=items.filter(it=>selection.has(it.uid)).length;
    section.classList.toggle('has-selection',selected>0);
    checkbox.type='checkbox';
    checkbox.checked=selected===items.length;
    checkbox.indeterminate=selected>0&&!checkbox.checked;
    checkbox.disabled=!canEdit();
    checkbox.setAttribute('aria-label',`Chọn tất cả ${items.length} món trong cụm ${stackNumber}`);
    checkbox.onchange=()=>{
      if(!canEdit())return;
      cancelPlacement();
      const next=new Set(selection);
      for(const it of items){
        if(checkbox.checked)next.add(it.uid);
        else next.delete(it.uid);
      }
      setSelection(next);
      list.querySelector(`[data-stack="${CSS.escape(key)}"] .layer-stack-check`)?.focus({preventScroll:true});
    };
    header.append(create('span',`Cụm ${stackNumber} · ${items.length} món`),checkbox);
    section.append(header,...items.map(it=>layerRow(it,layers.get(it.uid).depth)));
    list.append(section);
  }
  if(singles.length){
    const section=create('section',undefined,'layer-singles');
    section.append(create('div',`Đồ đứng riêng · ${singles.length} món`,'layer-stack-label'),
      ...singles.map(it=>layerRow(it,0)));
    list.append(section);
  }
  $('layerPanel').scrollTop=scroll;
  $('layerDragHelp').hidden=level.items.length<2||!canEdit();
}

function layerRow(it,depth){
  const row=btn('',e=>{
    if(!canEdit())return;
    cancelPlacement();selectItem(it.uid,e.shiftKey||e.ctrlKey||e.metaKey);
  },`X ${it.x} / Y ${it.y}`);
  const active=selection.has(it.uid);
  row.className='layer'+(active?' active':'');
  row.setAttribute('aria-pressed',String(active));
  row.dataset.uid=it.uid;
  if(level.items.length>1&&canEdit()){
    row.draggable=true;
    const handle=create('span','⠿','layer-grip');handle.setAttribute('aria-hidden','true');row.append(handle);
  }
  const art=assetLookup.get(it.asset),img=thumb(it.asset);img.draggable=false;
  const name=art?.displayName||art?.id||it.asset;
  row.append(img,create('span',name,'grow'),create('small',`L${depth}`));
  const entry=create('div',undefined,'layer-entry');
  entry.append(row,pickCheckbox(it,name,'layer-check',true));
  return entry;
}

function pickCheckbox(it,name,cls,restoreFocus=false){
  const checkbox=create('input',undefined,cls);
  checkbox.type='checkbox';checkbox.checked=selection.has(it.uid);checkbox.disabled=!canEdit();
  checkbox.dataset.pickUid=it.uid;
  checkbox.setAttribute('aria-label',`Chọn ${name}, lớp ${it.layer+1}`);
  checkbox.onchange=()=>{
    if(!canEdit())return;
    cancelPlacement();selectItem(it.uid,true);
    if(restoreFocus){
      $('layers').querySelector(`[data-pick-uid="${CSS.escape(it.uid)}"]`)?.focus({preventScroll:true});
    }
  };
  return checkbox;
}

function openLayerPicker(x,y){
  const stack=[...drawOrder()].reverse();
  const hits=stack.filter(it=>itemAt([it],x,y,masks));
  const candidates=hits.length?hits:stack.filter(it=>itemAt([it],x,y,boundsOnly));
  if(!candidates.length){say('Đặt con trỏ lên một món rồi Alt+bấm để chọn theo lớp.');return;}
  cancelPlacement();
  const rows=candidates.map(it=>{
    const art=assetLookup.get(it.asset),name=art?.displayName||art?.id||it.asset;
    const row=create('label',undefined,'layer-picker-row');
    row.append(pickCheckbox(it,name,'layer-check'),thumb(it.asset),create('span',name),create('small',`Lớp ${it.layer+1}`));
    return row;
  });
  $('layerPickerRows').replaceChildren(...rows);
  $('layerPicker').showModal();
}

function clearLayerDrop(){
  layerDrop?.row.classList.remove('drop-above','drop-below');
  layerDrop=null;
}
function positionInTargetStack(item,target){
  const bounds=itemBounds(target);
  const offsets=[[0,0],[-.20,0],[.20,0],[0,.20],[0,-.20],[-.20,.20],[.20,.20],[-.20,-.20],[.20,-.20]];
  for(const [u,v] of offsets){
    const x=target.x+u*(bounds.right-bounds.left),y=target.y+v*(bounds.top-bounds.bottom);
    const moved={...item,x,y};
    if(!validItemPosition(moved))continue;
    const overlap=stackLayers([moved,target],masks);
    if(overlap.get(moved.uid).stack===overlap.get(target.uid).stack)return moved;
  }
  return null;
}
function reorderLayerRow(sourceUid,targetUid,above){
  if(!canEdit()||drag||sourceUid===targetUid)return;
  const layers=layerView??stackLayers(editorItems(),masks);
  const source=layers.get(sourceUid),target=layers.get(targetUid);
  if(!source||!target)return;
  const sameStack=source.stack===target.stack;
  const order=drawOrder().filter(it=>!sameStack||layers.get(it.uid).stack===source.stack);
  const slots=order.map(it=>it.layer);
  const from=order.findIndex(it=>it.uid===sourceUid);
  const [moved]=order.splice(from,1);
  const to=order.findIndex(it=>it.uid===targetUid)+(above?1:0);
  const destination=sameStack?moved:positionInTargetStack(moved,order.find(it=>it.uid===targetUid));
  if(!destination){say('Món này không vừa vị trí của cụm đích.');return;}
  if(sameStack&&from===to)return;
  order.splice(to,0,moved);
  patch(()=>{
    moved.x=destination.x;moved.y=destination.y;
    order.forEach((it,i)=>{it.layer=slots[i];});
    if(!selection.has(sourceUid))selection=new Set([sourceUid]);
  });
}

function bindLayerDrag(){
  const list=$('layers');
  list.addEventListener('dragstart',event=>{
    const row=event.target.closest('.layer[draggable="true"]');
    if(!row||!canEdit()||drag){event.preventDefault();return;}
    draggedLayer=row;
    event.dataTransfer.setData('text/plain',row.dataset.uid);
    event.dataTransfer.effectAllowed='move';
    row.classList.add('dragged');
  });
  list.addEventListener('dragover',event=>{
    const row=event.target.closest('.layer');
    if(!draggedLayer||!row||row===draggedLayer){clearLayerDrop();return;}
    event.preventDefault();event.dataTransfer.dropEffect='move';
    const {top,height}=row.getBoundingClientRect();
    const above=event.clientY<top+height/2;
    if(layerDrop?.row===row&&layerDrop.above===above)return;
    clearLayerDrop();
    row.classList.add(above?'drop-above':'drop-below');
    layerDrop={row,above};
  });
  list.addEventListener('dragleave',event=>{
    if(!list.contains(event.relatedTarget))clearLayerDrop();
  });
  function finish(){
    clearLayerDrop();draggedLayer?.classList.remove('dragged');draggedLayer=null;
  }
  list.addEventListener('drop',event=>{
    if(!draggedLayer||!layerDrop)return;
    event.preventDefault();
    const from=draggedLayer.dataset.uid,{row,above}=layerDrop;
    finish();reorderLayerRow(from,row.dataset.uid,above);
  });
  list.addEventListener('dragend',finish);
}

function renderPanel(){
  if(!level)return;
  const it=item(),items=editorItems();$('summary').textContent=`${items.length} món · ${level.boxes.length} hộp`;
  const reference=level.reference,info=$('referenceInfo');
  info.hidden=reference?.source!=='tidy57';
  if(!info.hidden)info.textContent=`Tidy Room 57 · ${['Normal','Hard','Super Hard'][reference.difficulty]} · ${reference.timeLimit}s gốc`;
  $('fitAll').disabled=!items.length||!!game;
  for(const tab of inspectorTabs){
    const active=inspector===tab;
    $(`${tab}Panel`).hidden=!active;
    $(`${tab}Tab`).classList.toggle('active',active);
    $(`${tab}Tab`).setAttribute('aria-pressed',String(active));
  }
  if(inspector==='generate'){renderGenerator();return;}
  if(inspector==='json'){renderJson();return;}
  if(inspector==='layer'){
    const layers=layerView??(layerView=stackLayers(items,masks));
    const depth=Math.max(-1,...Array.from(layers.values(),entry=>entry.depth));
    $('stackDepth').textContent=depth<0?'':`Sâu nhất ${depth+1} lớp`;
    $('selectionEmpty').hidden=!!selection.size;$('itemFields').hidden=!it;$('itemFields').disabled=!canEdit();
    $('selectionActions').hidden=!selection.size;$('selectionActions').disabled=!canEdit();
    $('selectionCount').textContent=`Đã chọn ${selection.size} món`;
    $('groupTools').hidden=selection.size<2;
    if(it){
      $('itemTitle').textContent=assetLookup.get(it.asset)?.displayName||assetLookup.get(it.asset)?.id||it.asset;
      for(const k of ['x','y','angle','scaleX','scaleY'])$(k).value=it[k];
      groupSelect($('itemGroup'),it.group,true);
      const local=layers.get(it.uid);
      $('layerBack').disabled=!local.below;$('layerFront').disabled=!local.above;
    }else{
      const order=drawOrder();
      $('layerBack').disabled=!canStepSelection(order,-1);
      $('layerFront').disabled=!canStepSelection(order,1);
    }
    renderLayerStacks(layers);
  }else{
    $('rule').value=level.rule;$('rule').disabled=!!game;
    const orders=$('orders');orders.replaceChildren();
    const locked=lockedBoxCount();
    level.boxes.forEach((o,i)=>{
      const row=create('div',undefined,'sort-row'), count=create('input');count.type='number';count.min='1';count.max='3000';count.value=o.count;count.disabled=!!game||i<locked;
      row.dataset.boxIndex=i;
      row.draggable=!!canEdit()&&i>=locked&&level.boxes.length-locked>1;
      count.setAttribute('aria-label',`Sức chứa hộp ${i+1}`);count.onchange=()=>{const n=Math.max(1,Math.min(3000,Math.round(+count.value||1)));patch(()=>o.count=n);count.value=n;};
      const actions=create('div',undefined,'sort-actions'),up=btn('↑',()=>moveBox(i,-1),'Đưa hộp lên'),down=btn('↓',()=>moveBox(i,1),'Đưa hộp xuống'),del=btn('×',()=>patch(()=>level.boxes.splice(i,1)),'Bỏ hộp');
      up.disabled=!!game||i<=locked;down.disabled=!!game||i<locked||i===level.boxes.length-1;del.disabled=!!game||i<locked;actions.append(up,down,del);
      row.append(create('small',`⠿ ${i+1}`,'box-drag-grip'),create('span',o.label),count,actions);orders.append(row);
    });
    groupSelect($('groupOrder'),level.items[0]?.group,true,true);$('groupOrder').disabled=$('addBox').disabled=!!game;
    $('fillBoxes').disabled=$('maxBox').disabled=$('boxDifficulty').disabled=!!game||generationBusy||locked>0;
    const report=check(level);$('validation').classList.toggle('invalid',!report.ok);
    $('validation').textContent=report.ok?'Đủ chỗ cho từng nhóm. Có thể chơi thử hoặc xuất Unity.':!level.items.length?'Đặt đồ trước, sau đó tạo hộp.':report.deltas.map(x=>`${label(x.group)}: ${x.have} đồ / ${x.want} chỗ`).join(' · ');
  }
}
function renderBoxBalance(){
  const status=$('boxBalance'),trim=$('trimBoxes');
  status.hidden=!!game||(!level.items.length&&!level.boxes.length);
  if(status.hidden){trim.hidden=true;return;}
  const {deltas}=check(level);
  const hasExtraItems=deltas.some(({have,want})=>have>want);
  trim.hidden=!canEdit()||!deltas.some(({have,want})=>have<want);
  trim.disabled=!level.items.length||hasExtraItems||generationBusy||!!editorSolveJob||!!queueRepairJob;
  trim.title=!level.items.length?'Cần còn ít nhất một món trên màn.':hasExtraItems?
    'Xử lý các nhóm đang thừa đồ trước khi giảm ô hộp.':'Giảm ô hộp cho vừa số đồ còn lại và kiểm tra đường giải.';
  const names=new Map(level.boxes.map(box=>[box.group,box.label]));
  const parts=deltas.map(({group,have,want})=>{
    const shortage=have<want;
    const name=names.get(group)||label(group);
    return create('span',`${shortage?'Cần thêm':'Thừa'} ${Math.abs(have-want)} món · ${name} (${group})`,
      shortage?'balance-short':'balance-extra');
  });
  status.title=parts.map(part=>part.textContent).join('\n');
  if(!parts.length)parts.push(create('span','Đồ và hộp vừa đủ','balance-ok'));
  if(status.textContent!==parts.map(part=>part.textContent).join(''))status.replaceChildren(...parts);
}
function render(){
  if(!level)return;
  if(activateArtMasks())warmMasks();
  renderCoverageFocus();
  $('artSource').value=activeArtSource();
  layerView=null;editorOrder=null;selectionBounds=null;
  canvas.classList.toggle('play-mode',!!game);
  const originalHit=$('legacyHit');
  originalHit.hidden=getCoverageRule()!=='roomsort'||!/^gdd-redraw-\d{2}$/.test(level.key);
  if(originalHit.hidden||legacyHitActive&&!legacyHitGeometry(level))legacyHitActive=false;
  originalHit.disabled=!!game||playingLoad;
  originalHit.classList.toggle('active',legacyHitActive);
  originalHit.setAttribute('aria-pressed',String(legacyHitActive));
  $('hitArea').setAttribute('aria-pressed',String(showHitArea));
  $('hitArea').classList.toggle('active',showHitArea);
  if(!game||playHover?.game!==game)playHover=null;
  if(variantPreview?.boardMode==='draft')variantPreview.draft=level;
  const editable=!!canEdit();
  $('coverageAudit').disabled=!editable||!!variantPreview||!!editingPlaytest||!level.items.length;
  $('compareCoverRules').disabled=!editable||!!editingPlaytest||!level.items.length;
  $('title').disabled=!editable;
  $('editorMode').textContent=game?'02 / PLAYTEST':editingPlaytest?'02 / CHỈNH LEVEL PLAYTEST':variantPreview?(editable?'02 / CHỈNH BẢN NHÁP':'02 / XEM TRƯỚC'):'02 / XẾP LEVEL';
  $('play').textContent=game?'■ Dừng test':'▶ Playtest';
  $('playbar').hidden=!game&&!editingPlaytest;
  $('playControls').hidden=!game;$('playEditControls').hidden=!editingPlaytest;
  $('editPlay').disabled=!!variantPreview&&variantPreview.boardMode!=='draft';
  $('grid').hidden=!!game;$('toggleBoxes').hidden=!!game;
  $('editHelp').hidden=!!game;
  for(const k of ['new','library','openLevelFile','openLevelFolder'])$(k).disabled=!editable||!!variantPreview;
  renderFileButtons();
  for(const region of document.querySelectorAll('.assets :is(.asset-tabs,.filters,.asset-list,.pager,.sidebar-divider)'))
    region.inert=!!variantPreview&&!editable;
  for(const tab of ['layer','box'])$(`${tab}Panel`).inert=!!variantPreview&&!editable;
  $('generateTab').disabled=!!editingPlaytest;
  $('generatePanel').inert=!!variantPreview||!!editingPlaytest;
  renderVariantPreview();
  renderSolveControls();
  renderPlacement();
  if(!game){clearPlayMotion();$('finish').hidden=true;}
  syncBatch();renderBatch();renderPanel();
  if(game)renderPlay();
  else if(editingPlaytest)renderPlayHud(editingPlaytest.board,editingPlaytest.board);
  else renderBoxPreview();
  schedule();
}
function canStepSelection(order,offset){
  return order.some((it,i)=>selection.has(it.uid)&&order[i+offset]&&!selection.has(order[i+offset].uid));
}
function arrange(offset){
  if(!canEdit()||!selection.size)return;
  const it=item();
  if(!it){
    const order=drawOrder();
    if(!canStepSelection(order,offset))return;
    const rearranged=[...order],slots=order.map(it=>it.layer);
    // Sweep from the leading edge so each selected run crosses one unselected item.
    for(let i=0;i<rearranged.length-1;i++){
      const index=offset>0?rearranged.length-2-i:i+1;
      const adjacent=index+offset;
      if(selection.has(rearranged[index].uid)&&!selection.has(rearranged[adjacent].uid)){
        [rearranged[index],rearranged[adjacent]]=[rearranged[adjacent],rearranged[index]];
      }
    }
    patch(()=>rearranged.forEach((it,i)=>{it.layer=slots[i];}));
    return;
  }
  const layers=layerView??stackLayers(editorItems(),masks);
  const {above,below}=layers.get(it.uid);
  const neighbor=offset>0?above:below;
  if(!neighbor)return;
  const order=drawOrder().filter(other=>other!==it);
  order.splice(order.indexOf(neighbor)+(offset>0?1:0),0,it);
  const slots=drawOrder().map(other=>other.layer);
  patch(()=>order.forEach((other,index)=>{other.layer=editingPlaytest?slots[index]:index;}));
}
function moveBox(from,offset){
  const to=from+offset;
  if(!offset||from<lockedBoxCount()||from>=level.boxes.length||to<lockedBoxCount()||to>=level.boxes.length)return;
  patch(()=>{const [box]=level.boxes.splice(from,1);level.boxes.splice(to,0,box);});
}
function bindBoxDrag(list,horizontal){
  let source=null,marked=null;
  function clearMark(){marked?.classList.remove('box-drop-before','box-drop-after');marked=null;}
  function targetFor(event){
    const row=event.target.closest('[data-box-index]');
    if(!source||source.level!==level||!canEdit()||!row||!list.contains(row))return null;
    const index=Number(row.dataset.boxIndex);
    if(index===source.index)return null;
    const rect=row.getBoundingClientRect();
    const after=horizontal?event.clientX>=rect.left+rect.width/2:event.clientY>=rect.top+rect.height/2;
    return {row,index,after};
  }
  list.addEventListener('dragstart',event=>{
    const row=event.target.closest('[data-box-index]');
    if(!row?.draggable||!canEdit()||drag||event.target.closest('input')){event.preventDefault();return;}
    source={level,index:Number(row.dataset.boxIndex)};
    event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(source.index));
  });
  list.addEventListener('dragover',event=>{
    const target=targetFor(event);clearMark();
    if(!target)return;
    event.preventDefault();event.dataTransfer.dropEffect='move';
    marked=target.row;marked.classList.add(target.after?'box-drop-after':'box-drop-before');
  });
  list.addEventListener('dragleave',event=>{if(!list.contains(event.relatedTarget))clearMark();});
  list.addEventListener('drop',event=>{
    const target=targetFor(event);clearMark();
    if(!target)return;
    event.preventDefault();
    const from=source.index,to=target.index+Number(target.after)-Number(from<target.index);
    source=null;moveBox(from,to-from);
  });
  list.addEventListener('dragend',()=>{source=null;clearMark();});
}
function removeItem(){
  if(!canEdit()||drag||!chosen().length)return;
  const winningRoute=(!editingPlaytest&&matchesEditorSolve(solveFeedback)?solveFeedback.path:undefined)??batchWinningPath(level,batchPos);
  patch(()=>{level.items=level.items.filter(i=>!selection.has(i.uid));selection=new Set();});
  if(winningRoute)history.at(-1).winningRoute=winningRoute;
}
function cancelPlacement(){
  if(!pending&&!ghost)return;
  pending=null;ghost=null;renderPlacement();schedule();
}
function currentBounds(){
  if(!selection.size)return null;
  return selectionBounds??(selectionBounds=boundsOf(chosen()));
}
function boundsOf(items){
  const bounds={left:Infinity,right:-Infinity,bottom:Infinity,top:-Infinity};
  for(const it of items){
    const b=itemBounds(it);
    bounds.left=Math.min(bounds.left,b.left);bounds.right=Math.max(bounds.right,b.right);
    bounds.bottom=Math.min(bounds.bottom,b.bottom);bounds.top=Math.max(bounds.top,b.top);
  }
  return {...bounds,x:(bounds.left+bounds.right)/2,y:(bounds.top+bounds.bottom)/2};
}
function applyTransforms(items,projects){
  if(!items.length)return;
  if(!projects.every(validItemPosition)){say(coordinateMessage);return;}
  patch(()=>items.forEach((it,i)=>Object.assign(it,projects[i])));
}
function angleFor(degrees){return ROUND(((degrees+180)%360+360)%360-180);}
function rotateAround(it,pivot,angle){
  const dx=it.x-pivot.x,dy=it.y-pivot.y;
  const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return {...it,x:ROUND(pivot.x+dx*c-dy*s),y:ROUND(pivot.y+dx*s+dy*c),angle:angleFor(it.angle+angle)};
}
function turn(angle){
  const bounds=currentBounds();if(!bounds)return;
  const items=chosen();
  applyTransforms(items,items.map(it=>rotateAround(it,bounds,angle)));
}
function translate(it,dx,dy){return {...it,x:ROUND(it.x+dx),y:ROUND(it.y+dy)};}
function nudge(dx,dy){
  const items=chosen();applyTransforms(items,items.map(it=>translate(it,dx,dy)));
}
function scaleAround(it,pivot,factor){
  return {...it,x:ROUND(pivot.x+(it.x-pivot.x)*factor),y:ROUND(pivot.y+(it.y-pivot.y)*factor),
    scaleX:ROUND(it.scaleX*factor)||it.scaleX*factor,scaleY:ROUND(it.scaleY*factor)||it.scaleY*factor};
}
function scaleSelection(factor){
  const tools=currentBounds();if(!tools)return;
  const items=chosen();
  const projects=items.map(it=>scaleAround(it,tools,factor));
  if(projects.some(it=>[it.scaleX,it.scaleY].some(n=>Math.abs(n)<.0001||Math.abs(n)>1000)))return;
  applyTransforms(items,projects);
}
function focusSelection(){
  focusBounds(currentBounds());
}
function focusBounds(b){
  if(!b)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const s=makeTransform(w,h).s/view.zoom;
  const preview=unityPreviewFrame(w,h);
  const available=preview?.width??(showPortrait?Math.min(w,h*9/16):w);
  const zoom=Math.min(8,Math.max(.32,Math.min((available-32)/(b.right-b.left),((preview?.height??h)-82)/(b.top-b.bottom))/s));
  view={zoom,dx:-b.x*s*zoom,dy:b.y*s*zoom};
  schedule();
}
function flip(axis){
  const bounds=currentBounds();if(!bounds)return;
  const items=chosen(),key=axis==='x'?'scaleX':'scaleY';
  applyTransforms(items,items.map(it=>({...it,[axis]:ROUND(2*bounds[axis]-it[axis]),angle:angleFor(-it.angle),[key]:-it[key]})));
}
function align(key){
  const bounds=currentBounds();if(!bounds)return;
  const horizontal=['left','right','x'].includes(key);
  const items=chosen();
  applyTransforms(items,items.map(it=>{
    const b=key==='x'||key==='y'?it:itemBounds(it);
    const shift=bounds[key]-b[key];
    return horizontal?translate(it,shift,0):translate(it,0,shift);
  }));
}
function pasteItems(items,step=1){
  if(!canEdit()||drag||!items.length)return false;
  if(level.items.length+items.length>3000){say('Mỗi màn chứa tối đa 3000 món.');return false;}
  const bounds=boundsOf(items),m=20*step;
  const offsets=[[m,-m],[-m,-m],[m,m],[-m,m],[m,0],[-m,0],[0,m],[0,-m]];
  if(items===clipboard)offsets.push([-bounds.x,-bounds.y],[0,0]);
  let result;
  for(const [x,y] of offsets){
    const proposal=items.map(it=>translate(it,x,y));
    if(proposal.every(validItemPosition)){result=proposal;break;}
  }
  if(!result){say(coordinateMessage);return false;}
  patch(()=>{
    let layer=Math.max(-1,...level.items.map(i=>i.layer))+1;
    const added=[];
    for(const copy of result){
      const uid=newItemId(),same=level.items.find(i=>i.group===copy.group);
      const targetType=level.boxes.find(b=>b.group===copy.group)?.targetType??same?.targetType??copy.targetType;
      level.items.push({...copy,uid,layer:layer++,targetType});added.push(uid);
    }
    selection=new Set(added);
  });
  return true;
}
function duplicate(){
  pasteItems(sorted(chosen()));
}

function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw()});}
const unityBoxesVisible=()=>!!game&&showUnityBoxUI;
const unityPreviewActive=()=>showBoosterUI||unityBoxesVisible();
function unityPreviewFrame(w,h){
  return unityPreviewActive()?UnityBoosterHUD.frame(w,h,showPortrait?9/16:undefined):null;
}
function boosterLevelNumber(){
  const file=level.origin?.unityFilename??fileTargets.unity?.name;
  const fromFile=file?.match(/^Level_(\d+)/i);
  if(fromFile)return Number(fromFile[1]);
  if(batchPos>=0)return batchPos+1;
  const fromTitle=level.name.match(/^(?:level|lv\.?|màn|roomsort)[ _-]*(\d+)/i);
  return Number(fromTitle?.[1])||1;
}
function makeTransform(w,h){
  const b=level.background,preview=unityPreviewFrame(w,h);
  if(preview){
    const {s,dx,dy,zoom}=UnityBoosterHUD.camera(preview,b,view,!!game);
    return {w,h,s,cx:w/2+dx,cy:h/2+dy,zoom,preview};
  }
  const s=Math.min(Math.max(1,w-44)/b.width,Math.max(1,h-40)/b.height)*view.zoom;
  return {w,h,s,cx:w/2+view.dx,cy:h/2+view.dy,zoom:view.zoom,preview:null};
}
function boosterAt(x,y,preview=dims.preview){
  return UnityBoosterHUD.at(preview,boosterLevelNumber(),showBoosterBanner,x,y);
}
function previewHudHit(x,y,preview=dims.preview){
  const booster=showBoosterUI?boosterAt(x,y,preview):null;
  if(booster)return 'Booster '+booster.name;
  return unityBoxesVisible()?UnityBoxHUD.hit(preview,x,y):null;
}
function insidePreviewMap({preview},x,y){
  return !preview||(UnityBoosterHUD.contains(preview,x,y)&&
    (!(showBoosterUI&&showBoosterBanner)||y<preview.bottom-UnityBoosterHUD.bannerHeight*preview.scale));
}
const world=(x,y)=>[(x-dims.cx)/dims.s,(dims.cy-y)/dims.s];
const screen=(x,y)=>[dims.cx+x*dims.s,dims.cy-y*dims.s];
function drawPortrait(w,h){
  const preview=dims.preview;
  const portrait=preview??(showPortrait?UnityBoosterHUD.frame(w,h,9/16):null);
  if(!portrait)return;
  const {left:x,top:y,width,height}=portrait;
  ctx.save();
  ctx.fillStyle=game?(preview?'#17251d':'#17251db3'):'#182820a6';
  ctx.fillRect(0,0,x,h);ctx.fillRect(x+width,0,x,h);
  ctx.fillRect(x,0,width,y);ctx.fillRect(x,y+height,width,y);
  ctx.strokeStyle=game?'#eff8e5a0':'#d4f4dbb0';
  ctx.strokeRect(x+.5,y+.5,width,height);
  ctx.restore();
}
function rotationHandle(bounds){
  const [x,top]=screen(bounds.x,bounds.top),[,bottom]=screen(bounds.x,bounds.bottom);
  const above=top-23,below=bottom+23;
  const clearance=showBoxes&&level.boxes.length?66:12;
  return [x,above>=clearance?above:Math.min(dims.h-12,below)];
}
function resizeHandles(bounds){
  const {left,right,top,bottom}=bounds;
  return [[left,top,right,bottom,'nwse'],[right,top,left,bottom,'nesw'],
    [right,bottom,left,top,'nwse'],[left,bottom,right,top,'nesw']].map(([x,y,px,py,cursor])=>({
    point:screen(x,y),pivot:{x:px,y:py},cursor,
  }));
}
function rotationAt(bounds,sx,sy){
  if(!bounds||marqueeMode)return false;
  const [x,y]=rotationHandle(bounds);
  return Math.hypot(sx-x,sy-y)<=7;
}
function resizeAt(bounds,sx,sy){
  if(!bounds||marqueeMode)return null;
  return resizeHandles(bounds).filter(({point:[x,y]})=>Math.abs(sx-x)<=5&&Math.abs(sy-y)<=5)
    .sort((a,b)=>Math.hypot(sx-a.point[0],sy-a.point[1])-Math.hypot(sx-b.point[0],sy-b.point[1]))[0]??null;
}
function drawSelection(){
  if(!canEdit()||!selection.size||templateDrawing)return;
  const projected=drag?.projects;
  const bounds=projected?boundsOf([...projected.values()]):currentBounds();
  const [x,y]=screen(bounds.left,bounds.top),[right,bottom]=screen(bounds.right,bounds.bottom);
  const [hx,hy]=rotationHandle(bounds);
  ctx.save();ctx.strokeStyle=drag?.invalid?'#ffb05e':'#baf2cf';ctx.lineWidth=1.5;
  ctx.setLineDash([4,3]);ctx.strokeRect(x-2,y-2,right-x+4,bottom-y+4);ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(hx,hy<y?y-2:bottom+2);ctx.lineTo(hx,hy);ctx.stroke();
  ctx.beginPath();ctx.arc(hx,hy,6,0,Math.PI*2);ctx.fillStyle='#163b2e';ctx.fill();ctx.stroke();
  for(const {point:[cx,cy]} of resizeHandles(bounds)){
    ctx.fillRect(cx-4,cy-4,8,8);ctx.strokeRect(cx-4,cy-4,8,8);
  }
  const [px,py]=screen(bounds.x,bounds.y);
  ctx.beginPath();ctx.moveTo(px-4,py);ctx.lineTo(px+4,py);ctx.moveTo(px,py-4);ctx.lineTo(px,py+4);ctx.stroke();
  ctx.restore();
}
function drawHitAreas(items){
  const targets=!game&&selection.size?selection:new Set(hitProbe?[hitProbe]:[]);
  if(!showHitArea||!targets.size)return;
  const source=game?game.source:getCoverageRule()==='roomsort'
    ? (legacyHitActive?legacyHitGeometry(level):TidyGame.sourceGeometry(level)) : null;
  const sourceIndices=editingPlaytest&&source?new Map(sorted(level.items).map((it,index)=>[it.uid,index])):null;
  for(const [index,item] of items.entries()){
    if(!targets.has(item.uid)||game&&!game.room.has(index))continue;
    const it=drag?.projects?.get(item.uid)??item;
    const mask=masks.get(it.asset);
    const poly=!drag?.projects?.has(item.uid)&&source?.[sourceIndices?.get(item.uid)??index]?.poly;
    const {s}=dims,w=it.width*s,h=it.height*s;
    ctx.save();ctx.translate(...screen(it.x,it.y));ctx.rotate(-it.angle*Math.PI/180);ctx.scale(it.scaleX,it.scaleY);
    ctx.fillStyle='#41e5ef88';
    if(poly){
      ctx.beginPath();
      for(const [i,[x,y]] of poly.entries()){
        if(i===0)ctx.moveTo(x*s,-y*s);
        else ctx.lineTo(x*s,-y*s);
      }
      ctx.closePath();ctx.fill();
    }else if(mask){
      const cellW=w/mask.maskW,cellH=h/mask.maskH;
      ctx.beginPath();
      for(let row=0;row<mask.maskH;row++){
        let start=-1;
        for(let column=0;column<=mask.maskW;column++){
          if(column<mask.maskW&&mask.alpha[row*mask.maskW+column]){
            if(start<0)start=column;
          }else if(start>=0){
            ctx.rect(-w/2+start*cellW,-h/2+row*cellH,(column-start)*cellW,cellH);
            start=-1;
          }
        }
      }
      ctx.fill();
    }
    ctx.strokeStyle='#e8feff';ctx.lineWidth=1/Math.max(Math.abs(it.scaleX),Math.abs(it.scaleY));
    ctx.setLineDash([3,3]);ctx.strokeRect(-w/2,-h/2,w,h);
    ctx.restore();
  }
}
function draw(){
  if(!level)return;const w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio||1;
  if(coverageComparison&&!$('coverageComparison').hidden)drawCoverageComparison();
  if(ruleCoverage?.detail&&$('coverRulesDialog').open)drawRuleCoverage();
  if(!w||!h)return;
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  dims=makeTransform(w,h);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const {s,cx,cy}=dims,b=level.background,bg=getImage(b.asset);
  const x=cx-b.width*s/2,y=cy-b.height*s/2,bw=b.width*s,bh=b.height*s;
  ctx.fillStyle='#dfd4bc';ctx.fillRect(x,y,bw,bh);
  if(bg.complete&&bg.naturalWidth)ctx.drawImage(bg,x,y,bw,bh);
  ctx.strokeStyle='#ffffff6e';ctx.strokeRect(x,y,bw,bh);
  if(showGrid&&!game){
    ctx.save();ctx.beginPath();ctx.rect(x,y,bw,bh);ctx.clip();const n=s*100;
    if(n>=12){ctx.strokeStyle='#ffffff38';ctx.beginPath();for(let a=cx% n;a<w;a+=n){ctx.moveTo(a,0);ctx.lineTo(a,h)}for(let a=cy%n;a<h;a+=n){ctx.moveTo(0,a);ctx.lineTo(w,a)}ctx.stroke()}
    ctx.strokeStyle='#2e7a61cc';ctx.setLineDash([6,4]);ctx.beginPath();ctx.moveTo(cx,y);ctx.lineTo(cx,y+bh);ctx.moveTo(x,cy);ctx.lineTo(x+bw,cy);ctx.stroke();ctx.restore();
    ctx.fillStyle='#24634b';ctx.beginPath();ctx.arc(cx,cy,3.5,0,Math.PI*2);ctx.fill();
  }
  const items=game?game.items:drawOrder();
  const focusRoles=coverageFocus?.cluster.roles;
  const displayed=focusRoles&&!game
    ?items.filter(it=>!focusRoles.has(it.uid)).concat(items.filter(it=>focusRoles.has(it.uid)))
    :items;
  const queued=game&&playMotion?.game===game?new Set(playMotion.queue.filter(effect=>
    (effect.kind==='box'||effect.kind==='tray')&&effect.fromTray===undefined).map(effect=>effect.j)):null;
  const hintNow=performance.now();
  const activeBoxHint=canShowBoxHint()&&boxHint;
  const boxPulse=activeBoxHint?.pulse ? .5+.5*Math.cos((hintNow-activeBoxHint.at)*2*Math.PI/550) : 1;
  displayed.forEach((original,j)=>{
    const it=drag?.projects?.get(original.uid)??original;
    if(game&&!game.room.has(j)&&!queued?.has(j))return;let [px,py]=screen(it.x,it.y);
    if(flash?.uid===it.uid){const age=performance.now()-flash.at;if(age<280){px+=Math.sin(age/13)*4;schedule()}else flash=null;}
    const img=getImage(it.asset);ctx.save();ctx.translate(px,py);ctx.rotate(-it.angle*Math.PI/180);
    const boxMatch=activeBoxHint&&activeBoxHint.group===it.group&&(!game||game.room.has(j));
    const autoHint=game?.state==='playing'&&hintItem===j;
    const hintPulse=boxMatch ? boxPulse : autoHint ? .5+.5*Math.sin(hintNow/250) : 0;
    const hintScale=1+.08*hintPulse;
    ctx.scale(it.scaleX*hintScale,it.scaleY*hintScale);
    const iw=it.width*s,ih=it.height*s;
    const highlight=!game&&!editingPlaytest&&showBoxes&&selectedBox;
    if(highlight&&it.group!==highlight.group)ctx.globalAlpha=.32;
    if(highlight&&it.group===highlight.group){
      ctx.shadowColor='#fff29b';ctx.shadowBlur=11;
    }
    if(coverageFocus&&!game){
      const role=coverageFocus.cluster.roles.get(it.uid);
      ctx.globalAlpha=role?1:.13;
      if(role){
        ctx.shadowColor=coverageColors[role];
        ctx.shadowBlur=role==='target'?22:15;
      }
    }
    if(templateDrawing)ctx.globalAlpha=.20;
    if(boxMatch||autoHint){
      ctx.shadowColor='#fff46a';ctx.shadowBlur=boxMatch?24*hintPulse:12+12*hintPulse;
      if(autoHint||activeBoxHint.pulse)schedule();
    }
    const hover=game&&playHover?.game===game&&playHover.index===j&&game.canPick(j);
    if(hover&&!boxMatch&&!autoHint){ctx.shadowColor='#fff9bb';ctx.shadowBlur=12;}
    if(img.complete&&img.naturalWidth){
      ctx.drawImage(img,-iw/2,-ih/2,iw,ih);
      if(hover){ctx.shadowBlur=0;ctx.globalCompositeOperation='screen';ctx.globalAlpha=.20;ctx.drawImage(img,-iw/2,-ih/2,iw,ih);}
    }
    if(!game&&!templateDrawing&&selection.has(it.uid)&&selection.size>1){
      ctx.globalAlpha=1;ctx.shadowBlur=0;ctx.strokeStyle='#baf2cf';ctx.lineWidth=1/Math.max(Math.abs(it.scaleX),Math.abs(it.scaleY));
      ctx.strokeRect(-iw/2,-ih/2,iw,ih);
    }
    ctx.restore();
  });
  if(showHitArea&&!coverageFocus)drawHitAreas(items);
  drawPortrait(w,h);
  if(inspector==='generate'&&!game&&!variantPreview)drawTemplate();
  if(!coverageFocus)drawSelection();
  if(coverageFocus&&!game){
    for(const item of items){
      const role=coverageFocus.cluster.roles.get(item.uid);
      if(!role)continue;
      const it=drag?.projects?.get(item.uid)??item;
      const [px,py]=screen(it.x,it.y);
      ctx.save();
      ctx.fillStyle=coverageColors[role];ctx.strokeStyle='#26382d';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(px,py,role==='target'?6:4,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.restore();
    }
  }
  if(drag?.type==='marquee'&&drag.moved){
    const {sx,sy,ex,ey}=drag;
    ctx.fillStyle='#82edb13b';ctx.strokeStyle='#baf2cf';
    ctx.fillRect(sx,sy,ex-sx,ey-sy);ctx.strokeRect(sx,sy,ex-sx,ey-sy);
    const marked=marqueeSelection(drag);
    for(const it of items){
      if(!marked.has(it.uid))continue;
      const [px,py]=screen(it.x,it.y);
      ctx.beginPath();ctx.arc(px,py,3,0,Math.PI*2);ctx.fillStyle='#e3ffec';ctx.fill();ctx.strokeStyle='#21644d';ctx.stroke();
    }
  }
  const preview=paletteGesture?.moved?paletteGesture.a:pending;
  if(preview&&ghost&&!game&&!drag&&!templateDrawing&&kind==='items'){
    const img=getImage(preview.path);
    const [gx,gy]=screen(ghost.x,ghost.y);
    const d=referenceSize(preview,level.background);
    if(d&&validItemPosition(ghost)){
      if(img.naturalWidth){
        const w=d.w*s,h=d.h*s;
        ctx.save();ctx.globalAlpha=.65;ctx.drawImage(img,gx-w/2,gy-h/2,w,h);ctx.restore();
      }
      ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(gx,gy,8,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
  }
  if(dims.preview&&showBoosterUI)UnityBoosterHUD.draw(ctx,dims.preview,boosterLevelNumber(),showBoosterBanner,showHitArea,schedule);
  if(dims.preview&&unityBoxesVisible()){
    const hud=$('boardHud');
    UnityBoxHUD.place(hud,dims.preview);
    hud.classList.toggle('unity-hud-hits',showHitArea);
  }
  $('zoomText').textContent=`${Math.round((dims.preview?dims.s/dims.preview.scale:view.zoom)*100)}%`;
}
const pointer=e=>{const r=canvas.getBoundingClientRect();return {sx:e.clientX-r.left,sy:e.clientY-r.top};};
function pointForPlacement(e){
  const r=canvas.getBoundingClientRect(),d=makeTransform(r.width,r.height);
  const x=(e.clientX-r.left-d.cx)/d.s,y=(d.cy-e.clientY+r.top)/d.s;
  return e.shiftKey?{x:Math.round(x/25)*25,y:Math.round(y/25)*25}:{x:ROUND(x),y:ROUND(y)};
}
function overBoard(e){
  const r=canvas.getBoundingClientRect();
  return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom;
}
document.addEventListener('pointermove',e=>{
  const g=paletteGesture;if(!g||e.pointerId!==g.id)return;
  if(!g.moved&&Math.hypot(e.clientX-g.sx,e.clientY-g.sy)<5)return;
  if(!g.moved){g.moved=true;chooseArt(g.a);}
  ghost=overBoard(e)?pointForPlacement(e):null;
  schedule();
},true);
function endPalette(e,cancel=false){
  const g=paletteGesture;if(!g||e.pointerId!==g.id)return;
  paletteGesture=null;ghost=null;
  if(!g.moved)return;
  g.tile.suppressClick=true;
  pending=null;renderPlacement();schedule();
  if(!cancel&&g.target===level&&overBoard(e))place(pointForPlacement(e),g.a,g.target);
  else if(!cancel)say(canvasDropMessage);
}
document.addEventListener('pointerup',endPalette,true);
document.addEventListener('pointercancel',e=>endPalette(e,true),true);
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(!level||playingLoad||drag)return;
  canvas.focus({preventScroll:true});
  const {sx,sy}=pointer(e),[x,y]=world(sx,sy);
  const pan=e.button===1||e.button===2||(space&&e.button===0);
  if(game&&dims.preview){
    const hud=previewHudHit(sx,sy);
    if(hud||!insidePreviewMap(dims,sx,sy)){
      if(hud&&e.button===0&&!pan){
        const index=game.itemAt(x,y);
        const item=index===null?null:game.items[index];
        say(`${hud} nhận lượt bấm${item?` ngay trên ${coverageItemLabel(item)}`:''}.`);
        playHover=null;schedule();
      }
      return;
    }
  }
  if(pan){drag={type:'pan',sx,sy,dx:dims.cx-dims.w/2,dy:dims.cy-dims.h/2};canvas.classList.add('panning');}
  else if(e.button!==0)return;
  else if(game){tap(x,y);return;}
  else if(!canEdit())return;
  else if(templateDrawing){
    if(templateDrawing.shape==='polygon'){addTemplatePoint(x,y);return;}
    if(templateDrawing.shape==='edge'&&!templateDrawing.asset){say(templateInstructions());return;}
    const start=templatePoint(x,y);
    if(start.some(v=>v<0||v>1)){say('Bắt đầu kéo bên trong ảnh nền.');return;}
    drag={type:'template',sx,sy,start,end:start};
  }
  else{
    const bounds=currentBounds();
    const grabRotation=rotationAt(bounds,sx,sy);
    const resize=resizeAt(bounds,sx,sy);
    const stack=drawOrder(),exact=itemAt(stack,x,y,masks);
    const found=exact||itemAt(stack,x,y,boundsOnly);
    const placement=kind==='items'?pending:null;
    const multi=e.shiftKey||e.ctrlKey||e.metaKey;
    const toggle=e.ctrlKey||e.metaKey;
    if(e.altKey){
      e.preventDefault();openLayerPicker(x,y);return;
    }
    if(grabRotation&&!toggle){
      cancelPlacement();
      drag={type:'rotate',sx,sy,pivot:bounds,startAngle:Math.atan2(y-bounds.y,x-bounds.x),items:chosen()};
    }else if(resize&&!toggle){
      cancelPlacement();
      const {pivot,point,cursor}=resize,[px,py]=screen(pivot.x,pivot.y);
      const vx=point[0]-px,vy=point[1]-py,items=chosen();
      const scales=items.flatMap(it=>[Math.abs(it.scaleX),Math.abs(it.scaleY)]);
      drag={type:'resize',sx,sy,pivot,vx,vy,items,min:Math.max(.02,.0001/Math.min(...scales)),max:1000/Math.max(...scales)};
      canvas.dataset.resize=cursor;
    }else if(marqueeMode||toggle||e.shiftKey&&!selection.has(found?.uid)||(!found&&!placement)){
      cancelPlacement();
      drag={type:'marquee',sx,sy,ex:sx,ey:sy,base:multi?selection:new Set(),toggle,
        click:exact?.uid,clickToggle:multi};
    }else if(found){
      if(!selection.has(found.uid))selectItem(found.uid,false);
      drag={type:'move',sx,sy,anchor:found,items:chosen(),scale:dims.s,placement,toggle:e.shiftKey};
    }else drag={type:'place',placement};
  }
  drag.id=e.pointerId;
  canvas.setPointerCapture(e.pointerId);e.preventDefault();
});
function moveGesture(g,e,sx,sy){
  if(g.type==='pan'){view.dx=g.dx+sx-g.sx;view.dy=g.dy+sy-g.sy;return;}
  if(!g.moved&&Math.hypot(sx-g.sx,sy-g.sy)<(g.type==='marquee'?5:3))return;
  g.moved=true;
  if(g.type==='marquee'){g.ex=sx;g.ey=sy;return;}
  if(g.type==='template'){
    g.end=templatePoint(...world(sx,sy)).map(v=>Math.min(1,Math.max(0,v)));
    return;
  }
  if(!['move','rotate','resize'].includes(g.type))return;
  canvas.classList.add('transforming');
  cancelPlacement();
  let results;
  if(g.type==='rotate'){
    const [x,y]=world(sx,sy);
    let angle=angleFor((Math.atan2(y-g.pivot.y,x-g.pivot.x)-g.startAngle)*180/Math.PI);
    if(e.shiftKey)angle=Math.round(angle/15)*15;
    results=g.items.map(it=>rotateAround(it,g.pivot,angle));
  }else if(g.type==='resize'){
    let factor=1+((sx-g.sx)*g.vx+(sy-g.sy)*g.vy)/(g.vx*g.vx+g.vy*g.vy);
    if(e.shiftKey)factor=Math.round(factor*10)/10;
    factor=Math.min(g.max,Math.max(g.min,factor));
    results=g.items.map(it=>scaleAround(it,g.pivot,factor));
  }else{
    let dx=(sx-g.sx)/g.scale,dy=(g.sy-sy)/g.scale;
    if(e.shiftKey){
      dx=Math.round((g.anchor.x+dx)/25)*25-g.anchor.x;
      dy=Math.round((g.anchor.y+dy)/25)*25-g.anchor.y;
    }
    results=g.items.map(it=>translate(it,dx,dy));
  }
  g.invalid=results.some(it=>!validItemPosition(it));
  g.projects=new Map(results.map(it=>[it.uid,it]));
  if(results.length===1&&inspector==='layer'){
    for(const key of ['x','y','angle','scaleX','scaleY'])$(key).value=results[0][key];
  }
}
canvas.addEventListener('pointermove',e=>{
  if(!level)return;const {sx,sy}=pointer(e),[x,y]=world(sx,sy);$('coord').textContent=`X ${Math.round(x)} · Y ${Math.round(y)}`;
  if(!drag){
    if(showHitArea){
      const index=game?.itemAt(x,y);
      const items=game?game.items.filter((_,i)=>game.room.has(i)):drawOrder();
      const probe=(index!=null?game.items[index]:itemAt(items,x,y,masks)||itemAt(items,x,y,boundsOnly))?.uid??null;
      if(probe!==hitProbe){hitProbe=probe;schedule();}
    }
    if(game){
      if(dims.preview&&(!insidePreviewMap(dims,sx,sy)||previewHudHit(sx,sy))){
        if(playHover){playHover=null;schedule();}
      }else updatePlayHover(x,y);
      return;
    }
    if(pending&&kind==='items'&&!game){ghost=pointForPlacement(e);schedule();}
    const bounds=canEdit()&&!templateDrawing&&!e.ctrlKey&&!e.metaKey&&!e.altKey?currentBounds():null;
    const resize=resizeAt(bounds,sx,sy);
    if(resize)canvas.dataset.resize=resize.cursor;else delete canvas.dataset.resize;
    canvas.classList.toggle('rotate-ready',rotationAt(bounds,sx,sy));
    return;
  }
  if(drag.id!==e.pointerId)return;
  moveGesture(drag,e,sx,sy);
  schedule();
});
canvas.addEventListener('pointerleave',()=>{ghost=null;playHover=null;hitProbe=null;canvas.classList.remove('rotate-ready');if(drag?.type!=='resize')delete canvas.dataset.resize;schedule();});
function marqueeSelection(g){
  const next=new Set(g.base);
  const [ax,ay]=world(g.sx,g.sy),[bx,by]=world(g.ex,g.ey);
  const left=Math.min(ax,bx),right=Math.max(ax,bx),bottom=Math.min(ay,by),top=Math.max(ay,by);
  for(const it of editorItems()){
    if(it.x<left||it.x>right||it.y<bottom||it.y>top)continue;
    if(g.toggle&&next.has(it.uid))next.delete(it.uid);else next.add(it.uid);
  }
  return next;
}

function finishMarquee(g){
  if(g.moved){
    setSelection(marqueeSelection(g));
    if(marqueeMode)setMarquee(false);
  }else if(g.click)selectItem(g.click,g.clickToggle);
  else if(!g.clickToggle)setSelection([]);
}
function endDrag(e,cancel=false){
  const g=drag;
  if(!g||(e&&e.pointerId!==g.id))return;
  if(!cancel){const {sx,sy}=pointer(e);moveGesture(g,e,sx,sy);}
  drag=null;canvas.classList.remove('panning','transforming','rotate-ready');
  delete canvas.dataset.resize;
  if(canvas.hasPointerCapture(g.id))canvas.releasePointerCapture(g.id);
  if(!cancel&&g.type==='template'&&g.moved&&templateDrawing){
    templateDrawing.points=templateDragPoints(g);
    finishTemplate();
  }else if(!cancel&&['move','rotate','resize'].includes(g.type)&&g.moved){
    if(g.type==='move'&&!overBoard(e))say(canvasDropMessage);
    else applyTransforms(g.items,[...g.projects.values()]);
  }else if(!cancel&&g.type==='marquee'){
    finishMarquee(g);
  }else if(!cancel&&g.type==='move'){
    if(g.toggle)selectItem(g.anchor.uid,true);
    else if(g.placement&&overBoard(e)){ghost=null;place(pointForPlacement(e),g.placement,level);}
    else if(selection.size>1)selectItem(g.anchor.uid,false);
  }else if(!cancel&&g.placement&&overBoard(e)){
    ghost=null;place(pointForPlacement(e),g.placement,level);
  }
  if((cancel||g.invalid||g.type==='move'&&!overBoard(e))&&g.projects&&g.items.length===1){
    const original=g.items[0];
    for(const key of ['x','y','angle','scaleX','scaleY'])$(key).value=original[key];
  }
  renderSolveControls();
  schedule();
}
canvas.addEventListener('pointerup',e=>endDrag(e));canvas.addEventListener('pointercancel',e=>endDrag(e,true));
canvas.addEventListener('lostpointercapture',e=>endDrag(e,true));
canvas.addEventListener('wheel',e=>{
  if(!level)return;e.preventDefault();if(drag)return;
  const {sx,sy}=pointer(e),current=makeTransform(canvas.clientWidth,canvas.clientHeight);
  if(game&&current.preview&&(!insidePreviewMap(current,sx,sy)||previewHudHit(sx,sy,current.preview)))return;
  const x=(sx-current.cx)/current.s,y=(current.cy-sy)/current.s;
  view.zoom=Math.max(.32,Math.min(8,current.zoom*Math.exp(-e.deltaY*.0018)));
  const d=makeTransform(current.w,current.h);
  view.zoom=d.zoom;view.dx=sx-d.w/2-x*d.s;view.dy=sy-d.h/2+y*d.s;
  if(game&&d.preview){
    const clamped=UnityBoosterHUD.camera(d.preview,level.background,view,true);
    view.dx=clamped.dx;view.dy=clamped.dy;
  }
  schedule();
},{passive:false});
new ResizeObserver(schedule).observe($('viewport'));

function leavePlay(edit=false){
  if(playingLoad||generationBusy||drag||edit&&(!game||variantPreview&&variantPreview.boardMode!=='draft'))return;
  const wasEditing=!!editingPlaytest;
  editingPlaytest=edit?{board:game,pickedGroups:new Map(game.log.map(({j})=>{
    const {uid,group}=game.items[j];return [uid,group];
  }))}:null;
  clearHint();game=null;clearBotReplay();flash=null;
  if(edit){
    selection=new Set(editorItems().filter(it=>selection.has(it.uid)).map(it=>it.uid));
    if(variantPreview)variantPreview.editing=true;
    if(inspector==='generate'||inspector==='json')inspector='layer';
  }
  render();drawPalette();
  if(!edit&&wasEditing&&level.items.length)queueSolvabilityCheck();
  say(edit?'Check solvable sẽ kiểm tiếp từ lượt đang giữ. Bấm Tiếp tục Playtest để chơi tiếp.':'Đã về chế độ xếp đồ.');
}
function canContinuePlaytest(doc){
  const {board,pickedGroups}=editingPlaytest;
  return doc.items.filter(it=>pickedGroups.has(it.uid)&&pickedGroups.get(it.uid)===it.group).length===pickedGroups.size&&
    board.level.boxes.slice(0,lockedBoxCount()).every((box,i)=>doc.boxes[i]?.group===box.group&&doc.boxes[i].count===box.count);
}
async function startPlay(){
  if(!level||playingLoad||generationBusy||drag)return;
  if(game){leavePlay();return;}
  if(editingPlaytest&&!canContinuePlaytest(level)){
    say('Giữ nguyên đồ đã dọn và hộp đã mở để tiếp tục lượt hiện tại.');return;
  }
  if(!check(level).ok){templateDrawing=null;inspector='box';renderPlacement();renderPanel();say('Số chỗ trong hộp phải khớp số đồ của từng nhóm. Xem mục Hộp & luật.');return;}
  playingLoad=true;renderVariantPreview();renderSolveControls();say('Đang nạp viền sprite để playtest…');
  try{
    const target=level;await Promise.all([...new Set(level.items.map(i=>i.asset))].map(getMask));if(level!==target)return;
    pending=null;paletteGesture=null;ghost=null;templateDrawing=null;
    const doc=playtestDocument();
    const previous=editingPlaytest?.board;
    const next=makePlaytestBoard(doc,previous);
    if(previous?.moves){
      next.editCheckpoint={moves:next.moves,path:matchesEditorSolve(solveFeedback)?solveFeedback.path:undefined};
    }
    if(showUnityBoxUI&&!showBoosterUI&&!previous)view={zoom:1,dx:0,dy:0};
    game=next;editingPlaytest=null;playingLoad=false;resetHint();render();drawPalette();
    say(previous?`Đã tiếp tục Playtest ở lượt ${game.moves}.`:legacyHitActive?'Đang thử vùng chạm GDD gốc trên ảnh vẽ lại.':'Bấm đồ không bị đè để dọn. Có 2 hộp mở và 5 slot chờ.');
  }catch(e){say(e.message)}finally{playingLoad=false;renderVariantPreview();renderSolveControls();}
}
function boxCard(order,count,position){
  const editor=position!==undefined;
  const hintButton=!editor&&order&&canShowBoxHint();
  const card=create(editor||hintButton?'button':'div',undefined,'test-box'),icon=create('div',undefined,'box-art');
  if(!level.background.asset.startsWith('Art/RoomSortOffline/')&&catalog.ui.GP_Box0)
    icon.style.backgroundImage=`url("${assetURL(catalog.ui.GP_Box0)}")`;
  const it=order&&level.items.find(i=>i.group===order.group);
  if(it)icon.append(thumb(it.asset));
  const text=create('span');
  const amount=order?`${count}/${order.count}`:'';
  const suffix=position%100>=11&&position%100<=13?'th':(['th','st','nd','rd'][position%10]??'th');
  const caption=editor?`${position}${suffix} - ${order.count} ${order.count===1?'slot':'slots'}`:amount;
  text.append(create('strong',order?.label||'Đã xong'),create('span',caption,'box-amount'));
  if(order)card.title=order.label;
  if(editor){
    card.type='button';
    card.dataset.boxIndex=position-1;
    card.draggable=!!canEdit()&&level.boxes.length>1;
    icon.querySelector('img')?.setAttribute('draggable','false');
    card.onclick=()=>{
      selectedBox=selectedBox===order?null:order;
      renderBoxMatch();schedule();
    };
  }else if(hintButton){
    card.type='button';
    card.title=`Gợi ý đồ cho hộp ${order.label}`;
    card.disabled=!hintEnabled;
    icon.querySelector('img')?.setAttribute('draggable','false');
    card.onclick=()=>showBoxHint(order.group);
  }
  card.append(icon,text);
  return card;
}
function renderBoxMatch(){
  const message=$('boxMatch'),boxes=$('testBoxes');
  Array.from(boxes.children).forEach((card,i)=>card.setAttribute('aria-pressed',String(level.boxes[i]===selectedBox)));
  message.hidden=!selectedBox||boxes.hidden;
  if(message.hidden)return;
  const group=selectedBox.group;
  const have=level.items.filter(it=>it.group===group).length;
  const capacity=level.boxes.filter(box=>box.group===group).reduce((n,box)=>n+box.count,0);
  const prior=level.boxes.slice(0,level.boxes.indexOf(selectedBox))
    .filter(box=>box.group===group).reduce((n,box)=>n+box.count,0);
  const forBox=Math.min(selectedBox.count,Math.max(0,have-prior));
  const delta=have-capacity;
  const status=delta===0?'Vừa đủ':delta<0?`Thiếu ${-delta} món`:`Thừa ${delta} món`;
  message.classList.toggle('mismatch',delta!==0);
  message.textContent=`${selectedBox.label} · Hộp này ${forBox}/${selectedBox.count} món theo lượt · Cả nhóm ${have}/${capacity} món · ${status}`;
}
function renderBoxPreview(){
  $('boardHud').classList.remove('unity-box-hud');
  const boxes=$('testBoxes');
  const left=boxPreviewLevel===level?boxes.scrollLeft:0;
  boxPreviewLevel=level;
  if(!level.boxes.includes(selectedBox))selectedBox=null;
  boxes.hidden=!showBoxes||!level.boxes.length;$('testTray').hidden=true;
  boxes.classList.add('editor-boxes');
  boxes.setAttribute('aria-label','Thứ tự mở hộp');boxes.tabIndex=0;
  boxes.replaceChildren();
  if(!boxes.hidden){
    boxes.append(...level.boxes.map((order,i)=>boxCard(order,0,i+1)));
    boxes.scrollLeft=left;
  }
  renderBoxMatch();
}
function renderBotControls(){
  const planning=botJob?.game===game;
  const hasSteps=botReplay&&botReplay.index<botReplay.points.length;
  $('runBot').disabled=playingLoad||planning||!!autoBotJob;
  $('stepBot').hidden=!hasSteps;
  $('stepBot').disabled=playingLoad||!!autoBotJob;
  $('autoStepBot').disabled=playingLoad||!autoBotJob&&(planning||!!botReplay&&!hasSteps);
  $('autoStepBot').textContent=autoBotJob?'Dừng tự chạy':'Tự chạy bot';
  $('autoStepBot').setAttribute('aria-pressed',String(!!autoBotJob));
  scheduleAutoBot();
}
function renderPlay(){
  renderSolveControls();
  renderBotControls();
  if(playMotion?.game===game)return;
  clearPlayMotion();
  renderPlayHud(game);
  const done=$('finish');done.hidden=game.state==='playing';
  if(!done.hidden)done.replaceChildren(create('strong',game.state==='win'?'Đã dọn sạch!':'Hết chỗ trong khay'),create('div',`${game.moves} lượt · Khay cao nhất ${game.peak}/5`),btn('Chơi lại',restart));
}
function renderPlayHud({boxes:openBoxes,tray:waiting},board=game){
  const boxes=$('testBoxes'),tray=$('testTray');
  boxes.hidden=false;tray.hidden=false;
  $('boxMatch').hidden=true;
  boxes.classList.remove('editor-boxes');
  boxes.setAttribute('aria-label','Hộp đang mở');boxes.removeAttribute('tabindex');
  const unity=unityBoxesVisible();
  $('boardHud').classList.toggle('unity-box-hud',unity);
  if(unity){
    const orders=openBoxes.map(box=>({order:board.order(box),count:box.count}));
    UnityBoxHUD.render(boxes,tray,orders,waiting.map(index=>board.items[index]),board.items,thumb);
    return;
  }
  boxes.replaceChildren(...openBoxes.map(b=>{
    const order=board.order(b),card=boxCard(order,b.count);
    if(!order)card.classList.add('empty-box-slot');
    return card;
  }));
  tray.replaceChildren();
  for(let i=0;i<5;i++){const cell=create('div',undefined,'slot');cell.title=`Slot chờ ${i+1}`;
    if(!level.background.asset.startsWith('Art/RoomSortOffline/')&&catalog.ui.GP_Slot)cell.style.backgroundImage=`url("${assetURL(catalog.ui.GP_Slot)}")`;
    if(waiting[i]!==undefined)cell.append(thumb(board.items[waiting[i]].asset));tray.append(cell);
  }
}
function clearPlayMotion(){
  if(!playMotion)return;
  const motion=playMotion;playMotion=null;
  for(const anim of motion.animations)anim.cancel();
  motion.sprite?.remove();
}
function updatePlayHover(x,y){
  if(!game)return;
  const index=!space&&game.state==='playing'?game.itemAt(x,y):null;
  const next=index!==null&&game.canPick(index)?index:null;
  if((playHover?.game===game?playHover.index:null)!==next){
    playHover=next===null?null:{game,index:next};schedule();
  }
}
async function animatePlay(motion,element,frames,duration){
  if(!element?.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const speed=motion.queue.length>=5?.45:motion.queue.length>=2?.70:1;
  const anim=element.animate(frames,{duration:Math.round(duration*speed),fill:'forwards'});
  motion.animations.add(anim);
  try{await anim.finished;}catch{}finally{motion.animations.delete(anim);anim.cancel();}
}
function viewportCenter(element){
  const box=element.getBoundingClientRect(),view=$('viewport').getBoundingClientRect();
  return {x:box.left-view.left+box.width/2,y:box.top-view.top+box.height/2,w:box.width,h:box.height};
}
async function flyPlayItem(motion,effect,destination){
  if(!destination||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const it=motion.game.items[effect.j];
  const [x,y]=screen(it.x,it.y);
  const cell=$('testTray').children[effect.fromTray]?.firstElementChild;
  const start=cell?viewportCenter(cell):{x,y,w:Math.abs(it.width*it.scaleX*dims.s),h:Math.abs(it.height*it.scaleY*dims.s)};
  const end=viewportCenter(destination),arc=Math.min(48,Math.max(12,Math.abs(end.x-start.x)*.13));
  const size=Math.min(end.w/start.w,end.h/start.h,.82);
  const angle=cell?0:-it.angle;
  const flipX=cell?1:Math.sign(it.scaleX),flipY=cell?1:Math.sign(it.scaleY);
  const pose=(x,y,scale,angle)=>`translate(${x}px,${y}px) translate(-50%,-50%) rotate(${angle}deg) scale(${scale*flipX},${scale*flipY})`;
  const sprite=thumb(it.asset);sprite.className='play-flight';sprite.loading='eager';
  sprite.style.width=`${start.w}px`;sprite.style.height=`${start.h}px`;
  sprite.style.transform=pose(start.x,start.y,1,angle);
  if(cell)cell.style.visibility='hidden';
  motion.sprite=sprite;$('viewport').append(sprite);
  await animatePlay(motion,sprite,[
    {transform:pose(start.x,start.y,1,angle),opacity:1,easing:'cubic-bezier(.18,.5,.47,1)'},
    {offset:.48,transform:pose((start.x+end.x)/2,(start.y+end.y)/2-arc,Math.max(.58,size),angle*.4),opacity:1,easing:'ease-in'},
    {offset:.86,transform:pose(end.x,end.y,size,0),opacity:1},
    {transform:pose(end.x,end.y,size*.5,0),opacity:0},
  ],260);
  sprite.remove();motion.sprite=null;
}
async function runPlayMotion(motion){
  try{
    while(playMotion===motion&&motion.queue.length){
      const effect=motion.queue.shift();
      schedule();
      const box=$('testBoxes').children[effect.slot];
      if(effect.kind==='complete'){
        await animatePlay(motion,box,[{transform:'scale(1)'},{offset:.26,transform:'scale(1.09)'},
          {transform:'translateY(-20px) scale(.72)',opacity:0,easing:'ease-in'}],210);
        if(playMotion!==motion)return;
        motion.boxes[effect.slot]={index:effect.index,count:0};renderPlayHud(motion);
        if(effect.index>=0)await animatePlay(motion,$('testBoxes').children[effect.slot],
          [{transform:'translateY(-14px) scale(.88)',opacity:0},{transform:'scale(1.04)',opacity:1},{transform:'scale(1)',opacity:1}],155);
      }else{
        const destination=effect.kind==='box'?box?.querySelector('.box-art'):$('testTray').children[effect.slot];
        await flyPlayItem(motion,effect,destination);
        if(playMotion!==motion)return;
        if(effect.kind==='box'){
          motion.boxes[effect.slot].count=effect.count;
          if(effect.fromTray!==undefined)motion.tray.splice(effect.fromTray,1);
        }else motion.tray.push(effect.j);
        renderPlayHud(motion);
      }
    }
  }finally{
    if(playMotion===motion){clearPlayMotion();renderPlay();schedule();}
  }
}
function clearHint(){clearTimeout(hintTimer);hintTimer=null;hintItem=null;boxHint=null;}
function canShowBoxHint(){return !!editingPlaytest||game?.state==='playing';}
function showBoxHint(group){
  if(!hintEnabled||!canShowBoxHint())return;
  clearHint();
  boxHint={group,at:performance.now(),pulse:!matchMedia('(prefers-reduced-motion: reduce)').matches};
  hintTimer=setTimeout(()=>{resetHint();schedule();},1600);
  schedule();
}
function resetHint(){
  clearHint();
  if(!hintEnabled||!game||game.state!=='playing')return;
  const target=game;
  hintTimer=setTimeout(()=>{
    hintTimer=null;
    if(game!==target||!hintEnabled||target.state!=='playing')return;
    hintItem=[...target.room].find(i=>target.box(target.items[i].group)>=0&&target.pointFor(i))??null;
    schedule();
  },3000);
}
function restart(){if(!game||playingLoad)return;clearBotReplay();game=new Playtest(game.level,masks,game.coverageRule);flash=null;resetHint();renderPlay();schedule();say('Đã bắt đầu lại màn.');}
function playtestDocument(){
  const doc=clone(level),geometry=legacyHitActive&&legacyHitGeometry(level);
  if(geometry)doc.sourceGeometry={layout:TidyGame.layoutKey(doc.items),items:geometry};
  return doc;
}
function makePlaytestBoard(doc,previous){
  const board=new Playtest(doc,masks,previous?.coverageRule);
  if(previous?.moves)board.continueFrom(previous);
  return board;
}

function survivingWinningRoute(doc){
  const remaining=new Map(sorted(doc.items).map(({uid},i)=>[uid,i]));
  for(let i=history.length-1;i>=0;i--){
    const {level:before,winningRoute}=history[i];
    const path=winningRoute??Offline.proofRoute(before);
    if(!path)continue;
    const items=sorted(before.items);
    const mapped=path.map(index=>remaining.get(items[index]?.uid)).filter(index=>index!==undefined);
    if(mapped.length===doc.items.length)return mapped;
  }
}

async function trimBoxesToItems(){
  const button=$('trimBoxes');
  if(button.hidden||button.disabled||!canEdit()||drag||generationBusy||variantJob||busyImport)return;
  const context=level,key=solveKey(),playtest=editingPlaytest,previous=playtest?.board;
  const source=playtestDocument(),{deltas}=check(source);
  const candidates=TidyVariant.reducedBoxQueues(source.boxes,deltas,lockedBoxCount());
  if(!candidates.length||playtest&&!canContinuePlaytest(source)){
    say('Không đủ ô ở các hộp chưa mở để giảm. Hãy dừng Playtest rồi sửa từ đầu màn.');
    return;
  }
  const isCurrent=()=>level===context&&editingPlaytest===playtest&&canEdit()&&!drag&&solveKey()===key;
  const checkedPath=survivingWinningRoute(source);
  const checkBoard=async(board,path)=>TidySolvable.bestRoute(board,{path})??
    (await TidySolvable.analyze(board,isCurrent,{checkpoint:false,searchMs:2000}))?.selected;
  generationBusy=true;
  $('play').disabled=true;
  renderPanel();renderVariantPreview();renderSolveControls();
  say('Đang giảm ô hộp và kiểm tra đường giải…');
  let failure='';
  try{
    await Promise.all([...new Set(source.items.map(it=>it.asset))].map(getMask));
    let boxes,selected,reordered=false;
    for(const candidate of candidates){
      if(!isCurrent())return;
      const doc={...source,boxes:candidate};
      const solution=await checkBoard(makePlaytestBoard(doc),checkedPath);
      if(!isCurrent())return;
      if(!solution)continue;
      if(previous?.moves){
        const currentBoard=makePlaytestBoard(doc,previous);
        const continuation=await checkBoard(currentBoard,solution.route.path.filter(i=>currentBoard.room.has(i)));
        if(!continuation)continue;
      }
      boxes=candidate;selected=solution;
      break;
    }
    if(!selected&&!previous?.moves&&isCurrent()){
      const repaired=await TidyVariant.repairBoxQueue({...source,boxes:candidates[0]},masks,isCurrent);
      if(repaired){boxes=repaired.board.level.boxes;selected=repaired.selected;reordered=true;}
    }
    if(!isCurrent())return;
    if(!selected){
      failure='Chưa tìm được đường giải sau khi giảm ô hộp. Hàng đợi hộp chưa được cập nhật.';
      return;
    }
    Offline.validate({...source,boxes},true);
    const removed=source.boxes.length-boxes.length;
    const slots=deltas.reduce((total,row)=>total+row.want-row.have,0);
    patch(()=>{
      level.boxes=boxes;
      selectedBox=null;
      Offline.attachProof(level,selected.route.path);
    });
    say(`Đã giảm ${slots} ô${removed?` · Bỏ ${removed} hộp`:''}${reordered?' · Đã đổi thứ tự hộp':''} · ${winningRouteMessage(selected.proof)}.`);
  }catch(error){if(isCurrent())failure=error.message;}
  finally{
    generationBusy=false;
    $('play').disabled=false;
    renderPanel();renderVariantPreview();renderSolveControls();rescheduleBatchScan();
    if(failure){say(failure);showSolveError(failure);}
  }
}

const colliderLabel=(rule,source)=>rule==='unity'?'Unity hiện tại':source?'RoomSort · collider gốc':'RoomSort · viền ảnh 4,5%';

function solveKey(doc=level,legacy=legacyHitActive,rule=coverageSolveRule()){
  const order=sorted(doc.items);
  return JSON.stringify([TidyGame.layoutKey(order),order.map(it=>it.group),doc.boxes.map(box=>[box.group,box.count]),
    doc.rule,rule,legacy,!!TidyGame.sourceGeometry(doc)]);
}

const batchScanConfig=()=>JSON.stringify([getCoverageRule(),previewArtChoice,artRevision]);
const batchCheckStoreKey='batch-solvability';
const folderCheckStoreKey=key=>`folder-solvability:${key}`;
function currentBatchScan(){
  return batchScan&&batchScan.pack===batch&&batchScan.config===batchScanConfig()?batchScan:null;
}
function batchCacheSlot(index){
  return JSON.stringify([index,previewArtChoice,getCoverageRule()]);
}
function difficultyFields(difficulty){
  if(!difficulty)return {};
  const {score,trials,won,bestPeak,meanPeak,meanTray,meanHoldingRun,meanCrowdedRun}=difficulty;
  return {score,scoreVersion:TidyVariant.difficultyVersion,trials,won,bestPeak,meanPeak,meanTray,meanHoldingRun,meanCrowdedRun};
}
function hasCurrentDifficulty(result){
  return Number.isFinite(result?.score)&&result.scoreVersion===TidyVariant.difficultyVersion&&result.meanPeak!==undefined;
}
function restoreBatchCheck(scan,index){
  const doc=scan.pack.levels[index];
  const checked=scan.results.get(index),cached=scan.cache.get(batchCacheSlot(index));
  if(checked||cached){
    const key=batchSolveKey(doc);
    const match=checked?.key===key?checked:cached?.key===key?cached:null;
    if(match){
      scan.results.set(index,match);
      if((match.state==='solved'||match.state==='unsolved')&&!hasCurrentDifficulty(match))scan.pending.add(index);
      else scan.pending.delete(index);
      return;
    }
  }
  scan.results.delete(index);
  scan.pending.add(index);
}
function startBatchScan(restored,{recheck=false}={}){
  if(!batch.checkId){
    batch.checkId=newItemId();
    saveSoon();
  }
  const previous=batchScan?.pack.checkId===batch.checkId?batchScan.cache:null;
  const saved=restored?.id===batch.checkId&&restored.entries instanceof Map?restored.entries:null;
  const cache=recheck?new Map(previous):previous??saved??new Map();
  if(recheck){
    // Keep results for other art and cover settings, while making this pass start from scratch.
    for(const index of batch.levels.keys())cache.delete(batchCacheSlot(index));
    clearTimeout(solveTimer);solveTimer=null;queuedSolve=null;solveFeedback=null;botStall=null;
  }
  batchScan={pack:batch,config:batchScanConfig(),length:batch.levels.length,recheck,
    pending:new Set(),results:new Map(),cache};
  for(const index of batch.levels.keys())restoreBatchCheck(batchScan,index);
  if(batch.fromFolder&&!recheck&&batchScan.pending.size){
    batchScan.hydrating=true;
    void restoreFolderChecks(batchScan);
  }
  listedBatch=null;
  renderBatch();
  renderSolveControls();
  scheduleBatchScan();
}
async function restoreFolderChecks(scan){
  try{
    const db=await openStore;
    if(scan!==currentBatchScan())return;
    const store=db.transaction('draft','readonly').objectStore('draft');
    const cached=await Promise.all([...scan.pending].map(index=>{
      const key=batchSolveKey(scan.pack.levels[index]);
      return new Promise(resolve=>{
        const request=store.get(folderCheckStoreKey(key));
        request.onsuccess=()=>resolve({index,result:request.result});
        request.onerror=()=>resolve(null);
      });
    }));
    if(scan!==currentBatchScan())return;
    for(const entry of cached){
      if(!entry?.result||!scan.pending.has(entry.index))continue;
      const doc=scan.pack.levels[entry.index];
      if(entry.result.key!==batchSolveKey(doc))continue;
      scan.cache.set(batchCacheSlot(entry.index),entry.result);
      restoreBatchCheck(scan,entry.index);
    }
    listedBatch=null;
    renderBatch();
    if(matchesEditorSolve(queuedSolve)&&scan.results.has(batchPos))queueSolvabilityCheck();
    else renderSolveControls();
  }catch{}
  finally{
    scan.hydrating=false;
    if(scan===currentBatchScan())scheduleQueuedSolve();
    scheduleBatchScan();
  }
}
async function saveFolderCheck(result){
  try{
    const db=await openStore;
    db.transaction('draft','readwrite').objectStore('draft').put(result,folderCheckStoreKey(result.key));
  }catch{}
}
function saveBatchChecksSoon(){
  if(batchCheckSaveTimer!==null)return;
  batchCheckSaveTimer=setTimeout(async()=>{
    batchCheckSaveTimer=null;
    const scan=batchScan;
    if(!scan||scan.pack!==batch)return;
    try{
      const db=await openStore;
      if(scan.pack!==batch||scan.cache!==batchScan?.cache)return;
      db.transaction('draft','readwrite').objectStore('draft')
        .put({id:scan.pack.checkId,entries:scan.cache},batchCheckStoreKey);
    }catch{}
  },250);
}
function canAdvanceBatchScan(){
  const comparingArt=$('coverageDialog').open&&coverageReview;
  const comparingRules=$('coverRulesDialog').open&&ruleCoverage?.calculating;
  const coverageBusy=comparingRules||comparingArt&&(comparingArt.calculating||comparingArt.impactJob||
    comparingArt.repairJob||comparingArt.solutions?.some(column=>!column.done));
  return !game&&!playingLoad&&!editingPlaytest&&!generationBusy&&!variantJob&&!queueRepairJob&&!coverageBusy&&
    !editorSolveJob&&!matchesEditorSolve(queuedSolve)&&!drag&&!paletteGesture&&!busyImport&&
    !unityPackExporting&&!fileSaveBusy&&!levelCaptureJob;
}
function rescheduleBatchScan(){
  if(batchScanWake){
    clearTimeout(batchScanWake.timer);
    batchScanWake=null;
  }
  scheduleBatchScan();
}
function scheduleBatchScan(){
  const scan=currentBatchScan();
  if(batchScanWake||batchScanJob||scan?.hydrating||!scan?.pending.size)return;
  const wake=batchScanWake={};
  const advance=()=>{
    if(batchScanWake!==wake)return;
    batchScanWake=null;
    const scan=currentBatchScan();
    if(scan?.hydrating||!scan?.pending.size)return;
    if(canAdvanceBatchScan())void checkNextBatchLevel(scan);
    else scheduleBatchScan();
  };
  const ready=canAdvanceBatchScan();
  if(document.hidden&&ready)void TidySolvable.yieldToBrowser().then(advance);
  else wake.timer=setTimeout(advance,ready?24:200);
}
function recordBatchScanResult(scan,index,result){
  const previous=scan.results.get(index);
  if(result.key===previous?.key&&result.state===previous.state&&result.peak===previous.peak&&result.score==null)
    result={...previous,...result};
  scan.results.set(index,result);
  scan.pending.delete(index);
  if(result.state!=='error'){
    scan.cache.set(batchCacheSlot(index),result);
    saveBatchChecksSoon();
    if(scan.pack.fromFolder)void saveFolderCheck(result);
  }
  if(listedBatch!==batch)return;
  const select=$('batchLevel');
  updateBatchOption(select.options[index],batch.levels[index],index);
  if(index===batchPos)select.dataset.solveState=result.state;
  renderBatchScanProgress(index);
  if(index===batchPos)renderSolveControls();
}
function batchWinningPath(doc,index){
  const checked=currentBatchScan()?.results.get(index);
  return checked?.path&&checked.key===batchSolveKey(doc)?checked.path:undefined;
}
async function checkNextBatchLevel(scan){
  const index=scan.pending.has(batchPos)?batchPos:scan.pending.values().next().value;
  const doc=scan.pack.levels[index],mode=previewArtChoice,rule=getCoverageRule(),key=batchSolveKey(doc);
  const isCurrent=()=>scan===currentBatchScan()&&scan.pending.has(index)&&canAdvanceBatchScan();
  const canRecord=()=>isCurrent()&&key===batchSolveKey(scan.pack.levels[index]);
  batchScanJob=true;
  try{
    let result={key,state:'invalid'};
    if(check(doc).ok){
      const assets=[...new Set(doc.items.map(it=>it.asset))];
      const shapes=await Promise.all(assets.map(asset=>loadArtMask(asset,mode)));
      if(!canRecord())return;
      const board=new Playtest(doc,new Map(assets.map((asset,i)=>[asset,shapes[i]])),rule);
      const previous=scan.results.get(index);
      if(previous?.key===key&&(previous.state==='solved'||previous.state==='unsolved')){
        const proof=previous.state==='solved'?{peak:previous.peak}:undefined;
        const difficulty=await TidyVariant.scorePlaytest(board,proof,null,isCurrent);
        if(!difficulty)return;
        result={...previous,...difficultyFields(difficulty)};
      }else{
        const analysis=await TidySolvable.analyze(board,isCurrent,{checkpoint:false});
        if(!analysis)return;
        const selected=analysis.selected;
        const difficulty=await TidyVariant.scorePlaytest(board,selected?.proof,analysis,isCurrent);
        if(!difficulty)return;
        result={key,state:selected?'solved':'unsolved',peak:selected?.proof.peak,path:selected?.route.path,...difficultyFields(difficulty)};
      }
    }
    if(canRecord())recordBatchScanResult(scan,index,result);
  }catch{
    if(canRecord())recordBatchScanResult(scan,index,{key,state:'error'});
  }finally{
    batchScanJob=false;
    scheduleBatchScan();
  }
}
function recordBatchRoute(key,state,selected,difficulty){
  if(!batch||batchPos<0||variantPreview||legacyHitActive||editingPlaytest)return;
  const scan=currentBatchScan();
  if(scan){
    recordBatchScanResult(scan,batchPos,{key:batchSolveKey(level),state,peak:selected?.proof.peak,path:selected?.route.path,...difficultyFields(difficulty)});
    return;
  }
  if(state==='unsolved'){
    (batch.routeFailures??={})[batchPos]={key,rule:coverageSolveRule()};
  }else if(batch.routeFailures?.[batchPos]){
    delete batch.routeFailures[batchPos];
  }else{
    return;
  }
  renderBatch();
  saveSoon();
}

function matchesEditorSolve(entry){
  return !!entry&&level===entry.context&&(entry.playtest??null)===editingPlaytest&&solveKey()===entry.key;
}

function queueSolvabilityCheck(){
  clearTimeout(solveTimer);solveTimer=null;
  const entry={context:level,key:solveKey(),playtest:editingPlaytest};
  const cached=!editingPlaytest&&!variantPreview&&!legacyHitActive&&batchPos>=0&&currentBatchScan()?.results.get(batchPos);
  if(cached&&cached.state!=='error'&&cached.key===batchSolveKey(level)){
    queuedSolve=null;
    if(solveFeedback?.state==='pending')solveFeedback=null;
    restoreBatchCheck(currentBatchScan(),batchPos);
    scheduleBatchScan();
    renderSolveControls();
    return;
  }
  queuedSolve=entry;
  const moves=entry.playtest?.board.moves;
  const message=moves?`Chờ kiểm tra từ lượt ${moves+1}…`:'Chờ kiểm tra đường giải…';
  solveFeedback={...queuedSolve,state:'pending',message};
  renderSolveControls();
}

function canStartEditorSolve(){
  return level&&!game&&!playingLoad&&!generationBusy&&!editorSolveJob&&!queueRepairJob&&!drag&&!busyImport;
}

function scheduleQueuedSolve(){
  if(solveTimer!==null||currentBatchScan()?.hydrating||!canStartEditorSolve()||!matchesEditorSolve(queuedSolve))return;
  solveTimer=setTimeout(()=>{
    solveTimer=null;
    if(!currentBatchScan()?.hydrating&&canStartEditorSolve()&&matchesEditorSolve(queuedSolve))void checkSolvable(true);
  },200);
}

function currentBotStall(){
  if(!botStall)return null;
  if(game)return game.level===botStall.doc?botStall:null;
  return editingPlaytest===botStall.playtest&&level===botStall.level&&solveKey()===botStall.key?botStall:null;
}

function canSetCoverageRule(){
  return !game&&!playingLoad&&!generationBusy&&!variantJob&&!variantPreview&&!editingPlaytest&&!drag&&!busyImport&&!$('coverageDialog').open;
}
function renderCoverageRule(){
  const select=$('colliderRule'),note=$('colliderNote');
  select.value=getCoverageRule();
  select.disabled=!canSetCoverageRule();
  const approximated=select.value==='unity'?(level?.items.filter(it=>!masks.get(it.asset)?.artAlpha).length??0):0;
  note.hidden=approximated===0;
  if(approximated)note.textContent=`${approximated} món dùng viền catalog khi chưa có alpha PNG.`;
}
function renderSolveControls(){
  renderCoverageRule();
  renderFolderCheckButton();
  if(level)renderBoxBalance();
  const check=$('checkSolvable'),resume=$('resumeStalled');
  check.hidden=!!game;
  check.disabled=playingLoad||generationBusy||!!editorSolveJob||!!queueRepairJob;
  const moves=editingPlaytest?.board.moves??0;
  check.textContent=editorSolveJob?'Đang tìm đường giải…':moves?`Check từ lượt ${moves+1}`:'Check solvable';
  check.title=moves?'Giữ nguyên các lượt đã đi, khay chờ và hộp đang mở':'Tìm đường giải theo luật khay chờ đang chọn';
  const stall=currentBotStall();
  resume.hidden=!stall;
  resume.disabled=playingLoad||generationBusy||!!editorSolveJob||!!queueRepairJob||botJob?.game===game;
  if(stall)resume.title=`Dừng trước lượt ${(stall.start?.moves??0)+stall.points.length+1} · ${stall.reason}`;
  const status=$('solveStatus'),progress=$('openLevelProgress'),repair=$('repairCurrentQueue');
  const report=game?null:matchesEditorSolve(solveFeedback)?solveFeedback:batchSolveFeedback();
  $('solveReadout').hidden=!report;
  progress.hidden=!report||!canOpenLevelProgress();
  repair.hidden=report?.routeState!=='unsolved'||!canEdit()||!!editingPlaytest;
  repair.disabled=!canRepairQueue()||level.boxes.length<3;
  repair.textContent=queueRepairJob?.level===level?'Đang sửa…':'Sửa nhanh';
  repair.title=level?.boxes.length<3?'Cần ít nhất 3 hộp để thay đổi hàng đợi.':'Thử đổi thứ tự hộp của màn đang mở để tìm đường thắng.';
  if(report?.state!=='error')$('solvePopup').hidden=true;
  if(report){
    status.dataset.state=report.state;
    status.title=report.details??report.message;
    progress.title=`${status.title}\nBấm để xem Level Progress.`;
    if(status.textContent!==report.message)status.textContent=report.message;
  }
  scheduleQueuedSolve();
  renderQueueRepairControls();
}

function showSolveError(message){
  const popup=$('solvePopup');
  clearTimeout(solvePopupTimer);
  popup.textContent=message;
  popup.hidden=false;
  solvePopupTimer=setTimeout(()=>{popup.hidden=true;},4500);
}

function reportBotStall(result,board,context,key){
  const doc=board.level,start=board.moves?board.copy():null;
  botStall={...result.checkpoint,doc,start,level:context,key,playtest:editingPlaytest};
  const {points,reason}=botStall;
  return `Chưa tìm thấy đường giải. Bot đi được ${(start?.moves??0)+points.length}/${doc.items.length} lượt trước khi kẹt. ${reason}`;
}

const winningRouteMessage=({peak})=>`Có đường giải · Khay cao nhất ${peak}/5`;
const difficultyScoreLabel=score=>{
  const tier=TidyVariant.difficultyTier(score);
  return `${score.toLocaleString('vi-VN',{maximumFractionDigits:1})}/100${tier?` · ${tier.label}`:''}`;
};
const withDifficulty=(message,score)=>Number.isFinite(score)?`${message} · Độ khó ${difficultyScoreLabel(score)}`:message;
function trayPressureLabel({trials,meanTray,meanHoldingRun,meanCrowdedRun}){
  return `${trials??56} lượt bot · Khay trung bình ${meanTray.toLocaleString('vi-VN')} ô/lượt · Khay có đồ liên tục ${meanHoldingRun} lượt, từ 3 ô trở lên ${meanCrowdedRun} lượt (trung bình đoạn dài nhất).`;
}
function batchSolveFeedback(){
  const scan=!editingPlaytest&&!variantPreview&&!legacyHitActive&&currentBatchScan();
  if(!scan||batchPos<0)return null;
  const checked=scan.results.get(batchPos);
  if(checked&&checked.key===batchSolveKey(level)){
    const solved=checked.state==='solved';
    const current=hasCurrentDifficulty(checked);
    let message=withDifficulty(solved?winningRouteMessage(checked):batchRouteLabels[checked.state],current?checked.score:undefined);
    if(!current&&(solved||checked.state==='unsolved'))message+=' · Đang chấm độ khó…';
    const rule=colliderLabel(getCoverageRule(),TidyGame.sourceGeometry(level));
    return {state:solved?'success':'error',routeState:checked.state,message,
      details:current?`${message} · ${rule} · ${trayPressureLabel(checked)}`:`${message} · ${rule}`};
  }
  return {state:'pending',message:'Đang chờ kiểm tra đường giải…'};
}
async function checkSolvable(automatic=false){
  if(!canStartEditorSolve())return;
  const context=level,key=solveKey(),entry={context,key,playtest:editingPlaytest};
  const previous=entry.playtest?.board,moves=previous?.moves??0;
  const checkedPath=(matchesEditorSolve(solveFeedback)?solveFeedback.path:null)??
    (!entry.playtest&&!variantPreview&&!legacyHitActive?batchWinningPath(level,batchPos):undefined);
  if(matchesEditorSolve(queuedSolve)){
    clearTimeout(solveTimer);solveTimer=null;queuedSolve=null;
  }
  const showResult=(state,message,details=message,{popup=true,path,routeState}={})=>{
    solveFeedback={...entry,state,message,details,path,routeState};
    if(!automatic)say(details);
    renderSolveControls();
    if(state==='error'&&popup)showSolveError(message);
  };
  botStall=null;
  if(!check(level).ok){
    const message=level.items.length?'Kiểm tra chưa được · Đồ và hộp chưa khớp':'Kiểm tra chưa được · Màn chưa có đồ';
    recordBatchRoute(key,'invalid');
    showResult('error',message,message,{popup:!automatic});
    return;
  }
  const doc=playtestDocument();
  if(previous&&!canContinuePlaytest(doc)){
    const message='Giữ nguyên đồ đã dọn và hộp đã mở để kiểm tra tiếp từ lượt hiện tại.';
    showResult('error',message,message);
    return;
  }
  const isCurrent=()=>!game&&matchesEditorSolve(entry);
  editorSolveJob=true;
  showResult('pending',moves?`Đang kiểm tra tiếp từ lượt ${moves+1}…`:'Đang kiểm tra đường giải…',doc.rule==='strict'?'Đang kiểm tra · Đầy 5 slot chờ là thua…':
    'Đang kiểm tra · Đầy 5 slot chờ vẫn được lấy đồ vào hộp đang mở…');
  try{
    await Promise.all([...new Set(doc.items.map(it=>it.asset))].map(getMask));
    if(!isCurrent())return;
    const board=makePlaytestBoard(doc,previous);
    const result=await TidySolvable.analyze(board,isCurrent,{checkedPath});
    if(!result||!isCurrent())return;
    if(moves){
      if(result.selected){
        const {route,proof}=result.selected;
        const message=`Giải tiếp được từ lượt ${moves+1} · Khay cao nhất ${proof.peak}/5`;
        showResult('success',message,`${message} · Còn ${proof.points.length} lượt lấy đồ.`,{path:route.path});
      }else{
        showResult('error',`Chưa tìm được đường giải từ lượt ${moves+1}`,reportBotStall(result,board,context,key));
      }
      return;
    }
    const difficulty=await TidyVariant.scorePlaytest(board,result.selected?.proof,result,isCurrent);
    if(!difficulty||!isCurrent())return;
    recordBatchRoute(key,result.selected?'solved':'unsolved',result.selected,difficulty);
    if(result.selected){
      const {route,proof}=result.selected;
      const collider=colliderLabel(board.coverageRule,board.source);
      const message=withDifficulty(winningRouteMessage(proof),difficulty.score);
      const certainty=result.minimumPeak?'Đã xác nhận đỉnh khay tối thiểu.':'Đỉnh khay thấp nhất tìm được trong lượt kiểm tra.';
      showResult('success',message,
        `${message} · ${collider} · ${proof.points.length} lượt lấy đồ · ${proof.waits} lượt vào khay. ${certainty} ${trayPressureLabel(difficulty)}`,{path:route.path});
    }else{
      showResult('error',withDifficulty('Chưa tìm thấy đường giải',difficulty.score),
        `${reportBotStall(result,board,context,key)} ${trayPressureLabel(difficulty)}`,{routeState:'unsolved'});
    }
  }catch(error){if(isCurrent())showResult('error',error.message);}
  finally{
    editorSolveJob=null;
    // Resume a check interrupted by Playtest or by viewing the original draft.
    if(!queuedSolve&&!isCurrent()&&solveFeedback?.context===context&&solveFeedback.key===key&&solveFeedback.state==='pending'){
      queuedSolve=entry;
    }
    renderSolveControls();
  }
}

function stopAutoBot(){
  clearTimeout(autoBotJob?.timer);
  autoBotJob=null;
}
function clearBotReplay(){stopAutoBot();botReplay=null;}

function scheduleAutoBot(){
  const job=autoBotJob,replay=botReplay;
  if(!job||job.timer!==null||!game||!replay||replay.index>=replay.points.length||botJob||playMotion?.game===game)return;
  job.timer=setTimeout(()=>{
    job.timer=null;
    if(autoBotJob!==job||botReplay!==replay)return;
    if(!stepBot()){stopAutoBot();renderBotControls();}
  },180);
}

async function toggleAutoBot(){
  if(autoBotJob){stopAutoBot();renderBotControls();return;}
  if(!game||botJob)return;
  const job=autoBotJob={timer:null};
  if(!botReplay)await runBot();
  if(autoBotJob!==job)return;
  if(!botReplay||botReplay.index>=botReplay.points.length)stopAutoBot();
  renderBotControls();
}

async function runBot(){
  if(!game||playingLoad||botJob?.game===game)return;
  if(botReplay){
    say(botReplay.index<botReplay.points.length?
      `Bấm Bước bot để đi lượt ${botReplay.index+1}.`:'Bot đã đi hết đường giải. Nhấn Ctrl+Z để lùi một bước.');
    return;
  }
  const target=game,context=level,key=solveKey();
  if(target.editCheckpoint&&target.state!=='playing'){
    say('Lượt đang giữ đã kết thúc. Bấm Chơi lại nếu muốn giải từ đầu.');
    return;
  }
  const start=target.state==='playing'?target:new Playtest(target.level,masks,target.coverageRule);
  const replay={game:target,start,points:[],index:0,history:[]};
  const isCurrent=()=>game===target&&botReplay===replay;
  botJob=botReplay=replay;botStall=null;renderPlay();say('Đang phân tích đường gỡ các lớp đồ…');
  try{
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if(!isCurrent())return;
    const checkedPath=start.moves
      ?(start.editCheckpoint?.moves===start.moves?start.editCheckpoint.path:undefined)
      :(matchesEditorSolve(solveFeedback)?solveFeedback.path:null)??
        (!variantPreview&&!legacyHitActive?batchWinningPath(level,batchPos):undefined);
    const result=await TidySolvable.analyze(start,isCurrent,{sampleAll:true,checkedPath});
    if(!result||!isCurrent())return;
    if(!start.moves)recordBatchRoute(key,result.selected?'solved':'unsolved',result.selected);
    if(result.selected){
      const {route,proof}=result.selected;
      const recovery=result.model.recovery(route.path);
      replay.points=proof.points;
      const sensitivity=recovery.samples.length ? ` · Cứu được ${recovery.samples.filter(test=>test.recovered).length}/${recovery.samples.length} nước lệch đã thử` : '';
      const scope=start.moves?`từ lượt ${start.moves+1}, đỉnh khay của cả lần chơi`:'từ đầu màn, đỉnh khay';
      say(`${result.summary} · Đường thắng đã kiểm ${scope} ${proof.peak}/5 · ${colliderLabel(start.coverageRule,start.source)}${sensitivity}.`);
    }else say(reportBotStall(result,start,context,key));
  }catch(error){if(isCurrent())say(error.message);}
  finally{
    if(botJob===replay)botJob=null;
    if(isCurrent()){
      if(!replay.points.length)clearBotReplay();
      renderPlay();
    }
  }
}

function resumeStalled(){
  const stall=currentBotStall();
  if(!stall||playingLoad||generationBusy||drag)return;
  const resume=stall.start?.copy()??new Playtest(stall.doc,masks);
  for(const point of stall.points)resume.tapAt(...point);
  pending=null;paletteGesture=null;ghost=null;templateDrawing=null;
  if(stall.start?.moves)resume.editCheckpoint={moves:resume.moves};
  editingPlaytest=null;
  clearBotReplay();game=resume;flash=null;resetHint();render();
  say(`Đến lượt ${resume.moves+1}. ${stall.reason} Bạn có thể thử nước khác.`);
}
function stepBot(){
  const replay=botReplay;
  if(!game||!replay||replay.index>=replay.points.length)return false;
  if(!replay.index&&game!==replay.start){game=replay.start;flash=null;resetHint();renderPlay();}
  const before=game.progress();
  const [x,y]=replay.points[replay.index];
  const move=tap(x,y,true,true);
  if(move.kind!=='box'&&move.kind!=='tray')return false;
  replay.history.push(before);replay.index++;
  if(replay.index===replay.points.length)stopAutoBot();
  renderBotControls();
  return true;
}
function undoBotStep(){
  if(!game||!botReplay?.index)return false;
  stopAutoBot();
  clearPlayMotion();
  game.restoreProgress(botReplay.history.pop());
  botReplay.index--;
  flash=null;playHover=null;resetHint();renderPlay();schedule();
  say(`Đã hoàn tác lượt bot ${botReplay.index+1}.`);
  return true;
}
function tap(x,y,bot=false,animate=!bot){
  if(!game||playingLoad)return;
  playHover=null;
  if(playMotion?.game!==game||!animate)clearPlayMotion();
  const effects=animate?[]:undefined;
  const before=effects&&!playMotion?{game,boxes:game.boxes.map(b=>({...b})),tray:[...game.tray],queue:[],animations:new Set()}:null;
  const r=game.tapAt(x,y,effects);
  if(!bot&&(r.kind==='box'||r.kind==='tray'))clearBotReplay();
  if(effects?.length){
    if(before)playMotion=before;
    playMotion.queue.push(...effects);
    if(before)void runPlayMotion(before);
  }
  if(r.kind==='box'||r.kind==='tray')resetHint();
  if(r.kind==='blocked'){flash={uid:game.items[r.j].uid,at:performance.now()};say('Món này đang bị đè. Dọn món phía trên trước.');}
  else if(r.kind==='full')say('Khay đầy. Hãy lấy món vào thẳng hộp đang mở.');
  else if(r.kind==='box'||r.kind==='tray')say(`${game.room.size} món trên nền · ${game.tray.length}/5 slot chờ · ${game.delivered}/${game.items.length} đã vào hộp.`);
  renderPlay();schedule();
  return r;
}

function openReport(){
  if(!batch)return;const fail=batch.rejected||[],warnings=batch.levels.flatMap(l=>(l.origin?.warnings||[]).map(w=>({file:l.name,error:w})));
  $('reportSummary').textContent=`${batch.levels.length} màn nhập được · ${fail.length} lỗi đọc · ${warnings.length} lưu ý`;
  $('reportRows').replaceChildren(...[...fail,...warnings].map(r=>create('div',`${r.file}${r.level?' · '+r.level:''}: ${r.error}`,'report-row')));
  $('reportDialog').showModal();
}
async function importPack(job,status=$('importStatus'),targets={}){
  if(busyImport||variantJob||variantPreview||game||playingLoad)return;busyImport=true;status.textContent='Đang chuyển level và kiểm tra asset…';
  renderFileButtons();
  for(const k of ['allRoom','allHappy','allGdd','allGddUpdated','allGddRedraw','allTidy','allRoomNew','chooseFiles','chooseLevelFolder'])$(k).disabled=true;
  try{
    const p=await job();
    if(!p.levels.length){
      const first=p.rejected.slice(0,3).map(x=>`${x.file}: ${x.error}`).join('\n');status.textContent=`Không nhập được màn nào.\n${first}`;
      if(p.rejected.length){const b=btn('Tải báo cáo lỗi',()=>download('import-report.json',p));status.append(document.createElement('br'),b);}return;
    }
    const artWarning=await preflightLiveArt(p.levels);
    batch=p;batchFileTargets=Array.isArray(targets)?targets:[targets];$('batchLevel').replaceChildren();openLevel(clone(p.levels[0]),0);drawPalette();$('loadDialog').close();
    startBatchScan();
    status.hidden=status===$('jsonImportStatus');
    say(`Đã nhập ${p.levels.length} màn${p.rejected.length?` · ${p.rejected.length} lỗi` : ''}. ${artWarning??'Chọn màn ở hàng phía trên.'}`);
    if(p.rejected.length)openReport();
  }catch(e){status.textContent=e.message;}finally{
    busyImport=false;renderSolveControls();renderFileButtons();
    for(const k of ['allGdd','allGddUpdated','allGddRedraw','allTidy','allRoomNew','chooseFiles','chooseLevelFolder'])$(k).disabled=false;
    $('allRoom').disabled=!Offline.sources.roomsort.length;$('allHappy').disabled=!Offline.sources.happy.length;
  }
}
function source(kind,key=''){return importPack(()=>Offline.library(kind,key));}
async function readBundledPack(filename,variable,key){
    const script=document.createElement('script');
    const encoded=await new Promise((resolve,reject)=>{
      script.src=`./data/${filename}`;
      script.onload=()=>{
        const payload=window[variable];
        delete window[variable];
        script.remove();
        if(payload)resolve(payload);
        else reject(Error('File dữ liệu chưa có nội dung.'));
      };
      script.onerror=()=>{
        script.remove();
        reject(Error(`Không mở được data/${filename}. Kiểm tra thư mục data của tool.`));
      };
      document.head.append(script);
    });
    const binary=atob(encoded);
    const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    const pack=await Offline.importFiles([new File([bytes],`${key}.json.gz`)],'auto');
    pack.key=key;
    return pack;
}
const gddBundle=['gdd-137.js','TIDY_GDD_PACK_GZIP','roomsort-tidy57-gdd-137'];
const gddUpdatedBundle=['gdd-updated-first-10.js','TIDY_GDD_UPDATED_GZIP','gdd-updated-first-10'];
const tidyBundle=['tidy57-100.js','TIDY_TIDY57_PACK_GZIP','tidy57-original-100'];
const roomNewBundle=['roomsort-new-160.js','TIDY_ROOMSORT_NEW_PACK_GZIP','roomsort-new-v24'];
let gddPackRequest;
function readGddPack(){
  return gddPackRequest??=readBundledPack(...gddBundle).catch(error=>{gddPackRequest=null;throw error;});
}
const openGddPack=()=>importPack(async()=>clone(await readGddPack()));
async function readGddUpdatedPack(){
  const [original,updated]=await Promise.all([readGddPack(),readBundledPack(...gddUpdatedBundle)]);
  if(original.levels.length!==137||updated.levels.length!==10||updated.rejected.length)
    throw Error('Bộ GDD cập nhật cần đủ 10 màn đã chỉnh và 127 màn tiếp theo.');
  return {key:gddUpdatedKey,levels:[...updated.levels,...original.levels.slice(10)],rejected:[]};
}
async function readGddRedrawPack(){
  const source=await readGddPack();
  const replacements=new Map(catalog.items.filter(row=>row.family==='gdd-redraw')
    .flatMap(row=>row.replaces.map(asset=>[asset,row.path])));
  if(!replacements.size)throw Error('Thiếu catalog ảnh vẽ lại.');
  const backgrounds=new Map(catalog.backgrounds.filter(row=>row.family==='gdd-redraw')
    .map(row=>[row.replaces,row.path]));
  const levels=source.levels.slice(0,10).map((original,i)=>{
    const doc=clone(original);
    const replacement=backgrounds.get(doc.background.asset);
    if(!replacement)throw Error(`Thiếu nền vẽ lại của GDD level ${i+1}.`);
    // Match the original canvas coordinates even when the new texture has a different aspect ratio.
    doc.background.asset=replacement;
    doc.key=`gdd-redraw-${String(i+1).padStart(2,'0')}`;
    for(const it of doc.items)it.asset=replacements.get(it.asset)??it.asset;
    // The replacement PNGs use the same canvas size. Tap and overlap now use their own masks.
    delete doc.sourceGeometry;
    delete doc.verifiedProof;
    const oldGeometry=TidyGame.sourceGeometry(original);
    if(oldGeometry)redrawLegacy.set(doc.key,{layout:TidyGame.layoutKey(doc.items),geometry:oldGeometry});
    return Offline.validate(doc,true);
  });
  return {key:redrawPackKey,levels,rejected:[]};
}
function legacyHitGeometry(doc){
  const legacy=redrawLegacy.get(doc.key);
  return legacy?.layout===TidyGame.layoutKey(doc.items)?legacy.geometry:null;
}

const coverageColors={target:'#6be0fa',added:'#ff866b',removed:'#83eba7'};
const coverageChangeLabels={added:'Che thêm',removed:'Mất che'};
function coverageItemLabel(it,layers){
  const asset=assetLookup.get(it.asset);
  const depth=layers?.get(it.uid)?.depth;
  const name=asset?.displayName??asset?.id??it.asset;
  return depth===undefined?name:`${name} (lớp ${depth})`;
}
const coverageMembers=key=>key.split(',').map(Number);
function coverageArtMasks(doc,mode){
  const assets=new Set(doc.items.map(item=>item.asset));
  return new Map([...assets].map(asset=>[asset,liveArt?.mask(asset,mode)?.shape??Offline.previewShape(asset,mode)??catalogMask(asset)]));
}
async function coveragePngMasks(docs,mode){
  const assets=new Set(docs.flatMap(doc=>doc.items.map(item=>item.asset)));
  return new Map(await Promise.all([...assets].map(async asset=>{
    const base=catalogMask(asset),png=liveArt?.mask(asset,mode)?.shape??await Offline.previewUnityShape(asset,mode);
    const mask=png?{...base,...png,artAlpha:true}:{...base,unityPixels:UnityCoverage.forSprite(undefined,base)};
    return [asset,mask];
  })));
}
const coverageAuditRule=review=>review.rule;
const coverageAuditLabel=review=>review.solutionMode==='unity-art'?'Unity hiện tại · Hai bộ PNG':review.solutionMode==='unity'?'Đối chiếu Unity Android':colliderLabel(review.rule);
function coverageAuditMasks(review,doc,art){
  if(review.solutionMode==='unity')return review.importedMasks;
  if(review.solutionMode==='unity-art')return art==='original'?review.oldUnityMasks:review.newUnityMasks;
  if(doc===review.original)return review.oldMasks;
  if(doc===review.current)return review.newMasks;
  return coverageArtMasks(doc,art);
}
function coveragePlaytest(review,doc,art){
  return new Playtest({...doc,sourceGeometry:null},coverageAuditMasks(review,doc,art),coverageAuditRule(review));
}

function coverageChanges(row){
  const changes=['added','removed'].flatMap(kind=>row[kind].map(key=>({kind,key,indices:coverageMembers(key)})));
  if(changes.length)return changes;
  const kind=row.after.blocked?'added':'removed';
  const profile=kind==='added'?row.after:row.before;
  return [{kind,indices:profile.contributors??[]}];
}
const coverageItems=review=>[...sorted(review.current.items),...(review.audit.removed??[])];
const coverageReviewLabel=(review,it)=>coverageItemLabel(it,review.currentLayers.has(it.uid)?review.currentLayers:review.oldLayers);
const coverageImpactKey=(row,change)=>`${row.index}:${change.kind}:${change.key??''}`;
function visibleCoverageChanges(review,row){
  return coverageChanges(row).map((change,index)=>({change,index,evidence:review.impact?.evidence.get(coverageImpactKey(row,change))}))
    .filter(({evidence})=>!review.impactOnly||evidence);
}

function coverageCluster(review,row,change){
  const items=coverageItems(review),target=items[row.index];
  const blockers=change.indices.map(i=>items[i]),ids=new Set([target.uid,...blockers.map(it=>it.uid)]);
  return {
    before:sorted(review.original.items).filter(it=>ids.has(it.uid)),after:sorted(review.current.items).filter(it=>ids.has(it.uid)),
    target,roles:new Map([[target.uid,'target'],...blockers.map(it=>[it.uid,change.kind])]),
  };
}
function coverageOverlay(items,targetUid,shapes,rule,checkMasks){
  const targetIndex=items.findIndex(it=>it.uid===targetUid),target=items[targetIndex];
  const {coverGeometry,boundsOverlap,opaquePoints,artCover,bitCount,coverThreshold}=TidyGame;
  const mask=shapes.get(target.asset),upperItems=items.slice(targetIndex+1);
  if(rule==='unity'){
    const unityShape=it=>coverGeometry(it,checkMasks.get(it.asset),rule);
    const lower=unityShape(target),points=UnityCoverage.worldSamples(lower),hitPoints=new Set();
    let best=null,bestRatio=0,blocked=false;
    for(const it of upperItems){
      const upper=unityShape(it);
      if(!boundsOverlap(lower,upper))continue;
      const result=UnityCoverage.measure(lower,upper);
      for(const p of points)if(UnityCoverage.hits(upper,...p))hitPoints.add(p);
      for(const p of UnityCoverage.worldSamples(upper))if(UnityCoverage.hits(lower,...p))hitPoints.add(p);
      const ratio=Math.max(result.lowHits/result.lowRequired,result.highHits/result.highRequired,
        (result.lowHits+result.highHits)/result.combinedRequired);
      if(ratio>bestRatio){best=result;bestRatio=ratio;}
      blocked=blocked||result.covered;
    }
    return {target,mask,hitPoints,best,blocked};
  }
  const lower=coverGeometry(target,mask,rule),points=opaquePoints(lower);
  const combined=new Uint32Array(Math.ceil(points.length/32));
  for(const it of upperItems){
    const upper=coverGeometry(it,shapes.get(it.asset),rule);
    const overlap=boundsOverlap(lower,upper)&&artCover(points,upper);
    if(overlap)for(let i=0;i<combined.length;i++)combined[i]|=overlap.bits[i];
  }
  const count=combined.reduce((sum,bits)=>sum+bitCount(bits),0);
  const ratio=count/Math.max(1,points.length);
  let index=0;
  const covered=mask.alpha.map(opaque=>{
    if(!opaque)return 0;
    const i=index++;
    return (combined[i>>>5]>>>(i&31))&1;
  });
  return {target,mask,covered,ratio,blocked:ratio>=coverThreshold};
}

function drawCoverageOverlay(context,overlay,point,scale){
  const {target,mask,covered,poly}=overlay,{maskW:cols,maskH:rows,alpha}=mask;
  const w=target.width*scale,h=target.height*scale,dx=w/cols,dy=h/rows;
  const outline=new Path2D(),overlap=new Path2D();
  if(poly){
    for(const [i,[x,y]] of poly.entries()){
      if(i)outline.lineTo(x*scale,-y*scale);
      else outline.moveTo(x*scale,-y*scale);
    }
    outline.closePath();
  }else for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const index=y*cols+x;
    if(!alpha[index])continue;
    const left=x*dx-w/2,top=y*dy-h/2,right=left+dx,bottom=top+dy;
    if(covered?.[index])overlap.rect(left,top,dx,dy);
    if(!x||!alpha[index-1]){outline.moveTo(left,top);outline.lineTo(left,bottom);}
    if(x===cols-1||!alpha[index+1]){outline.moveTo(right,top);outline.lineTo(right,bottom);}
    if(!y||!alpha[index-cols]){outline.moveTo(left,top);outline.lineTo(right,top);}
    if(y===rows-1||!alpha[index+cols]){outline.moveTo(left,bottom);outline.lineTo(right,bottom);}
  }
  context.save();
  context.translate(...point(target));context.rotate(-target.angle*Math.PI/180);context.scale(target.scaleX,target.scaleY);
  context.fillStyle='#ffb454b8';context.fill(overlap);
  context.lineWidth=3;context.lineCap='round';context.strokeStyle='#173433';context.stroke(outline);
  context.lineWidth=1.6;context.strokeStyle='#8bfff6';context.stroke(outline);
  context.restore();
  if(overlay.hitPoints?.size){
    const markers=new Path2D();
    for(const [x,y] of overlay.hitPoints){
      const [px,py]=point({x,y});
      markers.moveTo(px+2.5,py);
      markers.arc(px,py,2.5,0,Math.PI*2);
    }
    context.fillStyle='#ffbf71';context.fill(markers);
    context.strokeStyle='#563316';context.lineWidth=1;context.stroke(markers);
  }
}

function drawCoverageComparison(){
  const {cluster:{before,after},overlays}=coverageComparison;
  const bounds=boundsOf([...before,...after]);
  for(const [id,items,mode,overlay] of [
    ['coverageBefore',before,'original',overlays.before],['coverageAfter',after,'new',overlays.after],
  ]){
    drawCoveragePane($(id),items,mode,overlay,bounds);
  }
}
function drawCoveragePane(pane,items,art,overlay,bounds,tap){
  const context=pane.getContext('2d');
  const scale=Math.min((pane.width-34)/Math.max(1,bounds.right-bounds.left),(pane.height-30)/Math.max(1,bounds.top-bounds.bottom));
  const point=it=>[pane.width/2+(it.x-bounds.x)*scale,pane.height/2-(it.y-bounds.y)*scale];
  context.clearRect(0,0,pane.width,pane.height);
  for(const it of items){
    const img=getImage(it.asset,art);
    if(!img.complete||!img.naturalWidth)continue;
    const w=it.width*scale,h=it.height*scale;
    context.save();
    context.translate(...point(it));context.rotate(-it.angle*Math.PI/180);context.scale(it.scaleX,it.scaleY);
    context.drawImage(img,-w/2,-h/2,w,h);
    context.restore();
  }
  drawCoverageOverlay(context,overlay,point,scale);
  if(tap){
    const [x,y]=point({x:tap[0],y:tap[1]});
    context.beginPath();context.arc(x,y,5,0,Math.PI*2);
    context.fillStyle='#69e59e';context.fill();
    context.strokeStyle='#183d2d';context.lineWidth=2;context.stroke();
  }
}

const ruleCoverStatus={blocked:'Bị chặn',clickable:'Bấm được','no-point':'Chưa tìm thấy điểm bấm'};
const ruleCoverItemLabel=row=>`${coverageItemLabel(row.item)} · #${row.index+1}`;
function drawRuleCoverage(){
  const {art,detail:{row,items,bounds,unityOverlay,roomOverlay}}=ruleCoverage;
  drawCoveragePane($('coverRulesUnity'),items,art,unityOverlay,bounds,row.unity.point);
  drawCoveragePane($('coverRulesRoom'),items,art,roomOverlay,bounds,row.roomsort.point);
}
function selectRuleCoverage(review,row){
  $('coverRulesDetail').hidden=!row;
  review.detail=null;
  if(!row)return;
  const items=[row.item,...row.upper.map(index=>review.unity.items[index])];
  const unityOverlay=coverageOverlay(items,row.item.uid,review.masks,'unity',review.masks);
  const roomSource=review.room.source;
  const roomOverlay=roomSource?{target:row.item,mask:review.masks.get(row.item.asset),
    poly:roomSource[row.index].poly,ratio:TidyCoverage.sourceCoverRatio(review.room,row.index)}:
    coverageOverlay(items,row.item.uid,review.masks,'roomsort',review.masks);
  review.detail={row,items,unityOverlay,roomOverlay,bounds:boundsOf(items)};
  $('coverRulesItem').textContent=ruleCoverItemLabel(row);
  for(const [id,result] of [['coverRulesUnityState',row.unity],['coverRulesRoomState',row.roomsort]]){
    const badge=$(id);
    badge.textContent=ruleCoverStatus[result.state];
    badge.dataset.ruleState=result.state;
    badge.dataset.blocked=String(result.state==='blocked');
  }
  const best=unityOverlay.best;
  $('coverRulesUnityNote').textContent=best?
    `Cặp trùng nhiều nhất · Dưới ${best.lowHits}/${best.lowRequired} · Trên ${best.highHits}/${best.highRequired} · Tổng ${best.lowHits+best.highHits}/${best.combinedRequired}`:
    'Không có điểm mẫu alpha trùng.';
  const ratio=(roomOverlay.ratio*100).toLocaleString('vi-VN',{maximumFractionDigits:2});
  $('coverRulesRoomNote').textContent=`${roomSource?'Viền RoomSort đi cùng level · ':'Vùng che gộp '}${ratio}% · Ngưỡng 4,5%`;
  for(const button of $('coverRulesRows').querySelectorAll('button')){
    const selected=Number(button.dataset.itemIndex)===row.index;
    button.setAttribute('aria-pressed',String(selected));
    button.classList.toggle('active',selected);
  }
  schedule();
}
function renderRuleCoverage(review,preferred=review.detail?.row.item.uid){
  const differing=review.rows.filter(row=>row.unity.state!==row.roomsort.state);
  const rows=$('coverRulesAll').checked?review.rows:differing;
  $('coverRulesStatus').textContent=!review.rows.length?'Không có món nào có khung ảnh chồng lên nhau.':differing.length?
    `${differing.length} món có kết quả khác nhau · ${rows.length} món đang hiện.`:
    'Hai luật cho cùng kết quả ở các món đang chồng.';
  $('coverRulesList').hidden=!rows.length;
  const body=$('coverRulesRows');
  body.replaceChildren();
  for(const row of rows){
    const line=body.insertRow(),cell=create('th');
    cell.scope='row';
    const button=btn(ruleCoverItemLabel(row),()=>selectRuleCoverage(review,row));
    button.dataset.itemIndex=row.index;
    cell.append(button);line.append(cell);
    for(const state of [row.unity.state,row.roomsort.state]){
      const data=line.insertCell();
      data.textContent=ruleCoverStatus[state];
      data.dataset.ruleState=state;
    }
  }
  selectRuleCoverage(review,rows.find(row=>row.item.uid===preferred)??rows[0]);
}
async function openRuleCoverage(){
  if(!canEdit()||editingPlaytest||drag||generationBusy||!level.items.length)return;
  const context=level,key=solveKey(),art=activeArtSource(),doc=playtestDocument();
  const dialog=$('coverRulesDialog'),review=ruleCoverage={context,art,calculating:true};
  $('coverRulesContext').textContent=`${art==='new'?'Art mới':'Art gốc'} · Cùng bố cục, trước lượt đầu tiên.`;
  $('coverRulesStatus').textContent='Đang đối chiếu hai luật che…';
  $('coverRulesAll').checked=false;$('coverRulesAll').disabled=true;
  $('coverRulesList').hidden=true;$('coverRulesDetail').hidden=true;
  dialog.showModal();
  try{
    const assets=[...new Set(doc.items.map(it=>it.asset))];
    const shapes=await Promise.all(assets.map(asset=>loadArtMask(asset,art)));
    await TidySolvable.yieldToBrowser();
    if(!dialog.open||ruleCoverage!==review||!matchesEditorSolve({context,key}))return;
    review.masks=new Map(assets.map((asset,index)=>[asset,shapes[index]]));
    review.unity=new Playtest(doc,review.masks,'unity');
    review.room=new Playtest(doc,review.masks,'roomsort');
    review.rows=TidyCoverage.compareRules(review.unity,review.room);
    const picked=review.rows.find(row=>row.item.uid===item()?.uid);
    $('coverRulesAll').disabled=false;
    if(picked&&picked.unity.state===picked.roomsort.state)$('coverRulesAll').checked=true;
    renderRuleCoverage(review,picked?.item.uid);
  }catch(error){
    if(ruleCoverage===review)$('coverRulesStatus').textContent=error.message;
  }finally{
    review.calculating=false;
    rescheduleBatchScan();
  }
}
function coveragePairNote(profile,change,rule){
  if(!change.key)return profile.blocked?'Bị nhiều món cùng che':'Bấm được';
  if(profile.relations.has(change.key))return change.indices.length>1?'Các món cùng che':'Món này che';
  if([...profile.relations].some(key=>coverageMembers(key).every(i=>change.indices.includes(i))))return 'Che bởi một phần nhóm';
  if(profile.limited&&change.indices.length>=3)return 'Cần kiểm tra độ che';
  return rule==='unity'?'Chưa đủ điểm trùng':'Chưa đủ ngưỡng che';
}
function selectCoverageComparison(review,row,changeIndex=0){
  const listed=row?visibleCoverageChanges(review,row):[];
  const selected=listed.find(entry=>entry.index===changeIndex)??listed[0];
  if(!selected)row=null;
  $('coverageComparison').hidden=!row;
  if(!row){coverageComparison=null;return;}
  const {change,index,evidence}=selected;
  const cluster=coverageCluster(review,row,change),targetUid=cluster.target.uid,rule=coverageAuditRule(review);
  const overlays={before:coverageOverlay(cluster.before,targetUid,review.oldMasks,rule,
      coverageAuditMasks(review,review.original,'original')),
    after:coverageOverlay(cluster.after,targetUid,review.newMasks,rule,coverageAuditMasks(review,review.current,'new'))};
  const options=$('coverageChangeRows'),sameRow=coverageComparison?.row===row;
  options.hidden=listed.length<2;
  coverageComparison={review,row,changeIndex:index,cluster,overlays};
  const items=coverageItems(review);
  const changeLabel=change=>change.indices.map(i=>coverageReviewLabel(review,items[i])).join(' + ')||'Nhiều món cùng che';
  if(!sameRow){
    options.replaceChildren();
    for(const kind of ['added','removed']){
      const group=create('div',undefined,'coverage-change-group');
      const buttons=create('div',undefined,'coverage-change-options');
      for(const entry of listed){
        if(entry.change.kind!==kind)continue;
        const button=btn(changeLabel(entry.change),()=>selectCoverageComparison(review,row,entry.index));
        button.dataset.changeIndex=entry.index;
        buttons.append(button);
      }
      if(buttons.childElementCount){
        group.append(create('strong',coverageChangeLabels[kind],`coverage-${kind}`),buttons);
        options.append(group);
      }
    }
  }
  for(const button of options.querySelectorAll('button')){
    const active=Number(button.dataset.changeIndex)===index;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  $('coverageComparisonTitle').textContent=`Món bị che · ${coverageReviewLabel(review,cluster.target)}`;
  $('coveragePairName').textContent=`${coverageChangeLabels[change.kind]} · ${changeLabel(change)}`;
  $('coverageAfterTitle').textContent=review.beforeRepair?'Bản nháp':'Ảnh mới';
  $('coverageBeforeNote').textContent=coveragePairNote(row.before,change,rule);
  $('coverageAfterNote').textContent=coveragePairNote(row.after,change,rule);
  $('coverageOverlapLabel').textContent=rule==='unity'?'Điểm mẫu trùng theo Unity':'Vùng bị các món đã chọn che';
  for(const [id,overlay] of [['coverageBeforePercent',overlays.before],['coverageAfterPercent',overlays.after]]){
    const badge=$(id);
    const m=overlay.best;
    badge.textContent=rule==='unity'?(m?`Dưới ${m.lowHits}/${m.lowRequired} · Trên ${m.highHits}/${m.highRequired} · Tổng ${m.lowHits+m.highHits}/${m.combinedRequired}`:'0 điểm trùng'):
      `Che ${(overlay.ratio*100).toLocaleString('vi-VN',{maximumFractionDigits:2})}%`;
    badge.dataset.blocked=String(overlay.blocked);
  }
  const threshold=`${(TidyGame.coverThreshold*100).toLocaleString('vi-VN')}%`;
  const afterLabel=review.beforeRepair?'bản nháp':'ảnh mới';
  const areaNote=rule==='unity'?'Unity xét từng món che riêng theo số điểm mẫu trùng.':
    overlays.before.blocked!==overlays.after.blocked?
    `Mảng cam đủ ngưỡng che ${threshold} ở ${overlays.after.blocked?afterLabel:'ảnh cũ'}.`:
    `Tỷ lệ đo phần mảng cam trên món có viền xanh. Ngưỡng che là ${threshold}.`;
  const impactNote=evidence?` Lượt ${evidence.turn} đi được ở ${evidence.side==='old'?'ảnh cũ':afterLabel}, bị che ở bản kia.`:'';
  $('coveragePairExplanation').textContent=areaNote+impactNote;
  for(const button of $('coverageRows').querySelectorAll('[data-coverage-index]')){
    const active=Number(button.dataset.coverageIndex)===row.index;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  schedule();
}
function renderCoverageFocus(){
  if(coverageFocus&&(game||coverageFocus.context!==level||coverageFocus.key!==solveKey()))coverageFocus=null;
  $('coverageFocusBar').hidden=!coverageFocus;
  if(coverageFocus)$('coverageFocusName').textContent=coverageReviewLabel(coverageFocus.review,coverageFocus.cluster.target);
}
function showCoverageOnBoard(review,row){
  const changeIndex=coverageComparison?.row===row?coverageComparison.changeIndex:visibleCoverageChanges(review,row)[0].index;
  const cluster=coverageCluster(review,row,coverageChanges(row)[changeIndex]);
  coverageFocus={cluster,review,index:row.index,changeIndex,context:level,key:solveKey()};
  if(review.solutions?.some(column=>!column.done))delete review.solutions;
  delete review.impactJob;
  $('coverageDialog').close();
  setSelection([cluster.target.uid]);
  focusBounds(boundsOf(level.items.filter(it=>cluster.roles.has(it.uid))));
  renderCoverageFocus();
  schedule();
}

function replayCoverageRoute(board,ids,trackChoices=false,layers){
  const walk=board.copy(),indexById=new Map(walk.items.map((item,i)=>[item.uid,i])),steps=[];
  for(const uid of ids){
    const index=indexById.get(uid),item=walk.items[index];
    const stopped=reason=>({steps,stopped:`Lượt ${steps.length+1} · ${item?coverageItemLabel(item,layers):uid} · ${reason}`});
    if(!item)return stopped('Món đã bị bỏ');
    if(walk.state!=='playing')return stopped('Màn đã kết thúc');
    if(walk.covered(index))return stopped('Đang bị che');
    const point=walk.pointFor(index);
    if(!point)return stopped('Không có điểm bấm');
    const choices=trackChoices?new Set([...walk.room].filter(i=>walk.canPick(i)).map(i=>walk.items[i].uid)):null;
    const result=walk.tapAt(...point);
    if(result.j!==index||!['box','tray'].includes(result.kind))return stopped('Không lấy được món');
    steps.push({item,kind:result.kind,tray:walk.tray.length,choices});
    if(walk.state==='lose')return {steps,stopped:`Lượt ${steps.length} · Thua do khay đầy`};
  }
  return {steps,won:walk.state==='win',peak:walk.peak};
}

async function checkCoverageImpact(review){
  if(review.impact||review.impactJob||!review.audit.rows.length)return;
  const job=review.impactJob={};
  const isCurrent=()=>coverageReview===review&&review.impactJob===job&&$('coverageDialog').open;
  const items=coverageItems(review);
  const evidence=new Map(),verified={old:0,new:0};
  const candidates=review.audit.rows.flatMap(row=>coverageChanges(row).map(change=>({
    key:coverageImpactKey(row,change),groupKnown:!!change.key,side:change.kind==='added'?'old':'new',
    target:items[row.index].uid,blockers:change.indices.map(i=>items[i].uid),
  })));
  const documents=[{side:'old',doc:review.original,art:'original'},
    {side:'new',doc:review.current,art:'new'}];
  try{
    const boards=documents.map(({doc,art})=>coveragePlaytest(review,doc,art));
    for(const [index,{side,doc}] of documents.entries()){
      if(!check(doc).ok)continue;
      const board=boards[index],other=boards[1-index].copy();
      const otherIndex=new Map(other.items.map((item,i)=>[item.uid,i]));
      const changes=candidates.filter(candidate=>candidate.side===side);
      const tested=new Set();
      const blocksAfterSameMoves=(target,turn,turns)=>{
        other.room=new Set(other.items.flatMap((item,i)=>(turns.get(item.uid)??Infinity)>=turn?[i]:[]));
        return other.covered(otherIndex.get(target));
      };
      const test=path=>{
        if(!path)return;
        const key=path.join(',');
        if(tested.has(key))return;
        tested.add(key);
        if(!TidyGenerator.verifyPlaytestRoute(board.copy(),path))return;
        verified[side]++;
        const turns=new Map(path.map((i,turn)=>[board.items[i].uid,turn+1]));
        for(const change of changes){
          const turn=turns.get(change.target);
          if(!turn)continue;
          const blocked=change.groupKnown?change.blockers.every(uid=>turns.get(uid)>turn):
            blocksAfterSameMoves(change.target,turn,turns);
          if(blocked){
            const previous=evidence.get(change.key);
            if(!previous||turn<previous.turn)evidence.set(change.key,{side,turn});
          }
        }
      };
      test(Offline.proofRoute(doc));
      const model=TidyBot.fromPlaytest(board);
      for(const trial of TidySolvable.solveTrials){
        if(verified[side]&&changes.every(change=>evidence.has(change.key)))break;
        await TidySolvable.yieldToBrowser();
        if(!isCurrent())return;
        const result=model.run(trial);
        if(result.won)test(result.path);
      }
      if(!verified[side]){
        const result=await TidySolvable.searchWinningRoute(board,model,isCurrent,performance.now()+1500);
        if(!isCurrent())return;
        test(result?.route.path);
      }
    }
    if(!isCurrent())return;
    review.impact={evidence,verified};
  }catch(error){
    if(!isCurrent())return;
    review.impact={evidence,verified,error:error.message};
  }finally{
    if(review.impactJob===job)delete review.impactJob;
    rescheduleBatchScan();
  }
  if(coverageReview===review&&$('coverageDialog').open){
    const {row,changeIndex}=coverageComparison??{};
    showCoverageRows(review,row?.index,changeIndex);
  }
}

const sameCoverageStep=(a,b)=>a?.item.uid===b?.item.uid&&a?.kind===b?.kind&&a?.tray===b?.tray;
function changedCoverageTurns(before,after){
  const total=Math.max(before.length,after.length);
  let changed=0;
  for(let i=0;i<total;i++)if(!sameCoverageStep(before[i],after[i]))changed++;
  return {changed,total};
}

const coverageRouteIds=(board,path)=>path.map(i=>board.items[i].uid);
function coverageRouteIndices(board,ids){
  const indices=new Map(board.items.map((item,i)=>[item.uid,i]));
  const path=ids?.map(uid=>indices.get(uid));
  return path?.every(i=>i!==undefined)?path:null;
}

async function findCoverageRoute(board,isCurrent,{reference,seed}={}){
  const preferred=new WeakMap();
  const score=path=>{
    if(!preferred.has(path)){
      const replay=replayCoverageRoute(board,coverageRouteIds(board,path));
      preferred.set(path,changedCoverageTurns(reference.steps,replay.steps).changed);
    }
    return preferred.get(path);
  };
  const preferPath=reference?(candidate,previous)=>score(candidate)<score(previous):undefined;
  const checkedPath=coverageRouteIndices(board,reference?.ids);
  return TidySolvable.analyze(board,isCurrent,{
    checkedPath,checkedPaths:[coverageRouteIndices(board,seed)],preferPath,
    sampleAll:!!reference,checkpoint:false,
  });
}

const coverageRouteKey=doc=>JSON.stringify([solveKey(doc,false),sorted(doc.items).map(it=>it.uid)]);

function renderCoverageSolutions(review){
  const columns=review.solutions;
  $('coverageRuleLabel').textContent=colliderLabel(review.rule);
  const source=$('coverageMaskSource');
  source.hidden=review.rule!=='unity';
  source.disabled=!review.audit||!!review.repairJob;
  source.value=source.hidden?'unity':review.solutionMode;
  $('coverageSolve').disabled=!review.audit||!!columns;
  $('coverageSolutions').hidden=!columns;
  $('coverageSolveStatus').textContent='';
  const summary=$('coverageSolveSummary'),moves=$('coverageSolveMoves');
  summary.replaceChildren();moves.replaceChildren();$('coverageMoveScroll').hidden=true;
  if(!columns)return;
  const head=(table,label)=>{
    const header=table.createTHead().insertRow();
    for(const title of [label,...columns.map(column=>column.label)]){
      const cell=create('th',title);
      cell.scope='col';header.append(cell);
    }
    return table.createTBody();
  };
  const rows=head(summary,'Chỉ số');
  const addSummary=(label,values)=>{
    const row=rows.insertRow(),cell=create('th',label);
    cell.scope='row';row.append(cell);
    for(const value of values)row.insertCell().textContent=value??'—';
  };
  const selected=columns.map(column=>column.selected?.proof);
  addSummary('Kết quả',columns.map(column=>column.status));
  addSummary('Đỉnh khay',selected.map(proof=>proof&&`${proof.peak}/5`));
  addSummary('Lượt vào khay',selected.map(proof=>proof?.waits));
  addSummary('Lượt lấy đồ',selected.map(proof=>proof?.points.length));
  addSummary('Điểm khó theo bot',columns.map(({difficulty})=>difficulty&&difficultyScoreLabel(difficulty.score)));
  addSummary('Bot thắng',columns.map(({difficulty})=>difficulty&&`${difficulty.won}/${difficulty.trials}`));
  addSummary('Đỉnh khay trung bình khi bot thắng',columns.map(({difficulty})=>difficulty&&(difficulty.meanPeak==null?'—':`${difficulty.meanPeak}/5`)));
  addSummary('Ô chờ trung bình mỗi lượt',columns.map(({difficulty})=>difficulty?.meanTray.toLocaleString('vi-VN')));
  addSummary('Đoạn dài nhất giữ từ 3 ô chờ, trung bình',columns.map(({difficulty})=>difficulty&&`${difficulty.meanCrowdedRun} lượt`));
  addSummary('Luật đồ bị che',columns.map(column=>column.collider));
  addSummary('Luật khi đầy khay',columns.map(({doc})=>doc.rule==='strict'?'Thua ngay':'Còn được lấy đồ vào hộp mở'));
  if(selected[0]){
    const oldSteps=columns[0].steps;
    addSummary('Lượt khác ảnh cũ',columns.map(({steps},i)=>{
      if(!i||!steps)return null;
      const {changed,total}=changedCoverageTurns(oldSteps,steps);
      return `${changed}/${total}`;
    }));
    addSummary('Chạy lại thứ tự giải của ảnh cũ',columns.map((column,i)=>i===0?'Đường thắng tham chiếu':column.oldRoute));
    addSummary('Lượt có lựa chọn khác khi chạy lại',columns.map((column,i)=>{
      if(!i||!column.oldReplay?.steps.length)return null;
      const steps=column.oldReplay.steps;
      const different=steps.filter(({choices},j)=>{
        const old=oldSteps[j].choices;
        return choices.size!==old.size||[...choices].some(uid=>!old.has(uid));
      }).length;
      return `${different}/${steps.length} lượt đã đi`;
    }));
  }
  const boxOrder=doc=>JSON.stringify(doc.boxes.map(box=>[box.group,box.count]));
  const changedQueue=columns.some(({doc})=>boxOrder(doc)!==boxOrder(columns[0].doc));
  const pending=columns.find(column=>!column.done);
  const note=review.solutionMode==='unity'?
    'Chế độ đối chiếu dùng alpha từ bản Unity Android đã lưu. ':
    review.solutionMode==='unity-art'?'Điểm che được tính riêng từ PNG của từng bộ art. ':'';
  const oldSteps=columns[0].steps,otherRoutes=columns.slice(1).map(column=>column.steps).filter(Boolean);
  const routesDiffer=oldSteps&&otherRoutes.some(steps=>changedCoverageTurns(oldSteps,steps).changed>0);
  const routeNote=!oldSteps||!otherRoutes.length?'Cần hai đường thắng để đối chiếu từng lượt.':
    routesDiffer?'Dòng vàng nhạt có lượt khác ảnh cũ. Ô đậm hơn chỉ ra bản nào đổi món, đích đến hoặc số ô chờ.':
    'Các đường thắng đi cùng thứ tự, cùng đích đến và cùng số ô chờ.';
  $('coverageSolveStatus').textContent=note+(pending?`Đang kiểm ${pending.label.toLowerCase()}…`:
    routeNote)+
    (changedQueue?' Bản nháp có hàng đợi hộp khác ảnh cũ.':'');
  const count=Math.max(...columns.map(column=>column.steps?.length??0));
  if(!count)return;
  $('coverageMoveScroll').hidden=false;
  const moveRows=head(moves,'Lượt');
  for(let i=0;i<count;i++){
    const row=moveRows.insertRow(),number=create('th',String(i+1)),old=columns[0].steps?.[i];
    number.scope='row';row.append(number);
    for(const [index,column] of columns.entries()){
      const cell=row.insertCell(),step=column.steps?.[i];
      if(index&&oldSteps&&column.steps&&!sameCoverageStep(old,step)){
        row.classList.add('coverage-route-row-diff');
        cell.classList.add('coverage-route-diff');
      }
      if(!step){cell.textContent='—';continue;}
      cell.title=`X ${step.item.x} · Y ${step.item.y} · ID ${step.item.uid}`;
      cell.append(create('span',coverageItemLabel(step.item,column.layers)),
        create('small',`${step.kind==='box'?'Vào hộp':'Vào khay'} · Khay ${step.tray}/5 sau lượt`));
    }
  }
}

async function solveCoverageRoutes(){
  const review=coverageReview;
  if(!review?.audit||review.solutions)return;
  const columns=[{label:'Ảnh cũ',doc:review.original,art:'original',layers:review.oldLayers}];
  if(review.beforeRepair)columns.push({label:'Ảnh mới trước chỉnh',doc:review.beforeRepair,art:'new',
    layers:stackLayers(review.beforeRepair.items,masks)});
  columns.push({label:review.beforeRepair?'Bản nháp':'Ảnh mới',doc:review.current,art:'new',layers:review.currentLayers});
  review.solutions=columns;
  const isCurrent=()=>coverageReview===review&&review.solutions===columns&&$('coverageDialog').open;
  let reference,seed;
  const saved=review.repairRoutes?.mode===review.solutionMode?review.repairRoutes:null;
  for(const [index,column] of columns.entries()){
    renderCoverageSolutions(review);
    try{
      const {doc}=column;
      if(!check(doc).ok){
        column.status=doc.items.length?'Đồ và hộp chưa khớp':'Màn chưa có đồ';
      }else{
        const board=coveragePlaytest(review,doc,column.art);
        column.collider=coverageAuditLabel(review);
        if(reference){
          const replay=replayCoverageRoute(board,reference.ids,true,column.layers);
          column.oldReplay=replay;
          column.oldRoute=replay.won?`Thắng · Khay ${replay.peak}/5`:replay.stopped??'Chưa dọn hết đồ';
        }
        const cached=saved?.boards[index];
        const report=cached?.key===coverageRouteKey(doc)?cached.report:await findCoverageRoute(board,isCurrent,{reference,seed});
        if(!isCurrent()||!report)return;
        const {selected,minimumPeak,minimumWaits,exhausted}=report;
        column.report=report;
        column.selected=selected;
        column.difficulty=await TidyVariant.scorePlaytest(board,selected?.proof,null,isCurrent);
        if(!column.difficulty||!isCurrent())return;
        if(selected){
          const ids=coverageRouteIds(board,selected.route.path);
          column.steps=replayCoverageRoute(board,ids,index===0).steps;
          if(index===0)reference={ids,steps:column.steps};
          if(review.beforeRepair&&index===1)seed=ids;
          column.status=minimumPeak?(minimumWaits?'Thắng · Đỉnh khay và lượt vào khay tối thiểu':
            'Thắng · Đã xác nhận đỉnh khay tối thiểu'):'Thắng · Tốt nhất tìm được';
        }else column.status=exhausted?'Không có đường thắng theo luật này':'Chưa tìm thấy đường thắng';
      }
    }catch(error){column.status=error.message;}
    if(!isCurrent())return;
    column.done=true;
  }
  renderCoverageSolutions(review);
  rescheduleBatchScan();
}

function showCoverageRows(review,selectedIndex,changeIndex=0){
  const {audit,original,current}=review,items=coverageItems(review);
  const unity=coverageAuditRule(review)==='unity',ruleLabel=coverageAuditLabel(review);
  const visible=audit.rows.map(issue=>({issue,changes:visibleCoverageChanges(review,issue)})).filter(row=>row.changes.length);
  const filter=$('coverageImpactOnly');
  filter.checked=review.impactOnly;
  filter.disabled=!audit.rows.length;
  const impact=review.impact;
  $('coverageImpactStatus').textContent=!audit.rows.length?'':!impact?'Đang kiểm thứ tự theo các đường thắng…':
    impact.error?`Kiểm lượt giải gặp lỗi. ${impact.error}`:
    !impact.verified.old&&!impact.verified.new?'Chưa tìm được đường thắng để xác nhận. Bỏ chọn để xem mọi quan hệ che.':
      `Đã kiểm ${impact.verified.old} đường thắng ảnh cũ và ${impact.verified.new} đường thắng ảnh mới theo ${ruleLabel}.`+
      (review.impactOnly?` Đang hiện ${visible.length}/${audit.rows.length} món có ảnh hưởng được xác nhận.`:'')+
      (review.impactOnly&&!visible.length?' Bỏ chọn lọc để xem mọi quan hệ che đã thay đổi.':'');
  $('coverageHelp').textContent=(review.beforeRepair?'So bản nháp hiện tại với ảnh cũ trước khi chỉnh.':
    'So cùng một bố cục với ảnh cũ và ảnh mới.')+
    (review.solutionMode==='unity-art'?' Unity kiểm riêng từng bộ PNG trên lưới 24×24 với ngưỡng alpha 95%.':
      unity?' Chế độ đối chiếu lấy điểm mẫu từ bản Unity Android đã lưu theo đường dẫn sprite.':
      ' RoomSort tính diện tích che theo viền riêng của từng bộ art.');
  renderCoverageSolutions(review);
  const label=i=>coverageReviewLabel(review,items[i]);
  const groups=relations=>[...relations].map(key=>{
    const names=key.split(',').map(i=>label(Number(i)));
    return names.length>1?`${names.join(' và ')} (cùng che)`:names[0];
  }).join(' · ');
  const state=({relations,blocked})=>relations.size?`Bị che bởi ${groups(relations)}`:
    blocked?'Bị nhiều món cùng che':'Bấm được';
  const line=(title,value,style='')=>{
    const row=create('div',undefined,`coverage-line ${style}`);
    row.append(create('strong',title),create('span',value));
    return row;
  };
  $('coverageRows').replaceChildren(...visible.map(({issue,changes})=>{
    const {index,before,after}=issue;
    const row=create('div',undefined,'report-row coverage-row');
    const heading=create('div',undefined,'coverage-row-head');
    const actions=create('div');
    const compare=btn('So sánh thay đổi',()=>selectCoverageComparison(review,issue));
    compare.dataset.coverageIndex=index;
    compare.setAttribute('aria-controls','coverageComparison');
    actions.append(compare,btn('Xem trên màn',()=>showCoverageOnBoard(review,issue)));
    heading.append(create('strong',label(index)),actions);
    row.append(heading);
    if(!review.impactOnly){
      const relations=[line('Ảnh cũ',state(before)),line('Ảnh mới',state(after))];
      if(before.relations.size+after.relations.size>8){
        const details=create('details');
        details.append(create('summary','Xem toàn bộ quan hệ che'),...relations);
        row.append(details);
      }else row.append(...relations);
    }
    for(const kind of ['added','removed']){
      const signed=changes.filter(({change})=>change.kind===kind);
      if(signed.length)row.append(line(coverageChangeLabels[kind],
        groups(signed.map(({change})=>change.key).filter(Boolean))||'Nhiều món cùng che',`coverage-${kind}`));
    }
    return row;
  }));
  coverageComparison=null;
  selectCoverageComparison(review,visible.find(({issue})=>issue.index===selectedIndex)?.issue??visible[0]?.issue,changeIndex);
  const oldAssets=new Map(original.items.map(it=>[it.uid,it.asset]));
  const oldCheckMasks=coverageAuditMasks(review,original,'original'),newCheckMasks=coverageAuditMasks(review,current,'new');
  const shapeKey=(shapes,asset)=>{
    const shape=shapes.get(asset);
    return unity?(shape?.unityPixels??UnityCoverage.forSprite(shape?.unityPath,shape)):shape;
  };
  const count=current.items.filter(it=>oldAssets.has(it.uid)&&
    shapeKey(oldCheckMasks,oldAssets.get(it.uid))!==shapeKey(newCheckMasks,it.asset)).length;
  const fallbackCount=review.solutionMode==='unity-art'?current.items.filter(it=>!newCheckMasks.get(it.asset)?.artAlpha||
    oldAssets.has(it.uid)&&!oldCheckMasks.get(oldAssets.get(it.uid))?.artAlpha).length:0;
  const shapeLabel=review.solutionMode==='unity-art'?'viền PNG theo Unity':unity?'collider Unity':'viền ảnh';
  const membership=[audit.added?.length&&`thêm ${audit.added.length} món`,audit.removed?.length&&`bỏ ${audit.removed.length} món`].filter(Boolean);
  const summary=membership.length?`Bản nháp ${membership.join(', ')}. Có ${audit.rows.length} món chung bị che khác ảnh cũ.`:
    audit.rows.length?`Có ${audit.rows.length} món bị che khác so với ảnh cũ.`:
    audit.limited.length?'Các trường hợp đã kiểm tra đều giống ảnh cũ.':'Cách đồ che nhau giống ảnh cũ.';
  if(!review.repairJob)$('coverageStatus').textContent=`${summary} Có ${count} món dùng ${shapeLabel} khác nhau.`+
    (fallbackCount?` Có ${fallbackCount} món dùng viền catalog khi thiếu alpha PNG.`:'')+
    (audit.rows.length?` Có ${audit.rows.reduce((sum,row)=>sum+row.added.length,0)} quan hệ che thêm và ${audit.rows.reduce((sum,row)=>sum+row.removed.length,0)} quan hệ mất che.`:'')+
    (audit.limited.length?` Có ${audit.limited.length} món cần kiểm tra thêm khi từ ba món trở lên cùng che.`:'')+
    (review.beforeRepair?` Trước khi chỉnh có ${review.initialAudit.rows.length} món bị che khác.`:'');
  $('coverageRepair').hidden=!!review.reportOnly;
  $('coverageRepair').disabled=!!review.reportOnly||!!review.repairJob||!audit.rows.length&&!review.usesNewArt;
  $('coverageRepair').textContent=audit.rows.length?'Thử chỉnh vị trí':'Xem bản dùng ảnh mới';
}

function updateCoverageAudit(review){
  delete review.solutions;
  delete review.impact;
  delete review.impactJob;
  delete review.repairJob;
  const {original,current,beforeRepair}=review,rule=coverageAuditRule(review);
  const old=coverageAuditMasks(review,original,'original');
  const compare=doc=>TidyCoverage.compare(original,doc,old,coverageAuditMasks(review,doc,'new'),rule);
  review.audit=compare(current);
  review.initialAudit=beforeRepair?compare(beforeRepair):null;
  showCoverageRows(review);
  void checkCoverageImpact(review);
}

async function openCoverageAudit(){
  const preview=variantPreview;
  const repaired=preview?.result.coverage;
  if((preview?game||!repaired&&preview.boardMode!=='draft':!canEdit())||drag||generationBusy||playingLoad)return;
  const dialog=$('coverageDialog');
  const context=level,key=solveKey(),current=clone(repaired?preview.draft:level);
  const original=repaired?.original??clone(level);
  const rule=getCoverageRule();
  const source=repaired?.routes?.mode??'unity-art';
  const review={context,key,original,current,rule,solutionMode:rule==='unity'?source:'art',impactOnly:true,reportOnly:!!preview,calculating:true,
    beforeRepair:repaired?.beforeRepair,repairRoutes:repaired?.routes};
  coverageReview=review;
  selectCoverageComparison(review);
  $('coverageHelp').textContent='';
  renderCoverageSolutions(review);
  $('coverageRows').replaceChildren();$('coverageRepair').disabled=true;$('coverageRepair').hidden=false;
  $('coverageImpactOnly').checked=true;$('coverageImpactOnly').disabled=true;$('coverageImpactStatus').textContent='';
  $('coverageStatus').textContent='Đang so cách đồ che nhau…';
  dialog.showModal();
  try{
    await Offline.loadPreviewMasks();
    if(coverageReview!==review||!dialog.open||!matchesEditorSolve(review))return;
    if(!repaired){
      const byOriginal=new Map(catalog.items.filter(row=>row.family==='gdd-redraw')
        .flatMap(row=>row.replaces.map(path=>[path,row.path])));
      const byRedraw=new Map([...byOriginal].map(([path,redraw])=>[redraw,path]));
      const alreadyRedrawn=current.items.some(it=>byRedraw.has(it.asset)&&!Offline.previewShape(it.asset,'new'));
      for(const [i,it] of current.items.entries()){
        if(Offline.previewShape(it.asset,'new'))continue;
        if(!alreadyRedrawn)it.asset=byOriginal.get(it.asset)??it.asset;
        original.items[i].asset=byRedraw.get(it.asset)??it.asset;
      }
    }
    const paired=current.items.some(it=>Offline.previewShape(it.asset,'new'));
    if(!repaired&&!paired&&!current.items.some((it,i)=>it.asset!==original.items[i].asset)){
      $('coverageStatus').textContent='Màn này chưa có ảnh thay thế để so.';
      return;
    }
    review.usesNewArt=!preview&&(paired&&activeArtSource()==='original'||
      current.items.some((it,i)=>it.asset!==context.items[i].asset));
    const docs=[original,current,...(review.beforeRepair?[review.beforeRepair]:[])];
    const assets=new Set(docs.flatMap(doc=>doc.items.map(it=>it.asset)));
    review.importedMasks=new Map([...assets].map(asset=>[asset,catalogMask(asset)]));
    if(rule==='unity')[review.oldUnityMasks,review.newUnityMasks]=await Promise.all([
      coveragePngMasks([original],'original'),coveragePngMasks(docs.slice(1),'new'),
    ]);
    if(coverageReview!==review||!dialog.open||!matchesEditorSolve(review))return;
    review.oldMasks=coverageArtMasks(original,'original');
    review.newMasks=coverageArtMasks(current,'new');
    review.oldLayers=stackLayers(original.items,masks);
    review.currentLayers=stackLayers(current.items,masks);
    updateCoverageAudit(review);
  }catch(error){if(coverageReview===review)$('coverageStatus').textContent=error.message;}
  finally{
    review.calculating=false;
    rescheduleBatchScan();
  }
}

async function previewCoverageRepair(){
  const review=coverageReview,dialog=$('coverageDialog');
  if(!review?.audit||review.repairJob||!canEdit()||!matchesEditorSolve(review)||variantPreview)return;
  const {original,current,audit}=review;
  const job=review.repairJob={};
  const isCurrent=()=>coverageReview===review&&review.repairJob===job&&dialog.open&&matchesEditorSolve(review)&&!variantPreview;
  $('coverageRepair').disabled=true;$('coverageStatus').textContent='Đang thử dịch nhẹ các món bị che khác…';
  try{
    await TidySolvable.yieldToBrowser();
    const bg=catalog.backgrounds.find(row=>row.path===current.background.asset);
    const template=templates[current.background.asset]??templates[bg?.replaces];
    let referenceKey=current.key;
    const redrawOrdinal=/^gdd-redraw-(\d+)/.exec(current.key);
    if(redrawOrdinal)referenceKey=(await readGddPack()).levels[Number(redrawOrdinal[1])-1]?.key??referenceKey;
    if(!isCurrent())return;
    const canMove=TidyVariant.repairGuard(original,template,window.TIDY_SURFACE_RAILS?.[referenceKey]);
    const checkedColumns=review.solutions?.every(column=>column.done)?review.solutions:null;
    const oldBoard=coveragePlaytest(review,original,'original'),baseBoard=coveragePlaytest(review,current,'new');
    let oldReport,baseReport,reference,baseReplay,baseIds,baseDiff;
    if(check(current).ok){
      $('coverageStatus').textContent='Đang kiểm đường giải ảnh cũ và ảnh mới trước khi dịch…';
      if(check(original).ok){
        oldReport=checkedColumns?.[0].report??await findCoverageRoute(oldBoard,isCurrent);
        if(!isCurrent())return;
        if(oldReport?.selected){
          const ids=coverageRouteIds(oldBoard,oldReport.selected.route.path);
          reference={ids,steps:replayCoverageRoute(oldBoard,ids).steps};
          baseReplay=replayCoverageRoute(baseBoard,ids);
        }
      }
      baseReport=checkedColumns?.[1].report??await findCoverageRoute(baseBoard,isCurrent,{reference});
      if(!isCurrent())return;
      if(baseReport?.selected){
        baseIds=coverageRouteIds(baseBoard,baseReport.selected.route.path);
        if(reference)baseDiff=changedCoverageTurns(reference.steps,replayCoverageRoute(baseBoard,baseIds).steps).changed;
      }
    }
    const referenceOrder=coverageRouteIndices(baseBoard,reference?.ids);
    const baseOrder=coverageRouteIndices(baseBoard,baseIds);
    const oldPrefix=referenceOrder?.slice(0,baseReplay.steps.length);
    const before=new Map(current.items.map(it=>[it.uid,it]));
    const repairOptions={afterMasks:coverageAuditMasks(review,current,'new'),rule:coverageAuditRule(review),canMove,referenceOrder,
      align:review.solutionMode==='unity'?undefined:(old,item)=>Offline.previewAlignment(old.asset,item.asset),
      stopped:()=>!isCurrent()};
    let accepted,rejected;
    for(const keepBase of baseOrder?[false,true]:[false]){
      $('coverageStatus').textContent=keepBase?'Đang thử lại với các lượt thắng trước chỉnh được giữ nguyên…':
        'Đang bù độ lệch ảnh và kiểm quan hệ che của từng cụm…';
      const protectedPaths=[oldPrefix,keepBase?baseOrder:null].filter(Boolean);
      const result=await TidyCoverage.repair(original,current,coverageAuditMasks(review,original,'original'),
        {...repairOptions,protectedPaths});
      if(!isCurrent())return;
      const moved=result.items.filter(it=>it.x!==before.get(it.uid).x||it.y!==before.get(it.uid).y);
      if(audit.rows.length&&!moved.length)break;
      const updates=new Map(result.items.map(it=>[it.uid,it]));
      const doc={...current,items:current.items.map(it=>updates.get(it.uid)),sourceGeometry:null,verifiedProof:null};
      let report=baseReport,replay=baseReplay,diff=baseDiff;
      if(moved.length&&check(doc).ok){
        $('coverageStatus').textContent='Đang đối chiếu các lượt giải sau khi dịch…';
        const board=coveragePlaytest(review,doc,'new');
        if(reference){
          replay=replayCoverageRoute(board,reference.ids);
          if(replay.steps.length<baseReplay.steps.length||baseReplay.won&&!replay.won){
            rejected='Đường giải của ảnh cũ bị kẹt sớm hơn sau khi dịch.';
            continue;
          }
        }
        report=await findCoverageRoute(board,isCurrent,{reference,seed:baseIds});
        if(!isCurrent())return;
        if(baseIds&&!report?.selected){
          rejected='Chưa kiểm được đường thắng sau khi dịch.';
          continue;
        }
        if(baseReport?.selected&&report?.selected){
          const previous=baseReport.selected.proof.peak,oldPeak=oldReport?.selected?.proof.peak??previous;
          if(report.selected.proof.peak>Math.max(previous,oldPeak)){
            rejected=`Đỉnh khay sau khi dịch tăng từ ${previous}/5 lên ${report.selected.proof.peak}/5.`;
            continue;
          }
        }
        if(reference&&report?.selected){
          const ids=coverageRouteIds(board,report.selected.route.path);
          diff=changedCoverageTurns(reference.steps,replayCoverageRoute(board,ids).steps).changed;
          if(baseDiff!==undefined&&diff>baseDiff){
            rejected=`Lượt khác đường giải ảnh cũ tăng từ ${baseDiff} lên ${diff}.`;
            continue;
          }
        }
      }
      accepted={result,moved,doc,report,replay,diff};
      break;
    }
    if(!accepted){
      $('coverageStatus').textContent=rejected?`${rejected} Giữ nguyên vị trí.`:
        `Chưa tìm được cách dịch giúp quan hệ che gần ảnh cũ hơn. Có ${audit.rows.length} món cần xem lại.`;
      return;
    }
    const {result,moved,doc,report,replay,diff}=accepted;
    let playtest='Đồ và hộp chưa khớp để kiểm đường thắng.';
    if(check(doc).ok){
      const selected=report?.selected;
      playtest=selected?`Đã kiểm đường thắng theo ${coverageAuditLabel(review)} · Khay cao nhất ${selected.proof.peak}/5.`:
        'Chưa tìm thấy đường thắng.';
      if(selected)Offline.attachProof(doc,selected.route.path);
    }
    const remaining=result.audit.rows.length;
    const summary=remaining?`Còn ${remaining}/${audit.rows.length} món bị che khác ảnh cũ.`:
      result.audit.limited.length?'Các trường hợp đã kiểm tra đều giống ảnh cũ.':'Cách đồ che nhau giống ảnh cũ.';
    const countRelations=report=>report.rows.reduce((count,row)=>count+row.added.length+row.removed.length,0);
    const beforeRelations=countRelations(audit);
    const relationStats=beforeRelations?` Quan hệ che lệch ${beforeRelations} → ${countRelations(result.audit)}.`:'';
    const maxShift=moved.reduce((max,it)=>{
      const from=before.get(it.uid);
      return Math.max(max,Math.hypot(it.x-from.x,it.y-from.y));
    },0);
    const distance=moved.length?` Dịch xa nhất ${Number(maxShift.toFixed(3))} đơn vị.`:'';
    const aligned=result.aligned?` Bù lệch PNG cho ${result.aligned} món.`:'';
    const routeComparison=reference?
      ` Đi lại đường cũ được ${baseReplay.steps.length} → ${replay.steps.length}/${reference.ids.length} lượt.`+
        (baseDiff!==undefined&&diff!==undefined?` Lượt khác ảnh cũ ${baseDiff} → ${diff}.`:''):
      ' Chưa xác nhận được đường giải của ảnh cũ để đối chiếu.';
    const description=`Đã dịch ${moved.length} món. ${summary}${relationStats}${distance}${aligned} `+
      (result.audit.limited.length?`${result.audit.limited.length} món cần kiểm tra thêm khi nhiều món cùng che. `:'')+playtest+routeComparison;
    const source={...review.context,items:original.items,sourceGeometry:null};
    const cache=(doc,report)=>report&&{key:coverageRouteKey(doc),report};
    const routes={mode:review.solutionMode,boards:[cache(original,oldReport),cache(current,baseReport),cache(doc,report)]};
    dialog.close();
    const coverage={original,beforeRepair:current,routes};
    beginVariantPreview(source,{doc,description,coverage},{generated:true});
    if(moved.length){setSelection(moved.map(it=>it.uid));focusSelection();}
    say(description);
  }catch(error){if(isCurrent())$('coverageStatus').textContent=error.message;}
  finally{
    if(isCurrent())$('coverageRepair').disabled=false;
    if(review.repairJob===job)delete review.repairJob;
    rescheduleBatchScan();
  }
}

const assetLevelPacks=new Map();
function readAssetLevelPack(key){
  if(!assetLevelPacks.has(key)){
    const request=Promise.resolve().then(()=>{
      if(key==='gdd')return readGddPack();
      if(key==='gdd-updated')return readGddUpdatedPack();
      if(key==='gdd-redraw')return readGddRedrawPack();
      if(key==='tidy')return readBundledPack(...tidyBundle);
      if(key==='roomsort-new')return readBundledPack(...roomNewBundle);
      return Offline.library(key);
    }).catch(error=>{assetLevelPacks.delete(key);throw error;});
    assetLevelPacks.set(key,request);
  }
  return assetLevelPacks.get(key);
}
async function selectAssetLevelPack(){
  const packKey=$('assetLevelPack').value,selector=$('assetLevelNumber');
  assetLevelPack=null;assetLevelError='';selector.disabled=true;
  selector.replaceChildren(option('','Đang nạp…'));drawPalette(true);
  try{
    const pack=await readAssetLevelPack(packKey);
    if($('assetLevelPack').value!==packKey)return;
    if(!pack.levels.length)throw Error('Bộ này chưa có màn để xem asset.');
    assetLevelPack=pack;
    selector.replaceChildren(...pack.levels.map((doc,i)=>option(i,`${i+1}. ${doc.name}`)));
    selector.disabled=false;
  }catch(error){
    if($('assetLevelPack').value!==packKey)return;
    assetLevelError=error.message;selector.replaceChildren(option('','Chưa có màn'));
  }
  if(assetTab==='levelAssetsTab')drawPalette(true);
}
async function refreshGddCatalog(){
  gddCatalogError='';
  drawPalette();
  if(kind!=='items'||assetTab==='levelAssetsTab'||gddItemPaths)return;
  try{
    const pack=await readGddPack();
    if(pack.levels.length!==137||pack.rejected.length)throw Error('Không đọc đủ 137 level để lọc ảnh.');
    gddItemPaths=new Set(pack.levels.flatMap(l=>l.items.map(it=>it.asset)));
  }catch(error){gddCatalogError=error.message;}
  if(kind==='items')drawPalette();
}
function openLinkedGddPack(){
  if(location.hash!=='#gdd-137'||busyImport||variantJob||variantPreview)return;
  if(!$('loadDialog').open)$('library').click();
  return openGddPack();
}
function importFiles(files,mode=$('source').value,status=$('importStatus'),handle){
  const selectedFiles=[...files].filter(f=>/\.(json(?:\.gz)?|zip)$/i.test(f.name));
  if(!selectedFiles.length){status.textContent='Không tìm thấy JSON, JSON.GZ hoặc ZIP.';return;}
  if(selectedFiles.length>2000||selectedFiles.reduce((n,f)=>n+f.size,0)>96*1024*1024){status.textContent='Tối đa 2000 file / 96 MB mỗi lượt.';return;}
  const targets={};
  const remember=handle?format=>{targets[format]=handle;}:undefined;
  return importPack(()=>Offline.importFiles(selectedFiles,mode,remember),status,targets);
}

async function pickLevelFiles(input,mode,status,multiple=false){
  if(!canEdit()||busyImport||variantPreview)return;
  if(!window.showOpenFilePicker){input.click();return;}
  try{
    const handles=await window.showOpenFilePicker({multiple,types:[
      jsonFileType,{description:'Level nén',accept:{'application/gzip':['.gz'],'application/zip':['.zip']}},
    ]});
    const files=await Promise.all(handles.map(handle=>handle.getFile()));
    if(!files.length||!canEdit()||busyImport||variantPreview)return;
    status.hidden=false;
    await importFiles(files,mode,status,handles.length===1?handles[0]:undefined);
  }catch(error){
    if(error.name==='AbortError')return;
    if(error.name==='SecurityError'||error.name==='NotSupportedError'){input.click();return;}
    status.hidden=false;status.textContent=error.message;
  }
}

function levelFolderFile(file,source){
  return {name:file.name,webkitRelativePath:source.path,size:file.size,arrayBuffer:()=>file.arrayBuffer(),folderSource:source};
}

async function restoreFolderRevisions(pack,targets){
  const files=new Map();
  for(const {overwrite:target} of targets.filter(Boolean)){
    if(!target||target.savedRevision)continue;
    if(!files.has(target.file))files.set(target.file,new Map());
    files.get(target.file).set(target.index,target);
  }
  let restored=false;
  for(const [source,entries] of files){
    if(pack!==batch||targets!==batchFileTargets)return;
    try{
      const file=await source.handle.getFile();
      if(file.lastModified!==source.lastModified||file.size!==source.size)continue;
      await Offline.importFolder([levelFolderFile(file,source)],'auto',(_,original,doc)=>{
        const target=entries.get(original.index);
        if(!target||target.savedRevision)return;
        target.savedRevision=folderLevelRevision(doc,target.format);
        restored=true;
      });
    }catch{} // A restored handle can require the folder to be opened again before it is readable.
  }
  if(restored&&pack===batch&&targets===batchFileTargets){
    listedBatch=null;
    renderBatch();
    saveSoon();
  }
}

async function readLevelFolder(directory){
  const files=[];
  async function collect(folder,prefix){
    for await(const [name,handle] of folder.entries()){
      const path=prefix+name;
      if(handle.kind==='directory'){
        await collect(handle,path+'/');
      }else if(Offline.isLevelFolderFile(name)){
        if(files.length>=2000)throw Error('Mỗi lượt tối đa 2000 file level.');
        const file=await handle.getFile();
        files.push(levelFolderFile(file,{handle,path,lastModified:file.lastModified,size:file.size}));
      }
    }
  }
  await collect(directory,'');
  return files;
}

async function pickLevelFolder(){
  if(!canEdit()||busyImport||variantPreview)return;
  const fromLibrary=$('loadDialog').open,mode=fromLibrary?$('source').value:'auto';
  const status=fromLibrary?$('importStatus'):$('notice');
  if(!window.showDirectoryPicker){$('folder').click();return;}
  try{
    const directory=await window.showDirectoryPicker({id:'tidy-level-folder',mode:'readwrite'});
    if(!canEdit()||busyImport||variantPreview)return;
    const targets=[];
    await importPack(async()=>Offline.importFolder(await readLevelFolder(directory),mode,(position,target,doc)=>{
      target.savedRevision=folderLevelRevision(doc,target.format);
      targets[position]={overwrite:target};
    }),status,targets);
  }catch(error){
    if(error.name==='AbortError')return;
    if(error.name==='SecurityError'||error.name==='NotSupportedError'){$('folder').click();return;}
    status.textContent=error.message;
  }
}

function bindSidebarResize(id,property,direction,min,max){
  const handle=$(id),shell=handle.closest('.shell'),panel=handle.closest('.sidebar');
  const other=shell.querySelector(direction===1?'.inspect':'.assets');
  let gesture=null;
  const width=()=>Math.round(panel.getBoundingClientRect().width);
  function resize(value){
    const style=getComputedStyle(shell);
    const room=shell.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)
      -2*parseFloat(style.columnGap)-parseFloat(style.getPropertyValue('--canvas-min'))
      -other.getBoundingClientRect().width;
    shell.style.setProperty(property,`${Math.round(Math.max(min,Math.min(max,room,value)))}px`);
    handle.setAttribute('aria-valuenow',String(width()));
  }
  handle.setAttribute('aria-valuemin',String(min));
  handle.setAttribute('aria-valuemax',String(max));
  const observer=new ResizeObserver(()=>handle.setAttribute('aria-valuenow',String(width())));
  observer.observe(panel);
  handle.onpointerdown=event=>{
    if(event.button!==0||gesture)return;
    gesture={id:event.pointerId,x:event.clientX,width:width()};
    handle.setPointerCapture(event.pointerId);
    shell.classList.add('sidebar-resizing');handle.classList.add('resizing');
    event.preventDefault();
  };
  handle.onpointermove=event=>{
    if(gesture?.id===event.pointerId)resize(gesture.width+direction*(event.clientX-gesture.x));
  };
  const finish=event=>{
    if(gesture?.id!==event.pointerId)return;
    gesture=null;shell.classList.remove('sidebar-resizing');handle.classList.remove('resizing');
  };
  handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=finish;
  handle.onkeydown=event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    const before=width();
    resize(before+direction*(event.key==='ArrowLeft'?-16:16));
    event.preventDefault();
  };
}
function bind(){
  document.addEventListener('visibilitychange',()=>{rescheduleBatchScan();void watchLiveArt();});
  window.addEventListener('focus',watchLiveArt);
  setInterval(watchLiveArt,12_000);
  $('scanNewArt').onclick=scanCustomArt;
  $('newArtFile').onchange=showNewArtCandidate;
  $('addNewArt').onclick=addSelectedNewArt;
  $('addAllNewArt').onclick=addAllNewArt;
  $('newArtDialog').onclose=()=>{URL.revokeObjectURL(newArtObjectURL);newArtObjectURL='';};
  refreshArtButton();
  $('toggleTheme').onclick=()=>{
    const dark=document.documentElement.dataset.theme!=='dark';
    setEditorTheme(dark);
    try{localStorage.setItem(themePreference,dark?'dark':'light');}catch{}
  };
  const changeArt=async (source,{reload=false,recheck=false}={})=>{
    if(playingLoad||generationBusy||variantJob||drag||busyImport||$('coverageDialog').open||
      (recheck&&$('checkFolderSolvable').disabled)){
      $('artSource').value=activeArtSource();
      return;
    }
    const folderPack=recheck?batch:null;
    let reloaded=false;
    const previous=game,previousSource=activeArtSource();
    if(!reload){
      if(variantPreview?.result.coverage)variantPreview.coverageArtOverride=source;
      else previewArtChoice=source;
      if(activeArtSource()===previousSource)return;
    }
    playingLoad=true;
    renderSolveControls();
    if(previous){clearBotReplay();clearPlayMotion();renderBotControls();}
    try{
      let notice='Đã đổi ảnh và viền tính che theo bộ art đang chọn.';
      let artWarning='';
      if(reload&&(!liveArt||liveArtPermissionLost)&&window.showDirectoryPicker){
        try{await connectLiveArt();}
        catch(error){if(error.name!=='AbortError')artWarning=liveArtReadError(error);}
      }
      if(liveArt&&!liveArtPermissionLost){
        const result=await scanLiveArt(liveArtDocs(),source,reload,true);
        applyLiveArt(result,source,reload);
        if(reload)notice=result?.alphaChanged?'Viền sprite đã đổi. Đang chấm lại các màn dùng sprite đó.':
          'Đã đọc PNG trong thư mục Art. Tool đang theo dõi thay đổi của sprite.';
      }else if(reload){
        await Offline.reloadPreviewMasks();
        liveArt?.dispose();
        liveArt=null;
        artMasks.original=new Map();artMasks.new=new Map();
        applyLiveArt(null,source,true);
        notice='Đã nạp dữ liệu viền đóng gói. '+(artWarning||'Chưa có quyền đọc trực tiếp các PNG trên đĩa.');
      }
      botStall=null;solveFeedback=null;listedBatch=null;
      await warmMasks();
      reloaded=true;
      if(previous){
        const next=new Playtest(previous.level,masks,previous.coverageRule);
        if(previous.moves)next.continueFrom(previous);
        game=next;flash=null;playHover=null;resetHint();
      }
      say(recheck?`Đang kiểm lại ${folderPack.levels.length} màn. ${notice}`:notice);
    }catch(error){if(error.name!=='AbortError')say(liveArtReadError(error));}
    finally{
      playingLoad=false;render();drawPalette();
      if(reloaded&&folderPack===batch&&folderPack?.fromFolder){
        startBatchScan(undefined,{recheck:true});
      }else{
        if(batchScan?.pack===batch&&batchScan.config!==batchScanConfig())startBatchScan();
        if(!game&&level.items.length)queueSolvabilityCheck();
      }
    }
  };
  $('artSource').onchange=()=>changeArt($('artSource').value);
  $('reloadArt').onclick=()=>changeArt(activeArtSource(),{reload:true});
  $('checkFolderSolvable').onclick=()=>changeArt(previewArtChoice,{reload:true,recheck:true});
  bindSidebarResize('resizeCatalog','--catalog-width',1,170,540);
  bindSidebarResize('resizeInspector','--inspector-resized',-1,220,640);
  bindLayerDrag();
  bindBoxDrag($('orders'),false);
  bindBoxDrag($('testBoxes'),true);
  for(const id of ['itemsTab','bgTab','unusedTab','levelAssetsTab'])$(id).onclick=()=>{
    kind=id==='bgTab'?'backgrounds':'items';
    assetTab=id;
    cancelPlacement();
    assetPage=0;
    if(id==='levelAssetsTab'&&!assetLevelPack)return selectAssetLevelPack();
    return refreshGddCatalog();
  };
  $('assetLevelPack').onchange=()=>{cancelPlacement();return selectAssetLevelPack();};
  $('assetLevelNumber').onchange=()=>{cancelPlacement();drawPalette(true);};
  $('groupFilter').onchange=()=>drawPalette(true);
  $('search').oninput=()=>drawPalette(true);$('assetPrev').onclick=()=>{assetPage--;drawPalette()};$('assetNext').onclick=()=>{assetPage++;drawPalette()};
  for(const tab of inspectorTabs)$(`${tab}Tab`).onclick=()=>{if(tab!=='generate')templateDrawing=null;inspector=tab;renderPlacement();renderPanel();schedule();};
  $('new').onclick=()=>{if(level.items.length&&!confirm('Mở màn mới? Lưu JSON trước nếu cần giữ bản hiện tại.'))return;batch=null;batchFileTargets=[];openLevel(newLevel());drawPalette();say('Chọn ảnh nền và đồ vật ở cột bên trái.');};
  $('title').onchange=()=>{
    const name=$('title').value.trim();
    if(name)patch(()=>{level.name=name;if(!variantPreview)level.key=slug(name);});
    $('title').value=level.name;
  };
  $('center').onclick=()=>{
    if(!level)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,b=level.background;
    const base=Math.min(Math.max(1,w-44)/b.width,Math.max(1,h-40)/b.height);
    view={zoom:unityPreviewActive()?1:h/b.height/base,dx:0,dy:0};
    schedule();
  };
  $('editHelp').onclick=()=>$('editorHelp').showModal();
  $('hitArea').onclick=()=>{
    showHitArea=!showHitArea;hitProbe=null;
    $('hitArea').setAttribute('aria-pressed',String(showHitArea));
    $('hitArea').classList.toggle('active',showHitArea);
    if(showHitArea)say('Trỏ hoặc chọn món để xem vùng chạm màu xanh và khung ảnh nét đứt.');
    schedule();
  };
  $('legacyHit').onclick=async()=>{
    if(game||playingLoad||drag)return;
    const target=level;
    try{
      if(!redrawLegacy.has(target.key))await readAssetLevelPack('gdd-redraw');
      if(level!==target||game||playingLoad||drag)return;
      if(!legacyHitGeometry(target)){say('Collider GDD gốc chỉ khớp với bố cục ban đầu của màn.');return;}
      legacyHitActive=!legacyHitActive;
      showHitArea=true;hitProbe=null;render();queueSolvabilityCheck();
      say(legacyHitActive?'Đang xem collider GDD gốc trên ảnh vẽ lại. Bấm Playtest để chơi thử.':
        'Đang xem vùng chạm tính từ ảnh vẽ lại. Bấm Playtest để chơi thử.');
    }catch(error){say(error.message);}
  };
  $('portrait').onclick=()=>{
    showPortrait=!showPortrait;$('portrait').classList.toggle('active',showPortrait);
    $('portrait').setAttribute('aria-pressed',String(showPortrait));schedule();
  };
  $('boosterUI').onclick=()=>{
    if(drag)return;
    const hadPreview=unityPreviewActive();
    showBoosterUI=!showBoosterUI;
    $('boosterUI').classList.toggle('active',showBoosterUI);
    $('boosterUI').setAttribute('aria-pressed',String(showBoosterUI));
    $('boosterBanner').hidden=!showBoosterUI;
    if(hadPreview!==unityPreviewActive())view={zoom:1,dx:0,dy:0};
    playHover=null;
    if(showBoosterUI)say('Booster UI: Fit về góc camera lúc vào màn. Bật Viền chạm để xem vùng bấm.');
    schedule();
  };
  $('unityBoxUI').onclick=()=>{
    if(drag)return;
    const hadPreview=unityPreviewActive();
    showUnityBoxUI=!showUnityBoxUI;
    $('unityBoxUI').classList.toggle('active',showUnityBoxUI);
    $('unityBoxUI').setAttribute('aria-pressed',String(showUnityBoxUI));
    if(hadPreview!==unityPreviewActive())view={zoom:1,dx:0,dy:0};
    if(game)renderPlayHud(playMotion?.game===game?playMotion:game);
    else if(showUnityBoxUI)say('Playtest sẽ dùng UI hộp và khay chờ của Unity.');
    playHover=null;schedule();
  };
  $('boosterBanner').onclick=()=>{
    showBoosterBanner=!showBoosterBanner;
    $('boosterBanner').classList.toggle('active',showBoosterBanner);
    $('boosterBanner').setAttribute('aria-pressed',String(showBoosterBanner));
    playHover=null;schedule();
  };
  $('placeCenter').onclick=()=>{if(pending&&!game){ghost=null;place({x:0,y:0},pending,level);}};
  $('grid').onclick=()=>{showGrid=!showGrid;$('grid').classList.toggle('active',showGrid);$('grid').setAttribute('aria-pressed',showGrid);schedule()};
  $('toggleBoxes').onclick=()=>{
    showBoxes=!showBoxes;$('toggleBoxes').classList.toggle('active',showBoxes);
    $('toggleBoxes').setAttribute('aria-pressed',String(showBoxes));renderBoxPreview();schedule();
  };
  $('testBoxes').addEventListener('wheel',e=>{
    const row=e.currentTarget;
    if(game||e.ctrlKey||row.scrollWidth<=row.clientWidth||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
    const unit=e.deltaMode===1?16:e.deltaMode===2?row.clientWidth:1;
    row.scrollLeft+=e.deltaY*unit;e.preventDefault();
  },{passive:false});
  $('layerBack').onclick=()=>arrange(-1);$('layerFront').onclick=()=>arrange(1);$('delete').onclick=removeItem;$('duplicate').onclick=duplicate;
  $('trimBoxes').onclick=trimBoxesToItems;
  $('repairCurrentQueue').onclick=repairCurrentQueue;
  $('turnLeft').onclick=()=>turn(15);$('turnRight').onclick=()=>turn(-15);
  $('focusSelection').onclick=focusSelection;
  $('flipX').onclick=()=>flip('x');$('flipY').onclick=()=>flip('y');
  $('shrinkGroup').onclick=()=>scaleSelection(.9);$('growGroup').onclick=()=>scaleSelection(1.1);
  $('alignGroup').onchange=e=>{if(e.target.value)align(e.target.value);e.target.value='';};
  $('fitItem').onclick=()=>resetSize(chosen());$('fitAll').onclick=()=>{if(level)resetSize([...editorItems()]);};
  for(const k of ['x','y','angle','scaleX','scaleY'])$(k).onchange=()=>{
    const it=item(),n=+$(k).value,scale=k.startsWith('scale');if(!it)return;
    if($(k).value!==''&&Number.isFinite(n)&&Math.abs(n)<=(scale?1000:1e7)&&(!scale||Math.abs(n)>=.0001)){
      const value=ROUND(n)||(scale?n:0);
      patch(()=>it[k]=value);
    }
    $(k).value=it[k];
  };
  $('itemGroup').onchange=()=>{const it=item();if(!it)return;const g=+$('itemGroup').value;patch(()=>{it.group=g;it.targetType=level.boxes.find(o=>o.group===g)?.targetType??level.items.find(i=>i!==it&&i.group===g)?.targetType??g;});};
  $('colliderRule').onchange=event=>{
    const rule=event.target.value;
    if(!canSetCoverageRule()||rule===getCoverageRule()){renderCoverageRule();return;}
    setCoverageRule(rule);
    try{localStorage.setItem(coveragePreference,rule);}catch{}
    legacyHitActive=false;hitProbe=null;botStall=null;listedBatch=null;
    render();
    if(batchScan?.pack===batch)startBatchScan();
    if(level.items.length)queueSolvabilityCheck();
    say(rule==='unity'?'Đang tính đồ bị che theo Unity.':'Đang tính đồ bị che theo RoomSort.');
  };
  $('rule').onchange=()=>{
    const rule=$('rule').value;
    if(!canEdit()||drag||level.rule===rule)return;
    patch(()=>level.rule=rule);
    say('Đã đổi luật khay chờ. Bấm Check solvable để kiểm tra theo luật mới.');
  };
  $('addBox').onclick=()=>{const group=+$('groupOrder').value;patch(()=>level.boxes.push({group,targetType:level.items.find(i=>i.group===group)?.targetType??group,label:label(group),count:1}));};
  $('fillBoxes').onclick=()=>generate(false);
  $('openVariants').onclick=openVariants;
  $('variantOne').onclick=()=>createVariants(false);
  $('variantAll').onclick=()=>createVariants(true);
  $('variantEdit').onclick=()=>{
    const preview=variantPreview;
    if(!preview||preview.boardMode!=='draft'||game||playingLoad||generationBusy||drag)return;
    preview.editing=!preview.editing;
    if(!preview.editing){
      editingPlaytest=null;
      cancelPlacement();setMarquee(false);selection=new Set();selectedBox=null;
    }else if(inspector==='generate')inspector='layer';
    render();drawPalette();
  };
  $('variantCompare').onclick=()=>switchVariantBoard(variantPreview?.boardMode==='draft'?'original':'draft');
  for(const button of $('coverageBoardModes').querySelectorAll('button')){
    button.onclick=()=>switchVariantBoard(button.dataset.boardMode);
  }
  $('variantSave').onclick=()=>finishVariantPreview(true);
  $('variantApplySlot').onclick=()=>finishVariantPreview(true,true);
  $('variantDiscard').onclick=()=>finishVariantPreview(false);
  $('cancelVariants').onclick=()=>{
    if(variantJob){variantJob.cancelled=true;$('cancelVariants').disabled=true;}
  };
  $('variantDialog').addEventListener('cancel',e=>{
    if(variantJob){e.preventDefault();$('cancelVariants').click();}
  });
  $('downloadVariants').onclick=()=>{
    if(variantPack)saveLevelData(variantPack.key+'.json',()=>Offline.compactPack(variantPack),1);
  };
  $('scatter').onclick=()=>generate(true);
  $('scatterMode').onchange=()=>renderGenerator();
  $('clearScatterGroups').onclick=()=>{scatterGroups.clear();renderGenerator();};
  $('addZone').onclick=()=>beginTemplate('rect');$('addEdge').onclick=()=>beginTemplate('edge');
  $('addPolygon').onclick=()=>beginTemplate('polygon');
  $('saveZone').onclick=finishTemplate;$('cancelTemplate').onclick=()=>{templateDrawing=null;refreshTemplate();};
  $('undoTemplatePoint').onclick=()=>{templateDrawing?.points.pop();refreshTemplate();};
  $('addScatterGroup').onclick=()=>{
    const value=$('scatterGroup').value;
    if(value!==''){scatterGroups.add(Number(value));renderGenerator();}
  };
  $('play').onclick=$('retestLevel').onclick=startPlay;
  $('exitPlay').onclick=$('exitPlayEdit').onclick=()=>leavePlay();
  $('editPlay').onclick=()=>leavePlay(true);
  $('restart').onclick=restart;
  $('hintToggle').onclick=()=>{
    hintEnabled=!hintEnabled;
    $('hintToggle').textContent=hintEnabled?'Hint: Bật':'Hint: Tắt';
    $('hintToggle').classList.toggle('active',hintEnabled);
    $('hintToggle').setAttribute('aria-pressed',String(hintEnabled));
    for(const card of $('testBoxes').querySelectorAll('button.test-box'))card.disabled=!hintEnabled;
    resetHint();schedule();
  };
  $('runBot').onclick=runBot;$('stepBot').onclick=stepBot;$('autoStepBot').onclick=toggleAutoBot;
  $('checkSolvable').onclick=()=>checkSolvable();
  $('coverageAudit').onclick=openCoverageAudit;
  $('compareCoverRules').onclick=openRuleCoverage;
  $('coverRulesAll').onchange=()=>{if(ruleCoverage?.rows)renderRuleCoverage(ruleCoverage);};
  $('coverRulesLocate').onclick=()=>{
    const detail=ruleCoverage?.detail;
    if(!detail||level!==ruleCoverage.context)return;
    $('coverRulesDialog').close();
    setSelection([detail.row.item.uid]);
    focusBounds(detail.bounds);
  };
  $('coverRulesDialog').addEventListener('close',()=>{
    if(!$('coverRulesDialog').open)ruleCoverage=null;
    rescheduleBatchScan();
  });
  $('coverageSolve').onclick=solveCoverageRoutes;
  $('coverageImpactOnly').onchange=event=>{
    if(!coverageReview?.audit)return;
    const {row,changeIndex}=coverageComparison??{};
    coverageReview.impactOnly=event.target.checked;
    showCoverageRows(coverageReview,row?.index,changeIndex);
  };
  $('coverageMaskSource').onchange=event=>{
    if(!coverageReview?.audit||coverageReview.rule!=='unity'||coverageReview.repairJob)return;
    coverageReview.solutionMode=event.target.value==='unity-art'?'unity-art':'unity';
    updateCoverageAudit(coverageReview);
  };
  $('coverageRepair').onclick=previewCoverageRepair;
  $('coveragePairOnBoard').onclick=()=>{
    if(coverageComparison)showCoverageOnBoard(coverageComparison.review,coverageComparison.row);
  };
  $('coverageDialog').addEventListener('close',()=>{
    if($('coverageDialog').open)return;
    coverageReview=null;
    selectCoverageComparison(null);
    renderSolveControls();
    rescheduleBatchScan();
  });
  $('coverageClear').onclick=()=>{
    coverageFocus=null;
    renderCoverageFocus();schedule();
  };
  $('coverageReopen').onclick=()=>{
    if(!coverageFocus)return;
    const {review,index,changeIndex}=coverageFocus;
    coverageReview=review;
    showCoverageRows(review,index,changeIndex);
    $('coverageDialog').showModal();
    void checkCoverageImpact(review);
    const list=$('coverageRows'),selected=list.querySelector('[aria-pressed="true"]')?.closest('.coverage-row');
    if(selected)list.scrollTop+=selected.getBoundingClientRect().top-list.getBoundingClientRect().top;
  };
  $('coverageRemaining').onclick=openCoverageAudit;
  $('resumeStalled').onclick=resumeStalled;
  $('library').onclick=()=>{
    $('importStatus').textContent='';$('loadDialog').showModal();
    $('resumeDraft').hidden=true;
    void readDraft('current').then(draft=>{
      if($('loadDialog').open)$('resumeDraft').hidden=!draft?.level;
    }).catch(()=>{});
  };
  $('resumeDraft').onclick=async()=>{
    try{
      const [draft,checks]=await Promise.all([readDraft('current'),readDraft(batchCheckStoreKey).catch(()=>null)]);
      if(!draft?.level||!canEdit()||busyImport)return;
      Offline.validate(draft.level);
      const artWarning=await preflightLiveArt([draft.level,...(draft.batch?.levels??[])]);
      if(!$('loadDialog').open||!canEdit()||busyImport)return;
      batch=draft.batch;batchFileTargets=draft.batchFileTargets??[];
      openLevel(draft.level,draft.batchPos,draft.fileTargets);drawPalette();
      $('loadDialog').close();
      if(batch){
        startBatchScan(checks);
        void restoreFolderRevisions(batch,batchFileTargets);
      }else if(level.items.length)queueSolvabilityCheck();
      say(artWarning?'Đã mở bản nháp. '+artWarning:'Đã mở bản nháp.');
    }catch(error){$('importStatus').textContent=error.message;}
  };
  $('allRoom').onclick=()=>source('roomsort');$('allHappy').onclick=()=>source('happy');
  $('allGdd').onclick=openGddPack;
  $('allGddUpdated').onclick=()=>importPack(async()=>clone(await readAssetLevelPack('gdd-updated')));
  $('allGddRedraw').onclick=()=>importPack(async()=>clone(await readAssetLevelPack('gdd-redraw')));
  $('allTidy').onclick=()=>importPack(async()=>clone(await readAssetLevelPack('tidy')));
  $('allRoomNew').onclick=()=>importPack(async()=>clone(await readAssetLevelPack('roomsort-new')));
  $('chooseFiles').onclick=()=>pickLevelFiles($('files'),$('source').value,$('importStatus'),true);
  $('files').onchange=()=>{importFiles($('files').files);$('files').value='';};
  $('openLevelFolder').onclick=$('chooseLevelFolder').onclick=pickLevelFolder;
  $('folder').onchange=()=>{
    const files=[...$('folder').files];$('folder').value='';
    if(!files.length||!canEdit()||busyImport||variantPreview)return;
    const fromLibrary=$('loadDialog').open;
    return importPack(()=>Offline.importFolder(files,fromLibrary?$('source').value:'auto'),
      fromLibrary?$('importStatus'):$('notice'));
  };
  $('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over')};$('drop').ondragleave=()=>$('drop').classList.remove('over');
  $('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');importFiles(e.dataTransfer.files)};
  $('batchLevel').onchange=()=>selectBatchLevel(+$('batchLevel').value);
  $('openLevelProgress').onclick=openLevelProgress;
  $('repairLevelQueues').onclick=repairUnsolvedQueues;
  $('stopQueueRepair').onclick=stopQueueRepair;
  $('exportDifficulty').onclick=exportDifficultyTable;
  $('levelProgressDialog').addEventListener('cancel',event=>{
    if(queueRepairJob){event.preventDefault();stopQueueRepair();}
  });
  $('savePack').onclick=()=>{syncBatch();saveLevelData((batch.key||'tidy-level-pack')+'.json',()=>Offline.compactPack(batch));};
  $('exportUnityPack').onclick=openUnityPackExport;
  $('openLevelCapture').onclick=openLevelCapture;
  $('pickLevelCaptureArt').onclick=pickLevelCaptureArt;
  $('levelCaptureArtInput').onchange=useLevelCaptureArtFiles;
  $('captureCurrentLevel').onclick=()=>exportLevelCaptures(false);
  $('captureAllLevels').onclick=()=>exportLevelCaptures(true);
  $('cancelLevelCapture').onclick=cancelLevelCaptures;
  $('levelCaptureDialog').addEventListener('cancel',event=>{
    if(levelCaptureJob){event.preventDefault();cancelLevelCaptures();}
  });
  $('unityPackSelection').onchange=()=>{
    renderUnityPackExport();
    if($('unityPackSelection').value==='range')$('unityPackRange').focus();
  };
  $('unityPackRange').oninput=renderUnityPackExport;
  $('unityPackWithArt').onchange=renderUnityPackExport;
  $('unityPackPickArt').onclick=()=>$('unityPackArtInput').click();
  $('unityPackPickDestination').onclick=pickUnityPackDestination;
  $('unityPackArtInput').onchange=event=>{
    const files=[...event.target.files];event.target.value='';
    if(!files.length)return;
    try{unityPackArt=TidyUnityPack.indexNewArt(files);unityPackMessage('');}
    catch(error){unityPackArt=null;unityPackMessage(error.message,true);}
    renderUnityPackExport();
  };
  $('unityPackSubmit').onclick=exportUnityPack;
  $('unityPackDialog').addEventListener('cancel',event=>{if(unityPackExporting)event.preventDefault();});
  $('download').onclick=()=>saveLevelFile('tool');
  $('showReport').onclick=openReport;
  $('jsonFormat').onchange=renderJson;
  $('openJson').onclick=()=>pickLevelFiles($('jsonFile'),'auto',$('jsonImportStatus'));
  $('openLevelFile').onclick=()=>pickLevelFiles($('jsonFile'),'auto',$('notice'));
  $('jsonFile').onchange=async()=>{
    const files=[...$('jsonFile').files];$('jsonFile').value='';
    if(!files.length||!canEdit()||busyImport||variantPreview)return;
    const status=inspector==='json'?$('jsonImportStatus'):$('notice');
    status.hidden=false;$('openJson').disabled=true;
    try{await importFiles(files,'auto',status);}
    finally{$('openJson').disabled=!canEdit()||!!variantPreview;}
  };
  $('saveJson').onclick=()=>{
    const unity=$('jsonFormat').value==='unity';
    saveLevelData(levelExportName(),()=>unity?Offline.unity(level):Offline.compact(level));
  };
  $('downloadReport').onclick=()=>download('import-report.json',{total:batch.levels.length,rejected:batch.rejected,warnings:batch.levels.filter(l=>l.origin?.warnings?.length).map(l=>({key:l.key,warnings:l.origin.warnings}))});
  $('unity').onclick=()=>saveLevelFile('unity');
  $('overwriteLevel').onclick=overwriteFolderLevel;
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
  function holdCamera(active){space=active;canvas.classList.toggle('pan-ready',active);if(active&&playHover){playHover=null;schedule();}}
  document.addEventListener('keyup',e=>{if(e.code==='Space')holdCamera(false);});
  window.addEventListener('blur',()=>{holdCamera(false);endDrag(null,true);});
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'&&drag){endDrag(null,true);e.preventDefault();return;}
    if(e.key==='Escape'&&templateDrawing){templateDrawing=null;refreshTemplate();return;}
    if(e.key==='Escape'&&pending){cancelPlacement();say('Đã dừng đặt đồ. Bấm một món trên nền để di chuyển.');return;}
    if(e.target.closest('input:not([type="checkbox"]):not([type="radio"]),textarea,[contenteditable]'))return;
    if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&(e.key==='9'||e.key==='0')){
      if(!e.repeat&&!drag&&!paletteGesture?.moved)void changeArt(e.key==='9'?'original':'new');
      e.preventDefault();
      return;
    }
    if(e.target.closest('select'))return;
    if(game&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='z'){
      if(undoBotStep())e.preventDefault();
      return;
    }
    if(e.code==='Space'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
      holdCamera(true);
      if(canvas.matches(':hover')||!e.target.closest('button,a,summary,label'))e.preventDefault();
    }
    if(!canEdit()||drag||templateDrawing)return;
    if(e.ctrlKey||e.metaKey){
      switch(e.key.toLowerCase()){
        case 'z':rewind(!e.shiftKey);break;
        case 'y':rewind(false);break;
        case 'a':cancelPlacement();setSelection(editorItems().map(it=>it.uid));break;
        case 'd':duplicate();break;
        case 'c':
          if(!selection.size)return;
          clipboard=sorted(chosen()).map(it=>({...it}));pasteOffset=0;
          say(`Đã sao chép ${clipboard.length} món.`);break;
        case 'v':if(!clipboard.length)return;if(pasteItems(clipboard,pasteOffset+1))pasteOffset++;break;
        default:return;
      }
    }else{
      const step=e.shiftKey?10:1;
      switch(e.key.toLowerCase()){
        case 'm':if(!e.repeat)setMarquee(!marqueeMode);break;
        case 'f':focusSelection();break;
        case 'escape':if(marqueeMode)setMarquee(false);else setSelection([]);break;
        case 'delete':removeItem();break;
        case '[':if(e.shiftKey)turn(15);else arrange(-1);break;
        case ']':if(e.shiftKey)turn(-15);else arrange(1);break;
        case '{':turn(15);break;
        case '}':turn(-15);break;
        case 'arrowleft':if(!selection.size)return;nudge(-step,0);break;
        case 'arrowright':if(!selection.size)return;nudge(step,0);break;
        case 'arrowup':if(!selection.size)return;nudge(0,step);break;
        case 'arrowdown':if(!selection.size)return;nudge(0,-step);break;
        default:return;
      }
    }
    e.preventDefault();
  });
}
function levelExportName(){
  const previewRow=variantPreview?.rowIndex ?? -1;
  const index=previewRow>=0?previewRow:Math.max(0,batchPos);
  return `Level_${index+1}.json`;
}

function unityPackMessage(message,error=false){
  const status=$('unityPackStatus');
  status.textContent=message;
  status.dataset.error=String(error);
}

const canPickUnityPackFolder=()=>typeof window.showDirectoryPicker==='function'&&!unityPackFolderUnavailable;
async function pickUnityPackDestination(){
  if(unityPackExporting||!canPickUnityPackFolder())return;
  try{
    unityPackFolder=await window.showDirectoryPicker({id:'tidy-unity-pack',mode:'readwrite'});
    unityPackMessage('');
  }catch(error){
    if(error.name==='SecurityError'||error.name==='NotSupportedError'){
      unityPackFolderUnavailable=true;
      unityPackFolder=null;
      unityPackMessage('Trình duyệt cho lưu gói dưới dạng ZIP trong phiên này.');
    }else if(error.name!=='AbortError')unityPackMessage(error.message,true);
  }
  renderUnityPackExport();
}

function renderUnityPackExport(){
  const mode=$('unityPackSelection').value,withArt=$('unityPackWithArt').checked;
  const canPickFolder=canPickUnityPackFolder();
  $('unityPackRangeField').hidden=mode!=='range';
  $('unityPackArtFiles').hidden=!withArt;
  $('unityPackArtStatus').textContent=unityPackArt?`Đã nhận ${unityPackArt.size.toLocaleString('vi-VN')} ảnh mới`:'Chọn Art/New trong thư mục tool.';
  $('unityPackDestination').hidden=!canPickFolder;
  $('unityPackDestinationName').textContent=unityPackFolder?.name??'Chưa chọn nơi lưu';
  $('unityPackHelp').textContent=`Giữ số file level theo bộ đang mở. Gói gồm Levels và index.json${withArt?' cùng ảnh mới được các level đã chọn sử dụng.':'.'}`;
  for(const id of ['closeUnityPack','unityPackSelection','unityPackRange','unityPackWithArt','unityPackPickArt','unityPackPickDestination']){
    $(id).disabled=unityPackExporting;
  }
  const button=$('unityPackSubmit');
  button.disabled=unityPackExporting||withArt&&!unityPackArt||canPickFolder&&!unityPackFolder;
  button.textContent=unityPackExporting?'Đang xuất…':canPickFolder?'Xuất bộ':'Lưu gói ZIP…';
}

function openUnityPackExport(){
  if(!batch?.levels.length||batchPos<0||!canEdit()||drag||variantPreview||busyImport||unityPackExporting)return;
  syncBatch();
  const select=$('unityPackSelection');
  select.value='all';
  select.options[0].textContent=`Tất cả ${batch.levels.length} level`;
  select.options[1].textContent=`Level đang mở · ${batchPos+1}`;
  $('unityPackRange').value='';
  unityPackMessage('');
  renderUnityPackExport();
  $('unityPackDialog').showModal();
}

async function exportUnityPack(){
  if(unityPackExporting||!batch?.levels.length)return;
  const withArt=$('unityPackWithArt').checked;
  const useFolder=canPickUnityPackFolder(),folder=useFolder?unityPackFolder:null;
  if(withArt&&!unityPackArt||useFolder&&!folder)return;
  let selected;
  try{
    selected=TidyUnityPack.positions($('unityPackSelection').value,$('unityPackRange').value,batch.levels.length,batchPos);
  }catch(error){unityPackMessage(error.message,true);return;}
  syncBatch();
  const levels=batch.levels,template=batch.key===gddUpdatedKey?window.TIDY_GDD_UNITY_INDEX:undefined;
  unityPackExporting=true;renderUnityPackExport();unityPackMessage('Đang chuẩn bị xuất…');
  try{
    const plan=TidyUnityPack.prepare(levels,selected,template,withArt?unityPackArt:null);
    const progress=(done,total)=>{
      if(done===total||done%10===0)unityPackMessage(folder?`Đã ghi ${done}/${total} file…`:`Đang đóng gói ${done}%…`);
    };
    let name;
    if(folder)name=await TidyUnityPack.writeFolder(folder,plan,progress);
    else{
      name=plan.name+'.zip';
      let target;
      try{
        target=await window.showSaveFilePicker?.({id:'tidy-unity-pack-zip',suggestedName:name,
          types:[{description:'Gói Unity ZIP',accept:{'application/zip':['.zip']}}]});
      }catch(error){
        if(error.name!=='SecurityError'&&error.name!=='NotSupportedError')throw error;
      }
      const archive=await TidyUnityPack.makeZip(plan,progress);
      if(target){
        const writable=await target.createWritable();
        try{await writable.write(archive);await writable.close();}
        catch(error){await writable.abort().catch(()=>{});throw error;}
        name=target.name;
      }else downloadBlob(name,archive);
    }
    const message=`Đã xuất ${plan.entries.length} level${withArt?` và ${plan.assets.size.toLocaleString('vi-VN')} ảnh mới`:''} vào ${name}.`;
    unityPackMessage(message);
    say(message);
  }catch(error){
    if(error.name==='AbortError')unityPackMessage('');
    else unityPackMessage(error.message,true);
  }finally{unityPackExporting=false;renderUnityPackExport();}
}

const localLevelCapture=()=>location.protocol==='file:';

function levelCaptureMessage(message,error=false){
  const status=$('levelCaptureStatus');
  status.textContent=message;
  status.dataset.error=String(error);
}

function renderLevelCapture(){
  const local=localLevelCapture(),busy=!!levelCaptureJob,total=batch?.levels.length??0;
  const artFolder=levelCaptureArtName||(liveArt&&!liveArtPermissionLost?liveArt.root.name:'');
  $('levelCaptureArt').hidden=!local;
  $('levelCaptureArtName').textContent=artFolder?'Đang dùng '+artFolder:'Cấp quyền đọc Art để lưu PNG khi mở tool offline.';
  $('closeLevelCapture').disabled=busy;
  $('pickLevelCaptureArt').disabled=busy;
  $('levelCaptureFrame').disabled=busy;
  $('levelCaptureHud').disabled=busy;
  $('captureCurrentLevel').disabled=busy||!level||local&&!artFolder;
  $('captureAllLevels').disabled=busy||!total||local&&!artFolder;
  $('captureAllLevels').textContent=total?`Chụp tất cả level (${total})`:'Chụp tất cả level';
  $('cancelLevelCapture').hidden=!busy;
  $('cancelLevelCapture').disabled=!!levelCaptureJob?.cancelled;
}

function openLevelCapture(){
  if(!level||playingLoad||drag||busyImport||levelCaptureJob)return;
  $('levelCaptureProgress').hidden=true;
  levelCaptureMessage('');
  renderLevelCapture();
  $('levelCaptureDialog').showModal();
}

async function pickLevelCaptureArt(){
  if(levelCaptureJob)return;
  if(!window.showDirectoryPicker){$('levelCaptureArtInput').click();return;}
  try{
    const directory=await window.showDirectoryPicker({id:'tidy-capture-art',mode:'read',
      ...(savedArtDirectory&&{startIn:savedArtDirectory})});
    const root=await TidyLiveArt.open(directory);
    const read=TidyLiveArt.fileReader(root);
    levelCaptureReader=url=>read(captureArtParts(url));
    levelCaptureArtName=root.name;
    levelCaptureMessage('');
  }catch(error){
    if(error.name==='SecurityError'||error.name==='NotSupportedError'){$('levelCaptureArtInput').click();return;}
    if(error.name!=='AbortError')levelCaptureMessage(error.message,true);
  }
  renderLevelCapture();
}

function captureArtParts(url){
  return url.slice('./Art/'.length).split('/').map(decodeURIComponent);
}

function useLevelCaptureArtFiles(event){
  const files=[...event.target.files];
  event.target.value='';
  if(!files.length)return;
  const byPath=new Map();
  for(const file of files){
    const parts=file.webkitRelativePath.split('/'),art=parts.indexOf('Art');
    if(art<0||!['New','Original','BoosterHUD','UnityBoxHUD'].includes(parts[art+1]))continue;
    byPath.set(parts.slice(art+1).join('/'),file);
  }
  if(!byPath.size){levelCaptureMessage('Chọn thư mục Art của tool, nơi có cả New và Original.',true);return;}
  levelCaptureReader=url=>byPath.get(captureArtParts(url).join('/'));
  levelCaptureArtName='Art';
  levelCaptureMessage('');
  renderLevelCapture();
}

function cancelLevelCaptures(){
  if(levelCaptureJob)levelCaptureJob.cancelled=true;
  renderLevelCapture();
}

async function exportLevelCaptures(all){
  if(levelCaptureJob||!level||all&&!batch?.levels.length)return;
  const liveRoot=liveArt&&!liveArtPermissionLost?liveArt.root:null;
  let read=levelCaptureReader;
  if(!localLevelCapture()){
    read=async url=>{
      const result=await fetch(url,{cache:'no-cache'});
      return result.ok?result.blob():null;
    };
  }else if(!read&&liveRoot){
    const readFile=TidyLiveArt.fileReader(liveRoot);
    read=url=>readFile(captureArtParts(url));
  }
  if(!read)return;
  syncBatch();
  const docs=all?batch.levels:[level];
  const mode=all?previewArtChoice:activeArtSource();
  const first=all?1:batchPos>=0?batchPos+1:boosterLevelNumber();
  const format=$('levelCaptureFrame').value,hud=$('levelCaptureHud').value;
  const suffix=hud==='basic'?format:`${format}_${hud==='full'?'FullUI':'NoUI'}`;
  const name=all?`Level_${suffix}_${docs.length}_man.zip`:`Level_${first}_${suffix}.zip`;
  const banner=showBoosterBanner;
  const job=levelCaptureJob={cancelled:false};
  const progress=$('levelCaptureProgress'),zip=new JSZip(),failed=[];
  progress.hidden=false;progress.max=docs.length;progress.value=0;
  renderLevelCapture();
  let hudArt;
  try{
    levelCaptureMessage('Đang chuẩn bị ảnh…');
    hudArt=await TidyLevelCapture.loadHud(hud,read);
    for(const [index,doc] of docs.entries()){
      if(job.cancelled)break;
      const number=first+index;
      levelCaptureMessage(`Đang chụp level ${number} · ${index+1}/${docs.length} · ${mode==='new'?'Art mới':'Art gốc'}`);
      try{
        const {start,ending}=await TidyLevelCapture.takePair(doc,mode,read,{format,hud,hudArt,number,banner});
        if(job.cancelled)break;
        zip.file(`Level_${number}_Start.png`,start);
        zip.file(`Level_${number}_Ending.png`,ending);
      }catch(error){
        if(error.name==='NotAllowedError'||error.name==='SecurityError')throw error;
        failed.push(`Level ${number} · ${error.message}`);
      }
      progress.value=index+1;
    }
    if(job.cancelled){levelCaptureMessage('Đã dừng chụp ảnh.');return;}
    const count=docs.length-failed.length;
    if(count){
      levelCaptureMessage('Đang đóng gói ảnh…');
      const archive=await zip.generateAsync({type:'blob',streamFiles:true});
      if(job.cancelled){levelCaptureMessage('Đã dừng chụp ảnh.');return;}
      downloadBlob(name,archive);
    }
    const summary=`Đã xuất ${count*2} ảnh cho ${count}/${docs.length} level.${count?' '+name:''}`;
    levelCaptureMessage([summary,...failed].join('\n'),!!failed.length);
    if(count)say(summary);
  }catch(error){
    const message=error.name==='NotAllowedError'||error.name==='SecurityError'
      ?'Chọn lại thư mục Art để cấp quyền đọc ảnh.':error.message;
    levelCaptureMessage(message,true);
  }finally{
    hudArt?.release();
    levelCaptureJob=null;
    renderLevelCapture();
    rescheduleBatchScan();
  }
}

function saveLevelData(filename, encode, indent){
  try{download(filename,encode(),indent);}
  catch(error){say(error.message);}
}
function renderJson(){
  const unityFormat=$('jsonFormat').value==='unity';
  const display=$('jsonContent');
  $('openJson').disabled=!canEdit()||!!variantPreview;
  $('saveJson').disabled=!canEdit();
  try{
    const data=unityFormat?Offline.unity(level):Offline.compact(level);
    const formatted=Offline.formatJson(data);
    if(display.value!==formatted){
      display.value=formatted;
      display.scrollTop=0;
      display.scrollLeft=0;
    }
    $('jsonNote').textContent=unityFormat
      ?'id là tên ảnh theo catalog. sourceId giữ mã gốc. art và bg trỏ tới file ảnh.'
      :'bg và id tra trong catalog. content xếp từ dưới lên. order là thứ tự mở hộp.';
  }catch(e){
    $('saveJson').disabled=true;
    display.value='';
    $('jsonNote').textContent=e.message;
  }
}
function renderFileButtons(){
  for(const [id,format,label] of [['download','tool','JSON'],['unity','unity','Unity']]){
    const handle=fileTargets[format],button=$(id);
    button.textContent=handle?`Lưu Data ${label}`:`Xuất ${label}…`;
    button.title=handle?`Lưu vào ${handle.name}`:'Chọn thư mục và tên file';
    button.disabled=!canEdit()||fileSaveBusy||!!variantPreview;
  }
  const target=fileTargets.overwrite,overwrite=$('overwriteLevel');
  overwrite.hidden=!target;
  overwrite.title=target?target.file.path:'';
  overwrite.disabled=!canEdit()||busyImport||fileSaveBusy||!!variantPreview;
  renderFolderCheckButton();
  renderQueueRepairControls();
}

async function overwriteFolderLevel(){
  const target=fileTargets.overwrite;
  if(!target||!canEdit()||fileSaveBusy||busyImport||variantPreview||drag)return;
  const doc=clone(level),source=target.file,{handle,path}=source;
  async function currentFile(){
    const file=await handle.getFile();
    if(file.lastModified!==source.lastModified||file.size!==source.size)
      throw Error(`File ${path} đã thay đổi trên đĩa. Mở lại thư mục level để cập nhật.`);
    return file;
  }
  fileSaveBusy=true;renderFileButtons();
  try{
    if(handle.requestPermission&&await handle.requestPermission({mode:'readwrite'})!=='granted'){
      say(`Cần quyền ghi để lưu đè ${path}.`);
      return;
    }
    const payload=await Offline.serializeFolderLevel(await currentFile(),target,doc);
    await currentFile();
    const writable=await handle.createWritable();
    try{
      await writable.write(payload);
      await writable.close();
    }catch(error){await writable.abort().catch(()=>{});throw error;}
    const saved=await handle.getFile();
    source.lastModified=saved.lastModified;source.size=saved.size;
    target.savedRevision=folderLevelRevision(doc,target.format);
    const index=batchFileTargets.findIndex(entry=>entry?.overwrite===target);
    if(index>=0){
      updateBatchOption($('batchLevel').options[index],batch.levels[index],index);
      renderLevelProgress(index);
    }
    saveSoon();say(`Đã lưu đè ${path}.`);
  }catch(error){
    if(error.name==='NotFoundError')say(`Không tìm thấy ${path}. Mở lại thư mục level để cập nhật.`);
    else if(error.name==='NotAllowedError')say(`Cần quyền ghi để lưu đè ${path}.`);
    else if(error.name!=='AbortError')say(error.message);
  }finally{fileSaveBusy=false;renderFileButtons();}
}

async function saveLevelFile(format){
  if(!canEdit()||fileSaveBusy||busyImport||variantPreview)return;
  const targets=fileTargets,unity=format==='unity';
  const filename=levelExportName();
  let data;
  try{data=unity?Offline.unity(level):Offline.compact(level);}
  catch(error){say(error.message);return;}
  let handle=targets[format];
  fileSaveBusy=true;renderFileButtons();
  try{
    if(!handle){
      try{
        handle=await window.showSaveFilePicker?.({id:`tidy-level-${format}`,suggestedName:filename,types:[jsonFileType]});
      }catch(error){
        if(error.name!=='SecurityError'&&error.name!=='NotSupportedError')throw error;
      }
      if(!handle){download(filename,data);say('Đã tải file theo cài đặt tải xuống của trình duyệt.');return;}
    }
    const other=unity?'tool':'unity';
    const same=targets[other]&&await handle.isSameEntry(targets[other]);
    const writable=await handle.createWritable();
    try{
      await writable.write(Offline.formatJson(data));
      await writable.close();
    }catch(error){await writable.abort().catch(()=>{});throw error;}
    targets[format]=handle;
    if(same)delete targets[other];
    saveSoon();say(`Đã lưu ${handle.name}.`);
  }catch(error){
    if((error.name==='NotFoundError'||error.name==='NotAllowedError')&&targets[format]===handle){
      delete targets[format];saveSoon();say('File cũ không ghi được. Bấm Xuất để chọn nơi lưu mới.');
    }else if(error.name!=='AbortError')say(error.message);
  }finally{fileSaveBusy=false;renderFileButtons();}
}

async function initialize(){
  try{setCoverageRule(localStorage.getItem(coveragePreference));}catch{}
  await Promise.all([UnityCoverage.load(),Offline.loadPreviewMasks().catch(()=>{})]);
  catalog=Offline.catalog;
  const storedArt=await readDraft(customArtKey).catch(()=>null);
  customArt=(Array.isArray(storedArt)?storedArt:[]).filter(row=>{
    try{Offline.addLocalArt(row);return true;}catch{return false;}
  });
  assetLookup=new Map(catalog.items.map(a=>[a.path,a]));
  groupNames=new Map(catalog.items.filter(a=>a.group!==null).map(a=>[a.group,a.label]));
  for(const [id,name] of Object.entries(catalog.roomGroups))groupNames.set(+id,name);
  groupNames.set(0,'Chưa gán nhóm');
  const roomNewGroups=new Set(catalog.items.filter(a=>a.family==='roomsort-new').map(a=>a.group));
  const existingGroups=new Set(catalog.items.filter(a=>a.family!=='roomsort-new').map(a=>a.group));
  standardGroups=[...groupNames.keys()].filter(id=>!roomNewGroups.has(id)||existingGroups.has(id));
  $('allRoom').disabled=!Offline.sources.roomsort.length;$('allHappy').disabled=!Offline.sources.happy.length;
  const [storedTemplates,artDirectory]=await Promise.all([
    readDraft('templates').catch(()=>null),readDraft(liveArtDirectoryKey).catch(()=>null),
  ]);
  if(storedTemplates)templates=storedTemplates;
  savedArtDirectory=artDirectory;
  try{
    if(await artDirectory?.queryPermission({mode:'read'})==='granted')
      liveArt=TidyLiveArt.create(artDirectory);
    else liveArtPermissionLost=!!artDirectory;
  }catch{liveArtPermissionLost=!!artDirectory;}
  openLevel(newLevel(),-1,{},false);
  say('Kéo đồ từ catalog RoomSort vào phòng. Chuột phải để kéo nền · lăn để zoom.');
  bind();
  const catalogReady=refreshGddCatalog();
  window.addEventListener('hashchange',openLinkedGddPack);
  await openLinkedGddPack();
  await catalogReady;
  if(customArt.length)void watchLiveArt();
}
initialize().catch(e=>say(`Không mở được tool: ${e.message}`));
