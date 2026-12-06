// Run with: node --test agent/server.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const PORT=18976,base='http://127.0.0.1:'+PORT;
async function start(){
 const child=spawn(process.execPath,['agent/server.mjs'],{cwd:new URL('../',import.meta.url),env:{...process.env,PORT:String(PORT),HOST:'127.0.0.1'},stdio:'ignore'});
 for(let i=0;i<40;i++){if(child.exitCode!==null)throw Error('Server exited');try{const r=await fetch(base+'/api/v1');if(r.ok)return child;}catch{}await delay(100);}
 child.kill();throw Error('Server did not start');
}
test('walkthrough and verbatim source passage',async()=>{
 const child=await start();
 try{
 const rooms=await (await fetch(base+'/api/v1/rooms')).json();
 assert.deepEqual(rooms.rooms.map(r=>r.id),['sky','sunflower','moon','evening']);
 const created=await fetch(base+'/api/v1/sessions',{method:'POST'});
 assert.equal(created.status,201);
 const session=await created.json(),id=session.session_id,route=base+'/api/v1/sessions/'+id+'/actions';
 assert.equal(session.room.id,'sky');
 const act=async x=>fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});
 assert.equal((await act({action:'move',target:'evening'})).status,422);
 const read=await (await act({action:'read',target:'figure'})).json();
 assert.match(read.text,/I want to describe something/);
 assert.deepEqual(read.next_page,{action:'read',target:'figure',entry:0,page:1});
 assert.equal((await act({action:'read',target:'figure',page:-1})).status,422);
 let response=await act({action:'move',target:'sunflower'});
 assert.equal((await response.json()).room.id,'sunflower');
 response=await act({action:'move',target:'moon'});
 assert.equal((await response.json()).room.id,'moon');
 response=await act({action:'move',target:'evening'});
 assert.equal((await response.json()).room.id,'evening');
 const saved=await (await fetch(base+'/api/v1/sessions/'+id)).json();
 assert.deepEqual(saved.visited,['sky','sunflower','moon','evening']);
 const book=await (await act({action:'read',target:'books'})).json();
 assert.equal(book.title,'Entry 1');
 assert.equal(book.page_count,1);
 assert.equal((await fetch(base+'/api/v1/rooms/sky/image')).status,501); // without Playwright
 }finally{child.kill();}
});
