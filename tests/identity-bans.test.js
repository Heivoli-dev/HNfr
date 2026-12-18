import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeIdentity,identityKeys} from '../identity-bans.js';
test('email bans normalize case but never remove dots or plus tags',()=>{assert.equal(normalizeIdentity('email',' Alice.Test+hn@Gmail.com '),'alice.test+hn@gmail.com');for(const value of ['not-email','a/b@example.com','a@example.com/path',''])assert.equal(normalizeIdentity('email',value),'');});
test('Discord bans use numeric IDs, never mutable usernames',()=>{assert.equal(normalizeIdentity('discord','123456789012345678'),'123456789012345678');assert.equal(normalizeIdentity('discord','SomeUsername'),'');assert.deepEqual(identityKeys({uid:'discord-123456789012345678'}),['discord:123456789012345678']);assert.deepEqual(identityKeys({uid:'abc',email:'Alice@example.com',emailVerified:false}),[]);assert.deepEqual(identityKeys({uid:'abc',email:'Alice@example.com',emailVerified:true}),['email:alice@example.com']);});
