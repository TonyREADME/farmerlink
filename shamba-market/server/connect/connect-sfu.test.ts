import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConnectSfu } from './connect-sfu.js';

test('mediasoup SFU creates a router with audio and video capabilities',async()=>{
  const sfu=new ConnectSfu();
  try{
    const capabilities=await sfu.getCapabilities(98765);
    assert.ok((capabilities.codecs||[]).some(codec=>codec.mimeType==='audio/opus'));
    assert.ok((capabilities.codecs||[]).some(codec=>codec.mimeType==='video/VP8'));
  }finally{
    await sfu.closeAll();
  }
});
