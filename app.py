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
                r=dict(r); out.append({'farmer':r.get('farmer') or '','phone':r.get('phone') or '','location':r.get('location') or '','country':r.get('country') or '','type':r.get('type') or '','item':r.get('item') or '','details':r.get('details') or '','qty':r.get('qty') or '','price':r.get('price') or '','photo':r.get('photo') or '','unit':r.get('unit') or 'Kg','status':r.get('status') or 'AVAILABLE','status2':r.get('status2') or 'Available','_db_id':r['id']})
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

COUNTRIES=["Kenya 🇰🇪","Uganda 🇺🇬","Tanzania 🇹🇿","Nigeria 🇳🇬","Ghana 🇬🇭","South Africa 🇿🇦","Ethiopia 🇪🇹","Rwanda 🇷🇼","India 🇮🇳","USA 🇺🇸","UK 🇬🇧","Other 🌍"]
CURRENCIES={"Kenya 🇰🇪":"Ksh","Uganda 🇺🇬":"UGX","Tanzania 🇹🇿":"TZS","Nigeria 🇳🇬":"NGN","Ghana 🇬🇭":"GHS","South Africa 🇿🇦":"ZAR","Ethiopia 🇪🇹":"ETB","Rwanda 🇷🇼":"RWF","India 🇮🇳":"INR","USA 🇺🇸":"USD","UK 🇬🇧":"GBP","Other 🌍":"USD"}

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
def country_opts(): return "".join([f"<option>{c}</option>" for c in COUNTRIES])
def listing_card(it, idx=None, can_del=False, show_order=True):
    ph_url = it.get('photo') or ''
    if ph_url.startswith('data:'):
        img=f"<img src='{ph_url}'>"
    elif ph_url:
        img=f"<img src='/{ph_url}'>"
    else:
        img=""
    ph=clean_phone(it.get('phone') or ''); cur=CURRENCIES.get(it.get('country','Other 🌍'),'Ksh')
    status2 = it.get('status2','Available')
    if status2 == 'Sold':
        status_html = "<b style='color:red;'>SOLD</b>"
        contact = ""
        order_btn = ""
    else:
        status_html = "<b style='color:green;'>Available</b>"
        contact=f"<div class='contact'><a class='call' href='tel:{it.get('phone') or ''}'>📞 CALL</a><a class='wa' href='https://wa.me/{ph}?text=Hi {it.get('farmer') or ''}, I saw your {it.get('item') or ''} on FARMERLINK. I want to buy.' target='_blank'>💬 WHATSAPP</a><a class='sms' href='sms:{it.get('phone') or ''}'>✉️ SMS</a></div>"
        order_btn = f"<a class='btn' href='/order/{idx}'>🛒 ORDER NOW - No Registration Needed</a>" if show_order else ""
    delbtn=f"<a class='btn del' href='/delete/{idx}'>🗑️ DELETE MY LISTING</a>" if can_del else ""
    editbtn=f"<a class='small-link' href='/edit/{idx}'>✏️ Edit</a> <a class='small-link' href='/mark_sold/{idx}'>✅ Mark Sold</a>" if can_del else ""
    rep=f"<a class='report' href='/report/{idx}'>⚠️ Report This Listing If Fake / Unsafe</a>" if idx is not None else ""
    return f"<div class='card'>{img}<h2>{it.get('type') or ''} - {it.get('item') or ''}</h2><p>👤 {it.get('farmer') or ''} | 📍 {it.get('location') or ''} | {it.get('country') or ''} | ✅ Verified Farmer | {status_html}</p><p>{it.get('details') or ''}</p><p class='price'>Qty: {it.get('qty') or ''} {it.get('unit') or 'Kg'} | Price: {cur} {it.get('price') or ''}</p>{contact}{order_btn}{editbtn}{delbtn}{rep}</div>"

@app.route('/')
def home():
    return render_template_string(STYLE+"""
    <div class='header'>
    <img class='owner-photo' src='/static/uploads/tonny.jpg' onerror="this.style.display='none'">
    <h1>🌾 FARMERLINK 🌍</h1><p>Global Marketplace - Farmers & Buyers Worldwide</p><p style='font-size:22px;'>By Tonny - Webuye, Bungoma, Kenya</p><span class='badge'>🔒 SAFETY FIRST</span></div>
    <div class='wrap'>
    <div class='safety'><h2>🛡️ Stay Safe - Read This!</h2><p>✅ NEVER share your PIN with anyone<br>✅ Meet in a public place<br>✅ Check product before paying<br>✅ Use WhatsApp / Call inside the app<br>✅ Report fake sellers immediately</p></div>
    <div class='card' style='text-align:center'><h2>👋 Welcome! Who Are You?</h2>
    <a class='btn' href='/login-page'>👨‍🌾 I AM A FARMER<br><span style='font-size:22px'>Join from Any Country & Sell Globally</span></a>
    <a class='btn btn-blue' href='/market'>🛒 I AM A BUYER<br><span style='font-size:22px'>Buy From Farmers Worldwide</span></a>
    <p>🌍 Kenya • Uganda • Tanzania • Nigeria • Ghana • India • USA • UK • + More</p>
    <p><a href='/privacy'>Privacy & Terms</a></p></div></div>""")

@app.route('/login-page')
def login_page():
    return render_template_string(STYLE+f"""
    <div class='header'><h1>👨‍🌾 Farmer Login 🌍</h1><p>🔒 Secure - Your PIN is Private</p></div>
    <div class='wrap'><div class='card'><form action='/login' method='post'>
    <label>👤 Farmer Name</label><input name='name' required>
    <label>📞 Phone / WhatsApp Number (with country code e.g +254...)</label><input name='phone' placeholder='+254712345678' required>
    <label>🌍 Country</label><select name='country'>{country_opts()}</select>
    <label>📍 Location / Town</label><input name='location' placeholder='Bungoma' required>
    <label>🔒 Secret PIN - NEVER Share This!</label><input name='pin' type='password' placeholder='4 digits' required>
    <button>CONTINUE ➡️</button></form>
    <div class='safety'><p>🔒 We NEVER show your PIN to anyone. Only YOU can delete your listings.</p></div>
    <a class='btn btn-blue' href='/'>⬅️ HOME</a></div></div>""")

@app.route('/login', methods=['POST'])
def login():
    name=request.form['name']; phone=request.form['phone']; loc=request.form['location']; pin=request.form['pin']; country=request.form['country']
    users=load(USERS,[]); u=[x for x in users if x['phone']==phone]
    if u and u[0]['pin']!=hash_pin(pin): return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>❌ Wrong PIN - Access Denied</h2><p>For your safety, wrong PIN cannot enter.</p><a class='btn' href='/login-page'>Try Again</a></div></div>")
    if not u: users.append({'name':name,'phone':phone,'location':loc,'country':country,'pin':hash_pin(pin)}); save(USERS,users)
    session['user']={'name':name,'phone':phone,'location':loc,'country':country}
    return redirect('/dashboard')

@app.route('/dashboard')
def dashboard():
    if 'user' not in session: return redirect('/login-page')
    u=session['user']; items=load(DB,[])
    my_items=[it for it in items if it['phone']==u['phone']]
    my_available=len([x for x in my_items if x.get('status2','Available')=='Available'])
    my_sold=len([x for x in my_items if x.get('status2')=='Sold'])
    cards=""
    for i,it in enumerate(items): cards+=listing_card(it,i,it['phone']==u['phone'], show_order=False)
    if not cards: cards="<p style='text-align:center'>No listings yet. Be first in the world!</p>"
    return render_template_string(STYLE+f"""
    <div class='header'><h1>Welcome, {u['name']}! 👋</h1><p>🌍 {u['country']} | 📍 {u['location']} | 🔒 Securely Logged In</p><p>My Listings: {len(my_items)} | Available: {my_available} | Sold: {my_sold}</p></div>
    <div class='wrap'><div class='card'><h2>➕ Add Crop / Animals / Seeds To Sell Globally</h2>
    <form action='/add' method='post' enctype='multipart/form-data'>
    <label>What Are You Selling?</label><select name='type'><option>🌽 Crop</option><option>🐄 Animals</option><option>🌱 Seeds</option></select>
    <label>Name - 1. Crop Name</label><input name='item' placeholder='Maize / Cow / Bean Seeds' required>
    <label>Details - Be Honest For Safety</label><textarea name='details' placeholder='Fresh, healthy...'></textarea>
    <label>Quantity - 2. How Many?</label><input name='qty' placeholder='50' required>
    <label>Unit - 3. Kg or Bag?</label><select name='unit'><option>Kg</option><option>90 kg bag</option><option>50 kg bag</option><option>Crate</option><option>Bunch</option></select>
    <label>Price - 4. Price</label><input name='price' type='number' required>
    <label>📸 Upload Product Photo - 5. Optional</label><input type='file' name='photo' accept='image/*'>
    <button>ADD FOR SALE GLOBALLY ✅</button></form></div>
    <div class='safety'><h2>🛡️ Safety Reminder</h2><p>Never send money before seeing product. Meet in public. Report suspicious sellers.</p></div>
    <h2>🛒 Global Market - Talk & Buy Worldwide</h2>{cards}
    <a class='btn btn-blue' href='/market'>🌍 VIEW GLOBAL MARKET</a><a class='btn del' href='/logout'>🚪 LOG OUT SECURELY</a></div>""")

@app.route('/market')
def market():
    search=request.args.get('search','').lower()
    items=load(DB,[])
    # TRUST: Hide Sold from Market - buyer only sees Available
    items=[it for it in items if it.get('status2','Available')!='Sold']
    if search:
        items=[it for it in items if search in (it.get('item','')+' '+it.get('location','')+' '+it.get('country','')+' '+it.get('farmer','')).lower()]
    # Keep original index for order/delete - find index in full list
    full=load(DB,[])
    cards=""
    for it in items:
        idx=full.index(it) if it in full else 0
        cards+=listing_card(it,idx,False, show_order=True)
    if not cards: cards="<p style='text-align:center'>No products found. Try another search or check later!</p>"
    return render_template_string(STYLE+f"<div class='header'><h1>🛒 GLOBAL MARKET 🌍</h1><p>Buy From Farmers Anywhere - Call / WhatsApp / SMS</p></div><div class='wrap'><div class='safety'><p>🛡️ <b>Safe Buying:</b> Talk first on WhatsApp, check photo, meet in public, never share PIN or bank code.</p></div><form method='get' action='/market'><input name='search' placeholder='🔍 Search Maize, Bungoma, Farmer...' value='{request.args.get('search','')}'><button>SEARCH</button></form>{cards}<a class='btn' href='/login-page'>👨‍🌾 I AM A FARMER</a><a class='btn btn-blue' href='/'>⬅️ HOME</a><p style='text-align:center'><a href='/privacy'>Privacy & Terms</a></p></div>")

@app.route('/order/<int:idx>')
def order_page(idx):
    items=load(DB,[])
    if not (0<=idx<len(items)): return redirect('/market')
    it=items[idx]
    if it.get('status2')=='Sold': return redirect('/market')
    cur=CURRENCIES.get(it.get('country','Other 🌍'),'Ksh')
    return render_template_string(STYLE+f"<div class='wrap'><div class='card'><h2>🛒 Order {it.get('item')}</h2><p>From {it.get('farmer')} - {it.get('location')} - {cur} {it.get('price')} per {it.get('unit','Kg')} - Available {it.get('qty')} {it.get('unit','Kg')}</p><form method='post' action='/place_order/{idx}'><label>Your Name</label><input name='buyer_name' placeholder='Your Name' required><label>Your Phone</label><input name='buyer_phone' placeholder='0742...' required><label>How many do you want?</label><input name='want_qty' placeholder='e.g 2' required><button>✅ SEND ORDER ON WHATSAPP</button></form><p class='small'>No registration needed. This will open WhatsApp to the farmer.</p><a class='btn btn-blue' href='/market'>Back To Market</a></div></div>")

@app.route('/place_order/<int:idx>', methods=['POST'])
def place_order(idx):
    items=load(DB,[])
    if not (0<=idx<len(items)): return redirect('/market')
    it=items[idx]
    buyer=request.form.get('buyer_name',''); bphone=request.form.get('buyer_phone',''); want=request.form.get('want_qty','')
    ph=clean_phone(it.get('phone') or '')
    msg=f"Hi {it.get('farmer')}, I am {buyer} ({bphone}). I saw your {it.get('item')} on FARMERLINK. I want to buy {want} {it.get('unit','Kg')} at {it.get('price')}. Is it still available?"
    import urllib.parse
    wa_link=f"https://wa.me/{ph}?text={urllib.parse.quote(msg)}"
    return redirect(wa_link)

@app.route('/add', methods=['POST'])
def add():
    if 'user' not in session: return redirect('/login-page')
    u=session['user']; photo=""
    f=request.files.get('photo')
    if f and f.filename:
        data=f.read()
        if len(data) > 900000:
            return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>📸 Photo Too Big!</h2><p>Please choose a smaller photo under 1MB and try again. Take a screenshot of your photo or use a smaller image.</p><a class='btn' href='/dashboard'>⬅️ Go Back</a></div></div>")
        photo="data:image/jpeg;base64,"+base64.b64encode(data).decode()
    new_item={'farmer':u['name'],'phone':u['phone'],'location':u['location'],'country':u['country'],'type':request.form['type'],'item':request.form['item'],'details':request.form['details'],'qty':request.form['qty'],'price':request.form['price'],'photo':photo,'unit':request.form.get('unit','Kg')}
    save_new_listing(new_item)
    return redirect('/dashboard')

@app.route('/edit/<int:idx>', methods=['GET','POST'])
def edit(idx):
    if 'user' not in session: return redirect('/login-page')
    items=load(DB,[])
    if not (0<=idx<len(items)) or items[idx]['phone']!=session['user']['phone']:
        return redirect('/dashboard')
    it=items[idx]
    if request.method=='POST':
        update_listing_by_idx(idx, {'item':request.form['item'],'details':request.form['details'],'qty':request.form['qty'],'price':request.form['price'],'unit':request.form.get('unit','Kg')})
        return redirect('/dashboard')
    return render_template_string(STYLE+f"<div class='wrap'><div class='card'><h2>✏️ Edit {it.get('
