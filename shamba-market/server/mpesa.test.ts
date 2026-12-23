import assert from 'node:assert/strict';
import test from 'node:test';
import { isTerminalPaymentStatus,normalizeMpesaPhone,parseMpesaCallback } from './mpesa.js';

test('normalizes valid Kenyan M-PESA phone numbers',()=>{
  assert.equal(normalizeMpesaPhone('0712345678'),'254712345678');
  assert.equal(normalizeMpesaPhone('+254712345678'),'254712345678');
});

test('rejects invalid M-PESA phone numbers',()=>{
  assert.throws(()=>normalizeMpesaPhone('123'),/valid Kenyan/);
});

test('parses successful callback amount and receipt',()=>{
  const callback=parseMpesaCallback({Body:{stkCallback:{
    CheckoutRequestID:'ws_CO_test',
    ResultCode:0,
    ResultDesc:'Success',
    CallbackMetadata:{Item:[
      {Name:'Amount',Value:1250},
      {Name:'MpesaReceiptNumber',Value:'RCP123'}
    ]}
  }}});
  assert.equal(callback.checkoutRequestId,'ws_CO_test');
  assert.equal(callback.resultCode,0);
  assert.equal(callback.amount,1250);
  assert.equal(callback.receipt,'RCP123');
});

test('rejects malformed callback',()=>{
  assert.throws(()=>parseMpesaCallback({Body:{stkCallback:{ResultCode:0}}}),/Invalid callback/);
});

test('terminal payment statuses are idempotent',()=>{
  assert.equal(isTerminalPaymentStatus('successful'),true);
  assert.equal(isTerminalPaymentStatus('refunded'),true);
  assert.equal(isTerminalPaymentStatus('failed'),false);
});
