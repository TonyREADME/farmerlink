import assert from 'node:assert/strict';
import test from 'node:test';
import { insertNotification } from './routes.js';

test('notification inserts use event-key deduplication',async()=>{
  let sql='';
  let values:any[]=[];
  const client={query:async(statement:string,params:any[])=>{sql=statement;values=params;}};
  await insertNotification(client,12,'Order updated','Your order changed','order-status:3:ready');
  assert.match(sql,/ON CONFLICT \(user_id,event_key\)/);
  assert.deepEqual(values,[12,'Order updated','Your order changed','order-status:3:ready']);
});
