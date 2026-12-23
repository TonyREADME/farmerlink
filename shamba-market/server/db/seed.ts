import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

async function upsertUser(name: string, email: string, password: string, role: string, phone: string) {
  const hash = await bcrypt.hash(password, 12);
  const result = await pool.query(
    `INSERT INTO users(name,email,phone,password_hash,role) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name, phone=EXCLUDED.phone, password_hash=EXCLUDED.password_hash, role=EXCLUDED.role
     RETURNING id`, [name,email,phone,hash,role]
  );
  return Number(result.rows[0].id);
}
const admin = await upsertUser('SHAMBA Administrator', process.env.SEED_ADMIN_EMAIL || 'admin@shambamarket.local', process.env.SEED_ADMIN_PASSWORD || 'ChangeMe_Admin_2026!', 'admin', '+254700000001');
const seller = await upsertUser('Green Valley Farm', process.env.SEED_SELLER_EMAIL || 'seller@shambamarket.local', process.env.SEED_SELLER_PASSWORD || 'ChangeMe_Seller_2026!', 'seller', '+254700000002');
const customer = await upsertUser('Demo Customer', process.env.SEED_CUSTOMER_EMAIL || 'customer@shambamarket.local', process.env.SEED_CUSTOMER_PASSWORD || 'ChangeMe_Customer_2026!', 'customer', '+254700000003');
await upsertUser('Phase 5 Delivery Partner', process.env.SEED_DELIVERY_EMAIL || 'delivery@shambamarket.local', process.env.SEED_DELIVERY_PASSWORD || 'ChangeMe_Delivery_2026!', 'delivery', '+254700000004');
await pool.query(`INSERT INTO seller_profiles(user_id,shop_name,seller_type,county,town,description,verified)
 VALUES($1,'Green Valley Farm','farmer','Kiambu','Limuru','Fresh produce grown with care.',true)
 ON CONFLICT(user_id) DO NOTHING`, [seller]);
await pool.query(`INSERT INTO coin_accounts(user_id,balance) VALUES($1,0)
 ON CONFLICT(user_id) DO UPDATE SET balance=0
 WHERE NOT EXISTS (SELECT 1 FROM coin_transactions ct WHERE ct.user_id=coin_accounts.user_id)`, [customer]);
const count = await pool.query('SELECT COUNT(*)::int AS n FROM products WHERE seller_id=$1', [seller]);
if (count.rows[0].n === 0) {
  await pool.query(`INSERT INTO products(seller_id,name,category,description,image_url,price_kes,unit,stock,county) VALUES
   ($1,'Fresh tomatoes','Vegetables','Firm, ripe tomatoes harvested from our farm.','https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=900',80,'kg',120,'Kiambu'),
   ($1,'Sukuma wiki','Vegetables','Fresh leafy greens, harvested daily.','https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=900',40,'bunch',90,'Kiambu'),
   ($1,'Dry maize','Cereals & grains','Clean, dry maize sold by the kilogram.','https://images.unsplash.com/photo-1551754655-cd27e38d2076?w=900',65,'kg',500,'Kiambu'),
   ($1,'Red onions','Vegetables','Quality red onions suitable for everyday cooking.','https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?w=900',110,'kg',75,'Kiambu')`, [seller]);
}
await pool.end();
console.log(`Seed complete. Admin user id: ${admin}; seller user id: ${seller}; customer user id: ${customer}`);
