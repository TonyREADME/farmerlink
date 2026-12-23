import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { ConnectService } from './connect-service.js';

function fakePool(queryImpl:(sql:string,values?:unknown[])=>Promise<any>):Pool {
  return {query:queryImpl} as unknown as Pool;
}

test('private message reconnection returns the existing client message',async()=>{
  const calls:string[]=[];
  const db=fakePool(async(sql,values)=>{
    calls.push(sql);
    if(sql.includes('FROM connect_participants WHERE conversation_id=$1 AND user_id=$2')) return {rowCount:1,rows:[{}]};
    if(sql.includes('c.announcements_only')) return {rowCount:1,rows:[{conversation_type:'direct',announcements_only:false,role:'member'}]};
    if(sql.includes('SELECT user_id FROM connect_participants')) return {rowCount:0,rows:[]};
    if(sql.includes('SELECT * FROM connect_messages WHERE conversation_id=$1')) return {rowCount:1,rows:[{id:42,client_message_id:'retry-1'}]};
    throw new Error(`Unexpected query: ${sql}`);
  });
  const service=new ConnectService(db);
  const message=await service.sendMessage({senderId:7,conversationId:3,body:'Hello',messageType:'text',clientMessageId:'retry-1'});
  assert.equal(message.id,42);
  assert.equal(calls.some(sql=>sql.includes('SELECT * FROM connect_messages')),true);
});

test('private message send is denied when either participant blocked the other',async()=>{
  const db=fakePool(async(sql)=>{
    if(sql.includes('FROM connect_participants WHERE conversation_id=$1 AND user_id=$2')) return {rowCount:1,rows:[{}]};
    if(sql.includes('c.announcements_only')) return {rowCount:1,rows:[{conversation_type:'direct',announcements_only:false,role:'member'}]};
    if(sql.includes('SELECT user_id FROM connect_participants')) return {rowCount:1,rows:[{user_id:9}]};
    if(sql.includes('FROM connect_blocks')) return {rowCount:1,rows:[{}]};
    throw new Error(`Unexpected query: ${sql}`);
  });
  const service=new ConnectService(db);
  await assert.rejects(
    service.sendMessage({senderId:7,conversationId:3,body:'Hello',messageType:'text'}),
    /cannot send messages/
  );
});

test('direct conversation creation reuses an existing contact conversation',async()=>{
  const db=fakePool(async(sql)=>{
    if(sql.includes('SELECT id FROM users')) return {rowCount:2,rows:[{id:7},{id:9}]};
    if(sql.includes('FROM connect_blocks')) return {rowCount:0,rows:[]};
    if(sql.includes('SELECT direct_messages_from')) return {rowCount:1,rows:[{direct_messages_from:'contacts'}]};
    if(sql.includes("c.conversation_type='direct'")) return {rowCount:1,rows:[{id:12}]};
    throw new Error(`Unexpected query: ${sql}`);
  });
  const service=new ConnectService(db);
  const conversation=await service.createConversation(7,[9]);
  assert.equal(conversation.id,12);
});

test('delete-for-me records a per-user delete state',async()=>{
  const calls:string[]=[];
  const db=fakePool(async(sql)=>{
    calls.push(sql);
    if(sql.includes('JOIN connect_participants p')) return {rowCount:1,rows:[{}]};
    if(sql.includes('INSERT INTO connect_message_user_state')) return {rowCount:1,rows:[{}]};
    throw new Error(`Unexpected query: ${sql}`);
  });
  const service=new ConnectService(db);
  await service.deleteForMe(7,42);
  assert.equal(calls.some(sql=>sql.includes('INSERT INTO connect_message_user_state')),true);
});

test('pin and star state toggles are user scoped',async()=>{
  const db=fakePool(async(sql)=>{
    if(sql.includes('JOIN connect_participants p')) return {rowCount:1,rows:[{}]};
    if(sql.includes('pinned_at')) return {rowCount:1,rows:[{pinned_at:'2026-12-21'}]};
    throw new Error(`Unexpected query: ${sql}`);
  });
  const service=new ConnectService(db);
  const result=await service.toggleMessageState(7,42,'pin');
  assert.equal(result.active,true);
});

test('conversation archive and favourite state updates require membership',async()=>{
  const db=fakePool(async(sql)=>{
    if(sql.includes('SELECT 1 FROM connect_participants')) return {rowCount:1,rows:[{}]};
    if(sql.includes('UPDATE connect_participants SET')) return {rowCount:1,rows:[{}]};
    throw new Error(`Unexpected query: ${sql}`);
  });
  const service=new ConnectService(db);
  await service.updateConversationState(7,3,{archived:true,favourite:true});
});
