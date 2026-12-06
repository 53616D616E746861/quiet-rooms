// Optional local HTTP adapter for text-first exploration. Node 20+, no runtime dependencies.
import http from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const host=process.env.HOST || '127.0.0.1';
const port=Number(process.env.PORT || 8787);
const origin='http://'+host+':'+port;
const rooms={
 sky:{name:'The Sky Room',description:'A borrowed painted sky, patterned carpet, inscribed cubes, and a glowing figure with a flower-like mask.',exits:['sunflower'],objects:[['figure','Masked figure','dialogue.json','encounters'],['note','Found note','note.json','pages'],['inscription','Wall inscription','wall-panel.json','pages']]},
 sunflower:{name:'The Sunflower Room',description:'A warm room of masks, inscriptions, and a waiting figure.',exits:['sky','moon'],objects:[['figure','Masked figure','sunflower-dialogue.json','encounters'],['masks','Wall masks','sunflower-masks.json','masks']]},
 moon:{name:'The Moon Room',description:'A dark room with a masked figure and a small book.',exits:['sunflower','evening'],objects:[['figure','Masked figure','moon-dialogue.json','encounters'],['book','A small book','moon-book.json','book']]},
 evening:{name:'The Evening Room',description:'A quiet study in the dusk, with bookshelves and a resting figure.',exits:['moon'],objects:[['figure','Masked figure','evening-dialogue.json','encounters'],['books','Bookshelves','evening-books.json','books']]}
};
const sessions=new Map();const MAX_SESSIONS=500,ttl=24*3600*1000;
const imageCache=new Map();
let rendering=false;
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});res.end(JSON.stringify(data));}
function error(res,status,message){json(res,status,{error:message});}
function links(slug){return {self:'/api/v1/rooms/'+slug, image:'/api/v1/rooms/'+slug+'/image',browser:'/?agent_room='+slug};}
function describe(slug){const r=rooms[slug];return {id:slug,name:r.name,description:r.description,exits:r.exits.map(id=>({id,name:rooms[id].name})),objects:r.objects.map(([id,name])=>({id,name})),links:links(slug)};}
function touch(id){const s=sessions.get(id);if(!s)return null;if(Date.now()-s.updated>ttl){sessions.delete(id);return null;}s.updated=Date.now();return s;}
function state(id,s){return {session_id:id,room:describe(s.room),visited:[...s.visited],actions:{look:{action:'look'},move:{action:'move',target:'<exit-id>'},read:{action:'read',target:'<object-id>',entry:0,page:0}},next:'/api/v1/sessions/'+id+'/actions'};}
async function content(slug,object,entry,page){
 const r=rooms[slug],o=r.objects.find(x=>x[0]===object);if(!o)return null;
 const [id,name,file,kind]=o;const data=JSON.parse(await readFile(path.join(root,file),'utf8'));
 let entries;
 if(kind==='encounters')entries=data.encounters.map((x,i)=>({id:String(i),title:x.speaker||'Encounter',pages:x.pages,source:x.source}));
 else if(kind==='pages')entries=[{id:'0',title:data.speaker||name,pages:data.pages,source:data.source}];
 else if(kind==='book')entries=(data.pages||[]).map((x,i)=>({id:String(i),title:x.title||name,pages:[x.text],source:x.source}));
 else if(kind==='books')entries=data.books.map((x,i)=>({id:x.id||String(i),title:x.title||name,pages:[x.text],source:x.source}));
 else entries=data.masks.map((x,i)=>({id:x.id||String(i),title:x.id||name,pages:x.pages,source:x.source}));
 const e=entries[entry];if(!e)return {error:'Entry out of range',entry_count:entries.length};
 if(page>=e.pages.length)return {error:'Page out of range',page_count:e.pages.length};
 return {room:slug,object:id,title:e.title,entry,page,entry_count:entries.length,page_count:e.pages.length,text:e.pages[page],source:e.source||null,next_page:page+1<e.pages.length?{action:'read',target:id,entry,page:page+1}:null,next_entry:entry+1<entries.length?{action:'read',target:id,entry:entry+1,page:0}:null};
}
function body(req){return new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>8192){reject(new Error('Request too large'));req.destroy();}});req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch{reject(new Error('Invalid JSON'));}});req.on('error',reject);});}
function safeNumber(n){return Number.isSafeInteger(n)&&n>=0;}
async function screenshot(slug){
 if(rendering){const e=new Error('A capture is already running; try again');e.status=429;throw e;}
 const cached=imageCache.get(slug);if(cached&&Date.now()-cached.time<300000)return cached.bytes;
 let chromium;try{({chromium}=await import('playwright'));}catch{const e=new Error('Image rendering requires Playwright: npm install --no-save playwright && npx playwright install chromium');e.status=501;throw e;}
 rendering=true;
 let browser;
 try{browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
 try{const page=await browser.newPage({viewport:{width:960,height:600},deviceScaleFactor:1});
 await page.goto(origin+'/?agent_room='+slug,{waitUntil:'load',timeout:20000});
 await page.waitForFunction(()=>document.body.dataset.agentRoomReady==='true',{timeout:20000});
 await page.waitForTimeout(900);
 const bytes=await page.locator('#world').screenshot({type:'png',timeout:15000});
 imageCache.set(slug,{time:Date.now(),bytes});return bytes;
 }finally{if(browser)await browser.close();rendering=false;}
 }catch(e){rendering=false;throw e;}
}
const mimes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.mp3':'audio/mpeg','.txt':'text/plain; charset=utf-8'};
const server=http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,origin),p=url.pathname;
 if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'});res.end();return;}
 if(p==='/api/v1'||p==='/api/v1/'){json(res,200,{name:'Quiet Rooms Agent API',version:1,rooms:'/api/v1/rooms',start:{method:'POST',url:'/api/v1/sessions'},documentation:'/agent/README.md',images:'Optional Playwright PNG captures'});return;}
 if(req.method==='GET'&&p==='/api/v1/rooms'){json(res,200,{rooms:Object.keys(rooms).map(describe)});return;}
 let m=p.match(/^\/api\/v1\/rooms\/(sky|sunflower|moon|evening)(\/image)?$/);
 if(req.method==='GET'&&m){if(!m[2]){json(res,200,describe(m[1]));return;}try{const bytes=await screenshot(m[1]);res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=300','Access-Control-Allow-Origin':'*'});res.end(bytes);}catch(e){error(res,e.status||503,e.message);}return;}
 if(req.method==='POST'&&p==='/api/v1/sessions'){if(sessions.size>=MAX_SESSIONS){for(const [id,s]of sessions)if(Date.now()-s.updated>ttl)sessions.delete(id);if(sessions.size>=MAX_SESSIONS){error(res,429,'Session capacity reached');return;}}
 const id=randomUUID(),s={room:'sky',visited:new Set(['sky']),updated:Date.now()};sessions.set(id,s);json(res,201,state(id,s));return;}
 m=p.match(/^\/api\/v1\/sessions\/([a-f0-9-]+)(\/actions)?$/);
 if(m){const s=touch(m[1]);if(!s){error(res,404,'Unknown or expired session');return;}
 if(!m[2]&&req.method==='GET'){json(res,200,state(m[1],s));return;}
 if(m[2]&&req.method==='POST'){const a=await body(req);
 if(a.action==='look'){json(res,200,state(m[1],s));return;}
 if(a.action==='move'){if(typeof a.target!=='string'||!rooms[s.room].exits.includes(a.target)){error(res,422,'Not a connected exit; inspect the current room exits');return;}s.room=a.target;s.visited.add(a.target);json(res,200,state(m[1],s));return;}
 if(a.action==='read'){if(typeof a.target!=='string'){error(res,422,'Invalid object');return;}const entry=a.entry??0,page=a.page??0;if(!safeNumber(entry)||!safeNumber(page)){error(res,422,'entry and page must be nonnegative integers');return;}const result=await content(s.room,a.target,entry,page);if(!result){error(res,404,'Object not found in current room');return;}json(res,result.error?422:200,result);return;}
 error(res,422,'Actions: look, move, read');return;}}
 if(p.startsWith('/api/')){error(res,404,'Unknown endpoint');return;}
 if(req.method!=='GET'&&req.method!=='HEAD'){error(res,405,'Method not allowed');return;}
 let decoded;try{decoded=decodeURIComponent(p);}catch{error(res,400,'Bad path');return;}
 const target=path.resolve(root,'.'+(decoded==='/'?'/index.html':decoded));
 if(!target.startsWith(root+path.sep)||target.includes(path.sep+'.git'+path.sep)||target.includes(path.sep+'node_modules'+path.sep)){error(res,403,'Forbidden');return;}
 const file=await stat(target);if(!file.isFile()){error(res,404,'Not found');return;}
 res.writeHead(200,{'Content-Type':mimes[path.extname(target)]||'application/octet-stream','Cache-Control':'public, max-age=60'});
 if(req.method==='HEAD')res.end();else res.end(await readFile(target));
 }catch(e){if(e.code==='ENOENT'){error(res,404,'Not found');return;}error(res,400,e.message||'Request failed');}
});
server.listen(port,host,()=>console.log('Quiet Rooms agent adapter at '+origin+'/api/v1'));
