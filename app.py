from flask import Flask, request, redirect, session, render_template_string
import json, os, hashlib, base64, random
from werkzeug.utils import secure_filename
import psycopg2
from psycopg2.extras import RealDictCursor
app = Flask(__name__)
app.secret_key = 'farmerlink-global-secure-2026'
app.config['UPLOAD_FOLDER'] = 'static/uploads'
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs('data', exist_ok=True)
DB='data/listings.json'
USERS='data/users.json'
REPORTS='data/reports.json'
ORDERS='data/orders.json'
DATABASE_URL = os.environ.get('DATABASE_URL')
def get_db():
    return psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor)
def init_db():
    if not DATABASE_URL: return
    try:
        conn=get_db()
        cur=conn.cursor()
        cur.execute("CREATE TABLE IF NOT EXISTS listings (id SERIAL PRIMARY KEY, farmer TEXT, phone TEXT, location TEXT, country TEXT, type TEXT, item TEXT, details TEXT, qty TEXT, price TEXT, photo TEXT, status TEXT DEFAULT 'AVAILABLE')")
        cur.execute("CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY, name TEXT, location TEXT, country TEXT, pin TEXT)")
        cur.execute("CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, idx INTEGER)")
        cur.execute("CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, listing_id INTEGER, buyer_name TEXT, buyer_phone TEXT, qty TEXT, status TEXT DEFAULT 'Pending', paid TEXT DEFAULT 'Not Paid', rating INTEGER DEFAULT 0)")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'Kg'")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS status2 TEXT DEFAULT 'Available'")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS harvest TEXT DEFAULT ''")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS grade TEXT DEFAULT ''")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS rating_avg TEXT DEFAULT 'New'")
        conn.commit()
        conn.close()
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
        conn=get_db()
        cur=conn.cursor()
        if p==DB:
            cur.execute("SELECT * FROM listings ORDER BY id ASC")
            rows=cur.fetchall()
            conn.close()
            out=[]
            for r in rows:
                r=dict(r)
                one={}
                one['farmer']=r.get('farmer') or ''
                one['phone']=r.get('phone') or ''
                one['location']=r.get('location') or ''
                one['country']=r.get('country') or ''
                one['type']=r.get('type') or ''
                one['item']=r.get('item') or ''
                one['details']=r.get('details') or ''
                one['qty']=r.get('qty') or ''
                one['price']=r.get('price') or ''
                one['photo']=r.get('photo') or ''
                one['unit']=r.get('unit') or 'Kg'
                one['status']=r.get('status') or 'AVAILABLE'
                one['status2']=r.get('status2') or 'Available'
                one['harvest']=r.get('harvest') or ''
                one['grade']=r.get('grade') or ''
                one['rating_avg']=r.get('rating_avg') or 'New'
                one['_db_id']=r['id']
                out.append(one)
            return out
        if p==USERS:
            cur.execute("SELECT * FROM users")
            rows=cur.fetchall()
            conn.close()
            out2=[]
            for r in rows:
                rr=dict(r)
                out2.append({'name':rr.get('name') or '','phone':rr.get('phone') or '','location':rr.get('location') or '','country':rr.get('country') or '','pin':rr.get('pin') or ''})
            return out2
        if p==REPORTS:
            cur.execute("SELECT idx FROM reports")
            rows=cur.fetchall()
            conn.close()
            return [{'idx':dict(r)['idx']} for r in rows]
        if p==ORDERS:
            cur.execute("SELECT * FROM orders ORDER BY id ASC")
            rows=cur.fetchall()
            conn.close()
            out3=[]
            for r in rows:
                rr=dict(r)
                one2={}
                one2['id']=rr.get('id')
                one2['listing_id']=rr.get('listing_id')
                one2['buyer_name']=rr.get('buyer_name') or ''
                one2['buyer_phone']=rr.get('buyer_phone') or ''
                one2['qty']=rr.get('qty') or ''
                one2['status']=rr.get('status') or 'Pending'
                one2['paid']=rr.get('paid') or 'Not Paid'
                one2['rating']=rr.get('rating') or 0
                out3.append(one2)
            return out3
    except Exception as e:
        print("load error:", e)
        return d
    return d
def save(p,data):
    if not DATABASE_URL:
        with open(p,'w') as f: json.dump(data,f)
        return
    try:
        conn=get_db()
        cur=conn.cursor()
        if p==USERS:
            for u in data:
                sql="INSERT INTO users (phone,name,location,country,pin) VALUES (%s,%s,%s,%s,%s) "
                sql+="ON CONFLICT (phone) DO UPDATE SET name=EXCLUDED.name, location=EXCLUDED.location, country=EXCLUDED.country, pin=EXCLUDED.pin"
                cur.execute(sql, (u['phone'],u['name'],u['location'],u['country'],u['pin']))
        if p==REPORTS:
            cur.execute("DELETE FROM reports")
            for r in data:
                cur.execute("INSERT INTO reports (idx) VALUES (%s)", (r.get('idx',0),))
        if p==ORDERS:
            cur.execute("DELETE FROM orders")
            for o in data:
                cur.execute("INSERT INTO orders (listing_id,buyer_name,buyer_phone,qty,status,paid,rating) VALUES (%s,%s,%s,%s,%s,%s,%s)", (o.get('listing_id'),o.get('buyer_name'),o.get('buyer_phone'),o.get('qty'),o.get('status','Pending'),o.get('paid','Not Paid'),o.get('rating',0)))
        conn.commit()
        conn.close()
    except Exception as e:
        print("save error:", e)
def save_new_listing(item):
    if not DATABASE_URL:
        items=load(DB,[])
        items.append(item)
        save(DB,items)
        return
    conn=get_db()
    cur=conn.cursor()
    sql="INSERT INTO listings (farmer,phone,location,country,type,item,details,qty,price,photo,status,unit,status2,harvest,grade,rating_avg) "
    sql+="VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'AVAILABLE',%s,'Available',%s,%s,'New')"
    cur.execute(sql, (item['farmer'],item['phone'],item['location'],item['country'],item['type'],item['item'],item['details'],item['qty'],item['price'],item['photo'],item.get('unit','Kg'),item.get('harvest',''),item.get('grade','')))
    conn.commit()
    conn.close()
def delete_listing_by_idx(idx):
    items=load(DB,[])
    if not (0<=idx<len(items)): return
    if not DATABASE_URL:
        del items[idx]
        save(DB,items)
        return
    db_id=items[idx].get('_db_id')
    if db_id:
        conn=get_db()
        cur=conn.cursor()
        cur.execute("DELETE FROM listings WHERE id=%s", (db_id,))
        conn.commit()
        conn.close()
def update_listing_by_idx(idx, new_data):
    items=load(DB,[])
    if not (0<=idx<len(items)): return
    if not DATABASE_URL:
        items[idx].update(new_data)
        save(DB,items)
        return
    db_id=items[idx].get('_db_id')
    if db_id:
        conn=get_db()
        cur=conn.cursor()
        cur.execute("UPDATE listings SET item=%s, details=%s, qty=%s, price=%s, unit=%s, harvest=%s, grade=%s WHERE id=%s", (new_data.get('item'),new_data.get('details'),new_data.get('qty'),new_data.get('price'),new_data.get('unit','Kg'),new_data.get('harvest',''),new_data.get('grade',''),db_id))
        conn.commit()
        conn.close()
def mark_sold_by_idx(idx):
    items=load(DB,[])
    if not (0<=idx<len(items)): return
    if not DATABASE_URL:
        items[idx]['status2']='Sold'
        save(DB,items)
        return
    db_id=items[idx].get('_db_id')
    if db_id:
        conn=get_db()
        cur=conn.cursor()
        cur.execute("UPDATE listings SET status2='Sold' WHERE id=%s", (db_id,))
        conn.commit()
        conn.close()
def hash_pin(pin):
    return hashlib.sha256(pin.encode()).hexdigest()
def clean_phone(ph):
    if not ph: return ""
    ph=''.join(filter(str.isdigit,str(ph)))
    if ph.startswith('0'): ph='254'+ph[1:]
    return ph
COUNTRIES=["Kenya","Uganda","Tanzania","Nigeria","Ghana","South Africa","Ethiopia","Rwanda","India","USA","UK","Other"]
CURRENCIES={"Kenya":"Ksh","Uganda":"UGX","Tanzania":"TZS","Nigeria":"NGN","Ghana":"GHS","South Africa":"ZAR","Ethiopia":"ETB","Rwanda":"RWF","India":"INR","USA":"USD","UK":"GBP","Other":"USD"}
TXT_EN={'welcome':'Welcome! Who Are You?','farmer':'I AM A FARMER','buyer':'I AM A BUYER','safety':'Your Safety Matters','market':'GLOBAL MARKET','search':'SEARCH','home':'Home'}
TXT_SW={'welcome':'Karibu! Wewe Ni Nani?','farmer':'MIMI NI MKULIMA','buyer':'MIMI NI MNUNUZI','safety':'Usalama Wako Ni Muhimu','market':'SOKO LA KIMATAIFA','search':'TAFUTA','home':'Nyumbani'}
def T(k):
    lang=session.get('lang','en')
    d=TXT_SW if lang=='sw' else TXT_EN
    return d.get(k,k)
STYLE="""
<style>
*{box-sizing:border-box}
body{font-family:Arial,sans-serif;background:#f2f7f2;margin:0;padding:0;padding-bottom:80px}
.header{background:linear-gradient(135deg,#0a6a1a,#2ecc71);color:white;padding:25px 15px 35px 15px;text-align:center;border-radius:0 0 28px 28px}
.header h1{font-size:42px;margin:8px 0 0 0}
.header p{font-size:20px;margin:5px 0}
.wrap{padding:15px}
.card{background:white;border-radius:20px;padding:22px;margin:18px 0;box-shadow:0 5px 20px rgba(0,0,0,.08)}
.safety{background:#ffe600;border-radius:18px;padding:16px;margin:-20px 15px 15px 15px;box-shadow:0 5px 15px rgba(0,0,0,.1)}
.safety h2{font-size:24px;color:#0a3d0a;margin:0}
.safety p{font-size:18px;color:#333;margin:5px 0 0 0}
h2{font-size:28px;color:#0a6a1a}
p,label{font-size:20px}
input,select,textarea{width:100%;font-size:20px;padding:16px;margin:10px 0;border:2px solid #2ecc71;border-radius:14px}
button,.btn{display:block;width:100%;font-size:22px;font-weight:bold;background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:white;padding:18px;border:none;border-radius:14px;margin:12px 0;text-align:center;text-decoration:none}
.btn-outline{background:white;color:#0a6a1a;border:2px solid #2ecc71}
.btn-yellow{background:#ffe600;color:#000}
.card img{width:100%;border-radius:16px}
.price{font-size:24px;color:#0a7a0a;font-weight:bold}
.badge{background:#ffe600;color:#000;padding:8px 16px;border-radius:20px;font-size:18px;font-weight:bold;display:inline-block}
.contact{display:flex;gap:10px}
.contact a{flex:1;font-size:18px;padding:14px;border-radius:12px;text-align:center;color:white;text-decoration:none;font-weight:bold}
.call{background:#007bff}
.wa{background:#25D366}
.sms{background:#ff8800}
.del{background:linear-gradient(135deg,#cc0000,#ff4444)}
.report{background:#555;color:white;font-size:18px;padding:12px;border-radius:10px;text-align:center;display:block;margin-top:10px;text-decoration:none}
.small{font-size:18px;text-align:center;color:#555}
.owner-photo{width:130px;height:130px;object-fit:cover;border-radius:50%;border:4px solid white;margin:10px auto;display:block}
.small-link{font-size:18px;color:#0a7a0a;margin-right:14px}
.bottomnav{position:fixed;bottom:0;left:0;right:0;background:white;display:flex;justify-content:space-around;padding:12px 0;border-top:1px solid #ddd}
.bottomnav a{text-decoration:none;color:#555;font-size:16px;text-align:center}
.bottomnav a.active{color:#0a7a0a;font-weight:bold}
.features{display:flex;justify-content:space-around;text-align:center;margin:15px 0}
.features div{font-size:16px;color:#0a6a1a}
.lang{position:absolute;top:10px;right:10px;background:white;color:#0a6a1a;padding:8px 12px;border-radius:20px;font-weight:bold;text-decoration:none;font-size:16px}
</style>
"""
def country_opts():
    return "".join(["<option>" + c + "</option>" for c in COUNTRIES])
def listing_card(it, idx=None, can_del=False, show_order=True):
    photo = it.get('photo') or ''
    farmer = it.get('farmer') or ''
    phone_raw = it.get('phone') or ''
    location = it.get('location') or ''
    country = it.get('country') or ''
    typ = it.get('type') or ''
    item = it.get('item') or ''
    details = it.get('details') or ''
    qty = it.get('qty') or ''
    price = it.get('price') or ''
    unit = it.get('unit') or 'Kg'
    status2 = it.get('status2') or 'Available'
    harvest = it.get('harvest') or ''
    grade = it.get('grade') or ''
    rating = it.get('rating_avg') or 'New'
    if photo.startswith('data:'):
        img = "<img src='" + photo + "'>"
    elif photo:
        img = "<img src='/" + photo + "'>"
    else:
        img = ""
    ph = clean_phone(phone_raw)
    cur = CURRENCIES.get(country, 'Ksh')
    if status2 == 'Sold':
        status_html = "<b style='color:red;'>SOLD</b>"
        contact = ""
        order_btn = ""
    else:
        status_html = "<b style='color:green;'>Available</b>"
        contact = "<div class='contact'>"
        contact += "<a class='call' href='tel:" + phone_raw + "'>CALL</a>"
        contact += "<a class='wa' href='https://wa.me/" + ph + "?text=Hi " + farmer + ", I saw your " + item + " on FARMERLINK. I want to buy.' target='_blank'>WHATSAPP</a>"
        contact += "<a class='sms' href='sms:" + phone_raw + "'>SMS</a></div>"
        if show_order:
            order_btn = "<a class='btn' href='/order/" + str(idx) + "'>ORDER NOW - No Registration Needed</a>"
        else:
            order_btn = ""
    if can_del:
        delbtn = "<a class='btn del' href='/delete/" + str(idx) + "'>DELETE MY LISTING</a>"
        editbtn = "<a class='small-link' href='/edit/" + str(idx) + "'>Edit</a> <a class='small-link' href='/mark_sold/" + str(idx) + "'>Mark Sold</a>"
    else:
        delbtn = ""
        editbtn = ""
    if idx is not None:
        rep = "<a class='report' href='/report/" + str(idx) + "'>Report This Listing If Fake / Unsafe</a>"
    else:
        rep = ""
    html = "<div class='card'>" + img + "<h2>" + typ + " - " + item + "</h2>"
    html += "<p>" + farmer + " | " + location + " | " + country + " | Registered Farmer | " + status_html + "</p>"
    html += "<p>Rating: " + str(rating) + " | Grade: " + grade + " | Harvest: " + harvest + "</p>"
    html += "<p>" + details + "</p>"
    html += "<p class='price'>Qty: " + qty + " " + unit + " | Price: " + cur + " " + price + "</p>"
    html += contact + order_btn + editbtn + delbtn + rep + "</div>"
    return html
@app.route('/lang/<lg>')
def set_lang(lg):
    session['lang']=lg
    return redirect('/')
@app.route('/')
def home():
    lang_link="<a class='lang' href='/lang/sw'>SW | EN</a>" if session.get('lang')!='sw' else "<a class='lang' href='/lang/en'>EN | SW</a>"
    top = STYLE + "<div style='position:relative'>" + lang_link + "<div class='header'>"
    top += "<img class='owner-photo' src='/static/uploads/tonny.jpg'>"
    top += "<h1>FARMERLINK</h1>"
    top += "<p>Global Marketplace - Farmers and Buyers Worldwide</p>"
    top += "<p style='font-size:18px;'>By Developer - Webuye, Bungoma, Kenya</p>"
    top += "<span class='badge'>SAFETY FIRST</span></div></div>"
    top += "<div class='safety'><h2>" + T('safety') + "</h2><p>Trade safely. Verify buyers and farmers. Meet in safe public places.</p></div>"
    top += "<div class='wrap'><div class='card' style='text-align:center'><h2>" + T('welcome') + "</h2>"
    top += "<p style='color:#555;'>Choose how you want to use FarmerLink to continue.</p>"
    top += "<a class='btn' href='/login-page'>" + T('farmer') + "<br><span style='font-size:18px;font-weight:normal;'>Sell crops, products and more</span></a>"
    top += "<a class='btn btn-outline' href='/market'>" + T('buyer') + "<br><span style='font-size:18px;font-weight:normal;'>Find fresh produce and connect</span></a></div>"
    top += "<div class='features'><div>Fresh Produce</div><div>Trusted Trade</div><div>Worldwide Reach</div></div>"
    top += "<p style='text-align:center;'><a href='/privacy'>Privacy and Terms</a></p></div>"
    top += "<div class='bottomnav'><a class='active' href='/'>Home</a><a href='/market'>Market</a><a href='/my_orders'>Chats</a><a href='/login-page'>Profile</a></div>"
    return render_template_string(top)
@app.route('/login-page')
def login_page():
    opts = country_opts()
    html = STYLE + "<div class='header'><h1>Farmer Login</h1><p>Secure - Your PIN is Private</p></div>"
    html += "<div class='wrap'><div class='card'><form action='/login' method='post'>"
    html += "<label>Farmer Name</label><input name='name' required>"
    html += "<label>Phone / WhatsApp Number (with country code e.g +254...)</label><input name='phone' placeholder='+254712345678' required>"
    html += "<label>Country</label><select name='country'>" + opts + "</select>"
    html += "<label>Location / Town</label><input name='location' placeholder='Bungoma' required>"
    html += "<label>Secret PIN - NEVER Share This!</label><input name='pin' type='password' placeholder='4 digits' required>"
    html += "<button>CONTINUE</button></form>"
    html += "<div class='safety'><p>We NEVER show your PIN to anyone. Only YOU can delete your listings.</p></div>"
    html += "<a class='btn' href='/'>HOME</a></div></div>"
    return render_template_string(html)
@app.route('/login', methods=['POST'])
def login():
    name=request.form['name']
    phone=request.form['phone']
    loc=request.form['location']
    pin=request.form['pin']
    country=request.form['country']
    users=load(USERS,[])
    u=[x for x in users if x['phone']==phone]
    if u and u[0]['pin']!=hash_pin(pin):
        return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>Wrong PIN - Access Denied</h2><p>For your safety, wrong PIN cannot enter.</p><a class='btn' href='/login-page'>Try Again</a></div></div>")
    if not u:
        users.append({'name':name,'phone':phone,'location':loc,'country':country,'pin':hash_pin(pin)})
        save(USERS,users)
    session['temp_user']={'name':name,'phone':phone,'location':loc,'country':country}
    otp=str(random.randint(1000,9999))
    session['otp']=otp
    html = STYLE + "<div class='wrap'><div class='card'><h2>Enter OTP Code</h2>"
    html += "<p>DEMO OTP - For school demo, your code is: <b style='font-size:32px;color:green;'>" + otp + "</b></p>"
    html += "<p class='small'>In real app, this code comes by SMS. Connect Africa's Talking to send real SMS.</p>"
    html += "<form action='/verify_otp' method='post'><label>Type OTP Code</label><input name='otp' required><button>VERIFY OTP</button></form></div></div>"
    return render_template_string(html)
@app.route('/verify_otp', methods=['POST'])
def verify_otp():
    if request.form.get('otp')!=session.get('otp'):
        return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>Wrong OTP</h2><a class='btn' href='/login-page'>Try Again</a></div></div>")
    session['user']=session.get('temp_user')
    return redirect('/dashboard')
@app.route('/dashboard')
def dashboard():
    if 'user' not in session: return redirect('/login-page')
    u=session['user']
    items=load(DB,[])
    uname=u['name']
    ucountry=u['country']
    uloc=u['location']
    uphone=u['phone']
    my_items=[it for it in items if it['phone']==uphone]
    my_available=len([x for x in my_items if x.get('status2','Available')=='Available'])
    my_sold=len([x for x in my_items if x.get('status2')=='Sold'])
    cards=""
    for i,it in enumerate(items):
        cards+=listing_card(it,i,it['phone']==uphone, show_order=False)
    if not cards: cards="<p style='text-align:center'>No listings yet. Be first in the world!</p>"
    html = STYLE + "<div class='header'><h1>Welcome, " + uname + "!</h1><p>" + ucountry + " | " + uloc + " | Securely Logged In</p><p>My Listings: " + str(len(my_item
