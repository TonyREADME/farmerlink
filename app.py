from flask import Flask, request, redirect, session, render_template_string
import json, os, hashlib, base64
from werkzeug.utils import secure_filename
import psycopg2
from psycopg2.extras import RealDictCursor

app = Flask(__name__)
app.secret_key = 'farmerlink-global-secure-2026'
app.config['UPLOAD_FOLDER'] = 'static/uploads'
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs('data', exist_ok=True)
DB='data/listings.json'; USERS='data/users.json'; REPORTS='data/reports.json'
DATABASE_URL = os.environ.get('DATABASE_URL')

def get_db():
    return psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor)

def init_db():
    if not DATABASE_URL: return
    try:
        conn=get_db(); cur=conn.cursor()
        cur.execute("CREATE TABLE IF NOT EXISTS listings (id SERIAL PRIMARY KEY, farmer TEXT, phone TEXT, location TEXT, country TEXT, type TEXT, item TEXT, details TEXT, qty TEXT, price TEXT, photo TEXT, status TEXT DEFAULT 'AVAILABLE')")
        cur.execute("CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY, name TEXT, location TEXT, country TEXT, pin TEXT)")
        cur.execute("CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, idx INTEGER)")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'Kg'")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS status2 TEXT DEFAULT 'Available'")
        conn.commit(); conn.close()
    except Exception as e:
        print("DB init error:", e)
init_db()

def load(p,d=[]):
    if not DATABASE_URL:
        if os.path.exists(p):
            try:
                with open(p) as f: return json.load(f)
            except: return d
        return d
    try:
        conn=get_db(); cur=conn.cursor()
        if p==DB:
            cur.execute("SELECT * FROM listings ORDER BY id ASC")
            rows=cur.fetchall(); conn.close()
            out=[]
            for r in rows:
                r=dict(r)
                out.append({'farmer':r.get('farmer') or '','phone':r.get('phone') or '','location':r.get('location') or '','country':r.get('country') or '','type':r.get('type') or '','item':r.get('item') or '','details':r.get('details') or '','qty':r.get('qty') or '','price':r.get('price') or '','photo':r.get('photo') or '','unit':r.get('unit') or 'Kg','status':r.get('status') or 'AVAILABLE','status2':r.get('status2') or 'Available','_db_id':r['id']})
            return out
        if p==USERS:
            cur.execute("SELECT * FROM users")
            rows=cur.fetchall(); conn.close()
            return [{'name':dict(r).get('name') or '','phone':dict(r).get('phone') or '','location':dict(r).get('location') or '','country':dict(r).get('country') or '','pin':dict(r).get('pin') or ''} for r in rows]
        if p==REPORTS:
            cur.execute("SELECT idx FROM reports")
            rows=cur.fetchall(); conn.close()
            return [{'idx':dict(r)['idx']} for r in rows]
    except Exception as e:
        print("load error:", e)
        return d
    return d

def save(p,data):
    if not DATABASE_URL:
        with open(p,'w') as f: json.dump(data,f)
        return
    try:
        conn=get_db(); cur=conn.cursor()
        if p==USERS:
            for u in data:
                cur.execute("INSERT INTO users (phone,name,location,country,pin) VALUES (%s,%s,%s,%s,%s) ON CONFLICT (phone) DO UPDATE SET name=EXCLUDED.name, location=EXCLUDED.location, country=EXCLUDED.country, pin=EXCLUDED.pin", (u['phone'],u['name'],u['location'],u['country'],u['pin']))
        if p==REPORTS:
            cur.execute("DELETE FROM reports")
            for r in data:
                cur.execute("INSERT INTO reports (idx) VALUES (%s)", (r.get('idx',0),))
        conn.commit(); conn.close()
    except Exception as e:
        print("save error:", e)

def save_new_listing(item):
    if not DATABASE_URL:
        items=load(DB,[]); items.append(item); save(DB,items); return
    conn=get_db(); cur=conn.cursor()
    cur.execute("INSERT INTO listings (farmer,phone,location,country,type,item,details,qty,price,photo,status,unit,status2) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'AVAILABLE',%s,'Available')", (item['farmer'],item['phone'],item['location'],item['country'],item['type'],item['item'],item['details'],item['qty'],item['price'],item['photo'],item.get('unit','Kg')))
    conn.commit(); conn.close()

def delete_listing_by_idx(idx):
    items=load(DB,[])
    if not (0<=idx<len(items)): return
    if not DATABASE_URL:
        del items[idx]; save(DB,items); return
    db_id=items[idx].get('_db_id')
    if db_id:
        conn=get_db(); cur=conn.cursor()
        cur.execute("DELETE FROM listings WHERE id=%s", (db_id,))
        conn.commit(); conn.close()

def update_listing_by_idx(idx, new_data):
    items=load(DB,[])
    if not (0<=idx<len(items)): return
    if not DATABASE_URL:
        items[idx].update(new_data); save(DB,items); return
    db_id=items[idx].get('_db_id')
    if db_id:
        conn=get_db(); cur=conn.cursor()
        cur.execute("UPDATE listings SET item=%s, details=%s, qty=%s, price=%s, unit=%s WHERE id=%s", (new_data.get('item'),new_data.get('details'),new_data.get('qty'),new_data.get('price'),new_data.get('unit','Kg'),db_id))
        conn.commit(); conn.close()

def mark_sold_by_idx(idx):
    items=load(DB,[])
    if not (0<=idx<len(items)): return
    if not DATABASE_URL:
        items[idx]['status2']='Sold'; save(DB,items); return
    db_id=items[idx].get('_db_id')
    if db_id:
        conn=get_db(); cur=conn.cursor()
        cur.execute("UPDATE listings SET status2='Sold' WHERE id=%s", (db_id,))
        conn.commit(); conn.close()

def hash_pin(pin): return hashlib.sha256(pin.encode()).hexdigest()
def clean_phone(ph):
    if not ph: return ""
    ph=''.join(filter(str.isdigit,str(ph)))
    if ph.startswith('0'): ph='254'+ph[1:]
    return ph

COUNTRIES=["Kenya","Uganda","Tanzania","Nigeria","Ghana","South Africa","Ethiopia","Rwanda","India","USA","UK","Other"]
CURRENCIES={"Kenya":"Ksh","Uganda":"UGX","Tanzania":"TZS","Nigeria":"NGN","Ghana":"GHS","South Africa":"ZAR","Ethiopia":"ETB","Rwanda":"RWF","India":"INR","USA":"USD","UK":"GBP","Other":"USD"}

STYLE="""
<style>
*{box-sizing:border-box}body{font-family:Arial,sans-serif;background:linear-gradient(#e8ffe8,#fff);margin:0;padding:0}
.header{background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:white;padding:30px 15px;text-align:center;border-radius:0 0 30px 30px}
.header h1{font-size:46px;margin:0}.header p{font-size:26px}.wrap{padding:15px}
.card{background:white;border-radius:20px;padding:22px;margin:20px 0;box-shadow:0 5px 20px rgba(0,0,0,.12);border:2px solid #d4f5d4}
.safety{background:#fff3cd;border:3px solid #ffcc00;border-radius:20px;padding:20px;margin:20px 0}
h2{font-size:33px;color:#0a7a0a}p,label{font-size:26px}
input,select,textarea{width:100%;font-size:26px;padding:18px;margin:10px 0;border:3px solid #2ecc71;border-radius:14px}
button,.btn{display:block;width:100%;font-size:29px;font-weight:bold;background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:white;padding:20px;border:none;border-radius:14px;margin:12px 0;text-align:center;text-decoration:none}
.btn-blue{background:linear-gradient(135deg,#007bff,#00c6ff)}.card img{width:100%;border-radius:16px}
.price{font-size:32px;color:#0a7a0a;font-weight:bold}.badge{background:#ffe600;color:#000;padding:8px 14px;border-radius:20px;font-size:22px;font-weight:bold}
.contact{display:flex;gap:10px}.contact a{flex:1;font-size:23px;padding:16px;border-radius:12px;text-align:center;color:white;text-decoration:none;font-weight:bold}
.call{background:#007bff}.wa{background:#25D366}.sms{background:#ff8800}.del{background:linear-gradient(135deg,#cc0000,#ff4444)}
.report{background:#555;color:white;font-size:22px;padding:12px;border-radius:10px;text-align:center;display:block;margin-top:10px;text-decoration:none}
.small{font-size:22px;text-align:center;color:#555}
.owner-photo{width:110px;height:110px;object-fit:cover;border-radius:50%;border:4px solid white;margin:10px auto;display:block}
.small-link{font-size:22px;color:#0a7a0a;margin-right:14px}
</style>
"""
def country_opts(): return "".join(["<option>" + c + "</option>" for c in COUNTRIES])
