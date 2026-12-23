import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { initiateStkPush,isTerminalPaymentStatus,normalizeMpesaPhone,parseMpesaCallback } from './mpesa.js';
import { pool } from './db/pool.js';
import { authenticate, allow, allowActiveSeller } from './middleware/auth.js';
import { canSellerTransition, deriveParentStatus, type SellerOrderStatus } from './order-state.js';

export const router = Router();

export async function insertNotification(client:any,userId:number,title:string,body:string,eventKey:string) {
  await client.query(`INSERT INTO notifications(user_id,title,body,event_key)
    VALUES($1,$2,$3,$4)
    ON CONFLICT (user_id,event_key) WHERE event_key IS NOT NULL DO NOTHING`,[userId,title,body,eventKey]);
}

async function awardDeliveredOrderCoins(client:any, orderId:number) {
  const order=await client.query(`SELECT id,customer_id,total_kes,payment_status FROM orders WHERE id=$1 FOR UPDATE`,[orderId]);
  if(!order.rowCount) return;
  const row=order.rows[0];
  if(row.payment_status==='refunded'||row.payment_status==='failed') return;
  const coins=Math.floor(Number(row.total_kes)/100);
  if(coins<1) return;
  const reference=`purchase-reward:${orderId}`;
  await client.query(`INSERT INTO coin_accounts(user_id,balance) VALUES($1,0) ON CONFLICT(user_id) DO NOTHING`,[row.customer_id]);
  const existing=await client.query(`SELECT id FROM coin_transactions WHERE reference=$1`,[reference]);
  if(existing.rowCount) return;
  await client.query(`UPDATE coin_accounts SET balance=balance+$1 WHERE user_id=$2`,[coins,row.customer_id]);
  await client.query(`INSERT INTO coin_transactions(user_id,amount,reason,reference) VALUES($1,$2,$3,$4)`,[row.customer_id,coins,'Purchase reward for delivered order',reference]);
  await insertNotification(client,row.customer_id,'Shamba Coins earned',`You earned ${coins} Shamba Coins for order #${orderId}.`,`coin-earned:${orderId}`);
}

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(30).optional(),
  password: z.string().min(10).max(128),
  role: z.enum(['customer','seller']).default('customer'),
  shopName: z.string().trim().min(2).max(160).optional(),
  sellerType: z.enum(['farmer','business']).optional(),
  county: z.string().trim().min(2).max(100).optional()
});
router.post('/auth/register', async (req,res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const v = parsed.data;
  if (v.role === 'seller' && (!v.shopName || !v.sellerType || !v.county)) return res.status(400).json({error:'Seller shop name, seller type and county are required.'});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const hash = await bcrypt.hash(v.password, 12);
    const result = await client.query(`INSERT INTO users(name,email,phone,password_hash,role,status) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,email,role,status`,
      [v.name,v.email.toLowerCase(),v.phone || null,hash,v.role,v.role === 'seller' ? 'pending' : 'active']);
    const user = result.rows[0];
    if (v.role === 'seller') await client.query(`INSERT INTO seller_profiles(user_id,shop_name,seller_type,county) VALUES($1,$2,$3,$4)`,[user.id,v.shopName,v.sellerType,v.county]);
    else await client.query(`INSERT INTO coin_accounts(user_id) VALUES($1)`,[user.id]);
    await client.query('COMMIT');
    res.status(201).json({ user, message: v.role === 'seller' ? 'Registration received. Your seller profile is pending verification.' : 'Account created.' });
  } catch (e:any) {
    await client.query('ROLLBACK');
    if (e.code === '23505') return res.status(409).json({error:'An account with this email already exists.'});
    res.status(500).json({error:'Could not create account.'});
  } finally { client.release(); }
});
router.post('/auth/login', async (req,res) => {
  const parsed = z.object({email:z.string().email(),password:z.string().min(1)}).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Enter a valid email and password.'});
  const result = await pool.query('SELECT id,name,email,password_hash,role,status FROM users WHERE email=$1',[parsed.data.email.toLowerCase()]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(parsed.data.password,user.password_hash))) return res.status(401).json({error:'Email or password is incorrect.'});
  if (user.status === 'suspended') return res.status(403).json({error:'This account is suspended.'});
  const payload = {id:Number(user.id),name:user.name,email:user.email,role:user.role};
  const token = jwt.sign(payload,process.env.JWT_SECRET!,{algorithm:'HS256',issuer:'shamba-market',expiresIn:process.env.JWT_EXPIRES_IN || '12h'} as jwt.SignOptions);
  res.json({token,user:payload,status:user.status});
});
router.get('/auth/me',authenticate, async (req,res) => {
  const r = await pool.query('SELECT id,name,email,phone,role,status,created_at FROM users WHERE id=$1',[req.user!.id]);
  res.json({user:r.rows[0]});
});
router.get('/seller/profile',authenticate,allow('seller'),async(req,res)=>{
  const r=await pool.query(`SELECT u.name,u.phone,u.email,sp.shop_name,sp.seller_type,sp.county,sp.town,sp.description,sp.verified,sp.commission_rate
    FROM users u JOIN seller_profiles sp ON sp.user_id=u.id WHERE u.id=$1`,[req.user!.id]);
  if(!r.rowCount) return res.status(404).json({error:'Seller profile not found.'});
  res.json({profile:r.rows[0]});
});
router.patch('/seller/profile',authenticate,allow('seller'),async(req,res)=>{
  const parsed=z.object({name:z.string().trim().min(2).max(120).optional(),phone:z.string().trim().max(30).optional(),shopName:z.string().trim().min(2).max(160).optional(),sellerType:z.enum(['farmer','business']).optional(),county:z.string().trim().min(2).max(100).optional(),town:z.string().trim().max(100).optional(),description:z.string().trim().max(3000).optional()}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const v=parsed.data;
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    if(v.name||v.phone!==undefined) await client.query(`UPDATE users SET name=COALESCE($1,name),phone=COALESCE($2,phone) WHERE id=$3`,[v.name||null,v.phone===undefined?null:v.phone,req.user!.id]);
    const r=await client.query(`UPDATE seller_profiles SET shop_name=COALESCE($1,shop_name),seller_type=COALESCE($2,seller_type),county=COALESCE($3,county),town=COALESCE($4,town),description=COALESCE($5,description) WHERE user_id=$6 RETURNING *`,[v.shopName||null,v.sellerType||null,v.county||null,v.town===undefined?null:v.town,v.description===undefined?null:v.description,req.user!.id]);
    if(!r.rowCount) throw new Error('Seller profile not found.');
    await client.query('COMMIT');
    res.json({ok:true,profile:r.rows[0]});
  }catch(e:any){await client.query('ROLLBACK');res.status(e.message==='Seller profile not found.'?404:400).json({error:e.message||'Could not update seller profile.'});}
  finally{client.release();}
});

router.get('/products', async (req,res) => {
  const q = String(req.query.q || '').trim();
  const category = String(req.query.category || '').trim();
  const county = String(req.query.county || '').trim();
  const values:any[] = [];
  let where = `p.status='active' AND p.stock > 0`;
  if (q) { values.push(`%${q}%`); where += ` AND (p.name ILIKE $${values.length} OR p.description ILIKE $${values.length})`; }
  if (category) { values.push(category); where += ` AND p.category=$${values.length}`; }
  if (county) { values.push(county); where += ` AND p.county=$${values.length}`; }
  const result = await pool.query(`SELECT p.id,p.name,p.category,p.description,p.image_url,p.price_kes,p.unit,p.stock,p.county,
    u.name AS seller_name, sp.shop_name, sp.verified FROM products p JOIN users u ON u.id=p.seller_id
    LEFT JOIN seller_profiles sp ON sp.user_id=p.seller_id WHERE u.status='active' AND ${where} ORDER BY p.created_at DESC LIMIT 100`,values);
  res.json({products:result.rows});
});
router.get('/products/:id', async (req,res) => {
  const r = await pool.query(`SELECT p.*,u.name AS seller_name,sp.shop_name,sp.verified FROM products p JOIN users u ON u.id=p.seller_id LEFT JOIN seller_profiles sp ON sp.user_id=p.seller_id WHERE p.id=$1 AND p.status='active' AND u.status='active'`,[req.params.id]);
  if (!r.rowCount) return res.status(404).json({error:'Product not found.'});
  res.json({product:r.rows[0]});
});
const productSchema = z.object({name:z.string().trim().min(2).max(180),category:z.string().trim().min(2).max(80),description:z.string().trim().max(3000).default(''),imageUrl:z.string().url().optional().or(z.literal('')),priceKes:z.number().finite().positive().max(100000000),unit:z.string().trim().min(1).max(30),stock:z.number().finite().nonnegative().max(100000000),county:z.string().trim().min(2).max(100)});
router.post('/seller/products',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const p=productSchema.safeParse(req.body); if(!p.success) return res.status(400).json({error:p.error.issues[0].message});
  const v=p.data;
  const r=await pool.query(`INSERT INTO products(seller_id,name,category,description,image_url,price_kes,unit,stock,county) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [req.user!.id,v.name,v.category,v.description,v.imageUrl||null,v.priceKes,v.unit,v.stock,v.county]);
  res.status(201).json({product:r.rows[0]});
});
router.get('/seller/products',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const includeRemoved=req.query.includeRemoved==='true';
  const r=await pool.query(`SELECT p.id,p.name,p.category,p.description,p.image_url,p.price_kes,p.unit,p.stock,p.county,p.status,p.created_at,u.name AS seller_name,sp.shop_name,sp.verified FROM products p JOIN users u ON u.id=p.seller_id LEFT JOIN seller_profiles sp ON sp.user_id=p.seller_id WHERE p.seller_id=$1 ${includeRemoved?'':'AND p.status!=\'removed\''} ORDER BY p.created_at DESC`,[req.user!.id]);
  res.json({products:r.rows});
});
router.patch('/seller/products/:id',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const parsed=z.object({name:z.string().trim().min(2).max(180).optional(),category:z.string().trim().min(2).max(80).optional(),description:z.string().trim().max(3000).optional(),imageUrl:z.string().url().optional().or(z.literal('')).optional(),priceKes:z.number().finite().positive().max(100000000).optional(),unit:z.string().trim().min(1).max(30).optional(),stock:z.number().finite().nonnegative().max(100000000).optional(),county:z.string().trim().min(2).max(100).optional(),status:z.enum(['active','paused','removed']).optional()}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const v=parsed.data;
  const r=await pool.query(`UPDATE products SET name=COALESCE($1,name),category=COALESCE($2,category),description=COALESCE($3,description),image_url=COALESCE($4,image_url),price_kes=COALESCE($5,price_kes),unit=COALESCE($6,unit),stock=COALESCE($7,stock),county=COALESCE($8,county),status=COALESCE($9,status) WHERE id=$10 AND seller_id=$11 RETURNING *`,[v.name||null,v.category||null,v.description===undefined?null:v.description,v.imageUrl===undefined?null:(v.imageUrl||null),v.priceKes??null,v.unit||null,v.stock??null,v.county||null,v.status||null,req.params.id,req.user!.id]);
  if(!r.rowCount) return res.status(404).json({error:'Product not found or owned by another seller.'});
  res.json({ok:true,product:r.rows[0]});
});
router.delete('/seller/products/:id',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const r=await pool.query(`UPDATE products SET status='removed' WHERE id=$1 AND seller_id=$2 AND status!='removed' RETURNING id`,[req.params.id,req.user!.id]);
  if(!r.rowCount) return res.status(404).json({error:'Product not found or owned by another seller.'});
  res.json({ok:true,message:'Product removed from the marketplace.'});
});
router.get('/seller/summary',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const id=req.user!.id;
  const [products,orders,sales,profile]=await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(stock),0)::numeric AS stock FROM products WHERE seller_id=$1 AND status='active'`,[id]),
    pool.query(`SELECT COUNT(*)::int AS count FROM seller_orders WHERE seller_id=$1`,[id]),
    pool.query(`SELECT COALESCE(SUM(seller_net_kes),0)::numeric AS net,COALESCE(SUM(commission_kes),0)::numeric AS commission FROM seller_orders WHERE seller_id=$1 AND status='delivered'`,[id]),
    pool.query(`SELECT shop_name,seller_type,county,verified,commission_rate FROM seller_profiles WHERE user_id=$1`,[id])
  ]);
  res.json({products:products.rows[0],orders:orders.rows[0],sales:sales.rows[0],profile:profile.rows[0]});
});
router.get('/seller/report',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const r=await pool.query(`SELECT
    COUNT(*)::int AS order_count,
    COUNT(*) FILTER (WHERE so.status='delivered')::int AS delivered_count,
    COUNT(*) FILTER (WHERE so.status='cancelled' OR so.status='rejected')::int AS cancelled_count,
    COALESCE(SUM(so.subtotal_kes),0)::numeric AS gross_sales,
    COALESCE(SUM(so.commission_kes) FILTER (WHERE so.status='delivered'),0)::numeric AS commission,
    COALESCE(SUM(so.seller_net_kes) FILTER (WHERE so.status='delivered'),0)::numeric AS net_sales
    FROM seller_orders so WHERE so.seller_id=$1`,[req.user!.id]);
  res.json({report:r.rows[0]});
});
router.get('/seller/orders',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const r=await pool.query(`SELECT so.id,so.order_id,so.subtotal_kes,so.commission_kes,so.seller_net_kes,so.status,so.created_at,
    o.customer_id,u.name AS customer_name,o.payment_method,o.payment_status,o.delivery_address FROM seller_orders so JOIN orders o ON o.id=so.order_id JOIN users u ON u.id=o.customer_id
    WHERE so.seller_id=$1 ORDER BY so.created_at DESC LIMIT 100`,[req.user!.id]);
  res.json({orders:r.rows});
});
router.get('/seller/orders/:id',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const sellerOrderId=Number(req.params.id);
  if(!Number.isSafeInteger(sellerOrderId)||sellerOrderId<=0) return res.status(400).json({error:'Invalid seller order ID.'});
  const sellerOrder=await pool.query(`SELECT so.*,o.customer_id,u.name AS customer_name,u.phone AS customer_phone,o.payment_method,o.payment_status,o.delivery_address
    FROM seller_orders so JOIN orders o ON o.id=so.order_id JOIN users u ON u.id=o.customer_id
    WHERE so.id=$1 AND so.seller_id=$2`,[sellerOrderId,req.user!.id]);
  if(!sellerOrder.rowCount) return res.status(404).json({error:'Seller order not found.'});
  const [items,delivery]=await Promise.all([
    pool.query(`SELECT id,product_id,product_name,quantity,unit_price_kes,line_total_kes FROM order_items WHERE seller_order_id=$1 ORDER BY id`,[sellerOrderId]),
    pool.query(`SELECT id,partner_id,status,pickup_note,dropoff_address,charge_kes,confirmed_at,updated_at FROM deliveries WHERE seller_order_id=$1`,[sellerOrderId])
  ]);
  res.json({order:{...sellerOrder.rows[0],items:items.rows,delivery:delivery.rows[0]||null}});
});
router.patch('/seller/orders/:id/status',authenticate,allow('seller'),allowActiveSeller,async(req,res)=>{
  const status=z.enum(['accepted','rejected','processing','ready','cancelled']).safeParse(req.body.status);
  if(!status.success) return res.status(400).json({error:'Invalid order status.'});
  const reason=z.string().trim().max(500).optional().safeParse(req.body.reason);
  if(!reason.success) return res.status(400).json({error:'Invalid status reason.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const current=await client.query(`SELECT so.id,so.order_id,so.status,o.status AS parent_status,o.payment_status
      FROM seller_orders so JOIN orders o ON o.id=so.order_id
      WHERE so.id=$1 AND so.seller_id=$2 FOR UPDATE OF so,o`,[req.params.id,req.user!.id]);
    if(!current.rowCount) throw new Error('Order not found or owned by another seller.');
    const row=current.rows[0];
    const next=status.data as SellerOrderStatus;
    if(!canSellerTransition(row.status as SellerOrderStatus,next)) throw new Error(`Cannot change seller order status from ${row.status} to ${next}.`);
    if((next==='cancelled'||next==='rejected')&&['paid','refunded'].includes(row.payment_status)) {
      throw new Error('Paid or refunded orders require an administrator-approved refund before cancellation or rejection.');
    }
    const updated=await client.query(`UPDATE seller_orders SET status=$1 WHERE id=$2 AND seller_id=$3 RETURNING id,status`,[next,req.params.id,req.user!.id]);
    await client.query(`INSERT INTO order_status_history(order_id,seller_order_id,from_status,to_status,changed_by,reason)
      VALUES($1,$2,$3,$4,$5,$6)`,[row.order_id,row.id,row.status,next,req.user!.id,reason.data||null]);
    if(next==='cancelled'||next==='rejected'){
      const items=await client.query(`SELECT product_id,quantity FROM order_items WHERE seller_order_id=$1`,[row.id]);
      for(const item of items.rows) {
        await client.query(`UPDATE products SET stock=stock+$1 WHERE id=$2`,[item.quantity,item.product_id]);
      }
      const delivery=await client.query(`SELECT id,status FROM deliveries WHERE seller_order_id=$1 FOR UPDATE`,[row.id]);
      if(delivery.rowCount){
        await client.query(`UPDATE deliveries SET status='cancelled',updated_at=NOW() WHERE seller_order_id=$1`,[row.id]);
        await client.query(`INSERT INTO delivery_status_history(delivery_id,from_status,to_status,changed_by,reason)
          VALUES($1,$2,'cancelled',$3,$4)`,[delivery.rows[0].id,delivery.rows[0].status,req.user!.id,reason.data||`Seller order ${next}.`]);
      }
    }
    const statuses=await client.query(`SELECT status FROM seller_orders WHERE order_id=$1`,[row.order_id]);
    const parentStatus=deriveParentStatus(statuses.rows.map(r=>r.status as SellerOrderStatus));
    await client.query(`UPDATE orders SET status=$1 WHERE id=$2`,[parentStatus,row.order_id]);
    if(parentStatus==='delivered') await awardDeliveredOrderCoins(client,row.order_id);
    const customer=await client.query(`SELECT customer_id FROM orders WHERE id=$1`,[row.order_id]);
    await insertNotification(client,Number(customer.rows[0].customer_id),'Order status updated',`Your order #${row.order_id} is now ${next}.`,`order-status:${row.order_id}:${next}`);
    await client.query('COMMIT');
    res.json({ok:true,status:updated.rows[0].status,parentStatus});
  }catch(e:any){
    await client.query('ROLLBACK');
    res.status(e.message.startsWith('Order not found')?404:400).json({error:e.message||'Could not update order status.'});
  }finally{client.release();}
});
router.post('/orders',authenticate,allow('customer'),async(req,res)=>{
  const schema=z.object({items:z.array(z.object({productId:z.number().int().positive(),quantity:z.number().int().positive().max(100000)})).min(1).max(100),paymentMethod:z.enum(['mpesa','cash']),deliveryAddress:z.string().trim().min(8).max(500),idempotencyKey:z.string().trim().min(8).max(100).optional()});
  const parsed=schema.safeParse(req.body); if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    if(parsed.data.idempotencyKey){
      const existing=await client.query(`SELECT id,total_kes,payment_status,status FROM orders WHERE customer_id=$1 AND idempotency_key=$2`,[req.user!.id,parsed.data.idempotencyKey]);
      if(existing.rowCount){
        await client.query('COMMIT');
        return res.status(200).json({orderId:Number(existing.rows[0].id),totalKes:Number(existing.rows[0].total_kes),paymentStatus:existing.rows[0].payment_status,status:existing.rows[0].status,message:'Existing order returned for this idempotency key.',idempotent:true});
      }
    }
    const consolidated=new Map<number,number>();
    for(const item of parsed.data.items) consolidated.set(item.productId,(consolidated.get(item.productId)||0)+item.quantity);
    const productIds=[...consolidated.keys()];
    const uniqueIds=[...new Set(productIds)];
    const products=await client.query(`SELECT p.*,sp.commission_rate FROM products p JOIN seller_profiles sp ON sp.user_id=p.seller_id WHERE p.id=ANY($1::bigint[]) AND p.status='active' FOR UPDATE`,[uniqueIds]);
    if(products.rows.length!==uniqueIds.length) throw new Error('One or more products are unavailable.');
    const byId=new Map(products.rows.map(p=>[Number(p.id),p]));
    let total=0; const grouped=new Map<number,any[]>();
    for(const [productId,quantity] of consolidated){
      const p=byId.get(productId); if(!p || Number(p.stock)<quantity) throw new Error(`Insufficient stock for ${p?.name || 'a selected product'}.`);
      const line=Number(p.price_kes)*quantity; total+=line;
      const arr=grouped.get(Number(p.seller_id))||[]; arr.push({productId,quantity,product:p,line}); grouped.set(Number(p.seller_id),arr);
      await client.query('UPDATE products SET stock=stock-$1 WHERE id=$2',[quantity,p.id]);
    }
    const order=await client.query(`INSERT INTO orders(customer_id,total_kes,payment_method,payment_status,delivery_address,idempotency_key) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
      [req.user!.id,total,parsed.data.paymentMethod,parsed.data.paymentMethod==='cash'?'cash_due':'pending',parsed.data.deliveryAddress,parsed.data.idempotencyKey||null]);
    await client.query(`INSERT INTO order_status_history(order_id,from_status,to_status,changed_by,reason) VALUES($1,NULL,'placed',$2,'Order placed')`,
      [order.rows[0].id,req.user!.id]);
    for(const [sellerId,items] of grouped){
      const subtotal=items.reduce((s,x)=>s+x.line,0);
      const rate=Number(items[0].product.commission_rate);
      const commission=Number((subtotal*rate/100).toFixed(2));
      const so=await client.query(`INSERT INTO seller_orders(order_id,seller_id,subtotal_kes,commission_rate,commission_kes,seller_net_kes) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
        [order.rows[0].id,sellerId,subtotal,rate,commission,subtotal-commission]);
      for(const item of items) await client.query(`INSERT INTO order_items(seller_order_id,product_id,product_name,quantity,unit_price_kes,line_total_kes) VALUES($1,$2,$3,$4,$5,$6)`,
        [so.rows[0].id,item.product.id,item.product.name,item.quantity,item.product.price_kes,item.line]);
      await client.query(`INSERT INTO deliveries(seller_order_id,dropoff_address) VALUES($1,$2)`,[so.rows[0].id,parsed.data.deliveryAddress]);
      await insertNotification(client,sellerId,'New order received',`You received a new order #${order.rows[0].id}.`,`order-created:${order.rows[0].id}:${sellerId}`);
    }
    await client.query('COMMIT');
    res.status(201).json({orderId:Number(order.rows[0].id),totalKes:total,paymentStatus:parsed.data.paymentMethod==='cash'?'cash_due':'pending',message:'Order placed.'});
  } catch(e:any){ await client.query('ROLLBACK'); res.status(400).json({error:e.message||'Could not place order.'}); }
  finally{client.release();}
});
router.get('/orders/mine',authenticate,allow('customer'),async(req,res)=>{
  const r=await pool.query(`SELECT o.*,COALESCE(json_agg(json_build_object('sellerOrderId',so.id,'sellerId',so.seller_id,'sellerName',u.name,'status',so.status,'subtotal',so.subtotal_kes,'createdAt',so.created_at,'deliveryStatus',d.status,'deliveryAddress',d.dropoff_address)) FILTER (WHERE so.id IS NOT NULL),'[]'::json) AS seller_orders
    FROM orders o LEFT JOIN seller_orders so ON so.order_id=o.id LEFT JOIN users u ON u.id=so.seller_id LEFT JOIN deliveries d ON d.seller_order_id=so.id WHERE o.customer_id=$1 GROUP BY o.id ORDER BY o.created_at DESC`,[req.user!.id]);
  res.json({orders:r.rows});
});
router.get('/orders/:id',authenticate,allow('customer'),async(req,res)=>{
  const orderId=Number(req.params.id);
  if(!Number.isSafeInteger(orderId)||orderId<=0) return res.status(400).json({error:'Invalid order ID.'});
  const order=await pool.query(`SELECT o.* FROM orders o WHERE o.id=$1 AND o.customer_id=$2`,[orderId,req.user!.id]);
  if(!order.rowCount) return res.status(404).json({error:'Order not found.'});
  const [sellerOrders,items,deliveries]=await Promise.all([
    pool.query(`SELECT so.id AS seller_order_id,so.seller_id,u.name AS seller_name,sp.shop_name,so.subtotal_kes,so.commission_rate,so.commission_kes,so.seller_net_kes,so.status,so.created_at
      FROM seller_orders so JOIN users u ON u.id=so.seller_id LEFT JOIN seller_profiles sp ON sp.user_id=so.seller_id WHERE so.order_id=$1 ORDER BY so.created_at`,[orderId]),
    pool.query(`SELECT oi.id,oi.seller_order_id,oi.product_id,oi.product_name,oi.quantity,oi.unit_price_kes,oi.line_total_kes
      FROM order_items oi JOIN seller_orders so ON so.id=oi.seller_order_id WHERE so.order_id=$1 ORDER BY oi.id`,[orderId]),
    pool.query(`SELECT d.id,d.seller_order_id,d.partner_id,d.status,d.pickup_note,d.dropoff_address,d.charge_kes,d.confirmed_at,d.updated_at
      FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id WHERE so.order_id=$1 ORDER BY d.id`,[orderId])
  ]);
  res.json({order:{...order.rows[0],seller_orders:sellerOrders.rows,items:items.rows,deliveries:deliveries.rows}});
});
router.post('/orders/:id/cancel',authenticate,allow('customer'),async(req,res)=>{
  const reason=z.string().trim().min(3).max(500).safeParse(req.body.reason);
  if(!reason.success) return res.status(400).json({error:'A cancellation reason is required.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const order=await client.query(`SELECT * FROM orders WHERE id=$1 AND customer_id=$2 FOR UPDATE`,[req.params.id,req.user!.id]);
    if(!order.rowCount) throw new Error('Order not found.');
    const row=order.rows[0];
    if(row.status==='delivered'||row.status==='cancelled') throw new Error(`A ${row.status} order cannot be cancelled.`);
    if(row.payment_status==='paid'||row.payment_status==='refunded') throw new Error('Paid or refunded orders require an administrator-approved refund.');
    const sellerStatuses=await client.query(`SELECT id,seller_id,status FROM seller_orders WHERE order_id=$1 FOR UPDATE`,[row.id]);
    if(sellerStatuses.rows.some((s:any)=>['in_transit','delivered','ready'].includes(s.status))) throw new Error('The order can no longer be cancelled at this fulfilment stage.');
    for(const so of sellerStatuses.rows){
      await client.query(`UPDATE seller_orders SET status='cancelled' WHERE id=$1`,[so.id]);
      await client.query(`INSERT INTO order_status_history(order_id,seller_order_id,from_status,to_status,changed_by,reason) VALUES($1,$2,$3,'cancelled',$4,$5)`,
        [row.id,so.id,so.status,req.user!.id,reason.data]);
    }
    const items=await client.query(`SELECT product_id,quantity FROM order_items oi JOIN seller_orders so ON so.id=oi.seller_order_id WHERE so.order_id=$1`,[row.id]);
    for(const item of items.rows) await client.query(`UPDATE products SET stock=stock+$1 WHERE id=$2`,[item.quantity,item.product_id]);
    await client.query(`UPDATE deliveries SET status='cancelled',updated_at=NOW() WHERE seller_order_id=ANY($1::bigint[])`,
      [sellerStatuses.rows.map((s:any)=>Number(s.id))]);
    await client.query(`UPDATE orders SET status='cancelled',cancelled_at=NOW(),cancellation_reason=$1 WHERE id=$2`,
      [reason.data,row.id]);
    for(const sellerOrder of sellerStatuses.rows){
      await insertNotification(client,Number(sellerOrder.seller_id),'Order cancelled',`Order #${row.id} was cancelled by the customer.`,`order-cancelled:${row.id}:${sellerOrder.id}`);
    }
    await client.query('COMMIT');
    res.json({ok:true,status:'cancelled',message:'Order cancelled and stock restored.'});
  }catch(e:any){
    await client.query('ROLLBACK');
    res.status(e.message==='Order not found.'?404:400).json({error:e.message||'Could not cancel order.'});
  }finally{client.release();}
});
router.get('/delivery/assignments',authenticate,allow('delivery','admin'),async(req,res)=>{
  const r=await pool.query(`SELECT d.id,d.status,d.dropoff_address,so.id AS seller_order_id,so.order_id,so.seller_id,so.subtotal_kes
    FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id
    WHERE d.partner_id=$1 OR (d.partner_id IS NULL AND d.status='awaiting_assignment') ORDER BY d.id DESC LIMIT 100`,[req.user!.id]);
  res.json({deliveries:r.rows});
});
router.post('/admin/deliveries/:id/assign',authenticate,allow('admin'),async(req,res)=>{
  const parsed=z.object({partnerId:z.number().int().positive(),chargeKes:z.number().finite().nonnegative().max(1000000).default(0),pickupNote:z.string().trim().max(500).optional()}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const partner=await client.query(`SELECT id,status FROM users WHERE id=$1 AND role='delivery' FOR UPDATE`,[parsed.data.partnerId]);
    if(!partner.rowCount||partner.rows[0].status!=='active') throw new Error('Delivery partner not found or inactive.');
    const delivery=await client.query(`SELECT d.*,so.order_id FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id WHERE d.id=$1 FOR UPDATE OF d,so`,[req.params.id]);
    if(!delivery.rowCount) throw new Error('Delivery not found.');
    const row=delivery.rows[0];
    if(['delivered','cancelled'].includes(row.status)) throw new Error(`A ${row.status} delivery cannot be reassigned.`);
    await client.query(`UPDATE deliveries SET partner_id=$1,status='assigned',charge_kes=$2,pickup_note=$3,updated_at=NOW() WHERE id=$4`,[parsed.data.partnerId,parsed.data.chargeKes,parsed.data.pickupNote||null,row.id]);
    await client.query(`INSERT INTO delivery_status_history(delivery_id,from_status,to_status,changed_by,reason) VALUES($1,$2,'assigned',$3,'Administrator assignment')`,[row.id,row.status,req.user!.id]);
    await insertNotification(client,parsed.data.partnerId,'Delivery assigned',`Delivery #${row.id} for order #${row.order_id} is assigned to you.`,`delivery-assigned:${row.id}`);
    await client.query('COMMIT');
    res.json({ok:true,status:'assigned',chargeKes:parsed.data.chargeKes});
  }catch(e:any){await client.query('ROLLBACK');res.status(e.message==='Delivery not found.'?404:400).json({error:e.message||'Could not assign delivery.'});}
  finally{client.release();}
});
router.get('/deliveries/mine',authenticate,allow('customer'),async(req,res)=>{
  const r=await pool.query(`SELECT d.id,d.status,d.partner_id,d.pickup_note,d.dropoff_address,d.charge_kes,d.confirmed_at,d.updated_at,so.seller_id,
    so.order_id,o.status AS order_status,o.cancelled_at FROM deliveries d
    JOIN seller_orders so ON so.id=d.seller_order_id JOIN orders o ON o.id=so.order_id
    WHERE o.customer_id=$1 ORDER BY d.updated_at DESC LIMIT 100`,[req.user!.id]);
  res.json({deliveries:r.rows});
});
router.post('/deliveries/:id/confirm',authenticate,allow('customer'),async(req,res)=>{
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const delivery=await client.query(`SELECT d.*,so.order_id FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id JOIN orders o ON o.id=so.order_id
      WHERE d.id=$1 AND o.customer_id=$2 FOR UPDATE OF d,so,o`,[req.params.id,req.user!.id]);
    if(!delivery.rowCount) throw new Error('Delivery not found.');
    const row=delivery.rows[0];
    if(row.status!=='delivered') throw new Error('Only delivered deliveries can be confirmed.');
    if(row.confirmed_at) throw new Error('Delivery has already been confirmed.');
    await client.query(`UPDATE deliveries SET confirmed_at=NOW(),confirmed_by=$1,updated_at=NOW() WHERE id=$2`,[req.user!.id,row.id]);
    await client.query(`INSERT INTO delivery_status_history(delivery_id,from_status,to_status,changed_by,reason) VALUES($1,'delivered','delivered',$2,'Customer confirmed delivery')`,[row.id,req.user!.id]);
    const seller=await client.query(`SELECT seller_id FROM seller_orders WHERE id=$1`,[row.seller_order_id]);
    await insertNotification(client,Number(seller.rows[0].seller_id),'Delivery confirmed',`Customer confirmed delivery #${row.id} for order #${row.order_id}.`,`delivery-confirmed:${row.id}`);
    await client.query('COMMIT');res.json({ok:true,confirmed:true});
  }catch(e:any){await client.query('ROLLBACK');res.status(e.message==='Delivery not found.'?404:400).json({error:e.message||'Could not confirm delivery.'});}
  finally{client.release();}
});
router.patch('/delivery/:id/status',authenticate,allow('delivery'),async(req,res)=>{
  const status=z.enum(['accepted','picked_up','in_transit','delivered','failed']).safeParse(req.body.status);
  if(!status.success) return res.status(400).json({error:'Invalid delivery status.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const delivery=await client.query(`SELECT d.*,so.order_id,so.status AS seller_status
      FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id
      WHERE d.id=$1 AND (d.partner_id=$2 OR d.partner_id IS NULL) FOR UPDATE OF d,so`,[req.params.id,req.user!.id]);
    if(!delivery.rowCount) throw new Error('Delivery not found or assigned to another partner.');
    const row=delivery.rows[0];
    const allowed:Record<string,string[]>={
      awaiting_assignment:['accepted'],
      assigned:['accepted','failed'],
      accepted:['picked_up','failed'],
      picked_up:['in_transit','failed'],
      in_transit:['delivered','failed'],
      failed:[],
      delivered:[],
      cancelled:[]
    };
    if(!allowed[row.status]?.includes(status.data)) throw new Error(`Cannot change delivery status from ${row.status} to ${status.data}.`);
    await client.query(`UPDATE deliveries SET partner_id=COALESCE(partner_id,$1),status=$2,updated_at=NOW() WHERE id=$3`,
      [req.user!.id,status.data,req.params.id]);
    await client.query(`INSERT INTO delivery_status_history(delivery_id,from_status,to_status,changed_by) VALUES($1,$2,$3,$4)`,
      [req.params.id,row.status,status.data,req.user!.id]);
    if(status.data==='in_transit'||status.data==='delivered'){
      const sellerStatus=status.data==='delivered'?'delivered':'in_transit';
      await client.query(`UPDATE seller_orders SET status=$1 WHERE id=$2`,[sellerStatus,row.seller_order_id]);
      await client.query(`INSERT INTO order_status_history(order_id,seller_order_id,from_status,to_status,changed_by,reason) VALUES($1,$2,$3,$4,$5,'Delivery status update')`,
        [row.order_id,row.seller_order_id,row.seller_status,sellerStatus,req.user!.id]);
    }
    if(status.data==='delivered'||status.data==='in_transit'){
      const statuses=await client.query(`SELECT status FROM seller_orders WHERE order_id=$1`,[row.order_id]);
      const parentStatus=deriveParentStatus(statuses.rows.map(r=>r.status as SellerOrderStatus));
      await client.query(`UPDATE orders SET status=$1 WHERE id=$2`,[parentStatus,row.order_id]);
      if(parentStatus==='delivered') await awardDeliveredOrderCoins(client,row.order_id);
      const customer=await client.query(`SELECT customer_id FROM orders WHERE id=$1`,[row.order_id]);
      await insertNotification(client,Number(customer.rows[0].customer_id),'Delivery status updated',`Your order #${row.order_id} delivery is ${status.data}.`,`delivery-status:${row.order_id}:${status.data}`);
    }
    await client.query('COMMIT');
    res.json({ok:true,status:status.data});
  }catch(e:any){
    await client.query('ROLLBACK');
    res.status(e.message.startsWith('Delivery not found')?404:400).json({error:e.message||'Could not update delivery status.'});
  }finally{client.release();}
});
router.get('/coins/account',authenticate,allow('customer'),async(req,res)=>{
  const [account,transactions]=await Promise.all([
    pool.query(`INSERT INTO coin_accounts(user_id,balance) VALUES($1,0) ON CONFLICT(user_id) DO NOTHING RETURNING user_id,balance`,[req.user!.id]).then(async r=>r.rowCount?r.rows[0]:pool.query(`SELECT user_id,balance FROM coin_accounts WHERE user_id=$1`,[req.user!.id]).then(v=>v.rows[0])),
    pool.query(`SELECT id,amount,reason,reference,created_at FROM coin_transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`,[req.user!.id])
  ]);
  res.json({account:{balance:Number(account.balance||0)},transactions:transactions.rows});
});
router.post('/coins/redeem',authenticate,allow('customer'),async(req,res)=>{
  const parsed=z.object({coins:z.number().int().min(10).max(100000)}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'Enter a valid redeemable coin amount (minimum 10).'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const account=await client.query(`SELECT balance FROM coin_accounts WHERE user_id=$1 FOR UPDATE`,[req.user!.id]);
    const balance=account.rowCount?Number(account.rows[0].balance):0;
    if(parsed.data.coins>balance) throw new Error('Insufficient Shamba Coins.');
    const reference=`redemption:${req.user!.id}:${randomUUID()}`;
    await client.query(`UPDATE coin_accounts SET balance=balance-$1 WHERE user_id=$2`,[parsed.data.coins,req.user!.id]);
    await client.query(`INSERT INTO coin_transactions(user_id,amount,reason,reference) VALUES($1,$2,$3,$4)`,[req.user!.id,-parsed.data.coins,'Coin redemption request',reference]);
    await insertNotification(client,req.user!.id,'Shamba Coins redeemed',`Redemption of ${parsed.data.coins} coins was recorded for review.`,`coin-redemption:${reference}`);
    await client.query('COMMIT');
    res.json({ok:true,balance:balance-parsed.data.coins,reference});
  }catch(e:any){await client.query('ROLLBACK');res.status(e.message==='Insufficient Shamba Coins.'?400:400).json({error:e.message||'Could not redeem coins.'});}
  finally{client.release();}
});
router.get('/admin/coins',authenticate,allow('admin'),async(req,res)=>{
  const r=await pool.query(`SELECT u.id,u.name,u.email,COALESCE(ca.balance,0)::int AS balance FROM users u LEFT JOIN coin_accounts ca ON ca.user_id=u.id WHERE u.role='customer' ORDER BY u.created_at DESC LIMIT 300`);
  res.json({accounts:r.rows});
});
router.post('/admin/coins/:userId/adjust',authenticate,allow('admin'),async(req,res)=>{
  const parsed=z.object({amount:z.number().int().min(-100000).max(100000).refine(v=>v!==0),reason:z.string().trim().min(3).max(180),reference:z.string().trim().min(3).max(100).optional()}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0]?.message||'Invalid coin adjustment.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const user=await client.query(`SELECT id,role FROM users WHERE id=$1 AND role='customer' FOR UPDATE`,[req.params.userId]);
    if(!user.rowCount) throw new Error('Customer not found.');
    const reference=parsed.data.reference||`admin-adjustment:${req.params.userId}:${randomUUID()}`;
    const duplicate=await client.query(`SELECT id FROM coin_transactions WHERE reference=$1`,[reference]);
    if(duplicate.rowCount) throw new Error('This coin transaction reference has already been used.');
    await client.query(`INSERT INTO coin_accounts(user_id,balance) VALUES($1,0) ON CONFLICT(user_id) DO NOTHING`,[req.params.userId]);
    const account=await client.query(`SELECT balance FROM coin_accounts WHERE user_id=$1 FOR UPDATE`,[req.params.userId]);
    if(parsed.data.amount<0&&Number(account.rows[0].balance)<Math.abs(parsed.data.amount)) throw new Error('Adjustment would create a negative coin balance.');
    await client.query(`UPDATE coin_accounts SET balance=balance+$1 WHERE user_id=$2`,[parsed.data.amount,req.params.userId]);
    await client.query(`INSERT INTO coin_transactions(user_id,amount,reason,reference) VALUES($1,$2,$3,$4)`,[req.params.userId,parsed.data.amount,parsed.data.reason,reference]);
    await insertNotification(client,Number(req.params.userId),'Shamba Coins adjusted',`${parsed.data.amount>0?'Added':'Removed'} ${Math.abs(parsed.data.amount)} Shamba Coins: ${parsed.data.reason}`,`coin-adjustment:${reference}`);
    await client.query('COMMIT');res.status(201).json({ok:true,reference});
  }catch(e:any){await client.query('ROLLBACK');res.status(400).json({error:e.message||'Could not adjust Shamba Coins.'});}
  finally{client.release();}
});
router.post('/payments/mpesa/initiate',authenticate,allow('customer'),async(req,res)=>{
  const parsed=z.object({orderId:z.number().int().positive(),phone:z.string().trim().min(9).max(15)}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  let paymentId=0;
  let paymentPhone='';
  let amount=0;
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const order=await client.query(`SELECT * FROM orders WHERE id=$1 AND customer_id=$2 FOR UPDATE`,[parsed.data.orderId,req.user!.id]);
    if(!order.rowCount) throw new Error('Order not found.');
    const row=order.rows[0];
    if(row.payment_method!=='mpesa') throw new Error('This order is not configured for M-PESA.');
    if(row.payment_status==='paid') throw new Error('This order is already paid.');
    if(row.status==='cancelled') throw new Error('A cancelled order cannot be paid.');
    const existing=await client.query(`SELECT id,status FROM payment_records WHERE order_id=$1 AND status IN ('pending','initiated') ORDER BY created_at DESC LIMIT 1`,[row.id]);
    if(existing.rowCount) throw new Error('A pending M-PESA payment already exists for this order.');
    const phone=normalizeMpesaPhone(parsed.data.phone);
    const orderAmount=Number(row.total_kes);
    if(!Number.isFinite(orderAmount)||orderAmount<=0) throw new Error('Invalid order amount.');
    const payment=await client.query(`INSERT INTO payment_records(order_id,provider,amount_kes,phone,status,result_description)
      VALUES($1,'mpesa',$2,$3,'pending','Awaiting Daraja response') RETURNING id`,[row.id,orderAmount,phone]);
    paymentId=Number(payment.rows[0].id);
    paymentPhone=phone;
    amount=orderAmount;
    await client.query(`UPDATE orders SET payment_status='pending' WHERE id=$1`,[row.id]);
    await client.query('COMMIT');
  }catch(e:any){await client.query('ROLLBACK');res.status(e.message==='Order not found.'?404:400).json({error:e.message||'Could not initiate M-PESA payment.'});}
  finally{client.release();}
  if(!paymentId) return;
  let daraja:any;
  try{
    daraja=await initiateStkPush({phone:paymentPhone,amount,orderId:Number(parsed.data.orderId)});
  }catch(e:any){
    const failure=await pool.connect();
    try{
      await failure.query('BEGIN');
      await failure.query(`UPDATE payment_records SET status='failed',result_description=$1,updated_at=NOW() WHERE id=$2 AND status='pending'`,[e.message,paymentId]);
      await failure.query(`UPDATE orders SET payment_status='failed' WHERE id=$1`,[parsed.data.orderId]);
      await failure.query('COMMIT');
    }catch{await failure.query('ROLLBACK');}
    finally{failure.release();}
    return res.status(400).json({error:e.message||'Could not initiate M-PESA payment.'});
  }
  const update=await pool.connect();
  try{
    await update.query('BEGIN');
    const payment=await update.query(`UPDATE payment_records SET merchant_request_id=$1,checkout_request_id=$2,status='initiated',result_description=$3,updated_at=NOW()
      WHERE id=$4 AND status='pending' RETURNING id,checkout_request_id`,[daraja.MerchantRequestID,daraja.CheckoutRequestID,daraja.ResponseDescription,paymentId]);
    if(!payment.rowCount) throw new Error('Pending payment record is no longer available.');
    await update.query(`UPDATE orders SET payment_status='pending' WHERE id=$1`,[parsed.data.orderId]);
    await update.query('COMMIT');
    res.status(201).json({ok:true,paymentId,status:'initiated',checkoutRequestId:payment.rows[0].checkout_request_id});
  }catch(e:any){
    await update.query('ROLLBACK');
    res.status(500).json({error:'M-PESA accepted the request but local payment persistence failed. The payment remains pending for reconciliation.'});
  }finally{update.release();}
});
router.post('/payments/mpesa/callback',async(req,res)=>{
  const token=process.env.MPESA_CALLBACK_TOKEN?.trim();
  if(!token) return res.status(503).json({ResultCode:1,ResultDesc:'Callback authentication is not configured.'});
  if(req.get('x-mpesa-callback-token')!==token&&req.query.token!==token) return res.status(401).json({ResultCode:1,ResultDesc:'Unauthorized callback.'});
  let callback:any;
  try{callback=parseMpesaCallback(req.body);}catch(e:any){return res.status(400).json({ResultCode:1,ResultDesc:e.message||'Invalid callback.'});}
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const payment=await client.query(`SELECT pr.*,o.customer_id,o.status AS order_status FROM payment_records pr JOIN orders o ON o.id=pr.order_id
      WHERE pr.checkout_request_id=$1 FOR UPDATE OF pr,o`,[callback.checkoutRequestId]);
    if(!payment.rowCount) throw new Error('Unknown checkout request.');
    const row=payment.rows[0];
    if(isTerminalPaymentStatus(row.status)){
      await client.query('COMMIT');
      return res.json({ResultCode:0,ResultDesc:'Callback already processed.'});
    }
    const resultCode=callback.resultCode;
    const callbackAmount=callback.amount;
    const callbackReceipt=callback.receipt;
    if(resultCode===0){
      if(!callbackReceipt) throw new Error('Successful callback does not include a M-PESA receipt.');
      if(callbackAmount!==Number(row.amount_kes)) throw new Error('Callback amount does not match the order.');
      await client.query(`UPDATE payment_records SET status='successful',provider_reference=$1,result_code=$2,result_description=$3,raw_result=$4::jsonb,updated_at=NOW() WHERE id=$5`,[callbackReceipt,String(callback.resultCode),callback.description,JSON.stringify(req.body),row.id]);
      await client.query(`UPDATE orders SET payment_status='paid' WHERE id=$1`,[row.order_id]);
      await insertNotification(client,row.customer_id,'Payment received',`M-PESA payment for order #${row.order_id} was confirmed.`,`payment-success:${row.order_id}`);
    }else{
      const status=resultCode===1032?'cancelled':(resultCode===1037?'timed_out':'failed');
      await client.query(`UPDATE payment_records SET status=$1,result_code=$2,result_description=$3,raw_result=$4::jsonb,updated_at=NOW() WHERE id=$5`,[status,String(resultCode),callback.description,JSON.stringify(req.body),row.id]);
      await client.query(`UPDATE orders SET payment_status='failed' WHERE id=$1`,[row.order_id]);
    }
    await client.query('COMMIT');
    res.json({ResultCode:0,ResultDesc:'Callback received successfully.'});
  }catch(e:any){await client.query('ROLLBACK');res.status(400).json({ResultCode:1,ResultDesc:e.message||'Could not process callback.'});}
  finally{client.release();}
});
router.get('/notifications',authenticate,async(req,res)=>{
  const [notifications,unread]=await Promise.all([
    pool.query('SELECT id,title,body,read_at,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50',[req.user!.id]),
    pool.query('SELECT COUNT(*)::int AS count FROM notifications WHERE user_id=$1 AND read_at IS NULL',[req.user!.id])
  ]);
  res.json({notifications:notifications.rows,unreadCount:unread.rows[0].count});
});
router.patch('/notifications/read-all',authenticate,async(req,res)=>{
  const r=await pool.query(`UPDATE notifications SET read_at=COALESCE(read_at,NOW()) WHERE user_id=$1 AND read_at IS NULL RETURNING id`,[req.user!.id]);
  res.json({ok:true,updated:r.rowCount||0});
});
router.patch('/notifications/:id/read',authenticate,async(req,res)=>{
  const r=await pool.query(`UPDATE notifications SET read_at=COALESCE(read_at,NOW()) WHERE id=$1 AND user_id=$2 RETURNING id,read_at`,
    [req.params.id,req.user!.id]);
  if(!r.rowCount) return res.status(404).json({error:'Notification not found.'});
  res.json({notification:r.rows[0]});
});
router.get('/reports/customer',authenticate,allow('customer'),async(req,res)=>{
  const [orders,coins,deliveries]=await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS order_count,COALESCE(SUM(total_kes),0)::numeric AS gross_spend,COUNT(*) FILTER (WHERE status='delivered')::int AS delivered_count,COUNT(*) FILTER (WHERE status='cancelled')::int AS cancelled_count FROM orders WHERE customer_id=$1`,[req.user!.id]),
    pool.query(`SELECT COALESCE(balance,0)::int AS balance FROM coin_accounts WHERE user_id=$1`,[req.user!.id]),
    pool.query(`SELECT COUNT(*)::int AS delivery_count,COUNT(*) FILTER (WHERE d.status='delivered')::int AS delivered_count FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id JOIN orders o ON o.id=so.order_id WHERE o.customer_id=$1`,[req.user!.id])
  ]);
  res.json({report:{orders:orders.rows[0],coins:coins.rows[0]||{balance:0},deliveries:deliveries.rows[0]}});
});
router.get('/reports/seller',authenticate,allow('seller'),async(req,res)=>{
  const r=await pool.query(`SELECT COUNT(*)::int AS order_count,COALESCE(SUM(subtotal_kes),0)::numeric AS gross_sales,COALESCE(SUM(seller_net_kes) FILTER (WHERE status='delivered'),0)::numeric AS net_sales,COUNT(*) FILTER (WHERE status='delivered')::int AS delivered_count,COUNT(*) FILTER (WHERE status='cancelled' OR status='rejected')::int AS cancelled_count FROM seller_orders WHERE seller_id=$1`,[req.user!.id]);
  res.json({report:r.rows[0]});
});
router.get('/reports/admin',authenticate,allow('admin'),async(req,res)=>{
  const [users,orders,payments,deliveries,coins]=await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE role='customer')::int AS customers,COUNT(*) FILTER (WHERE role='seller')::int AS sellers,COUNT(*) FILTER (WHERE role='delivery')::int AS delivery_partners FROM users`),
    pool.query(`SELECT COUNT(*)::int AS total,COALESCE(SUM(total_kes),0)::numeric AS gross,COUNT(*) FILTER (WHERE status='delivered')::int AS delivered FROM orders`),
    pool.query(`SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='successful')::int AS successful,COALESCE(SUM(amount_kes) FILTER (WHERE status='successful'),0)::numeric AS successful_amount FROM payment_records`),
    pool.query(`SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,COALESCE(SUM(charge_kes),0)::numeric AS charges FROM deliveries`),
    pool.query(`SELECT COALESCE(SUM(balance),0)::int AS circulating_balance FROM coin_accounts`)
  ]);
  res.json({report:{users:users.rows[0],orders:orders.rows[0],payments:payments.rows[0],deliveries:deliveries.rows[0],coins:coins.rows[0]}});
});
router.post('/admin/orders/:id/refund',authenticate,allow('admin'),async(req,res)=>{
  const parsed=z.object({reason:z.string().trim().min(3).max(500),amountKes:z.number().positive().optional(),providerReference:z.string().trim().max(100).optional()}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const order=await client.query(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`,[req.params.id]);
    if(!order.rowCount) throw new Error('Order not found.');
    const row=order.rows[0];
    if(row.payment_status!== 'paid') throw new Error('Only paid orders can receive refunds.');
    const existing=await client.query(`SELECT id FROM refund_records WHERE order_id=$1 AND status IN ('pending','approved','processing','completed') LIMIT 1`,[row.id]);
    if(existing.rowCount) throw new Error('A refund already exists for this order.');
    const amount=parsed.data.amountKes??Number(row.total_kes);
    if(amount>Number(row.total_kes)) throw new Error('Refund amount cannot exceed the order total.');
    const payment=await client.query(`SELECT id FROM payment_records WHERE order_id=$1 AND status='successful' ORDER BY created_at DESC LIMIT 1`,[row.id]);
    await client.query(`INSERT INTO refund_records(order_id,payment_record_id,amount_kes,status,reason,requested_by,provider_reference)
      VALUES($1,$2,$3,'pending',$4,$5,$6)`,
      [row.id,payment.rows[0]?.id||null,amount,parsed.data.reason,req.user!.id,parsed.data.providerReference||null]);
    await client.query(`INSERT INTO admin_audit_logs(admin_id,action,entity_type,entity_id,details) VALUES($1,'refund_requested','order',$2,$3::jsonb)`,[req.user!.id,String(row.id),JSON.stringify({amountKes:amount})]);
    await insertNotification(client,Number(row.customer_id),'Refund requested',`A refund request was submitted for order #${row.id}.`,`refund-requested:${row.id}`);
    await client.query('COMMIT');
    res.status(201).json({ok:true,status:'pending',amountKes:amount});
  }catch(e:any){
    await client.query('ROLLBACK');
    res.status(e.message==='Order not found.'?404:400).json({error:e.message||'Could not create refund.'});
  }finally{client.release();}
});
router.patch('/admin/refunds/:id',authenticate,allow('admin'),async(req,res)=>{
  const parsed=z.object({status:z.enum(['completed','rejected','failed']),providerReference:z.string().trim().max(100).optional()}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'Invalid refund status.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const refund=await client.query(`SELECT rr.*,o.customer_id,o.payment_status FROM refund_records rr JOIN orders o ON o.id=rr.order_id
      WHERE rr.id=$1 FOR UPDATE OF rr,o`,[req.params.id]);
    if(!refund.rowCount) throw new Error('Refund not found.');
    const row=refund.rows[0];
    if(row.status==='completed'||row.status==='rejected') throw new Error('This refund is already terminal.');
    await client.query(`UPDATE refund_records SET status=$1,processed_by=$2,provider_reference=COALESCE($3,provider_reference),updated_at=NOW() WHERE id=$4`,
      [parsed.data.status,req.user!.id,parsed.data.providerReference||null,row.id]);
    if(parsed.data.status==='completed'){
      await client.query(`UPDATE orders SET payment_status='refunded' WHERE id=$1`,[row.order_id]);
      await insertNotification(client,Number(row.customer_id),'Refund completed',`Refund for order #${row.order_id} has been completed.`,`refund-completed:${row.id}`);
    }else{
      await insertNotification(client,Number(row.customer_id),'Refund update',`Refund for order #${row.order_id} is ${parsed.data.status}.`,`refund-${parsed.data.status}:${row.id}`);
    }
    await client.query('COMMIT');
    res.json({ok:true,status:parsed.data.status});
  }catch(e:any){
    await client.query('ROLLBACK');
    res.status(e.message==='Refund not found.'?404:400).json({error:e.message||'Could not update refund.'});
  }finally{client.release();}
});
router.get('/admin/sellers',authenticate,allow('admin'),async(req,res)=>{
  const r=await pool.query(`SELECT u.id,u.name,u.email,u.status,sp.shop_name,sp.seller_type,sp.county,sp.verified FROM users u JOIN seller_profiles sp ON sp.user_id=u.id ORDER BY u.created_at DESC LIMIT 200`);
  res.json({sellers:r.rows});
});
router.patch('/admin/sellers/:id/verification',authenticate,allow('admin'),async(req,res)=>{
  const verified=z.boolean().safeParse(req.body.verified);
  if(!verified.success) return res.status(400).json({error:'Verification value must be true or false.'});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const r=await client.query(`UPDATE seller_profiles SET verified=$1 WHERE user_id=$2 RETURNING user_id`,[verified.data,req.params.id]);
    if(!r.rowCount) throw new Error('Seller profile not found.');
    await client.query(`UPDATE users SET status=$1 WHERE id=$2`,[verified.data?'active':'pending',req.params.id]);
    await insertNotification(client,Number(req.params.id),verified.data?'Seller verification approved':'Seller verification updated',verified.data?'Your seller account has been approved.':'Your seller verification status has changed.',`seller-verification:${req.params.id}:${verified.data}`);
  await client.query(`INSERT INTO admin_audit_logs(admin_id,action,entity_type,entity_id,details) VALUES($1,'verification','seller',$2,$3::jsonb)`,[req.user!.id,String(req.params.id),JSON.stringify({verified:verified.data})]);
    await client.query('COMMIT'); res.json({ok:true});
  } catch(e:any) { await client.query('ROLLBACK'); res.status(400).json({error:e.message}); }
  finally { client.release(); }
});
router.get('/admin/users',authenticate,allow('admin'),async(req,res)=>{
  const r=await pool.query(`SELECT id,name,email,phone,role,status,created_at FROM users ORDER BY created_at DESC LIMIT 300`);
  res.json({users:r.rows});
});
router.get('/admin/summary',authenticate,allow('admin'),async(req,res)=>{
  const [users,products,orders,commission]=await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS count FROM users`),
    pool.query(`SELECT COUNT(*)::int AS count FROM products WHERE status='active'`),
    pool.query(`SELECT COUNT(*)::int AS count FROM orders`),
    pool.query(`SELECT COALESCE(SUM(commission_kes),0)::numeric AS total FROM seller_orders WHERE status='delivered'`)
  ]);
  res.json({users:users.rows[0],products:products.rows[0],orders:orders.rows[0],commission:commission.rows[0]});
});
router.get('/admin/dashboard',authenticate,allow('admin'),async(req,res)=>{
  const [users,products,orders,deliveries,payments,sellers,audit]=await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS count FROM users`),
    pool.query(`SELECT COUNT(*)::int AS count FROM products WHERE status='active'`),
    pool.query(`SELECT COUNT(*)::int AS count,COALESCE(SUM(total_kes),0)::numeric AS gross FROM orders`),
    pool.query(`SELECT COUNT(*)::int AS count FROM deliveries WHERE status!='cancelled'`),
    pool.query(`SELECT COUNT(*)::int AS count,COUNT(*) FILTER (WHERE status='successful')::int AS successful FROM payment_records`),
    pool.query(`SELECT COUNT(*)::int AS count FROM users u JOIN seller_profiles sp ON sp.user_id=u.id WHERE sp.verified=TRUE`),
    pool.query(`SELECT aal.id,aal.action,aal.entity_type,aal.entity_id,aal.details,aal.created_at,u.name AS admin_name FROM admin_audit_logs aal JOIN users u ON u.id=aal.admin_id ORDER BY aal.created_at DESC LIMIT 20`)
  ]);
  res.json({summary:{users:users.rows[0],products:products.rows[0],orders:orders.rows[0],deliveries:deliveries.rows[0],payments:payments.rows[0],verifiedSellers:sellers.rows[0]},audit:audit.rows});
});
router.get('/admin/marketplace',authenticate,allow('admin'),async(req,res)=>{
  const search=String(req.query.search||'').trim();
  const page=Math.max(1,Number(req.query.page)||1); const limit=Math.min(100,Math.max(1,Number(req.query.limit)||50)); const offset=(page-1)*limit;
  const values:any[]=[];let where='TRUE';
  if(search){values.push(`%${search}%`);where=`(p.name ILIKE $${values.length} OR p.category ILIKE $${values.length} OR u.name ILIKE $${values.length})`}
  values.push(limit,offset);
  const r=await pool.query(`SELECT p.*,u.name AS seller_name,sp.shop_name FROM products p JOIN users u ON u.id=p.seller_id LEFT JOIN seller_profiles sp ON sp.user_id=p.seller_id WHERE ${where} ORDER BY p.created_at DESC LIMIT $${values.length-1} OFFSET $${values.length}`,values);
  res.json({products:r.rows,page,limit});
});
router.patch('/admin/users/:id/status',authenticate,allow('admin'),async(req,res)=>{
  const parsed=z.object({status:z.enum(['active','pending','suspended']),reason:z.string().trim().min(3).max(500)}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const target=await client.query(`SELECT id,role,status FROM users WHERE id=$1 AND id<>$2 FOR UPDATE`,[req.params.id,req.user!.id]);
    if(!target.rowCount) throw new Error('User not found or cannot be modified.');
    await client.query(`UPDATE users SET status=$1 WHERE id=$2`,[parsed.data.status,req.params.id]);
    await insertNotification(client,Number(req.params.id),'Account status updated',`Your account status changed to ${parsed.data.status}.`,`account-status:${req.params.id}:${parsed.data.status}`);
    await client.query(`INSERT INTO admin_audit_logs(admin_id,action,entity_type,entity_id,details) VALUES($1,'update_status','user',$2,$3::jsonb)`,[req.user!.id,String(req.params.id),JSON.stringify({status:parsed.data.status,reason:parsed.data.reason})]);
    await client.query('COMMIT');res.json({ok:true,status:parsed.data.status});
  }catch(e:any){await client.query('ROLLBACK');res.status(e.message.startsWith('User not')?404:400).json({error:e.message||'Could not update user.'});}
  finally{client.release();}
});
router.patch('/admin/products/:id/status',authenticate,allow('admin'),async(req,res)=>{
  const parsed=z.object({status:z.enum(['active','paused','removed']),reason:z.string().trim().min(3).max(500)}).safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const r=await client.query(`UPDATE products SET status=$1 WHERE id=$2 RETURNING id,status,seller_id`,[parsed.data.status,req.params.id]);
    if(!r.rowCount) throw new Error('Product not found.');
    await client.query(`INSERT INTO admin_audit_logs(admin_id,action,entity_type,entity_id,details) VALUES($1,'update_status','product',$2,$3::jsonb)`,[req.user!.id,String(req.params.id),JSON.stringify({status:parsed.data.status,reason:parsed.data.reason})]);
    await insertNotification(client,Number(r.rows[0].seller_id),'Product status updated',`Your product #${req.params.id} status changed to ${parsed.data.status}.`,`product-status:${req.params.id}:${parsed.data.status}`);
    await client.query('COMMIT');
    res.json({ok:true,status:r.rows[0].status});
  }catch(e:any){
    await client.query('ROLLBACK');
    res.status(e.message==='Product not found.'?404:400).json({error:e.message||'Could not update product.'});
  }finally{client.release();}
});
router.get('/admin/orders',authenticate,allow('admin'),async(req,res)=>{
  const search=String(req.query.search||'').trim();let values:any[]=[];let where='TRUE';
  if(search){values.push(`%${search}%`);where=`CAST(o.id AS TEXT) ILIKE $1 OR u.name ILIKE $1 OR u.email ILIKE $1`}
  const r=await pool.query(`SELECT o.*,u.name AS customer_name,u.email AS customer_email,COALESCE(json_agg(json_build_object('sellerOrderId',so.id,'sellerId',so.seller_id,'status',so.status,'subtotal',so.subtotal_kes)) FILTER(WHERE so.id IS NOT NULL),'[]'::json) AS seller_orders
    FROM orders o JOIN users u ON u.id=o.customer_id LEFT JOIN seller_orders so ON so.order_id=o.id
    WHERE ${where} GROUP BY o.id,u.name,u.email ORDER BY o.created_at DESC LIMIT 200`,values);
  res.json({orders:r.rows});
});
router.get('/admin/deliveries',authenticate,allow('admin'),async(req,res)=>{
  const r=await pool.query(`SELECT d.*,so.order_id,pu.name AS partner_name FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id LEFT JOIN users pu ON pu.id=d.partner_id ORDER BY d.updated_at DESC LIMIT 200`);
  res.json({deliveries:r.rows});
});
router.get('/admin/payments',authenticate,allow('admin'),async(req,res)=>{
  const r=await pool.query(`SELECT pr.*,o.customer_id,u.name AS customer_name,u.email AS customer_email FROM payment_records pr JOIN orders o ON o.id=pr.order_id JOIN users u ON u.id=o.customer_id ORDER BY pr.created_at DESC LIMIT 200`);
  res.json({payments:r.rows});
});
router.get('/health',async(_req,res)=>{
  try{await pool.query('SELECT 1');res.json({ok:true,service:'shamba-market-api',database:'connected'});}catch{res.status(503).json({ok:false,service:'shamba-market-api',database:'unavailable'});}
});
