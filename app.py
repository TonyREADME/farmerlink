from flask import Flask, request, redirect, session
from flask import render_template_string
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
            out.append({'name': d.get('name') or '', 'phone': d.get('phone') or '', 'location': d.get('location') or '', 'country': d.get('country') or '', 'pin': d.get('pin') or ''})
        return out
    if p == ORDERS:
        cur.execute("SELECT * FROM orders ORDER BY id ASC")
        rows = cur.fetchall()
        c.close()
        out = []
        for r in rows:
            d = dict(r)
            out.append({'id': d.get('id'), 'listing_id': d.get('listing_id'), 'buyer_name': d.get('buyer_name') or '', 'buyer_phone': d.get('buyer_phone') or '', 'qty': d.get('qty') or '', 'status': d.get('status') or 'Pending', 'paid': d.get('paid') or 'Not Paid', 'rating': d.get('rating') or 0})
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
        d = {'welcome': 'Karibu! Wewe Ni Nani?', 'farmer': 'MIMI NI MKULIMA', 'buyer': 'MIMI NI MNUNUZI', 'safety': 'Kaa Salama - Soma Hii!', 'market': 'SOKO LA KIMATAIFA', 'search': 'TAFUTA'}
    else:
        d = {'welcome': 'Welcome! Who Are You?', 'farmer': 'I AM A FARMER', 'buyer': 'I AM A BUYER', 'safety': 'Stay Safe - Read This!', 'market': 'GLOBAL MARKET', 'search': 'SEARCH'}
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
        con += "<a class='call' href='tel:" + it.get('phone', '') + "'>CALL</a>"
        con += "<a class='wa' href='https://wa.me/" + ph + "'>WHATSAPP</a>"
        con += "<a class='sms' href='sms:" + it.get('phone', '') + "'>SMS</a></div>"
    if sold or not order:
        ob = ""
    else:
        ob = "<a class='btn' href='/order/" + str(i) + "'>ORDER NOW</a>"
    if can:
        db = "<a class='btn del' href='/delete/" + str(i) + "'>DELETE</a>"
        db += "<a class='small-link' href='/edit/" + str(i) + "'>Edit</a> "
        db += "<a class='small-link' href='/mark_sold/" + str(i) + "'>Mark Sold</a>"
    else:
        db = ""
    h = "<div class='card'>" + img
    h += "<h2>" + it.get('type', '') + " - " + it.get('item', '') + "</h2>"
    h += "<p>" + it.get('farmer', '') + " | " + it.get('location', '') + " | " + it.get('country', '') + " | " + st + "</p>"
    h += "<p>Rating: " + str(it.get('rating_avg', 'New')) + " | Grade: " + it.get('grade', '') + " | Harvest: " + it.get('harvest', '') + "</p>"
    h += "<p>" + it.get('details', '') + "</p>"
    h += "<p class='price'>Qty: " + it.get('qty', '') + " " + it.get('unit', 'Kg') + " | Price: " + cur + " " + it.get('price', '') + "</p>"
    h += con + ob + db
    h += "<a class='report' href='/report/" + str(i) + "'>Report If Fake</a></div>"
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
    h = STYLE + "<div style='position:relative'>" + l
    h += "<div class='header'>"
    h += "<img class='owner-photo' src='/static/uploads/tonny.jpg'>"
    h += "<h1>FARMERLINK</h1>"
    h += "<p>Global Marketplace - Farmers and<br>Buyers Worldwide</p>"
    h += "<p style='font-size:26px'>By Developer - Webuye, Bungoma, Kenya</p>"
    h += "<span class='badge'>SAFETY FIRST</span></div></div>"
    h += "<div class='wrap'>"
    h += "<div class='safety'><h2>Your Safety Matters</h2>"
    h += "<p>Trade safely. Verify buyers and farmers.<br>Meet in safe public places.</p></div>"
    h += "<div class='card' style='text-align:center'>"
    h += "<h2>" + T('welcome') + "</h2>"
    h += "<p>Choose how you want to use FarmerLink to continue.</p>"
    h += "<a class='btn' href='/login-page'>" + T('farmer') + "<br><span style='font-size:22px'>Sell crops, products and more</span></a>"
    h += "<a class='btn btn-outline' href='/market'>" + T('buyer') + "<br><span style='font-size:22px'>Find fresh produce and connect</span></a>"
    h += "</div>"
    h += "<div class='features'><div>Fresh Produce</div><div>Trusted Trade</div><div>Worldwide Reach</div></div>"
    h += "<p style='text-align:center'><a href='/privacy'>Privacy and Terms</a></p></div>"
    h += "<div class='bottomnav'><a class='active' href='/'>Home</a><a href='/market'>Market</a><a href='/my_orders'>Chats</a><a href='/login-page'>Profile</a></div>"
    return render_template_string(h)
@app.route('/login-page')
def lp():
    o = ""
    for c in C:
        o += "<option>" + c + "</option>"
    h = STYLE + "<div class='header'><h1>Farmer Login</h1><p>Secure - PIN is Private</p></div>"
    h += "<div class='wrap'><div class='card'>"
    h += "<form action='/login' method='post'>"
    h += "<label>Name</label><input name='name' required>"
    h += "<label>Phone +254...</label><input name='phone' required>"
    h += "<label>Country</label><select name='country'>" + o + "</select>"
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
        h = STYLE + "<div class='wrap'><div class='card'><h2>Wrong PIN</h2>"
        h += "<a class='btn' href='/login-page'>Try Again</a></div></div>"
        return render_template_string(h)
    if not ex:
        u.append({'name': f['name'], 'phone': f['phone'], 'location': f['location'], 'country': f['country'], 'pin': hp(f['pin'])})
        save(USERS, u)
    session['temp'] = {'name': f['name'], 'phone': f['phone'], 'location': f['location'], 'country': f['country']}
    otp = str(random.randint(1000, 9999))
    session['otp'] = otp
    h = STYLE + "<div class='wrap'><div class='card'><h2>Enter OTP Code</h2>"
    h += "<p>DEMO OTP: <b style='font-size:40px;color:green'>" + otp + "</b></p>"
    h += "<p class='small'>In real app this comes by SMS.</p>"
    h += "<form action='/verify_otp' method='post'><input name='otp' required><button>VERIFY OTP</button></form></div></div>"
    return render_template_string(h)
@app.route('/verify_otp', methods=['POST'])
def vo():
    if request.form.get('otp') != session.get('otp'):
        h = STYLE + "<div class='wrap'><div class='card'><h2>Wrong OTP</h2>"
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
    h = STYLE + "<div class='header'><h1>Welcome, " + u['name'] + "!</h1>"
    h += "<p>" + u['country'] + " | " + u['location'] + "</p>"
    h += "<p>My Listings: " + str(len(my)) + "</p></div>"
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
    h += "<h2>Global Market</h2>" + cards
    h += "<a class='btn btn-blue' href='/market'>VIEW MARKET</a>"
    h += "<a class='btn btn-yellow' href='/my_orders'>MY ORDERS</a>"
    h += "<a class='btn del' href='/logout'>LOG OUT</a></div>" + nav('h')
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
    h = STYLE + "<div class='header'><h1>" + T('market') + "</h1><p>Buy From Farmers Anywhere</p></div>"
    h += "<div class='wrap'><form method='get' action='/market'><input name='search' placeholder='Search...'><button>" + T('search') + "</button></form>"
    h += cards
    h += "<a class='btn' href='/login-page'>I AM A FARMER</a>"
    h += "<a class='btn btn-blue' href='/'>HOME</a></div>" + nav('m')
    return render_template_string(h)
@app.route('/order/<int:i>')
def op(i):
    items = load(DB)
    if not (0 <= i < len(items)):
        return redirect('/market')
    it = items[i]
    h = STYLE + "<div class='wrap'><div class='card'><h2>Order " + it.get('item', '') + "</h2>"
    h += "<p>From " + it.get('farmer', '') + " - " + it.get('price', '') + " per " + it.get('unit', 'Kg') + "</p>"
    h += "<form method='post' action='/place_order/" + str(i) + "'>"
    h += "<label>Your Name</label><input name='buyer_name' required>"
    h += "<label>Your Phone</label><input name='buyer_phone' required>"
    h += "<label>How many?</label><input name='want_qty' required>"
    h += "<button>PLACE ORDER</button></form></div></div>"
    return render_template_string(h)
@app.route('/place_order/<int:i>', methods=['POST'])
def po(i):
    o = load(ORDERS)
    o.append({'listing_id': i, 'buyer_name': request.form.get('buyer_name', ''), 'buyer_phone': request.form.get('buyer_phone', ''), 'qty': request.form.get('want_qty', ''), 'status': 'Pending', 'paid': 'Not Paid', 'rating': 0})
    save(ORDERS, o)
    a = load(ORDERS)
    if a and a[-1].get('id') is not None:
        oid = a[-1]['id']
    else:
        oid = len(a) - 1
    return redirect('/pay/' + str(oid))
@app.route('/pay/<int:oid>')
def pay(oid):
    h = STYLE + "<div class='wrap'><div class='card'><h2>Pay with M-Pesa</h2>"
    h += "<p>DEMO M-Pesa - Paybill 522522 | Account FARMERLINK | Till 123456</p>"
    h += "<a class='btn' href='/mark_paid/" + str(oid) + "'>I HAVE PAID WITH M-PESA</a>"
    h += "
