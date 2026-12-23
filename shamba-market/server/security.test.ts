import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { validateSecurityConfig } from './security.js';
import { allow,allowActiveSeller } from './middleware/auth.js';

test('security config rejects weak JWT secrets',()=>{
  const previous=process.env.JWT_SECRET;
  process.env.JWT_SECRET='replace-with-a-long-random-secret-at-least-32-characters';
  assert.throws(()=>validateSecurityConfig(),/JWT_SECRET/);
  if(previous===undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET=previous;
});

test('JWT tokens use the expected issuer and HS256 algorithm',()=>{
  const secret='a'.repeat(64);
  const token=jwt.sign({id:1,role:'customer',name:'Test',email:'test@example.com'},secret,{algorithm:'HS256',issuer:'shamba-market',expiresIn:'1h'});
  const decoded=jwt.verify(token,secret,{algorithms:['HS256'],issuer:'shamba-market'}) as jwt.JwtPayload;
  assert.equal((decoded as jwt.JwtPayload & {role:string}).role,'customer');
  assert.equal(decoded.role,'customer');
});

test('JWT verification rejects an untrusted issuer',()=>{
  const secret='b'.repeat(64);
  const token=jwt.sign({id:1,role:'admin'},secret,{issuer:'other-app'});
  assert.throws(()=>jwt.verify(token,secret,{algorithms:['HS256'],issuer:'shamba-market'}));
});

test('pending sellers cannot access active-seller management',()=>{
  let status=0;
  let body:any;
  const req={user:{id:9,role:'seller',status:'pending',email:'seller@example.com',name:'Seller'}} as any;
  const res={status(code:number){status=code;return this},json(value:any){body=value;return this}} as any;
  let nextCalled=false;
  allowActiveSeller(req,res,()=>{nextCalled=true});
  assert.equal(status,403);
  assert.equal(nextCalled,false);
  assert.match(body.error,/awaiting approval/);
});

test('active sellers can access seller management',()=>{
  const req={user:{id:9,role:'seller',status:'active',email:'seller@example.com',name:'Seller'}} as any;
  const res={} as any;
  let nextCalled=false;
  allowActiveSeller(req,res,()=>{nextCalled=true});
  assert.equal(nextCalled,true);
});

test('role middleware denies customer access to administrator endpoints',()=>{
  let status=0;
  let body:any;
  const req={user:{id:3,role:'customer',status:'active',email:'customer@example.com',name:'Customer'}} as any;
  const res={status(code:number){status=code;return this},json(value:any){body=value;return this}} as any;
  let nextCalled=false;
  allow('admin')(req,res,()=>{nextCalled=true});
  assert.equal(status,403);
  assert.equal(nextCalled,false);
  assert.match(body.error,/permission/);
});
