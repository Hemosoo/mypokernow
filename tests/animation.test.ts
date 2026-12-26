import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { partitionArtwork, polygonArea, semanticRegions } from '../src/animation/fragments/geometry';
import { cubic, cubicTangent, formationAt, peelFrom, point } from '../src/animation/primitives/motion';
import { presets } from '../src/animation/registry';
import { cardObject } from '../src/animation/primitives/objects';
import { builtInThemes, createDefaultTheme } from '../src/themes/defaults';
import type { AnimationPreset } from '../src/animation/core/types';
import { eventForStreet } from '../src/types';
import type { CardIdentity, Rank, VisualCard, VisualEvent } from '../src/types';

const near=(a:number,b:number,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
test('20–40 physical fragments partition exactly one whole artwork at every count',()=>{
 for(let count=20;count<=40;count++) {
  const pieces=partitionArtwork(count);assert.equal(pieces.length,count);near(pieces.reduce((sum,p)=>sum+polygonArea(p.polygon),0),1);
  assert.ok(pieces.every(p=>p.area>0&&p.polygon.every(v=>v.x>=0&&v.x<=1&&v.y>=0&&v.y<=1)));
 }
});
test('semantic region geometry covers one card and keeps court artwork coherent',()=>{
 for(const rank of ['A','2','8','10','J','Q','K'] as Rank[]) {
  const pieces=semanticRegions({rank,suit:'hearts'});near(pieces.flatMap(p=>p.polygons).reduce((sum,p)=>sum+polygonArea(p),0),1);
  assert.equal(pieces.filter(p=>p.kind==='rank').length,2);
  if(['J','Q','K'].includes(rank))assert.equal(pieces.filter(p=>p.kind==='artwork').length,1);
 }
});
test('motion endpoints and peel derivatives preserve continuity and zero landing velocity',()=>{
 const a=point(1,2,3),b=point(6,8,30),c=point(9,10,15),d=point(25,35,0);
 assert.deepEqual(cubic(a,b,c,d,0),a);assert.deepEqual(cubic(a,b,c,d,1),d);assert.deepEqual(cubicTangent(a,b,c,d,0),point(15,18,81));
 const formation={center:point(500,300),radiusX:120,radiusY:55,depth:45,phase:0,arc:Math.PI*1.4};
 const path=(t:number)=>formationAt(formation,t,.5),departure=.55,end=.96,epsilon=.00001;
 assert.deepEqual(peelFrom(path,departure,end,d,departure),path(departure));assert.deepEqual(peelFrom(path,departure,end,d,1),d);
 const left=peelFrom(path,departure,end,d,departure-epsilon),at=peelFrom(path,departure,end,d,departure),right=peelFrom(path,departure,end,d,departure+epsilon);
 near((at.x-left.x)/epsilon,(right.x-at.x)/epsilon,.2);near((at.y-left.y)/epsilon,(right.y-at.y)/epsilon,.2);
 const almost=peelFrom(path,departure,end,d,end-epsilon);assert.ok(Math.hypot(almost.x-d.x,almost.y-d.y)<1e-5);
});
test('every composition stays finite across extreme schema values and 2/10-player layouts, and ends on the resting boxes',()=>{
 const {JSDOM}=createRequire(import.meta.url)('jsdom');const dom=new JSDOM('<!doctype html><body></body>');
 Object.assign(globalThis,{document:dom.window.document,HTMLElement:dom.window.HTMLElement,DOMParser:dom.window.DOMParser,XMLSerializer:dom.window.XMLSerializer});
 const theme=createDefaultTheme();assert.equal(presets.length,37);assert.equal(new Set(presets.map(p=>p.id)).size,37);
 for(const preset of presets)for(const extreme of ['min','default','max'] as const)for(const seats of [2,10]) {
  const street=preset.supportedEvents[0];const length=street==='deal'?seats*2:street==='flop'?3:1;
  const cards:VisualCard[]=Array.from({length},(_,i)=>({id:`card-${i}`,seatId:`seat-${i%seats}`,round:Math.floor(i/seats),identity:street==='deal'&&i%seats!==0?undefined:{rank:i%2?'K':'8',suit:'hearts'} as CardIdentity,target:{x:250+i*25,y:350,width:65,height:91}}));
  const event:VisualEvent={id:'unit',type:eventForStreet[street],timestamp:Date.now(),origin:point(300,200),cards};
  const layer=document.createElement('div');document.body.append(layer);
  const parameters=Object.fromEntries(preset.parameters.map(p=>[p.key,p[extreme]]));
  const tracks=preset.build({event,theme,parameters,layer,intensity:parameters.intensity,center:point(500,350),card:card=>cardObject(card,theme,layer)});
  assert.ok(tracks.length>0);
  for(const t of [0,.1,.25,.4,.6,.8,.95,1]) {
   for(const track of tracks)track.update(Math.max(0,Math.min(1,(t-track.start)/(track.end-track.start))));
   assert.ok(!/NaN|Infinity/.test(layer.innerHTML),`${preset.id} ${extreme} ${seats} invalid transform at ${t}`);
  }
  // At the end every visible card object sits exactly on its measured resting box, so the hand-off cannot snap.
  for(const element of layer.querySelectorAll<HTMLElement>(':scope > [data-pnc-card]')){
   if(element.style.opacity==='0')continue;
   const card=cards.find(c=>c.id===element.dataset.pncCard)!;
   assert.ok(element.style.transform.startsWith(`translate3d(${card.target.x.toFixed(3)}px,${card.target.y.toFixed(3)}px,0.000px) rotateX(0.000deg) rotateY(0.000deg) rotateZ(0.000deg) scale(1.00000,1.00000)`),`${preset.id} ${extreme} does not end on its resting pose: ${element.style.transform}`);
  }
  for(const track of tracks)track.cleanup?.();layer.remove();
 }
 dom.window.close();
});

test('the hologram deal keeps every card a secret until its time, and every deal fits a full Omaha table', () => {
 const {JSDOM}=createRequire(import.meta.url)('jsdom');const dom=new JSDOM('<!doctype html><body></body>');
 Object.assign(globalThis,{document:dom.window.document,HTMLElement:dom.window.HTMLElement,DOMParser:dom.window.DOMParser,XMLSerializer:dom.window.XMLSerializer});
 const theme=builtInThemes.find(t=>t.id==='room-rain')!;
 const table=(seats:number,each:number):VisualEvent=>({id:'deal',type:eventForStreet.deal,timestamp:0,origin:point(640,300),cards:Array.from({length:seats*each},(_,i)=>{const seat=i%seats,round=Math.floor(i/seats),a=seat/seats*Math.PI*2+Math.PI/2;
  return {id:`c${i}`,seatId:`s${seat}`,round,rotation:round%2?5:-5,...(seat===0?{identity:{rank:'A',suit:'spades'} as CardIdentity}:{}),target:{x:600+Math.cos(a)*460+round*18,y:330+Math.sin(a)*240,width:52,height:73}};})});
 const known=new Set<Element>();
 const play=(preset:AnimationPreset,event:VisualEvent)=>{const layer=document.createElement('div');document.body.append(layer);const parameters=Object.fromEntries(preset.parameters.map(p=>[p.key,p.default]));
  const tracks=preset.build({event,theme,parameters,layer,intensity:1,center:point(640,330),card:card=>{const visual=cardObject(card,theme,layer);if(card.identity)known.add(visual.element);return visual;}});return {layer,tracks,at:(t:number)=>{for(const track of tracks)track.update(Math.max(0,Math.min(1,(t-track.start)/(track.end-track.start))));}};};
 // The player drops an effect with more than this, so the cards would simply appear.
 for(const preset of presets.filter(p=>p.category==='deal'&&!p.companion)){const {layer,tracks}=play(preset,table(10,4));assert.ok(tracks.length<=512&&layer.querySelectorAll('*').length<=600,`${preset.id}: ${tracks.length} tracks, ${layer.querySelectorAll('*').length} elements`);layer.remove();}
 const event=table(6,2),{layer,at}=play(presets.find(p=>p.id==='deal.hologram')!,event);
 /** Whether a face can be seen: it was drawn with one, and is not turned over. */
 const open=(node:HTMLElement):boolean=>known.has(node)&&(node.children[0] as HTMLElement).style.visibility!=='hidden';
 let hidden=0,part=0;
 for(let t=0;t<=1.0001;t+=.01){at(Math.min(1,t));for(const node of layer.querySelectorAll<HTMLElement>(':scope > [data-pnc-card]')){if(Number(node.style.opacity)===0)continue;const mine=event.cards.find(c=>c.id===node.dataset.pncCard)!.identity;
  if(!mine)assert.ok(!open(node),'Other players’ cards only ever show their backs');
  else if(!open(node))hidden++;
  else if(t<.99&&node.style.clipPath!=='none'){part++;assert.match(node.style.clipPath,/^inset\(-20% -20% [\d.]+% -20%\)$/,'Your card shows its face only down to the scan line');}}}
 assert.ok(hidden>20&&part>10,`Yours is first seen face down, and is then rewritten line by line (${hidden}, ${part})`);
 // At rest: each card once, face up only if it is yours, nothing left lit.
 const seen=[...layer.children].filter(node=>Number((node as HTMLElement).style.opacity)!==0) as HTMLElement[];assert.equal(seen.length,event.cards.length);
 for(const node of seen){assert.equal(open(node),Boolean(event.cards.find(c=>c.id===node.dataset.pncCard)!.identity));assert.ok(!node.style.clipPath||node.style.clipPath==='none');}
 dom.window.close();
});

test('a cinematic preset draws its 3D shot, cuts to the landing, frees the shot, and still ends on the resting boxes', async () => {
 const {JSDOM}=createRequire(import.meta.url)('jsdom');const dom=new JSDOM('<!doctype html><body></body>');
 Object.assign(globalThis,{document:dom.window.document,window:dom.window,HTMLElement:dom.window.HTMLElement,DOMParser:dom.window.DOMParser,XMLSerializer:dom.window.XMLSerializer});
 const { setCinema } = await import('../src/animation/cinema');
 const { getPreset } = await import('../src/animation/registry');
 const calls:number[]=[];let disposed=0;let asked:{kind:string;cards:number}|undefined;
 const canvas=document.createElement('canvas');
 setCinema({ shot:(input)=>{asked={kind:input.kind,cards:input.cards.length};return {canvas,render:(p)=>{calls.push(p);},dispose:()=>{disposed++;}};}, dispose:()=>{} });
 const theme=createDefaultTheme();
 const cards:VisualCard[]=[0,1,2].map(i=>({id:`c${i}`,identity:{rank:'A',suit:'spades'} as CardIdentity,target:{x:300+i*80,y:300,width:70,height:98}}));
 const event:VisualEvent={id:'cine',type:eventForStreet.flop,timestamp:Date.now(),origin:point(300,200),cards};
 const layer=document.createElement('div');document.body.append(layer);
 const preset=getPreset('flop.skyfall')!;assert.ok(preset.cinema);
 const tracks=preset.build({event,theme,parameters:{},layer,intensity:1,center:point(400,350),card:card=>cardObject(card,theme,layer)});
 assert.deepEqual(asked,{kind:'flop',cards:3},'It asks the cinema for a flop shot of the three cards');
 assert.ok(layer.contains(canvas),'The shot is drawn in the overlay');
 for(const t of [0,.2,.5,.66,.7,.9,1])for(const track of tracks)track.update(Math.max(0,Math.min(1,(t-track.start)/(track.end-track.start))));
 assert.ok(calls.length>0&&calls.every(p=>p>=0&&p<=1),'The shot is drawn at progress 0-1');
 assert.equal(Math.max(...calls),1,'The shot reaches its end before the cut');
 for(const element of layer.querySelectorAll<HTMLElement>(':scope > [data-pnc-card]')){
  const card=cards.find(c=>c.id===element.dataset.pncCard)!;
  assert.ok(element.style.transform.startsWith(`translate3d(${card.target.x.toFixed(3)}px,${card.target.y.toFixed(3)}px,0.000px)`),'Each card lands on its resting box');
 }
 for(const track of tracks)track.cleanup?.();
 assert.equal(disposed,1,'The shot is freed when the animation ends');
 // Without a cinema (not loaded yet, or no WebGL) a regular showpiece plays instead.
 setCinema(undefined);
 const fallback=preset.build({event,theme,parameters:{},layer:document.createElement('div'),intensity:1,center:point(400,350),card:card=>cardObject(card,theme,layer)});
 assert.ok(fallback.length>0);
 dom.window.close();
});
