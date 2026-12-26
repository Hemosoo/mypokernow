import { writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
await mkdir('artifacts',{recursive:true});
await build({entryPoints:['tests/browser-harness.ts'],bundle:true,format:'iife',target:'chrome120',outfile:'.test-build/browser-harness.js'});
await build({entryPoints:['tests/hands-harness.ts'],bundle:true,format:'iife',target:'chrome120',outfile:'.test-build/hands-harness.js'});
await writeFile('.test-build/hands.html','<!doctype html><html><head><title>Hands on the page</title><style>'+(await readFile('src/replica/replica.css','utf8')).replace(/@font-face\{[^}]*\}/g,'')+'</style></head><body><script src="./hands-harness.js"></script></body></html>');
await writeFile('.test-build/browser-harness.html','<!doctype html><html><head><title>Engine fixture</title></head><body><script src="./browser-harness.js"></script></body></html>');
// Serve local fixtures over loopback; managed Chrome may disallow file URLs.
const server=createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost');
  const relative=decodeURIComponent(url.pathname).slice(1);
  const file=path.resolve(relative);
  if(!file.startsWith(path.resolve('dist')+path.sep)&&!file.startsWith(path.resolve('.test-build')+path.sep)) {res.writeHead(403).end();return;}
  const body=await readFile(file);
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.woff2')?'font/woff2':'text/html');
  res.end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const harnessUrl=base+'/.test-build/browser-harness.html';
const studioUrl=base+'/dist/index.html';
const profile=await mkdtemp(path.join(tmpdir(),'pnc-chrome-'));
const chromePath=process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome=spawn(chromePath,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-pipe',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--allow-file-access-from-files','--disable-breakpad','--window-size=1440,1000','about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
let chromeLog='';chrome.stderr.on('data',chunk=>{chromeLog+=chunk;});
let id=0,session,buffer='';const pending=new Map(),errors=[];
const call=(method,params={},browser=false)=>new Promise((resolve,reject)=>{const key=++id;const timer=setTimeout(()=>{pending.delete(key);reject(new Error('Chrome protocol timeout: '+method+' '+chromeLog.slice(-1500)));},120000);pending.set(key,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});chrome.stdio[3].write(JSON.stringify({id:key,method,params,...(!browser&&session?{sessionId:session}:{})})+'\0');});
chrome.stdio[4].on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const data=JSON.parse(raw);if(data.id){const entry=pending.get(data.id);pending.delete(data.id);if(data.error)entry?.reject(new Error(JSON.stringify(data.error)));else entry?.resolve(data.result);}if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.exception?.description??data.params.exceptionDetails.text);}});
chrome.on('error',error=>{for(const entry of pending.values())entry.reject(error);pending.clear();});
chrome.once('exit',(code,signal)=>{for(const entry of pending.values())entry.reject(new Error(`Chrome exited during browser verification (code ${code}, signal ${signal}). ${chromeLog.slice(-1500)}`));pending.clear();});
try {
 const page=await call('Target.createTarget',{url:'about:blank'},true);
 session=(await call('Target.attachToTarget',{targetId:page.targetId,flatten:true},true)).sessionId;
 await call('Target.activateTarget',{targetId:page.targetId},true);
 const evaluate=async(expression)=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);return result.result.value;};
 // The old page answers for a moment after a reload is asked for: only a page without the mark is the new one.
 const reload=async()=>{await evaluate('window.__before=true');await call('Page.reload');for(const end=Date.now()+30000;;){if(await evaluate('window.__before!==true&&document.readyState==="complete"').catch(()=>false))return;assert.ok(Date.now()<end,'The page loads again');await sleep(50);}};
 await call('Runtime.enable');await call('Page.enable');await call('Page.bringToFront');
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 async function until(expression,timeout=8000){const deadline=Date.now()+timeout;while(Date.now()<deadline){if(await evaluate(expression))return;await sleep(100);}throw new Error('Timed out: '+expression+' '+JSON.stringify({errors, page:await evaluate('({url:location.href,body:document.body?.innerText})'),chromeLog:chromeLog.slice(-2000)}));}
 // Whole random hands, played by the rules on the page itself: every state is read exactly, and every action noticed once.
 await call('Page.navigate',{url:base+'/.test-build/hands.html'});await until('!!globalThis.__pncHands');const played=await evaluate('__pncHands.run(1,48,6)');
 console.log('Hands on the page:',played.hands,'hands,',played.frames,'changes');assert.ok(played.hands===288&&played.frames>3000,'Hands were played');assert.deepEqual(played.wrong,[],'Every hand was read as it was played');
 await call('Page.navigate',{url:harnessUrl});
 await until('!!globalThis.__pncTest');
 assert.equal(await evaluate('document.visibilityState'),'visible','Harness must be active for animation clocks');
 const engine=await evaluate('globalThis.__pncTest.runAll()');console.log('Chrome animation checks:',engine);
 const assembly=await evaluate('(async()=>{globalThis.__assembly=await globalThis.__pncTest.assemblyFrames(); return globalThis.__assembly.frames;})()');
 console.log('Assembly handoff geometry:',assembly);
 for(const t of [.94,.984,.985]) {
  await evaluate(`globalThis.__assembly.sample(${t})`);
  const shot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile(`artifacts/assembly-${t}.png`,Buffer.from(shot.data,'base64'));
 }
 await evaluate('globalThis.__assembly.clear()');
 const go=(label)=>`[...document.querySelectorAll(".rail-item")].find(x=>x.textContent.trim()===${JSON.stringify(label)}).click()`;
 const effectsTab=go('Effects');
 await call('Page.navigate',{url:studioUrl});
 // First run asks how to start; the full studio is one of the two choices.
 await until('!!document.querySelector(".welcome")',15000);
 await evaluate(`[...document.querySelectorAll('.welcome-choice')].find(b=>b.textContent.includes('Customize everything')).click()`);
 await until('document.querySelectorAll(".before-after video").length===2',15000);
 // Discover opens on the before-and-after comparison: both clips play, looped, in step, with no live table behind them.
 const comparison=await evaluate(`(async()=>{const [b,a]=document.querySelectorAll('.before-after video');const t=performance.now();while(performance.now()-t<8000&&!(a.currentTime>1.5&&b.currentTime>1.5))await new Promise(r=>setTimeout(r,100));return {a:a.currentTime,b:b.currentTime,loop:a.loop&&b.loop,paused:a.paused||b.paused};})()`);
 assert.ok(comparison.a>1.5&&!comparison.paused&&comparison.loop,'The comparison plays on its own, looped: '+JSON.stringify(comparison));
 assert.ok(Math.abs(comparison.a-comparison.b)<0.25,'Both comparison clips stay in step: '+JSON.stringify(comparison));
 assert.equal(await evaluate('document.querySelectorAll(".live-table-frame").length'),0,'Discover renders no hidden preview table');
 // The row of themes is wider than the page: it moves by its arrows, without a scroll bar.
 const shelf=()=>evaluate(`(()=>{const row=document.querySelector('.theme-row'),[back,on]=document.querySelectorAll('.shelf-tools .icon-button');return {bar:row.offsetHeight-row.clientHeight,style:getComputedStyle(row).scrollbarWidth,left:row.scrollLeft>2,back:!back.disabled,on:!on.disabled};})()`);
 assert.deepEqual(await shelf(),{bar:0,style:'none',left:false,back:false,on:true},'The theme row starts at its beginning, with no scroll bar');
 await evaluate(`document.querySelector('[aria-label="More themes"]').click()`);await until(`!document.querySelector('[aria-label="Earlier themes"]').disabled`);assert.equal((await shelf()).left,true,'The arrow moves the row');
 await evaluate(`document.querySelector('.theme-row').scrollTo({left:0,behavior:'instant'})`);
 await evaluate(effectsTab);await until('document.querySelectorAll(".fx-card").length>0&&!!document.querySelector(".live-table.is-ready")',15000);await sleep(500);
 const layout=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,small:[...document.querySelectorAll("body *")].filter(e=>e.offsetParent!==null&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<12).length})');
 assert.ok(layout.scroll<=layout.width,'Desktop horizontal overflow');assert.equal(layout.small,0,'No studio text is smaller than 12px');
 // Every effect plays on the live table: the house's from their own moment in Classic, and each other theme's in the theme it belongs to.
 const quieten=async()=>{await evaluate(`document.querySelector('[aria-label="Pause animation"]')&&document.querySelector('[aria-label="Reset the table"]').click()`);await sleep(100);};
 const settled=async()=>{await sleep(250);await until(`!document.querySelector('[aria-label="Pause animation"]')`,12000);};
 const rail=()=>evaluate(`[...document.querySelectorAll('.rail-main .rail-item span')].map(x=>x.textContent)`),replica='document.querySelector(".live-table-frame").contentWindow.__pncReplica';
 assert.deepEqual(await rail(),['Discover','Themes','Appearance','Effects']);
 let tried=0;
 for(const [index,count] of [[0,4],[1,5],[2,7]]){
  await evaluate(`document.querySelectorAll('.event-tab')[${index}].click()`);await sleep(150);
  const offered=await evaluate(`[...document.querySelectorAll('.fx-pick')].map(button=>button.getAttribute('aria-label'))`);assert.equal(offered.length,count);
  for(const label of offered){await quieten();await evaluate(`document.querySelector(${JSON.stringify(`[aria-label="${label}"]`)}).click()`);await settled();tried++;}
 }
 for(const [name,extra] of [['Anime'],['Rain District'],['Breach'],['Arcade'],['Puppy','Puppy'],['Cat Café','Cat']]){
  await quieten();await evaluate(go('Themes'));await sleep(250);await evaluate(`document.querySelector('[aria-label="Use ${name}"]').click()`);await sleep(250);await evaluate(effectsTab);await until(`document.querySelectorAll('.move').length===4`);
  assert.deepEqual(await rail(),['Discover','Themes','Appearance','Effects',...(extra?[extra]:[])]);assert.equal(await evaluate(`document.querySelectorAll('.fx-card').length`),0,`${name} offers only its own moves`);
  if(extra)await until(`!!${replica}.runtime.companionDebug?.()?.visible`,20000);
  for(let i=0;i<4;i++){await quieten();await evaluate(`document.querySelectorAll('.move-media')[${i}].click()`);await settled();tried++;}
  const page=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(`artifacts/effects-${name.toLowerCase().replace(/[^a-z]+/g,'-')}.png`,Buffer.from(page.data,'base64'));
 }
 console.log('Effects tried on the live table:',tried);
 await evaluate(go('Themes'));await sleep(250);await evaluate(`document.querySelector('[aria-label="Use Classic"]').click()`);await sleep(250);await evaluate(effectsTab);await until('document.querySelectorAll(".fx-card").length>0');
 // What an effect says about itself, with its buttons, stays whole at the foot of the list.
 await evaluate(`document.querySelector('.fx-pick').click()`);await sleep(150);assert.ok(await evaluate(`(()=>{const card=document.querySelector('.fx-detail').getBoundingClientRect(),panel=document.querySelector('.panel').getBoundingClientRect();return card.bottom<=panel.bottom&&card.top>panel.top;})()`),'The effect at hand is described in full');await quieten();await settled();
 // A hovered effect card plays its recorded clip.
 const clip=await evaluate(`(async()=>{const tile=document.querySelector('.fx-card');tile.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));tile.dispatchEvent(new MouseEvent('mouseenter'));
  const t=performance.now();while(performance.now()-t<6000){const v=tile.querySelector('video');if(v&&v.readyState>=2&&v.currentTime>0)return v.videoWidth;await new Promise(r=>setTimeout(r,100));}const v=tile.querySelector('video');return v?'video '+v.readyState+' '+(v.error&&v.error.code)+' '+v.currentSrc:'no video';})()`);
 assert.ok(typeof clip==='number'&&clip>0,'A hovered effect card plays its clip: '+clip);
 await evaluate(`document.querySelectorAll('.event-tab')[2].click()`);await sleep(200);
 // Classic starts on Shuffle. Switched off here, which has to survive the reload below.
 assert.equal(await evaluate(`document.querySelector('[aria-label="Shuffle the turn"]').getAttribute('aria-checked')`),'true');
 await evaluate(`document.querySelector('[aria-label="Shuffle the turn"]').click()`);await sleep(150);
 assert.equal(await evaluate(`document.querySelector('[aria-label="Shuffle the turn"]').getAttribute('aria-checked')`),'false');
 await evaluate(`document.querySelector('[aria-label="Replay animation"]').click()`);
 await sleep(250);
 await until(`!document.querySelector('[aria-label="Pause animation"]')`,12000);
 await sleep(500);
 // A whole hand plays and reports each street as it goes.
 await evaluate(`[...document.querySelectorAll('.player-streets button')].find(b=>b.textContent.trim()==='Hand').click()`);
 await until(`/^Now: /.test(document.querySelector('.player-now small').textContent)`,15000);
 await evaluate(`document.querySelector('[aria-label="Reset the table"]').click()`);await sleep(300);
 // Holding C shows the table without the theme, then restores it.
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'c',code:'KeyC',text:'c'});await sleep(400);
 assert.equal(await evaluate(`document.querySelector('.live-table-frame').contentDocument.documentElement.hasAttribute('data-pnc-skin')`),false,'Compare shows the plain table');
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'c',code:'KeyC'});await sleep(400);
 assert.equal(await evaluate(`document.querySelector('.live-table-frame').contentDocument.documentElement.getAttribute('data-pnc-skin')`),'on','Releasing C restores the theme');
 // A theme previewed from the gallery reaches the live table without being applied.
 await evaluate(go('Themes'));await sleep(400);
 await evaluate(`document.querySelector('[aria-label="Preview Neon on the table"]').click()`);
 await until(`!!document.querySelector('.stage-banner')&&document.querySelector('.live-table-frame').contentWindow.__pncReplica.theme.id==='room-neon'`,8000);
 assert.equal(await evaluate(`document.querySelector('.switcher-text b').textContent`),'Classic','Previewing does not apply');
 await evaluate(`document.querySelector('.stage-banner .ghost-button').click()`);await sleep(300);
 // The companion acts on request on the live table.
 await evaluate(`document.querySelector('[aria-label="Use Puppy"]').click()`);await sleep(300);
 await evaluate(go('Puppy'));
 await until(`!!${replica}.runtime.companionDebug?.()?.visible`,20000);await sleep(800);
 await evaluate(`[...document.querySelectorAll('.trick')].find(b=>b.textContent==='Celebrate').click()`);
 await until(`${replica}.runtime.companionDebug().state!=='IDLE'`,5000);
 // The cat lives in Cat Café, and performs its own tricks.
 await evaluate(go('Themes'));await sleep(250);await evaluate(`document.querySelector('[aria-label="Use Cat Café"]').click()`);await sleep(250);await evaluate(go('Cat'));
 await until(`${replica}.theme.companion?.kind==='cat'&&${replica}.runtime.companionDebug?.()?.visible`,20000);await sleep(800);
 await evaluate(`[...document.querySelectorAll('.trick')].find(b=>b.textContent==='Groom').click()`);await sleep(300);
 await evaluate(`[...document.querySelectorAll('.trick')].find(b=>b.textContent==='Celebrate').click()`);
 await until(`${replica}.runtime.companionDebug().state!=='IDLE'`,5000);
 // The yarn-ball flop, performed by the cat on the live table.
 const catFlop=await evaluate(`(async()=>{const r=${replica};const states=new Set();let handle;r.onAnimation(h=>{handle=h;});r.play('flop');const t=performance.now();while(performance.now()-t<6000){states.add(r.runtime.companionDebug()?.state);await new Promise(x=>setTimeout(x,60));if(handle&&handle.progress>=1)break;}r.onAnimation(undefined);return {states:[...states],finished:handle?.progress};})()`);
 console.log('Cat flop:',catFlop);
 assert.ok(catFlop.states.includes('PUSHING_CARD')&&catFlop.finished===1,'The cat bats the yarn ball through the flop');
 await evaluate(go('Themes'));await sleep(250);await evaluate(`document.querySelector('[aria-label="Use Classic"]').click()`);await sleep(400);
 // Wins: the Win tab plays your own win, and the banner names your hand on the live table.
 await evaluate(effectsTab);await until(`[...document.querySelectorAll('.event-tab')].some(b=>b.textContent.startsWith('Win'))`,5000);
 await evaluate(`[...document.querySelectorAll('.event-tab')].find(b=>b.textContent.startsWith('Win')).click()`);await until(`!!document.querySelector('[aria-label="Play: You won"]')`,5000);
 // Start from a quiet table: nothing else playing that could take the stage back.
 await until(`!!document.querySelector('.player .play[aria-label="Play animation"]')`,10000);await sleep(300);
 await evaluate(`document.querySelector('[aria-label="Play: You won"]').click()`);
 await until(`(${replica}.runtime.stage.root.querySelector('.pnc-banner')?.textContent??'').includes('Full house, kings over sevens')`,8000);
 assert.equal(await evaluate(`document.querySelector('.player-now small').textContent`),'Win');
 await sleep(3600);
 // Scrubbing: dragging holds the effect at that moment; letting go carries on.
 await evaluate(`[...document.querySelectorAll('.event-tab')].find(b=>b.textContent.startsWith('Flop')).click()`);await sleep(250);
 await until(`!document.querySelector('.scrub').disabled`,5000);
 const scrub=await evaluate(`(async()=>{const s=document.querySelector('.scrub');s.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
   const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(s,'500');s.dispatchEvent(new Event('input',{bubbles:true}));
   await new Promise(r=>setTimeout(r,400));const held=Number(s.value);await new Promise(r=>setTimeout(r,300));const still=Number(s.value);
   s.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));await new Promise(r=>setTimeout(r,500));return {held,still,after:Number(s.value)};})()`);
 console.log('Scrub:',scrub);
 assert.ok(Math.abs(scrub.held-500)<=5&&scrub.held===scrub.still,'Scrubbing holds the effect on the chosen moment');
 assert.ok(scrub.after>scrub.held||await evaluate(`document.querySelector('.scrub').disabled`),'Letting go carries on');
 await evaluate(go('Themes'));await sleep(250);await evaluate(`document.querySelector('[aria-label="Use Puppy"]').click()`);await sleep(250);await evaluate(go('Puppy'));await sleep(400);
 await evaluate(`[...document.querySelectorAll('.swatch')].find(b=>b.textContent==='Midnight').click()`);await sleep(400);
 await evaluate(go('Themes'));await sleep(300);
 // Every theme can be watched before it is chosen, in the house order. The Puppy (its coat) and Classic (its turn) have been changed above, so no recording fits them: the real table plays them.
 const gallery=await evaluate(`[...document.querySelectorAll('.theme-card')].map(card=>[card.querySelector('.theme-info b').textContent,card.querySelector('.thumb-time')?.textContent??'none'])`);
 console.log('Gallery:',gallery.map(([name,length])=>name+' '+length).join(', '));
 assert.deepEqual(gallery.map(([name])=>name),['The Salon','Anime','Puppy','Cat Café','Chrome','Rain District','Breach','Neon','Arcade','Classic']);
 assert.ok(gallery.every(([,length])=>/^0:[01]\d$/.test(length)),'Every theme says how long its preview is, recorded or not');
 const puppyCard=`[...document.querySelectorAll('.theme-card')].find(card=>card.querySelector('.theme-info b').textContent==='Puppy')`;
 await evaluate(`${puppyCard}.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}))`);
 await until(`!!${puppyCard}.querySelector('.thumb-live.ready')`,20000);
 const live=`${puppyCard}.querySelector('.thumb-live').contentWindow`;
 assert.equal(await evaluate(`${live}.__pncReplica.theme.companion.coat`),'midnight','The live preview shows the theme as it was changed');
 // Its time counts down to the end of the river's effect, and then starts again.
 const told=await evaluate(`(async()=>{const card=${puppyCard},left=()=>card.querySelector('.thumb-time').textContent,seen=[],t=performance.now();let river=false;while(performance.now()-t<40000){const now=left();if(seen.at(-1)!==now)seen.push(now);river||=${live}.__pncReplica.scenario.state.board.length===5;if(river&&seen.length>3&&now>seen.at(-2))break;await new Promise(r=>setTimeout(r,60));}return {seen,river,bar:!!card.querySelector('.thumb-progress')};})()`);
 console.log('Live preview counts down:',told.seen.join(' '));
 assert.ok(told.river&&told.bar,'The flop and the river are played');const low=told.seen.slice(0,-1);assert.ok(low.every((time,i)=>!i||time<low[i-1])&&['0:00','0:01'].includes(low.at(-1)),'The time on the card is the time it takes');
 await evaluate(`${puppyCard}.dispatchEvent(new MouseEvent('mouseout',{bubbles:true,relatedTarget:document.body}))`);await sleep(200);
 assert.equal(await evaluate(`document.querySelectorAll('.thumb-live').length`),0,'Moving away ends it');
 // The Salon has a page of its own instead of effects and looks it would not use, and what is set there happens in the room at once.
 await evaluate(`document.querySelector('[aria-label="Use The Salon"]').click()`);await sleep(300);assert.deepEqual(await rail(),['Discover','Themes','Room']);await evaluate(go('Room'));
 await until(`!!${replica}.salon()?.ready&&!document.querySelector('.live-table-note')`,60000);assert.equal(await evaluate(`document.querySelectorAll('.compare,.scrub').length`),0);
 const tip=`(()=>{const d=document.querySelector('.live-table-frame').contentDocument,host=d.querySelector('[data-pnc-overlay="salon-hint"]'),at=/translate\\((-?\\d+)px, ?(-?\\d+)px\\)/.exec(host?.style.transform??'');return !!at&&d.elementFromPoint(Number(at[1])+40,Number(at[2])+16)===host;})()`;
 await until(tip,20000);const roomPage=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile('artifacts/room-page.png',Buffer.from(roomPage.data,'base64'));
 await evaluate(`document.querySelector('[aria-label="Hold to see your cards hint"]').click()`);await until(`!${tip}`,8000);
 const drawn=await evaluate(`${replica}.salon().quality`),other=drawn==='low'?'Medium':'Low';await evaluate(`[...document.querySelectorAll('[aria-label="Graphics quality"] [role=radio]')].find(b=>b.textContent===${JSON.stringify(other)}).click()`);
 await until(`${replica}.salon()?.ready&&${replica}.salon().quality===${JSON.stringify(other.toLowerCase())}`,60000);console.log('The room, from its page:',drawn,'to',other.toLowerCase());
 assert.equal(await evaluate(tip),false,'The hint stays away when the room opens again');await evaluate(`[...document.querySelectorAll('.room-page .text-button')].find(b=>b.textContent.startsWith('Reset')).click()`);await sleep(200);
 await evaluate(go('Themes'));await sleep(300);
 await evaluate(`document.querySelector('[aria-label="Use Classic"]').click()`);await sleep(400);
 await reload();await until('document.querySelectorAll(".rail-item").length===7');await evaluate(effectsTab);await until('document.querySelectorAll(".fx-card").length>0');await sleep(300);
 // Reload selects the studio's initial street, so return to the turn, saved with Shuffle off.
 await evaluate(`document.querySelectorAll('.event-tab')[2].click()`);await sleep(150);
 assert.equal(await evaluate(`document.querySelector('[aria-label="Shuffle the turn"]').getAttribute('aria-checked')`),'false');
 const screenshot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile('artifacts/studio.png',Buffer.from(screenshot.data,'base64'));
 // Settings persist and survive a reload of the standalone development studio.
 const settingsTab=go('Settings');
 await evaluate(settingsTab);await sleep(150);
 await evaluate(`document.querySelector('[aria-label="Reduced motion"]').click()`);await sleep(600);
 await reload();await until('document.querySelectorAll(".rail-item").length===7');await sleep(500);
 await evaluate(settingsTab);await sleep(150);
 assert.equal(await evaluate(`document.querySelector('[aria-label="Reduced motion"]').getAttribute('aria-checked')`),'true');
 await call('Emulation.setDeviceMetricsOverride',{width:1100,height:900,deviceScaleFactor:1,mobile:false});await sleep(200);
 assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Small desktop horizontal overflow');
 // A report reads this browser, and fits a small window without pushing its button out of reach.
 await evaluate(go('Report'));await until(`document.querySelector('.report-dialog pre')?.textContent.includes('Graphics: ')`);
 console.log('Report details:',await evaluate(`document.querySelector('.report-dialog pre').textContent`));
 for(const [width,height] of [[1100,900],[390,700]]){
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(200);
  assert.deepEqual(await evaluate(`(()=>{const box=document.querySelector('.report-dialog').getBoundingClientRect(),button=document.querySelector('.report-dialog .button-row .primary-button');button.scrollIntoView({block:'nearest'});const at=button.getBoundingClientRect();return [box.left>=0&&box.right<=innerWidth,at.bottom<=innerHeight&&at.top>=0,document.documentElement.scrollWidth<=innerWidth];})()`),[true,true,true],`The report window fits ${width}×${height}`);
 }
 await call('Emulation.setDeviceMetricsOverride',{width:1100,height:900,deviceScaleFactor:1,mobile:false});await evaluate(`document.querySelector('.report-dialog [aria-label="Close"]').click()`);
 await call('Page.navigate',{url:base+'/dist/preview.html'});
 await until('!!globalThis.__pncReplica');
 await sleep(400);
 assert.equal(await evaluate('document.documentElement.getAttribute("data-pnc-skin")'),'on');
 assert.equal(await evaluate('document.querySelectorAll(".table-player").length'),6);
 const rooms=await evaluate('Array.from(document.querySelector("select").options).map(x=>x.value)');
 const beyond=()=>evaluate(`(()=>{const d=document.scrollingElement;return [d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight];})()`);
 for (const room of rooms) {
  await evaluate(`(()=>{const select=document.querySelector('select');select.value=${JSON.stringify(room)};select.dispatchEvent(new Event('change'));})()`);
  await sleep(200);
  assert.deepEqual(await beyond(),[0,0],`${room} gives the page nothing to scroll to`);
  // Facing a bet PokerNow switches Check off: it has to look it, whatever the theme. And at a showdown both cards of a hand can be read, also the one the best five do without.
  const quiet=await evaluate(`(async()=>{const C=globalThis.__pncReplica.scenario,kept=structuredClone(C.state),up=value=>({value,flipped:true});C.stop();const button=(label,kind,color,disabled)=>({label,kind,color,disabled});
   C.state.decisions={attention:true,buttons:[button('Call 60','call','green'),button('Raise','raise','green'),button('Check','check','green',true),button('Fold','fold','red')]};C.state.board=['As','Kh','7c'].map(up);const seat=C.state.seats.find(one=>!one.you);seat.folded=false;seat.cards=[{...up('Kd'),up:true},{...up('9s'),hide:true}];C.render();await new Promise(r=>setTimeout(r,900));
   const see=sel=>Number(getComputedStyle(document.querySelector(sel)).opacity),result={call:see('.action-button.call'),check:see('.action-button.check'),spare:see('.table-player-'+seat.position+' .card-container.hide')};Object.assign(C.state,kept);C.state.decisions=undefined;C.render();return result;})()`);
  assert.ok(quiet.call===1&&quiet.check<0.4,`${room}: a Check that cannot be pressed looks it: ${JSON.stringify(quiet)}`);assert.equal(quiet.spare,1,`${room}: both cards of a shown hand can be read`);
  const image=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile(`artifacts/room-${room}.png`,Buffer.from(image.data,'base64'));
 }
 // The Salon is a room of its own: the flat cards stay in the page to be read, but none of them may show through.
 const pick=(room)=>evaluate(`(()=>{const select=document.querySelector('select');select.value=${JSON.stringify(room)};select.dispatchEvent(new Event('change'));})()`);
 const flat=rooms.filter(room=>room!=='room-salon');
 assert.equal(flat.length,rooms.length-1,'The Salon is one of the rooms');
 await pick('room-salon');await until(`document.documentElement.getAttribute('data-pnc-scene')==='salon'`,30000);
 const through=await evaluate(`(()=>{const cards=[...document.querySelectorAll('.table .card-container')];return {cards:cards.length,showing:cards.filter(card=>{const holder=card.closest('.table-cards,.table-player-cards');return !holder||getComputedStyle(holder).clipPath!=='inset(50%)';}).length};})()`);
 console.log('Flat cards behind the Salon:',through);
 assert.deepEqual(await beyond(),[0,0],'No scroll bars in the Salon');
 // PokerNow's page is a row: its wide table has to give way to whatever stands beside it, and stay inside the window.
 const row=()=>evaluate(`(()=>{const canvas=document.querySelector('#canvas'),beside=document.createElement('div'),kept=canvas.style.cssText;document.body.style.display='flex';beside.style.cssText='flex:none;width:54px';document.body.append(beside);Object.assign(canvas.style,{aspectRatio:'1.954',width:'auto',height:'100%'});
  const d=document.scrollingElement,box=canvas.getBoundingClientRect(),edge=beside.getBoundingClientRect(),seen={scroll:[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight],inside:box.left>=-1&&box.right<=edge.left+1,beside:Math.round(edge.right)===innerWidth};beside.remove();canvas.style.cssText=kept;document.body.style.display='';return seen;})()`);
 const narrow={scroll:[0,0],inside:true,beside:true};await call('Emulation.setDeviceMetricsOverride',{width:1000,height:543,deviceScaleFactor:1,mobile:false});await sleep(300);
 assert.deepEqual(await row(),narrow,'The Salon leaves room for what is beside the table');
 // Names, statuses and badges stay inside the table's part of the window too, however long they are.
 await evaluate(`(()=>{const beside=document.createElement('div');beside.id='beside-test';beside.style.cssText='flex:none;width:90px';document.body.style.display='flex';document.body.append(beside);})()`);
 const outside=`(()=>{const {left,right}=document.querySelector('#main-container').getBoundingClientRect();return [...document.querySelectorAll('.table .table-player-infos-ctn,.table .table-player-status-icon,.table .player-table-signals-container')].filter(label=>{const box=label.getBoundingClientRect();return box.width>0&&box.top<innerHeight&&(box.left<left-1||box.right>right+1);}).length;})()`;
 await until(`${outside}===0`,12000);await evaluate(`document.querySelector('#beside-test').remove();document.body.style.display=''`);
 for(const room of flat){await pick(room);await sleep(200);assert.deepEqual(await row(),narrow,`${room} leaves room for what is beside the table`);}
 await call('Emulation.setDeviceMetricsOverride',{width:1100,height:900,deviceScaleFactor:1,mobile:false});await pick('room-salon');await until(`document.documentElement.getAttribute('data-pnc-scene')==='salon'`,30000);
 assert.ok(through.cards>0,'The page keeps its own cards');assert.equal(through.showing,0,'No flat card shows through the Salon');
 await until('!!globalThis.__pncReplica.salon()?.ready',30000);
 // The emoji a player wears belongs to their plate, whatever PokerNow draws it with, and so does the button for yours; its list opens in view, at full size. The chances once everyone is all in stand clear of the badges.
 const emoji=await evaluate(`(async()=>{const R=globalThis.__pncReplica,C=R.scenario,kept=structuredClone(C.state),settle=async()=>{await new Promise(r=>setTimeout(r,80));R.step(1/30,45);};C.stop();
  const you=C.state.seats.find(seat=>seat.you),others=C.state.seats.filter(seat=>!seat.you).slice(0,4),wear=['\u{1F418}','x','x',''];others.forEach((seat,i)=>{seat.emoji=wear[i];seat.badges={wins:51,buys:2};seat.odds=64;});others[3].emoji=undefined;you.emoji=null;C.render();
  const at=seat=>document.querySelector('.table-player-'+seat.position),mood=seat=>at(seat).querySelector('.emoji-mood');
  mood(others[1]).innerHTML='<img alt="" style="width:1.5rem;height:1.5rem" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=">';mood(others[2]).innerHTML='<span><span style="display:inline-block;width:1.5rem;height:1.5rem;background-image:linear-gradient(red,blue)"></span></span>';
  at(others[3]).insertAdjacentHTML('beforeend','<div class="emoji-container"><div class="emoji-mood"></div></div>');await settle();
  const box=el=>el.getBoundingClientRect(),within=(a,b)=>a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1,apart=(a,b)=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1;
  const worn=[you,...others.slice(0,3)].map(seat=>{const el=at(seat),holder=box(el.querySelector('.emoji-container')),range=document.createRange();range.selectNodeContents(el.querySelector('.table-player-name'));return within(holder,box(el.querySelector('.table-player-infos-ctn')))&&holder.right<=range.getBoundingClientRect().left+2;});
  const pad=seat=>parseFloat(getComputedStyle(at(seat).querySelector('.table-player-infos-ctn')).paddingLeft),odds=others.map(seat=>apart(box(at(seat).querySelector('.win-odds')),box(at(seat).querySelector('.player-table-signals-container')))&&apart(box(at(seat).querySelector('.win-odds')),box(at(seat).querySelector('.table-player-infos-ctn'))));
  const bar=document.querySelector('.replica-toolbar');bar.style.visibility='hidden';const pick=at(you).querySelector('.emoji-select-button'),middle=box(pick),hit=document.elementFromPoint(middle.left+middle.width/2,middle.top+middle.height/2)===pick;
  const rem=parseFloat(getComputedStyle(document.documentElement).fontSize),list=document.createElement('div');list.className='emoji-selector-cotainer';list.style.cssText='position:absolute;z-index:7;height:16.4rem;width:13rem;top:-16.7rem;left:-3rem;background:#fff';at(you).querySelector('.emoji-container').append(list);await settle();
  const open=box(list),plateTop=box(at(you).querySelector('.table-player-infos-ctn')).top,inView=open.left>=0&&open.top>=0&&open.right<=innerWidth&&open.bottom<=plateTop+rem*0.3,full=Math.abs(open.width/rem-13)<0.1,reach=document.elementFromPoint(open.left+open.width/2,open.top+open.height/2)===list;
  list.remove();at(others[3]).querySelector('.emoji-container').remove();bar.style.visibility='';const result={worn,blank:pad(others[3])<pad(others[0]),odds,hit,inView,full,reach};Object.assign(C.state,kept);C.render();return result;})()`);
 console.log('Emoji in the Salon:',emoji);
 assert.deepEqual(emoji,{worn:[true,true,true,true],blank:true,odds:[true,true,true,true],hit:true,inView:true,full:true,reach:true},'The emoji is part of the plate');
 // A hand shown at the end says what it is only once its owner has turned it over, and nobody's plate moves for it.
 const shown=await evaluate(`(async()=>{const R=globalThis.__pncReplica,C=R.scenario,kept=structuredClone(C.state),turn=()=>new Promise(r=>setTimeout(r,120)),up=value=>({value,flipped:true});C.stop();
  for(const seat of C.state.seats)Object.assign(seat,{bet:undefined,winner:false,gained:undefined,odds:undefined,handMessage:undefined,badges:undefined,emoji:undefined,folded:false,cards:seat.you?[up('Ah'),up('Jh')]:[{},{}]});C.state.pot=400;C.state.board=['Ts','5c','Kc'].map(up);C.render();await turn();R.step(1/30,420,false);
  const others=C.state.seats.filter(seat=>!seat.you).slice(0,2),at=seat=>document.querySelector('.table-player-'+seat.position),plates=()=>[...document.querySelectorAll('.table .table-player-infos-ctn')].map(el=>{const box=el.getBoundingClientRect();return [box.left,box.top,box.right,box.bottom];}),see=(seat,part)=>Number(getComputedStyle(at(seat)).getPropertyValue(part));
  await turn();R.step(1/30,30,false);const before=plates();others.forEach((seat,i)=>{seat.cards=[['Qs','Qd'],['Kh','Tc']][i].map(up);seat.handMessage='Pair';seat.odds=50;});C.render();R.step(1/60,1,false);const first=others.map(seat=>Math.max(...[...at(seat).querySelectorAll('.table-player-cards,.player-hand-message-ctn,.win-odds-container')].map(el=>Number(getComputedStyle(el).opacity))));await turn();R.step(1/60,4,false);const early=others.map(seat=>see(seat,'--pnc-open'));
  R.step(1/30,150,false);await turn();R.step(1/30,30,false);const late=others.map(seat=>see(seat,'--pnc-open')),after=plates(),moved=Math.max(...after.map((box,i)=>Math.hypot(box[0]-before[i][0],box[3]-before[i][3]))),over=after.some((a,i)=>after.slice(i+1).some(b=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>1&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>1));
  Object.assign(C.state,kept);C.render();await turn();return {first,early,late,still:moved<20,over};})()`);
 console.log('Hands shown in the Salon:',shown);
 assert.deepEqual(shown,{first:[0,0],early:[0,0],late:[1,1],still:true,over:false},'Cards are read when they have been turned over, and plates keep their places');
 // Everybody checks to the end, and the page says as little about it as the live one does: no word when the big blind checks, or whoever closes a street, and the showdown in the same instant as the last check.
 const down=await evaluate(`(async()=>{const R=globalThis.__pncReplica,C=R.scenario,kept=structuredClone(C.state),up=value=>({value,flipped:true}),S=C.state,at=async(steps,change)=>{for(const seat of S.seats)Object.assign(seat,{deciding:false,timer:undefined});change();C.render();await new Promise(r=>setTimeout(r,90));R.step(1/30,steps,false);};
  C.stop();const you=S.seats.find(seat=>seat.you),foe=S.seats.find(seat=>!seat.you),turn=seat=>{seat.deciding=true;seat.timer={normal:60,bank:40};},last=seat=>{seat.deciding=true;};
  await at(60,()=>{C.clear();});await at(150,()=>{for(const seat of S.seats){seat.cards=seat.you?[up('Ah'),up('Jh')]:seat===foe?[{},{}]:[{},{}];}you.bet=20;foe.bet=10;});
  await at(40,()=>{for(const seat of S.seats)if(!seat.you&&seat!==foe){seat.folded=true;}});await at(120,()=>turn(foe));await at(30,()=>{foe.bet=20;});await at(45,()=>turn(you));const from=R.salon().acted.length,before=R.salon().acted.join();
  await at(36,()=>last(you));const blind=R.salon().acted.join().slice(before.length);
  for(const [count,cards] of [[3,['Ks','7c','2d']],[4,['Ks','7c','2d','9h']],[5,['Ks','7c','2d','9h','3s']]]){await at(110,()=>{if(count===3){you.stack-=20;foe.stack-=20;}you.bet=foe.bet=undefined;S.pot=40;S.board=cards.map(up);turn(foe);});await at(3,()=>{foe.bet='check';});await at(45,()=>{turn(you);});if(count<5)await at(36,()=>last(you));}
  const seen=R.salon().acted.length;await at(240,()=>{foe.bet=undefined;foe.cards=[up('Kd'),{...up('Qs')}];foe.handMessage='Pair';foe.winner=true;foe.gained=40;foe.stack+=40;you.handMessage='Ace High';S.pot=0;S.potGone=true;});
  const all=R.salon().acted.join().slice(before.length).split(',').filter(Boolean),open=R.salon().open;const result={blind,checks:all.filter(one=>one.startsWith('check')).length,own:all.filter(one=>one==='check 0').length,shows:all.filter(one=>one.startsWith('show')).length,paid:all.filter(one=>one.startsWith('push')).length,open:open.length,yours:open.includes(0)};
  for(const key of Object.keys(S))delete S[key];Object.assign(S,kept);C.render();await new Promise(r=>setTimeout(r,90));R.step(1/30,60,false);return result;})()`);
 console.log('Checked down in the Salon:',down);
 assert.deepEqual(down,{blind:',check 0',checks:7,own:4,shows:2,paid:1,open:2,yours:true},'Every check is seen, the big blind\'s too, and both hands are turned over before the pot is pushed');
 // The arrow on the cloth points at whoever is to act, with the seconds PokerNow's own bar leaves them.
 const clock=await evaluate(`(async()=>{const R=globalThis.__pncReplica,C=R.scenario,kept=structuredClone(C.state),wait=ms=>new Promise(r=>setTimeout(r,ms));C.stop();for(const seat of C.state.seats)Object.assign(seat,{deciding:false,timer:undefined});
  const run=async(seat,ordinary,bank,seconds)=>{const from=performance.now(),all=ordinary+bank;let left=all;seat.deciding=true;while((performance.now()-from)/1000<seconds){const gone=(performance.now()-from)/1000;left=all-gone;seat.timer={normal:Math.max(0,ordinary-gone)/all*100,bank:Math.min(bank,left)/all*100};C.render();await wait(60);R.step(1/30,3,false);}const {chair,text}=R.salon().pointer;seat.deciding=false;seat.timer=undefined;return {chair,near:text!==''&&Math.abs(Number(text)-left)<2.1};};
  const others=C.state.seats.filter(seat=>!seat.you),first=await run(others[0],15,30,4.6),next=await run(others[1],15,60,1.1);C.render();await wait(80);R.step(1/30,30,false);const gone=R.salon().pointer.chair;Object.assign(C.state,kept);C.render();await wait(80);return {first:first.near,next:next.near,another:first.chair!==next.chair&&first.chair!==undefined,gone:gone===undefined};})()`);
 console.log('Turn and time in the Salon:',clock);
 assert.deepEqual(clock,{first:true,next:true,another:true,gone:true},'The seconds agree with the page, at once from the second turn on');
 // A split pot: the dealer cuts it into a pile for each winner before anything is pushed, and the chips add up at every point.
 const split=await evaluate(`(async()=>{const R=globalThis.__pncReplica,C=R.scenario,kept=structuredClone(C.state),turn=()=>new Promise(r=>setTimeout(r,80)),piles=()=>R.salon().piles,cut={};
  C.stop();Object.assign(C.state,{pot:900,board:C.state.board});for(const seat of C.state.seats)Object.assign(seat,{bet:undefined,winner:false,gained:undefined});C.render();await turn();R.step(1/30,120);const before=piles();
  C.state.pot=0;for(const [index,share] of [[0,150],[2,750]]){const seat=C.state.seats[index];seat.winner=true;seat.gained=share;seat.stack+=share;}C.render();await turn();
  for(let i=0;i<42;i++){R.step(1/30,5);for(const [name,value] of Object.entries(piles()))if(name.startsWith('share:'))cut[name]=value;}
  const after=piles(),grown=Object.keys(before).filter(name=>name.startsWith('stack:')).map(name=>after[name]-before[name]).filter(Boolean).sort((a,b)=>a-b);Object.assign(C.state,kept);C.render();await turn();
  return {pot:before.pot,cut:Object.values(cut).sort((a,b)=>a-b),grown,left:after.pot??0};})()`);
 console.log('Split pot in the Salon:',split);
 assert.deepEqual(split,{pot:900,cut:[150,750],grown:[150,750],left:0},'A split pot is cut into exact piles, and each winner keeps theirs');
 // Everything below is about the flat table, which must be whole again once the Salon is left.
 await pick(flat.at(-1));await until(`!document.documentElement.hasAttribute('data-pnc-scene')`);await sleep(600);
 await evaluate(`(()=>{const r=globalThis.__pncReplica.runtime;const theme=structuredClone(r.state.theme);theme.card.aura={enabled:true,color:'#f0c77a',strength:.65};r.configure(theme,r.state.settings);r.scan();})()`);
 assert.ok(await evaluate(`document.querySelector('[data-pnc-owned="live"]').textContent.includes('card-container::after')`),'Made pair must activate hero aura');
 const aura=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile('artifacts/hand-aura.png',Buffer.from(aura.data,'base64'));
 await evaluate(`(()=>{const r=globalThis.__pncReplica.runtime;const theme=structuredClone(r.state.theme);theme.card.aura.enabled=false;r.configure(theme,r.state.settings);r.scan();})()`);
 assert.equal(await evaluate(`document.querySelector('[data-pnc-owned="live"]').textContent.includes('card-container::after')`),false,'Aura toggle must remove glow');
 // No original card may show before its animation takes over (live flop arrives face down, turned 150 ms apart).
 // The site's own styles may force a card face visible inside a hidden card; the hold must cover that too.
 await evaluate(`(()=>{const style=document.createElement('style');style.id='site-face-visibility';style.textContent='.card-container .card{visibility:visible}';document.head.append(style);})()`);
 const handoff=[];
 for (const street of ['deal','flop','turn','river']) handoff.push(await evaluate(`(async()=>{const R=globalThis.__pncReplica;let done=false;R.stop();R.scenario.prepare(${JSON.stringify(street)});R.runtime.scan();await new Promise(r=>setTimeout(r,300));
  R.onAnimation(h=>{h.finished.then(()=>{done=true;});});const sel=${JSON.stringify(street)}==='deal'?'.table-player-cards .card-container':'.table-cards .card-container';const before=new Set(document.querySelectorAll(sel));let leaks=0;const t0=performance.now();
  const loop=()=>{for(const c of document.querySelectorAll(sel)){if(before.has(c))continue;const cs=getComputedStyle(c);if(!done&&Number(cs.opacity)>.01&&(cs.visibility!=='hidden'||[...c.querySelectorAll('*')].some(k=>getComputedStyle(k).visibility==='visible')))leaks++;}if(performance.now()-t0<4400)requestAnimationFrame(loop);};requestAnimationFrame(loop);
  R.scenario.reveal(${JSON.stringify(street)});await new Promise(r=>setTimeout(r,4600));R.onAnimation(undefined);return {street:${JSON.stringify(street)},leaks,animated:done};})()`));
 console.log('Card hand-off:',handoff);
 for (const result of handoff) { assert.equal(result.leaks,0,`${result.street} cards showed before their animation`); assert.ok(result.animated,`${result.street} did not animate`); }
 await evaluate(`document.getElementById('site-face-visibility').remove()`);
 await evaluate('void globalThis.__pncReplica.scenario.playHand(2)');
 await sleep(2000);
 const motion=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile('artifacts/room-motion.png',Buffer.from(motion.data,'base64'));
 await sleep(18000);
 assert.ok(await evaluate('document.querySelectorAll(".table-player.winner").length > 0'),'Scripted hand must reach its winner');
 // Puppy: the companion appears, idles at a throttled frame rate, runs the deal, and is removed on a skin switch.
 await evaluate(`(()=>{const select=document.querySelector('select');select.value='room-puppy';select.dispatchEvent(new Event('change'));})()`);
 await until('!!globalThis.__pncReplica.runtime.companionDebug()?.visible',15000);
 await sleep(1500);
 const before=await evaluate('globalThis.__pncReplica.runtime.companionDebug().renders');await sleep(2000);
 const idleRate=(await evaluate('globalThis.__pncReplica.runtime.companionDebug().renders')-before)/2;
 assert.ok(idleRate>0&&idleRate<=40,`Idle puppy should render at a throttled rate, got ${idleRate}/s`);
 const puppyStates=await evaluate(`(async()=>{const R=globalThis.__pncReplica;const seen=new Set();R.play('deal');const t=performance.now();while(performance.now()-t<4200){seen.add(R.runtime.companionDebug()?.state);await new Promise(r=>setTimeout(r,40));}return [...seen];})()`);
 console.log('Puppy states during the deal:',puppyStates,'idle renders/s:',idleRate);
 assert.ok(puppyStates.includes('DEALING'),'The puppy must deal the cards');
 assert.ok(puppyStates.includes('RUNNING'),'The puppy must run to the deck');
 const puppyShot=await call('Page.captureScreenshot',{format:'png'});await writeFile('artifacts/puppy.png',Buffer.from(puppyShot.data,'base64'));
 // A long think puts the puppy to sleep; the clock running low (PokerNow's red timer) startles it awake.
 const tank=await evaluate(`(async()=>{const R=globalThis.__pncReplica;R.rest('turn');await new Promise(r=>setTimeout(r,1500));const seat=R.scenario.state.seats[2];seat.deciding=true;seat.timer={normal:60,bank:20};R.scenario.render();R.runtime.scan();
  const t=performance.now();while(performance.now()-t<12000&&R.runtime.companionDebug().state!=='SLEEPING')await new Promise(r=>setTimeout(r,100));const asleep=R.runtime.companionDebug().state;
  seat.timer={normal:4,bank:0,red:true};R.scenario.render();const seen=new Set();const u=performance.now();while(performance.now()-u<1200){seen.add(R.runtime.companionDebug().state);await new Promise(r=>setTimeout(r,40));}
  seat.deciding=false;seat.timer=undefined;R.scenario.render();return {asleep,after:[...seen]};})()`);
 console.log('Tanking:',tank);
 assert.equal(tank.asleep,'SLEEPING','A long think should put the puppy to sleep');
 assert.ok(tank.after.includes('STARTLED'),'The low-time warning should wake the puppy with a start');
 // A reused board slot (filled and turned over in place) is held again before it can paint.
 const reused=await evaluate(`(async()=>{const R=globalThis.__pncReplica;R.rest('turn');await new Promise(r=>setTimeout(r,400));const board=document.querySelector('.table-cards');const slot=board.querySelector('.card-container').cloneNode(true);
  slot.removeAttribute('data-pnc-released');slot.classList.remove('flipped');slot.classList.add('not-visible');board.append(slot);R.runtime.scan();await new Promise(r=>setTimeout(r,300));const released=slot.hasAttribute('data-pnc-released');
  slot.classList.remove('not-visible');slot.classList.add('flipped');await new Promise(r=>requestAnimationFrame(r));const opacity=getComputedStyle(slot).opacity;slot.remove();return {released,opacity};})()`);
 assert.ok(reused.released,'An empty slot is released'); assert.equal(reused.opacity,'0','A reused slot must be held when it turns over');
 // A card the table reading cannot take in yet (still growing in) stays hidden until its animation starts.
 const growing=await evaluate(`(async()=>{const R=globalThis.__pncReplica;R.rest('turn');await new Promise(r=>setTimeout(r,600));let started=null;R.onAnimation(()=>{started??=performance.now();});
  const board=document.querySelector('.table-cards');const card=board.querySelector('.card-container').cloneNode(true);card.removeAttribute('data-pnc-released');card.querySelector('.value').textContent='Q';card.style.width='2px';
  let shown=0;const t0=performance.now();const loop=()=>{const cs=getComputedStyle(card);if(started===null&&cs.visibility!=='hidden'&&Number(cs.opacity)>.01)shown++;if(performance.now()-t0<2500)requestAnimationFrame(loop);};
  board.append(card);requestAnimationFrame(loop);setTimeout(()=>{card.style.width='';},600);await new Promise(r=>setTimeout(r,2700));R.onAnimation(undefined);card.remove();return {shown,animated:started!==null};})()`);
 console.log('Growing card:',growing);
 assert.equal(growing.shown,0,'A card still coming in must not show before its animation'); assert.ok(growing.animated,'The growing card must still animate');
 await evaluate(`(()=>{const s=globalThis.__pncReplica.scenario;s.state.decisions={attention:true,buttons:[{label:'Check',kind:'check',color:'green'}]};s.render();globalThis.__controlClicks=0;document.querySelector('.action-button').onclick=()=>globalThis.__controlClicks++;})()`);
 const control=await evaluate(`(()=>{const b=document.querySelector('.action-button');const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 await call('Input.dispatchMouseEvent',{type:'mousePressed',...control,button:'left',clickCount:1});
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',...control,button:'left',clickCount:1});
 assert.equal(await evaluate('globalThis.__controlClicks'),1,'Overlay must not block game controls');
 // Sizing a raise: PokerNow fits Raise and Back into a fixed strip beside its bet panel. The skin must not widen them over the panel.
 const raiseForm=await evaluate(`(async()=>{const s=globalThis.__pncReplica.scenario;s.state.decisions={attention:true,buttons:[],raise:{value:40,max:2480}};s.render();await new Promise(r=>setTimeout(r,700));
  const box=(sel)=>document.querySelector(sel).getBoundingClientRect();const panel=box('.raise-controller'),strip=box('.raise-controller-form .action-buttons'),back=box('.action-button.back'),raise=box('.action-button.raise');
  const fits=(sel)=>{const e=document.querySelector(sel);return e.scrollWidth<=e.clientWidth+1;};
  const result={clear:Math.round(back.left-panel.right),inStrip:back.left>=strip.left-1&&raise.right<=strip.right+1,labels:fits('.action-button.back')&&fits('.action-button.raise')};
  s.state.decisions=undefined;s.render();return result;})()`);
 console.log('Raise form:',raiseForm);
 assert.ok(raiseForm.clear>=0,'Back must not overlap the bet panel'); assert.ok(raiseForm.inStrip,'Raise and Back must stay in their strip'); assert.ok(raiseForm.labels,'Raise and Back labels must fit');
 await evaluate(`(()=>{const select=document.querySelector('select');select.value='room-monte-carlo';select.dispatchEvent(new Event('change'));})()`);
 await sleep(400);
 assert.equal(await evaluate('globalThis.__pncReplica.runtime.companionDebug()'),undefined,'Switching skins must remove the puppy');
 // Another room with a puppy animation: the puppy visits for that animation only, then leaves.
 const visit=await evaluate(`(async()=>{const R=globalThis.__pncReplica;const theme=structuredClone(R.runtime.state.theme);theme.animations.flop={preset:'flop.puppy',parameters:{}};R.configure(theme,R.settings);
  const t=performance.now();while(!R.runtime.companionDebug()&&performance.now()-t<8000)await new Promise(r=>setTimeout(r,50));await new Promise(r=>setTimeout(r,400));R.rest('turn');await new Promise(r=>setTimeout(r,400));
  const hiddenBefore=!R.runtime.companionDebug().visible;let shown=false;R.play('flop');const u=performance.now();while(performance.now()-u<3500){shown||=R.runtime.companionDebug().visible;await new Promise(r=>setTimeout(r,50));}
  const v=performance.now();while(R.runtime.companionDebug().visible&&performance.now()-v<6000)await new Promise(r=>setTimeout(r,100));
  return {hiddenBefore,shown,goneAfter:!R.runtime.companionDebug().visible,state:R.runtime.companionDebug().state};})()`);
 console.log('Visiting puppy:',visit);
 assert.ok(visit.hiddenBefore&&visit.shown&&visit.goneAfter,'A visiting puppy appears for its animation and then leaves');
 await evaluate('globalThis.__pncReplica.runtime.dispose()');
 assert.equal(await evaluate('document.querySelectorAll("[data-pnc-overlay], [data-pnc-owned]").length'),0);
 assert.deepEqual(errors,[],'Unexpected browser runtime errors');
 await writeFile('artifacts/browser-results.json',JSON.stringify({date:new Date().toISOString(),browser:await call('Browser.getVersion'),engine,layout,checks:['all12 source restoration','pause/resume','cancel','reduced motion','detach','resize','prepare failure','studio all12 preview','settings persistence','1440/1100 desktop layout'],errors},null,2));
 console.log('Browser checks passed; screenshot artifacts/studio.png');
} finally {server.close();chrome.kill('SIGTERM');for(const entry of pending.values())entry.reject(new Error('Browser test ended'));pending.clear();await sleep(400);await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
