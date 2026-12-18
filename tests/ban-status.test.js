import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identityKeys} from '../identity-bans.js';
test('account screen waits for all checks, blocks identity bans, updates after unban and stops listeners',()=>{
 const source=readFileSync(new URL('../ban-status.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function watchBan','function watchBan');
 const subscriptions=new Map(),outputs=[];let stops=0;
 const {watchBan}=new Function('doc','onSnapshot','identityKeys','setTimeout','clearTimeout',source+'; return {watchBan};')((db,c,id)=>c+'/'+id,(ref,ok,error)=>{subscriptions.set(ref,{ok,error});return()=>stops++;},identityKeys,()=>1,()=>{});
 const stop=watchBan({}, {uid:'alice',email:'Alice@example.com',emailVerified:true},state=>outputs.push(state));
 assert.equal(outputs.at(-1).blocked,true);
 subscriptions.get('bans/alice').ok({data:()=>undefined});assert.equal(outputs.at(-1).blocked,true);
 subscriptions.get('identityBans/email:alice@example.com').ok({data:()=>undefined});assert.equal(outputs.at(-1).blocked,false);
 subscriptions.get('identityBans/email:alice@example.com').ok({data:()=>({expiresAt:null,reason:'Spam'})});assert.equal(outputs.at(-1).banned,true);
 subscriptions.get('identityBans/email:alice@example.com').ok({data:()=>undefined});assert.equal(outputs.at(-1).blocked,false);
 subscriptions.get('bans/alice').error();assert.equal(outputs.at(-1).blocked,true);assert.equal(outputs.at(-1).banned,false);
 stop();assert.equal(stops,2);
});
