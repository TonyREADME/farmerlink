import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createServer,type Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { pool } from './db/pool.js';
import { router } from './routes.js';

const enabled=process.env.RUN_MARKETPLACE_INTEGRATION==='true'&&Boolean(process.env.DATABASE_URL&&process.env.JWT_SECRET);

test('marketplace API lifecycle preserves ownership and status consistency',{skip:!enabled},async()=>{
  const app=express();
  app.use(express.json());
  app.use('/api',router);
  const server=createServer(app);
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  if(!address||typeof address==='string')throw new Error('Test server did not start.');
  const base=`http://127.0.0.1:${address.port}`;
  const stamp=Date.now();
  let customerId=0;
  let sellerId=0;
  let productId=0;
  let orderId=0;
  let mpesaOrderId=0;
  const token=(id:number,name:string,email:string,role:'customer'|'seller'|'admin')=>jwt.sign({id,name,email,role},process.env.JWT_SECRET!,{algorithm:'HS256',issuer:'shamba-market',expiresIn:'12h'});
  const request=async(path:string,auth:string,method='GET',body?:unknown)=>{
    const response=await fetch(`${base}${path}`,{method,headers:{Authorization:`Bearer ${auth}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    return {status:response.status,data:await response.json()};
  };
  try{
    const customerEmail=`integration.customer.${stamp}@example.com`;
    const sellerEmail=`integration.seller.${stamp}@example.com`;
    const customerRegister=await fetch(`${base}/api/auth/register`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Integration Customer',email:customerEmail,password:'IntegrationCustomer_2026!',role:'customer'})});
    const customerData=await customerRegister.json();
    customerId=Number(customerData.user.id);
    const sellerRegister=await fetch(`${base}/api/auth/register`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Integration Seller',email:sellerEmail,password:'IntegrationSeller_2026!',role:'seller',shopName:'Integration Shop',sellerType:'farmer',county:'Kiambu'})});
    const sellerData=await sellerRegister.json();
    sellerId=Number(sellerData.user.id);
    const admin=token(1,'SHAMBA Administrator','admin@shambamarket.local','admin');
    const seller=token(sellerId,'Integration Seller',sellerEmail,'seller');
    const customer=token(customerId,'Integration Customer',customerEmail,'customer');
    assert.equal((await request(`/api/admin/sellers/${sellerId}/verification`,admin,'PATCH',{verified:true})).status,200);
    const product=await request('/api/seller/products',seller,'POST',{name:'Integration Product',category:'Vegetables',description:'Integration test',priceKes:50,unit:'kg',stock:3,county:'Kiambu'});
    assert.equal(product.status,201);
    productId=Number(product.data.product.id);
    const order=await request('/api/orders',customer,'POST',{items:[{productId,quantity:1}],paymentMethod:'cash',deliveryAddress:'Integration test address',idempotencyKey:`integration-${stamp}`});
    assert.equal(order.status,201);
    orderId=Number(order.data.orderId);
    const sellerOrders=await request('/api/seller/orders',seller);
    const sellerOrderId=Number((sellerOrders.data.orders||[]).find((row:any)=>Number(row.order_id)===orderId)?.id);
    assert.ok(sellerOrderId>0);
    assert.equal((await request(`/api/seller/orders/${sellerOrderId}/status`,seller,'PATCH',{status:'accepted'})).status,200);
    const detail=await request(`/api/orders/${orderId}`,customer);
    assert.equal(detail.status,200);
    assert.equal(detail.data.order.status,'processing');
    assert.equal(detail.data.order.items.length,1);
    const denied=await request(`/api/orders/${orderId}`,token(3,'Demo Customer','customer@shambamarket.local','customer'));
    assert.equal(denied.status,404);
    process.env.MPESA_CALLBACK_TOKEN='integration-test-token';
    const mpesaOrder=await request('/api/orders',customer,'POST',{items:[{productId,quantity:1}],paymentMethod:'mpesa',deliveryAddress:'Integration M-PESA address',idempotencyKey:`integration-mpesa-${stamp}`});
    assert.equal(mpesaOrder.status,201);
    mpesaOrderId=Number(mpesaOrder.data.orderId);
    const checkout=`integration-checkout-${stamp}`;
    await pool.query(`INSERT INTO payment_records(order_id,provider,merchant_request_id,checkout_request_id,amount_kes,phone,status,result_description)
      VALUES($1,'mpesa',$2,$3,$4,$5,'initiated','Integration test')`,
      [mpesaOrderId,`integration-merchant-${stamp}`,checkout,50,'254712345678']);
    const callback={Body:{stkCallback:{CheckoutRequestID:checkout,ResultCode:0,ResultDesc:'Success',CallbackMetadata:{Item:[{Name:'Amount',Value:50},{Name:'MpesaReceiptNumber',Value:`RCP-${stamp}`}]}}}};
    const callbackResponse=await fetch(`${base}/api/payments/mpesa/callback`,{method:'POST',headers:{'Content-Type':'application/json','x-mpesa-callback-token':'integration-test-token'},body:JSON.stringify(callback)});
    const duplicateResponse=await fetch(`${base}/api/payments/mpesa/callback`,{method:'POST',headers:{'Content-Type':'application/json','x-mpesa-callback-token':'integration-test-token'},body:JSON.stringify(callback)});
    assert.equal(callbackResponse.status,200);
    assert.equal(duplicateResponse.status,200);
    const payment=await pool.query(`SELECT o.payment_status,pr.status,pr.provider_reference FROM orders o JOIN payment_records pr ON pr.order_id=o.id WHERE o.id=$1`,[mpesaOrderId]);
    assert.equal(payment.rows[0].payment_status,'paid');
    assert.equal(payment.rows[0].status,'successful');
    assert.equal(payment.rows[0].provider_reference,`RCP-${stamp}`);
  }finally{
    if(mpesaOrderId)await pool.query('DELETE FROM orders WHERE id=$1',[mpesaOrderId]);
    if(orderId)await pool.query('DELETE FROM orders WHERE id=$1',[orderId]);
    if(productId)await pool.query('DELETE FROM products WHERE id=$1',[productId]);
    if(sellerId)await pool.query(`DELETE FROM admin_audit_logs WHERE entity_type='seller' AND entity_id=$1`,[String(sellerId)]);
    if(customerId)await pool.query('DELETE FROM users WHERE id=$1',[customerId]);
    if(sellerId)await pool.query('DELETE FROM users WHERE id=$1',[sellerId]);
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
