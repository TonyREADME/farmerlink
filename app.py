from flask import Flask, request, redirect, session
from flask import render_template_string, render_template
import json, os, hashlib, base64, random
import psycopg2
from psycopg2.extras import RealDictCursor
app = Flask(__name__)
app.secret_key = 'farmerlink-2026'
os.makedirs('data', exist_ok=True)
os.makedirs('static/uploads', exist_ok=True)
DB = 'data/listings.json'
USERS = 'data/users.json'
ORDERS = 'data/orders.json'
REPORTS = 'data/reports.json'
DATABASE_URL = os.environ.get('DATABASE_URL')
def get_db():
    return psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor)
def init_db():
    if not DATABASE_URL:
        return
    c = get_db()
    cur = c.cursor()
    cur.execute("CREATE TABLE IF NOT EXISTS listings (id SERIAL PRIMARY KEY, farmer TEXT, phone TEXT, location TEXT, country TEXT, type TEXT, item TEXT, details TEXT, qty TEXT, price TEXT, photo TEXT)")
    cur.execute("CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY, name TEXT, location TEXT, country TEXT, pin TEXT)")
    cur.execute("CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, listing_id INTEGER, buyer_name TEXT, buyer_phone TEXT, qty TEXT, status TEXT DEFAULT 'Pending', paid TEXT DEFAULT 'Not Paid', rating INTEGER DEFAULT 0)")
    cur.execute("CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, idx INTEGER)")
    cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'Kg'")
    cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS status2 TEXT DEFAULT 'Available'")
    cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS harvest TEXT DEFAULT ''")
    cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS grade TEXT DEFAULT ''")
    cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS rating_avg TEXT DEFAULT 'New'")
    c.commit()
    c.close()
init_db()
def load(p):
    if not DATABASE_URL:
        if os.path.exists(p):
            try:
                with open(p) as f:
                    return json.load(f)
            except:
                return []
        return []
    c = get_db()
    cur = c.cursor()
    if p == DB:
        cur.execute("SELECT * FROM listings ORDER BY id ASC")
        rows = cur.fetchall()
        c.close()
        out = []
        for r in rows:
            d = dict(r)
            o = {}
            o['farmer'] = d.get('farmer') or ''
            o['phone'] = d.get('phone') or ''
            o['location'] = d.get('location') or ''
            o['country'] = d.get('country') or ''
            o['type'] = d.get('type') or ''
            o['item'] = d.get('item') or ''
            o['details'] = d.get('details') or ''
            o['qty'] = d.get('qty') or ''
            o['price'] = d.get('price') or ''
            o['photo'] = d.get('photo') or ''
            o['unit'] = d.get('unit') or 'Kg'
            o['status2'] = d.get('status2') or 'Available'
            o['harvest'] = d.get('harvest') or ''
            o['grade'] = d.get('grade') or ''
            o['rating_avg'] = d.get('rating_avg') or 'New'
            o['_db_id'] = d['id']
            out.append(o)
        return out
    if p == USERS:
        cur.execute("SELECT * FROM users")
        rows = cur.fetchall()
        c.close()
        out = []
        for r in rows:
            d = dict(r)
            o = {}
            o['name'] = d.get('name') or ''
            o['phone'] = d.get('phone') or ''
            o['location'] = d.get('location') or ''
            o['country'] = d.get('country') or ''
            o['pin'] = d.get('pin') or ''
            out.append(o)
        return out
    if p == ORDERS:
        cur.execute("SELECT * FROM orders ORDER BY id ASC")
        rows = cur.fetchall()
        c.close()
        out = []
        for r in rows:
            d = dict(r)
            o = {}
            o['id'] = d.get('id')
            o['listing_id'] = d.get('listing_id')
            o['buyer_name'] = d.get('buyer_name') or ''
            o['buyer_phone'] = d.get('buyer_phone') or ''
            o['qty'] = d.get('qty') or ''
            o['status'] = d.get('status') or 'Pending'
            o['paid'] = d.get('paid') or 'Not Paid'
            o['rating'] = d.get('rating') or 0
            out.append(o)
        return out
    if p == REPORTS:
        cur.execute("SELECT idx FROM reports")
        rows = cur.fetchall()
        c.close()
        return [{'idx': dict(r)['idx']} for r in rows]
    return []
def save(p, data):
    if not DATABASE_URL:
        with open(p, 'w') as f:
            json.dump(data, f)
        return
    c = get_db()
    cur = c.cursor()
    if p == USERS:
        for u in data:
            cur.execute("INSERT INTO users (phone, name, location, country, pin) VALUES (%s, %s, %s, %s, %s) ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name, location = EXCLUDED.location, country = EXCLUDED.country, pin = EXCLUDED.pin", (u['phone'], u['name'], u['location'], u['country'], u['pin']))
    if p == ORDERS:
        cur.execute("DELETE FROM orders")
        for o in data:
            cur.execute("INSERT INTO orders (listing_id, buyer_name, buyer_phone, qty, status, paid, rating) VALUES (%s, %s, %s, %s, %s, %s, %s)", (o.get('listing_id'), o.get('buyer_name'), o.get('buyer_phone'), o.get('qty'), o.get('status', 'Pending'), o.get('paid', 'Not Paid'), o.get('rating', 0)))
    if p == REPORTS:
        cur.execute("DELETE FROM reports")
        for r in data:
            cur.execute("INSERT INTO reports (idx) VALUES (%s)", (r.get('idx', 0),))
    c.commit()
    c.close()
def hp(p):
    return hashlib.sha256(p.encode()).hexdigest()
def cp(p):
    p = ''.join(filter(str.isdigit, str(p or '')))
    if p.startswith('0'):
        return '254' + p[1:]
    return p
C = ["Kenya", "Uganda", "Tanzania", "Nigeria", "Ghana", "South Africa", "Ethiopia", "Rwanda", "India", "USA", "UK", "Other"]
CUR = {"Kenya": "Ksh", "Uganda": "UGX", "Tanzania": "TZS", "Nigeria": "NGN", "Ghana": "GHS", "South Africa": "ZAR", "Ethiopia": "ETB", "Rwanda": "RWF", "India": "INR", "USA": "USD", "UK": "GBP", "Other": "USD"}
def T(k):
    if session.get('lang') == 'sw':
        d = {}
        d['welcome'] = 'Karibu! Wewe Ni Nani?'
        d['farmer'] = 'MIMI NI MKULIMA'
        d['buyer'] = 'MIMI NI MNUNUZI'
        d['market'] = 'SOKO LA KIMATAIFA'
        d['search'] = 'TAFUTA'
    else:
        d = {}
        d['welcome'] = 'Welcome! Who Are You?'
        d['farmer'] = 'I AM A FARMER'
        d['buyer'] = 'I AM A BUYER'
        d['market'] = 'GLOBAL MARKET'
        d['search'] = 'SEARCH'
    return d.get(k, k)
STYLE = "<style>"
STYLE += "body{font-family:Arial;background:#f2f7f2;margin:0;padding-bottom:100px}"
STYLE += ".header{background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:#fff;padding:35px 15px 45px;text-align:center;border-radius:0 0 30px 30px}"
STYLE += ".header h1{font-size:62px;margin:0;font-weight:900}"
STYLE += ".header p{font-size:28px;margin:8px 0}"
STYLE += ".wrap{padding:18px}"
STYLE += ".card{background:#fff;border-radius:20px;padding:26px;margin:20px 0}"
STYLE += ".safety{background:#ffe600;border-radius:18px;padding:20px;margin:-20px 15px 15px}"
STYLE += ".safety h2{font-size:32px;color:#0a3d0a;margin:0}"
STYLE += ".safety p{font-size:26px;color:#333}"
STYLE += "h2{font-size:36px;color:#0a7a0a}"
STYLE += "p,label{font-size:26px}"
STYLE += "input,select,textarea{width:100%;font-size:26px;padding:20px;margin:12px 0;border:3px solid #2ecc71;border-radius:14px}"
STYLE += "button,.btn{display:block;width:100%;font-size:28px;font-weight:900;background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:#fff;padding:22px;border:none;border-radius:14px;margin:14px 0;text-align:center;text-decoration:none}"
STYLE += ".btn-blue{background:linear-gradient(135deg,#007bff,#00c6ff)}"
STYLE += ".btn-yellow{background:#ffe600;color:#000}"
STYLE += ".btn-outline{background:#fff;color:#0a6a1a;border:3px solid #2ecc71}"
STYLE += ".card img{width:100%;border-radius:16px}"
STYLE += ".price{font-size:30px;color:#0a7a0a;font-weight:900}"
STYLE += ".badge{background:#ffe600;color:#000;padding:12px 22px;border-radius:20px;font-size:24px;font-weight:900}"
STYLE += ".contact{display:flex;gap:10px}"
STYLE += ".contact a{flex:1;font-size:22px;padding:18px;border-radius:12px;text-align:center;color:#fff;text-decoration:none;font-weight:900}"
STYLE += ".call{background:#007bff}"
STYLE += ".wa{background:#25D366}"
STYLE += ".sms{background:#ff8800}"
STYLE += ".del{background:linear-gradient(135deg,#cc0000,#ff4444)}"
STYLE += ".report{background:#555;color:#fff;font-size:22px;padding:16px;border-radius:10px;text-align:center;display:block;margin-top:12px;text-decoration:none}"
STYLE += ".small{font-size:22px;text-align:center;color:#555}"
STYLE += ".owner-photo{width:170px;height:170px;object-fit:cover;border-radius:50%;border:5px solid #fff;margin:10px auto;display:block}"
STYLE += ".small-link{font-size:24px;color:#0a7a0a;margin-right:16px;font-weight:bold}"
STYLE += ".bottomnav{position:fixed;bottom:0;left:0;right:0;background:#fff;display:flex;justify-content:space-around;padding:16px 0;border-top:1px solid #ddd}"
STYLE += ".bottomnav a{text-decoration:none;color:#555;font-size:20px;text-align:center;font-weight:bold}"
STYLE += ".bottomnav a.active{color:#0a7a0a;font-weight:900}"
STYLE += ".features{display:flex;justify-content:space-around;text-align:center;margin:18px 0;font-size:22px;font-weight:bold}"
STYLE += ".lang{position:absolute;top:10px;right:10px;background:#fff;color:#0a6a1a;padding:10px 14px;border-radius:20px;font-weight:900;text-decoration:none;font-size:20px}"
STYLE += "</style>"
def nav(a):
    s = "<div class='bottomnav'>"
    s += "<a href='/'"
    if a == 'h':
        s += " class='active'"
    s += ">Home</a>"
    s += "<a href='/market'"
    if a == 'm':
        s += " class='active'"
    s += ">Market</a>"
    s += "<a href='/my_orders'"
    if a == 'o':
        s += " class='active'"
    s += ">Chats</a>"
    s += "<a href='/login-page'>Profile</a>"
    s += "</div>"
    return s
def card(it, i, can=False, order=True):
    ph = cp(it.get('phone', ''))
    cur = CUR.get(it.get('country', 'Other'), 'Ksh')
    photo = it.get('photo', '')
    if photo.startswith('data:'):
        img = "<img src='" + photo + "'>"
    elif photo:
        img = "<img src='/" + photo + "'>"
    else:
        img = ""
    sold = it.get('status2') == 'Sold'
    if sold:
        st = "<b style='color:red'>SOLD</b>"
    else:
        st = "<b style='color:green'>Available</b>"
    if sold:
        con = ""
    else:
        con = "<div class='contact'>"
        con += "<a class='call' href='tel:"
        con += it.get('phone', '')
        con += "'>CALL</a>"
        con += "<a class='wa' href='https://wa.me/"
        con += ph
        con += "'>WHATSAPP</a>"
        con += "<a class='sms' href='sms:"
        con += it.get('phone', '')
        con += "'>SMS</a></div>"
    if sold or not order:
        ob = ""
    else:
        ob = "<a class='btn' href='/order/"
        ob += str(i)
        ob += "'>ORDER NOW</a>"
    if can:
        db = "<a class='btn del' href='/delete/"
        db += str(i)
        db += "'>DELETE</a>"
        db += "<a class='small-link' href='/edit/"
        db += str(i)
        db += "'>Edit</a> "
        db += "<a class='small-link' href='/mark_sold/"
        db += str(i)
        db += "'>Mark Sold</a>"
    else:
        db = ""
    h = "<div class='card'>"
    h += img
    h += "<h2>"
    h += it.get('type', '')
    h += " - "
    h += it.get('item', '')
    h += "</h2>"
    h += "<p>"
    h += it.get('farmer', '')
    h += " | "
    h += it.get('location', '')
    h += " | "
    h += it.get('country', '')
    h += " | "
    h += st
    h += "</p>"
    h += "<p>Rating: "
    h += str(it.get('rating_avg', 'New'))
    h += " | Grade: "
    h += it.get('grade', '')
    h += " | Harvest: "
    h += it.get('harvest', '')
    h += "</p>"
    h += "<p>"
    h += it.get('details', '')
    h += "</p>"
    h += "<p class='price'>Qty: "
    h += it.get('qty', '')
    h += " "
    h += it.get('unit', 'Kg')
    h += " | Price: "
    h += cur
    h += " "
    h += it.get('price', '')
    h += "</p>"
    h += con
    h += ob
    h += db
    h += "<a class='report' href='/report/"
    h += str(i)
    h += "'>Report If Fake</a></div>"
    return h
@app.route('/lang/<lg>')
def set_lang(lg):
    session['lang'] = lg
    return redirect('/')
@app.route('/')
def home():
    if session.get('lang') != 'sw':
        l = "<a class='lang' href='/lang/sw'>SW | EN</a>"
    else:
        l = "<a class='lang' href='/lang/en'>EN | SW</a>"
    h = STYLE
    h += "<div style='position:relative'>"
    h += l
    h += "<div class='header'>"
    h += "<img class='owner-photo' src=' static/IMG-20261218-WA7214.jpg'>"
    h += "<h1>FARMERLINK</h1>"
    h += "<p>Global Marketplace - Farmers and<br>Buyers Worldwide</p>"
    h += "<p style='font-size:26px'>By Developer - Webuye, Bungoma, Kenya</p>"
    h += "<span class='badge'>SAFETY FIRST</span></div></div>"
    h += "<div class='wrap'>"
    h += "<div class='safety'><h2>Your Safety Matters</h2>"
    h += "<p>Trade safely. Verify buyers and farmers.<br>Meet in safe public places.</p></div>"
    h += "<div class='card' style='text-align:center'>"
    h += "<h2>"
    h += T('welcome')
    h += "</h2>"
    h += "<p>Choose how you want to use FarmerLink to continue.</p>"
    h += "<a class='btn' href='/login-page'>"
    h += T('farmer')
    h += "<br><span style='font-size:22px'>Sell crops, products and more</span></a>"
    h += "<a class='btn btn-outline' href='/market'>"
    h += T('buyer')
    h += "<br><span style='font-size:22px'>Find fresh produce and connect</span></a>"
    h += "</div>"
    h += "<div class='features'><div>Fresh Produce</div><div>Trusted Trade</div><div>Worldwide Reach</div></div>"
    h += "<p style='text-align:center'><a href='/privacy'>Privacy and Terms</a></p></div>"
    h += "<div class='bottomnav'><a class='active' href='/'>Home</a><a href='/market'>Market</a><a href='/my_orders'>Chats</a><a href='/login-page'>Profile</a></div>"
    return render_template_string(h)
@app.route('/login-page')
def lp():
    o = ""
    for c in C:
        o += "<option>"
        o += c
        o += "</option>"
    h = STYLE
    h += "<div class='header'><h1>Farmer Login</h1><p>Secure - PIN is Private</p></div>"
    h += "<div class='wrap'><div class='card'>"
    h += "<form action='/login' method='post'>"
    h += "<label>Name</label><input name='name' required>"
    h += "<label>Phone +254...</label><input name='phone' required>"
    h += "<label>Country</label><select name='country'>"
    h += o
    h += "</select>"
    h += "<label>Location</label><input name='location' required>"
    h += "<label>PIN</label><input name='pin' type='password' required>"
    h += "<button>CONTINUE</button></form></div></div>"
    return render_template_string(h)
@app.route('/login', methods=['POST'])
def login():
    f = request.form
    u = load(USERS)
    ex = [x for x in u if x['phone'] == f['phone']]
    if ex and ex[0]['pin'] != hp(f['pin']):
        h = STYLE
        h += "<div class='wrap'><div class='card'><h2>Wrong PIN</h2>"
        h += "<a class='btn' href='/login-page'>Try Again</a></div></div>"
        return render_template_string(h)
    if not ex:
        nu = {}
        nu['name'] = f['name']
        nu['phone'] = f['phone']
        nu['location'] = f['location']
        nu['country'] = f['country']
        nu['pin'] = hp(f['pin'])
        u.append(nu)
        save(USERS, u)
    session['temp'] = {}
    session['temp']['name'] = f['name']
    session['temp']['phone'] = f['phone']
    session['temp']['location'] = f['location']
    session['temp']['country'] = f['country']
    otp = str(random.randint(1000, 9999))
    session['otp'] = otp
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Enter OTP Code</h2>"
    h += "<p>DEMO OTP: <b style='font-size:40px;color:green'>"
    h += otp
    h += "</b></p>"
    h += "<p class='small'>In real app this comes by SMS.</p>"
    h += "<form action='/verify_otp' method='post'>"
    h += "<input name='otp' required><button>VERIFY OTP</button></form></div></div>"
    return render_template_string(h)
@app.route('/verify_otp', methods=['POST'])
def vo():
    if request.form.get('otp') != session.get('otp'):
        h = STYLE
        h += "<div class='wrap'><div class='card'><h2>Wrong OTP</h2>"
        h += "<a class='btn' href='/login-page'>Try Again</a></div></div>"
        return render_template_string(h)
    session['user'] = session.get('temp')
    return redirect('/dashboard')
@app.route('/dashboard')
def dash():
    if 'user' not in session:
        return redirect('/login-page')
    u = session['user']
    items = load(DB)
    my = [x for x in items if x['phone'] == u['phone']]
    cards = ""
    for it in items:
        idx = items.index(it)
        can = it['phone'] == u['phone']
        cards += card(it, idx, can, False)
    if not cards:
        cards = "<p>No listings yet.</p>"
    h = STYLE
    h += "<div class='header'><h1>Welcome, "
    h += u['name']
    h += "!</h1>"
    h += "<p>"
    h += u['country']
    h += " | "
    h += u['location']
    h += "</p>"
    h += "<p>My Listings: "
    h += str(len(my))
    h += "</p></div>"
    h += "<div class='wrap'><div class='card'><h2>Add Crop To Sell</h2>"
    h += "<form action='/add' method='post' enctype='multipart/form-data'>"
    h += "<label>Type</label><select name='type'><option>Crop</option><option>Animals</option><option>Seeds</option></select>"
    h += "<label>Name</label><input name='item' required>"
    h += "<label>Details</label><textarea name='details'></textarea>"
    h += "<label>Qty</label><input name='qty' required>"
    h += "<label>Unit</label><select name='unit'><option>Kg</option><option>90 kg bag</option><option>50 kg bag</option><option>Crate</option><option>Bunch</option></select>"
    h += "<label>Grade</label><select name='grade'><option>Grade 1 - Best</option><option>Grade 2 - Good</option><option>Grade 3 - Fair</option></select>"
    h += "<label>Harvest Date</label><input name='harvest' type='date'>"
    h += "<label>Price</label><input name='price' type='number' required>"
    h += "<label>Photo</label><input type='file' name='photo' accept='image/*'>"
    h += "<button>ADD FOR SALE</button></form></div>"
    h += "<h2>Global Market</h2>"
    h += cards
    h += "<a class='btn btn-blue' href='/market'>VIEW MARKET</a>"
    h += "<a class='btn btn-yellow' href='/my_orders'>MY ORDERS</a>"
    h += "<a class='btn del' href='/logout'>LOG OUT</a></div>"
    h += nav('h')
    return render_template_string(h)
@app.route('/market')
def market():
    q = request.args.get('search', '').lower()
    items = [x for x in load(DB) if x.get('status2') != 'Sold']
    if q:
        items = [x for x in items if q in (x.get('item', '') + x.get('location', '') + x.get('country', '') + x.get('farmer', '')).lower()]
    full = load(DB)
    cards = ""
    for it in items:
        idx = full.index(it)
        cards += card(it, idx, False, True)
    if not cards:
        cards = "<p>No products found.</p>"
    h = STYLE
    h += "<div class='header'><h1>"
    h += T('market')
    h += "</h1><p>Buy From Farmers Anywhere</p></div>"
    h += "<div class='wrap'>"
    h += "<form method='get' action='/market'>"
    h += "<input name='search' placeholder='Search...'>"
    h += "<button>"
    h += T('search')
    h += "</button></form>"
    h += cards
    h += "<a class='btn' href='/login-page'>I AM A FARMER</a>"
    h += "<a class='btn btn-blue' href='/'>HOME</a></div>"
    h += nav('m')
    return render_template_string(h)
@app.route('/order/<int:i>')
def op(i):
    items = load(DB)
    if not (0 <= i < len(items)):
        return redirect('/market')
    it = items[i]
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Order "
    h += it.get('item', '')
    h += "</h2>"
    h += "<p>From "
    h += it.get('farmer', '')
    h += " - "
    h += it.get('price', '')
    h += " per "
    
@app.route('/place_order/<int:i>', methods=['POST'])
def po(i):
    o = load(ORDERS)
    no = {}
    no['listing_id'] = i
    no['buyer_name'] = request.form.get('buyer_name', '')
    no['buyer_phone'] = request.form.get('buyer_phone', '')
    no['qty'] = request.form.get('want_qty', '')
    no['status'] = 'Pending'
    no['paid'] = 'Not Paid'
    no['rating'] = 0
    o.append(no)
    save(ORDERS, o)
    a = load(ORDERS)
    if a and a[-1].get('id') is not None:
        oid = a[-1]['id']
    else:
        oid = len(a) - 1
    return redirect('/pay/' + str(oid))
@app.route('/pay/<int:oid>')
def pay(oid):
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Pay with M-Pesa</h2>"
    h += "<p>DEMO M-Pesa - Paybill 522522 | Account FARMERLINK | Till 123456</p>"
    h += "<a class='btn' href='/mark_paid/"
    h += str(oid)
    h += "'>I HAVE PAID WITH M-PESA</a>"
    h += "<a class='btn btn-blue' href='/my_orders'>Skip - Pay Cash</a></div></div>"
    return render_template_string(h)
@app.route('/mark_paid/<int:oid>')
def mp(oid):
    o = load(ORDERS)
    for x in o:
        if str(x.get('id')) == str(oid) or o.index(x) == oid:
            x['paid'] = 'Paid via M-Pesa'
    save(ORDERS, o)
    return redirect('/my_orders')
@app.route('/my_orders')
@app.route('/chats')
@app.route('/chat')
@app.route('/orders')
def mo():
    o = load(ORDERS)
    items = load(DB)
    h = STYLE
    h += "<div class='header'><h1>MY ORDERS</h1><p>Track - Pending / Accepted / Completed</p></div><div class='wrap'>"
    if not o:
        h += "<div class='card'><p>No orders yet.</p></div>"
    for idx, x in enumerate(o):
        if 0 <= x['listing_id'] < len(items):
            nm = items[x['listing_id']].get('item', '?')
        else:
            nm = "?"
        if x.get('id') is not None:
            oid = x.get('id')
        else:
            oid = idx
        h += "<div class='card'><h2>Order: "
        h += nm
        h += "</h2>"
        h += "<p>Buyer: "
        h += x['buyer_name']
        h += " | Qty: "
        h += x['qty']
        h += "</p>"
        h += "<p>Status: <b>"
        h += x['status']
        h += "</b> | Payment: <b>"
        h += x['paid']
        h += "</b></p>"
        h += "<a class='btn' href='/update_order/"
        h += str(oid)
        h += "/Accepted'>Accept</a>"
        h += "<a class='btn btn-blue' href='/update_order/"
        h += str(oid)
        h += "/Completed'>Completed</a>"
        h += "<a class='small-link' href='/update_order/"
        h += str(oid)
        h += "/Cancelled'>Cancel</a> "
        h += "<a class='small-link' href='/rate/"
        h += str(oid)
        h += "'>Rate Farmer</a></div>"
    h += "<a class='btn' href='/market'>Back To Market</a></div>"
    h += nav('o')
    return render_template_string(h)
@app.route('/update_order/<int:oid>/<st>')
def uo(oid, st):
    o = load(ORDERS)
    for x in o:
        if str(x.get('id')) == str(oid) or o.index(x) == oid:
            x['status'] = st
    save(ORDERS, o)
    return redirect('/my_orders')
@app.route('/rate/<int:oid>', methods=['GET', 'POST'])
def rate(oid):
    if request.method == 'POST':
        o = load(ORDERS)
        for x in o:
            if str(x.get('id')) == str(oid) or o.index(x) == oid:
                x['rating'] = int(request.form.get('stars', '5'))
                x['status'] = 'Completed'
        save(ORDERS, o)
        return redirect('/my_orders')
    h = STYLE
    h += "<div class='wrap'>"
    h += "<div class='card'><h2>Rate Farmer</h2>"
    h += "<form method='post'>"
    h += "<select name='stars'>"
    h += "<option>5</option>"
    h += "<option>4</option>"
    h += "<option>3</option>"
    h += "<option>2</option>"
    h += "<option>1</option>"
    h += "</select>"
    h += "<button>SUBMIT RATING</button>"
    h += "</form></div></div>"
    return render_template_string(h)
@app.route('/add', methods=['POST'])
def add():
    if 'user' not in session:
        return redirect('/login-page')
    u = session['user']
    photo = ""
    f = request.files.get('photo')
    if f and f.filename:
        d = f.read()
        if len(d) > 900000:
            h = STYLE
            h += "<div class='wrap'><div class='card'><h2>Photo Too Big!</h2>"
            h += "<a class='btn' href='/dashboard'>Go Back</a></div></div>"
            return render_template_string(h)
        photo = "data:image/jpeg;base64," + base64.b64encode(d).decode()
    if DATABASE_URL:
        c = get_db()
        cur = c.cursor()
        cur.execute("INSERT INTO listings (farmer, phone, location, country, type, item, details, qty, price, photo, unit, status2, harvest, grade) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'Available', %s, %s)", (u['name'], u['phone'], u['location'], u['country'], request.form['type'], request.form['item'], request.form['details'], request.form['qty'], request.form['price'], photo, request.form.get('unit', 'Kg'), request.form.get('harvest', ''), request.form.get('grade', '')))
        c.commit()
        c.close()
    else:
        items = load(DB)
        ni = {}
        ni['farmer'] = u['name']
        ni['phone'] = u['phone']
        ni['location'] = u['location']
        ni['country'] = u['country']
        ni['type'] = request.form['type']
        ni['item'] = request.form['item']
        ni['details'] = request.form['details']
        ni['qty'] = request.form['qty']
        ni['price'] = request.form['price']
        ni['photo'] = photo
        ni['unit'] = request.form.get('unit', 'Kg')
        ni['harvest'] = request.form.get('harvest', '')
        ni['grade'] = request.form.get('grade', '')
        ni['status2'] = 'Available'
        ni['rating_avg'] = 'New'
        items.append(ni)
        save(DB, items)
    return redirect('/dashboard')
@app.route('/edit/<int:i>', methods=['GET', 'POST'])
def edit(i):
    if 'user' not in session:
        return redirect('/login-page')
    items = load(DB)
    if not (0 <= i < len(items)) or items[i]['phone'] != session['user']['phone']:
        return redirect('/dashboard')
    it = items[i]
    if request.method == 'POST':
        if not DATABASE_URL:
            it['item'] = request.form['item']
            it['details'] = request.form['details']
            it['qty'] = request.form['qty']
            it['price'] = request.form['price']
            it['unit'] = request.form.get('unit', 'Kg')
            it['harvest'] = request.form.get('harvest', '')
            it['grade'] = request.form.get('grade', '')
            save(DB, items)
        else:
            c = get_db()
            cur = c.cursor()
            cur.execute("UPDATE listings SET item = %s, details = %s, qty = %s, price = %s, unit = %s, harvest = %s, grade = %s WHERE id = %s", (request.form['item'], request.form['details'], request.form['qty'], request.form['price'], request.form.get('unit', 'Kg'), request.form.get('harvest', ''), request.form.get('grade', ''), it['_db_id']))
            c.commit()
            c.close()
        return redirect('/dashboard')
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Edit "
    h += it.get('item', '')
    h += "</h2>"
    h += "<form method='post'>"
    h += "<input name='item' value='"
    h += it.get('item', '')
    h += "' required>"
    h += "<textarea name='details'>"
    h += it.get('details', '')
    h += "</textarea>"
    h += "<input name='qty' value='"
    h += it.get('qty', '')
    h += "' required>"
    h += "<input name='price' value='"
    h += it.get('price', '')
    h += "' required>"
    h += "<input name='harvest' type='date' value='"
    h += it.get('harvest', '')
    h += "'>"
    h += "<input name='grade' value='"
    h += it.get('grade', '')
    h += "'>"
    h += "<button>SAVE</button></form></div></div>"
    return render_template_string(h)
@app.route('/mark_sold/<int:i>')
def ms(i):
    items = load(DB)
    if 0 <= i < len(items) and items[i]['phone'] == session['user']['phone']:
        if not DATABASE_URL:
            items[i]['status2'] = 'Sold'
            save(DB, items)
        else:
            c = get_db()
            cur = c.cursor()
            cur.execute("UPDATE listings SET status2 = 'Sold' WHERE id = %s", (items[i]['_db_id'],))
            c.commit()
            c.close()
    return redirect('/dashboard')
@app.route('/delete/<int:i>')
def dl(i):
    items = load(DB)
    if 0 <= i < len(items) and items[i]['phone'] == session['user']['phone']:
        if not DATABASE_URL:
            del items[i]
            save(DB, items)
        else:
            c = get_db()
            cur = c.cursor()
            cur.execute("DELETE FROM listings WHERE id = %s", (items[i]['_db_id'],))
            c.commit()
            c.close()
    return redirect('/dashboard')
@app.route('/report/<int:i>')
def rep(i):
    reps = load(REPORTS)
    reps.append({'idx': i})
    save(REPORTS, reps)
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Thank You - Report Received</h2>"
    h += "<a class='btn' href='/market'>Back To Market</a></div></div>"
    return render_template_string(h)
@app.route('/privacy')
def priv():
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Privacy - FarmerLink</h2>"
    h += "<p>We do not sell your data. We do not show your PIN. M-Pesa is demo until Daraja keys added.</p>"
    h += "<p>Developer, Webuye, Bungoma, Kenya</p>"
    h += "<a class='btn' href='/'>Back Home</a></div></div>"
    return render_template_string(h)
@app.route('/logout')
def lo():
    session.clear()
    return redirect('/')
@app.route('/track/<int:oid>')
def track(oid):
    o = load(ORDERS)
    for x in o:
        if str(x.get('id')) == str(oid) or o.index(x) == oid:
            h = STYLE
            h += "<div class='wrap'><div class='card'><h2>Order Tracker</h2>"
            h += "<p>Status: <b>"
            h += x['status']
            h += "</b></p>"
            h += "<p>Payment: <b>"
            h += x['paid']
            h += "</b></p>"
            h += "<a class='btn' href='/my_orders'>Back To Chats</a></div></div>"
            return render_template_string(h)
    return redirect('/my_orders')
@app.route('/stats')
def stats():
    u = load(USERS)
    o = load(ORDERS)
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>FarmerLink Stats</h2>"
    h += "<p>People Logged In: <b>"
    h += str(len(u))
    h += "</b></p>"
    h += "<p>Total Orders: <b>"
    h += str(len(o))
    h += "</b></p>"
    h += "<a class='btn' href='/'>Back Home</a></div></div>"
    return render_template_string(h)
@app.route('/subscribe/<int:i>')
def sub(i):
    s = load(SUBS)
    s.append({'idx': i})
    save(SUBS, s)
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Subscribed!</h2>"
    h += "<p>Your product will stay on top for long time.</p>"
    h += "<p>DEMO - Pay Ksh 100 via M-Pesa Till 123456</p>"
    h += "<a class='btn' href='/market'>Back To Market</a></div></div>"
    return render_template_string(h)
@app.route('/ai_help', methods=['GET', 'POST'])
def ai_help():
    ans = ""
    if request.method == 'POST':
        q = request.form.get('q', '').lower()
        if 'price' in q or 'bei' in q:
            ans = "Check Market price. Do not sell too cheap. Ask 3 buyers first."
        elif 'disease' in q or 'ugonjwa' in q:
            ans = "Remove sick leaves. Spray early morning. Ask agrovet near you."
        elif 'rain' in q or 'mvua' in q:
            ans = "Plant after first good rain. Keep soil covered with mulch."
        elif 'market' in q or 'soko' in q:
            ans = "Post your product with clear photo, qty, grade and price."
        else:
            ans = "Hello farmer. Tell me your crop, your location, and your problem. I will help you sell and farm better."
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>AI Farmer Helper</h2>"
    h += "<p>"
    h += ans
    h += "</p>"
    h += "<form method='post'>"
    h += "<input name='q' placeholder='Ask AI - e.g. maize price?' required>"
    h += "<button>ASK AI</button></form>"
    h += "<a class='btn btn-blue' href='/market'>Back To Market</a></div></div>"
    return render_template_string(h)
if __name__ == '__main__':
    app.run(host='0.0.0.0', port=10000)

@app.route('/order/<int:i>')
def op2(i):
    items = load(DB)
    if not (0 <= i < len(items)):
        return redirect('/market')
    it = items[i]
    h = STYLE
    h += "<div class='wrap'><div class='card'><h2>Order "
    h += it.get('item', '')
    h += "</h2>"
    h += "<p>From "
    h += it.get('farmer', '')
    h += " - "
    h += it.get('price', '')
    h += " per "
    h += it.get('unit', 'Kg')
    h += "</p>"
    h += "<form method='post' action='/place_order/"
    h += str(i)
    h += "'>"
    h += "<label>Your Name</label><input name='buyer_name' required>"
    h += "<label>Your Phone</label><input name='buyer_phone' required>"
    h += "<label>How many?</label><input name='want_qty' required>"
    h += "<label>Payment Option</label>"
    h += "<select name='pay_opt'>"
    h += "<option>Pay Before Delivery - M-Pesa</option>"
    h += "<option>Pay On Delivery - Cash</option>"
    h += "</select>"
    h += "<button>PLACE ORDER</button></form>"
    h += "<a class='btn btn-blue' href='/market'>Back To Market</a>"
    h += "</div></div>"
    return render_template_string(h)
@app.route('/place_order/<int:i>', methods=['POST'])
def po2(i):
    o = load(ORDERS)
    pay_opt = request.form.get('pay_opt', '')
    if 'Before' in pay_opt:
        paid_txt = 'Pay Before - M-Pesa Pending'
        go_pay = True
    else:
        paid_txt = 'Pay On Delivery - Cash'
        go_pay = False
    no = {}
    no['listing_id'] = i
    no['buyer_name'] = request.form.get('buyer_name', '')
    no['buyer_phone'] = request.form.get('buyer_phone', '')
    no['qty'] = request.form.get('want_qty', '')
    no['status'] = 'Pending'
    no['paid'] = paid_txt
    no['rating'] = 0
    o.append(no)
    save(ORDERS, o)
    a = load(ORDERS)
    if a and a[-1].get('id') is not None:
        oid = a[-1]['id']
    else:
        oid = len(a) - 1
    if go_pay:
        return redirect('/pay/' + str(oid))
    return redirect('/my_orders')

# ===== FIX ORDER - PASTE BELOW MAIN =====
@app.route('/order/<int:pid>', methods=['GET', 'POST'])
def order_fixed(pid):
    # find product
    p = None
    try:
        for x in products:
            if int(x.get('id', 0)) == int(pid):
                p = x
                break
    except:
        p = None

    if not p:
        return "<h2>Product not found</h2><a href='/market'>Back to Market</a>"

    if request.method == 'POST':
        name = request.form.get('name', '').strip()
        phone = request.form.get('phone', '').strip()
        qty = request.form.get('qty', '1').strip()
        if not name or not phone:
            return "<h2>Please fill Name and Phone</h2><a href=''>Go Back</a>"
        try:
            orders.append({'product': p.get('name'), 'buyer': name, 'phone': phone, 'qty': qty})
        except:
            pass
        return f"<h2>Order Received!</h2><p>{qty} x {p.get('name')} ordered by {name} ({phone})</p><p>Farmer will call you.</p><a href='/market'>Back to Market</a>"

    # GET - show form
    return f"""
    <h2>Order {p.get('name')}</h2>
    <p>Price: {p.get('price')}</p>
    <form method='POST'>
    Your Name: <br><input name='name' required><br><br>
    Phone: <br><input name='phone' required><br><br>
    Qty: <br><input name='qty' value='1' required><br><br>
    <button type='submit'>Place Order</button>
    </form>
    <br><a href='/market'>Back</a>
    """


# ============================================================
# FARMERLINK - FREE NOTIFICATIONS (JUMIA STYLE) - PASTE AT BOTTOM
# ============================================================
import json as _json
import os as _os
from datetime import datetime as _datetime

_NOTIFS_FILE = "notifications.json"
_USERS_FILE = "users.json"

def _load_json(_file, _default):
    if _os.path.exists(_file):
        try:
            with open(_file) as _f:
                return _json.load(_f)
        except:
            return _default
    return _default

def _save_json(_file, _data):
    with open(_file, "w") as _f:
        _json.dump(_data, _f)

def add_notification(phone, title, message, type="info"):
    notifs = _load_json(_NOTIFS_FILE, [])
    notifs.insert(0, {
        "phone": str(phone),
        "title": title,
        "message": message,
        "type": type,
        "date": _datetime.now().strftime("%d %b, %I:%M %p"),
        "read": False
    })
    _save_json(_NOTIFS_FILE, notifs)

def add_notification_to_all(title, message, type="info"):
    users = _load_json(_USERS_FILE, [])
    # If no users saved yet, still save one for "all" so bell shows
    if not users:
        add_notification("all", title, message, type)
        return
    for u in users:
        # u can be dict or string
        if isinstance(u, dict):
            ph = u.get("phone", "all")
        else:
            ph = str(u)
        add_notification(ph, title, message, type)

def save_new_farmer(name, phone, location=""):
    """Call this when a farmer joins. It saves them forever + sends welcome + reminder."""
    users = _load_json(_USERS_FILE, [])
    # Don't save same phone twice
    for u in users:
        if isinstance(u, dict) and str(u.get("phone")) == str(phone):
            return users
    users.append({"name": name, "phone": str(phone), "location": location})
    _save_json(_USERS_FILE, users)
    # 1. Congrats Welcome
    add_notification(str(phone), "🎉 Welcome to FarmerLink!", f"Congrats {name}! You are now a member of FarmerLink. Post your crop today and start selling.", "welcome")
    # 2. Encourage to post
    add_notification(str(phone), "🌱 Post Your Crop", "Reminder: Post your crop now. Buyers near you are waiting for fresh produce.", "reminder")
    # 3. Encouragement
    add_notification(str(phone), "💪 Keep Going!", "Farmers who post every week sell 3x more. You can do it!", "encourage")
    return users

def get_unread_count(phone="all"):
    notifs = _load_json(_NOTIFS_FILE, [])
    count = 0
    for n in notifs:
        if n.get("read") == False and (n.get("phone") == "all" or str(n.get("phone")) == str(phone)):
            count += 1
    return count

# ===== PAGE 1: SEE NOTIFICATIONS - LIKE JUMIA =====
@app.route("/notifications")
def notifications_page():
    notifs = _load_json(_NOTIFS_FILE, [])
    # Mark all as read when opened
    for n in notifs:
        n["read"] = True
    _save_json(_NOTIFS_FILE, notifs)
    return render_template("notifications.html", notifications=notifs, count=0)

# ===== PAGE 2: ADMIN SEND TO ALL FARMERS =====
@app.route("/admin/notify", methods=["GET", "POST"])
def admin_notify_page():
    if request.method == "POST":
        title = request.form.get("title")
        message = request.form.get("message")
        add_notification_to_all(title, message, "admin")
        return "<div style='font-family:Arial;padding:30px;text-align:center'><h2>✅ Sent to all farmers!</h2><br><a href=\"/admin/notify\">Send Another</a> | <a href=\"/\">Home</a> | <a href=\"/notifications\">See Notifications</a></div>"
    return """
    <div style="font-family:Arial;padding:20px;max-width:500px;margin:auto">
    <h2>📢 Send To All Farmers</h2>
    <p style="color:#666">This goes to all farmers who joined and those who will join.</p>
    <form method="POST">
    <p>Title:</p><input name="title" style="width:100%;padding:12px;border-radius:10px;border:1px solid #ccc" placeholder="e.g. Tomato Price Up!" required><br><br>
    <p>Message:</p><textarea name="message" style="width:100%;padding:12px;border-radius:10px;border:1px solid #ccc;height:100px" placeholder="Type your message..." required></textarea><br><br>
    <button style="background:#1a9a3d;color:white;border:none;padding:14px;width:100%;border-radius:999px;font-weight:700;font-size:16px">Send To All Farmers</button>
    </form>
    <br><a href="/">← Back Home</a>
    </div>
    """

# ===== PAGE 3: TEST - Simulate a new farmer joining =====
@app.route("/test-join")
def test_join_page():
    save_new_farmer("Test Farmer", "0700000000", "Kiambu")
    return "<div style='font-family:Arial;padding:30px;text-align:center'><h2>✅ Test Farmer Saved!</h2><p>Welcome + Reminder + Encouragement sent.</p><br><a href='/notifications'>See Notifications 🔔</a> | <a href='/'>Home</a></div>"

# ===== PAGE 4: REMINDER TO ALL WHO HAVE NOT POSTED =====
@app.route("/admin/remind-post")
def admin_remind_post_page():
    users = _load_json(_USERS_FILE, [])
    for u in users:
        if isinstance(u, dict):
            add_notification(str(u.get("phone")), "⏰ Reminder: Post Your Crop", f"Hello {u.get('name','Farmer')}, remind to post your crop today on FarmerLink. Buyers are waiting near you.", "reminder")
    return f"<div style='font-family:Arial;padding:30px;text-align:center'><h2>✅ Reminder sent to {len(users)} farmers!</h2><br><a href='/notifications'>See Notifications</a> | <a href='/'>Home</a></div>"
