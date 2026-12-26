import { clean, type PreferenceStore, type Preferences } from '../salon/preferences';

/** Where The Salon keeps its own settings: with the extension when there is one, otherwise in the browser. */
const KEY='pnc.salon';
const extension=():boolean=>typeof chrome!=='undefined'&&!!chrome.storage?.local;
/** What this page has written and not heard back yet: storage tells whoever changed something about it too, and by then there may be something newer. */
const sent:string[]=[];
export const roomPreferences={
 read:async():Promise<Preferences>=>{try{return clean(extension()?(await chrome.storage.local.get(KEY))[KEY]:JSON.parse(localStorage.getItem(KEY)??'null'));}catch{return clean(undefined);}},
 write(value:Preferences):void {
  const next=clean(value);
  if(!extension()){try{localStorage.setItem(KEY,JSON.stringify(next));}catch{/* private window */}return;}
  const said=JSON.stringify(next);sent.push(said);if(sent.length>200)sent.shift();
  // Writing what is there already is not announced at all, so nothing waits for its echo for long.
  const forget=():void=>{setTimeout(()=>{const at=sent.indexOf(said);if(at>=0)sent.splice(at,1);},1000);};void chrome.storage.local.set({[KEY]:next}).then(forget,forget);
 },
 /** Changes made anywhere else: another tab, the studio, the room on PokerNow. */
 subscribe(callback:(value:Preferences)=>void):()=>void {
  if(extension()){
   const heard=(changes:Record<string,{newValue?:unknown}>,area:string):void=>{
    const change=changes[KEY];if(area!=='local'||!change)return;const next=clean(change.newValue),at=sent.indexOf(JSON.stringify(next));
    if(at>=0){sent.splice(0,at+1);return;}callback(next);
   };
   chrome.storage.onChanged.addListener(heard);return()=>{chrome.storage.onChanged.removeListener(heard);};
  }
  const heard=(event:StorageEvent):void=>{if(event.key!==KEY&&event.key!==null)return;try{callback(clean(JSON.parse(event.newValue??'null')));}catch{/* not ours */}};
  window.addEventListener('storage',heard);return()=>{window.removeEventListener('storage',heard);};
 },
} satisfies PreferenceStore;
