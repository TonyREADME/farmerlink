import assert from 'node:assert/strict';
import test from 'node:test';
import { canSellerTransition, deriveParentStatus } from './order-state.js';

test('allows expected seller status transitions',()=>{
  assert.equal(canSellerTransition('placed','accepted'),true);
  assert.equal(canSellerTransition('accepted','processing'),true);
  assert.equal(canSellerTransition('processing','ready'),true);
  assert.equal(canSellerTransition('delivered','processing'),false);
  assert.equal(canSellerTransition('cancelled','accepted'),false);
  assert.equal(canSellerTransition('ready','cancelled'),false);
  assert.equal(canSellerTransition('in_transit','cancelled'),false);
});

test('rejects invalid transition skips',()=>{
  assert.equal(canSellerTransition('placed','ready'),false);
  assert.equal(canSellerTransition('placed','delivered'),false);
});

test('derives parent status from all seller orders',()=>{
  assert.equal(deriveParentStatus(['placed','placed']),'placed');
  assert.equal(deriveParentStatus(['accepted','processing']),'processing');
  assert.equal(deriveParentStatus(['ready','processing']),'ready');
  assert.equal(deriveParentStatus(['in_transit','ready']),'in_transit');
  assert.equal(deriveParentStatus(['delivered','processing']),'processing');
  assert.equal(deriveParentStatus(['delivered','placed']),'processing');
  assert.equal(deriveParentStatus(['delivered','delivered']),'delivered');
  assert.equal(deriveParentStatus(['cancelled','rejected']),'cancelled');
});
