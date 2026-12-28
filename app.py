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
    items = load(DB)[-6:]
    cards = ""
    for idx, it in enumerate(items):
        photo = it.get('photo','')
                if photo.startswith('data:'):
            photo = ''
        elif photo and not photo.startswith('http'):
            photo = '/' + photo
        if not photo:
            photo = 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=400'
        cur = CUR.get(it.get('country','Kenya'),'KES')
        cards += "<div class='pcard'><img src='" + photo + "'><div class='pinfo'><div class='prow'><b>" + it.get('item','') + "</b><span class='fresh'>Fresh</span></div><div class='price'>" + cur + " " + it.get('price','') + " <small>per " + it.get('unit','kg') + "</small></div><div>📍 " + it.get('location','') + "</div><div>Farm: " + it.get('farmer','') + "</div><div class='stars'>★★★★★ (" + str(it.get('rating_avg','New')) + ")</div><a class='add' href='/order/" + str(idx) + "'>🛒 Add to Order</a></div></div>"
    if not cards:
        cards = "<div class='pcard'><div class='pinfo'><b>No products yet</b><div>Be the first farmer to post.</div></div></div>"
    h = "<style>body{font-family:Arial;background:#f7f9f3;margin:0;padding-bottom:95px}.top{background:linear-gradient(135deg,#065f1a,#0a9a2a);color:#fff;padding:18px 16px 22px;border-radius:0 0 22px 22px}.trow{display:flex;justify-content:space-between;align-items:center}.logo{font-size:36px;font-weight:900}.logo span{color:#b6e61e}.tag{font-size:17px}.bell{position:relative;font-size:34px;text-decoration:none}.badge{position:absolute;top:-6px;right:-8px;background:#ff7a00;color:#fff;font-size:14px;font-weight:bold;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center}.search{background:#fff;border-radius:14px;padding:8px;margin-top:16px;display:flex}.search input{flex:1;border:none;font-size:20px;padding:10px;outline:none}.search button{background:#0a9a2a;color:#fff;border:none;padding:12px 18px;border-radius:10px;font-size:20px}.slider{overflow:hidden;margin:12px 0}.track{display:flex;gap:10px;width:max-content;animation:move 25s linear infinite}.track img{width:330px;height:160px;object-fit:cover;border-radius:14px}.ad{min-width:330px;height:160px;border-radius:14px;background:linear-gradient(135deg,#ff7a00,#ffb300);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-size:19px}.ad b{font-size:29px}@keyframes move{from{transform:translateX(0)}to{transform:translateX(-50%)}}.three{display:flex;gap:10px;padding:6px 12px}.three a{flex:1;text-align:center;padding:18px 6px;border-radius:16px;text-decoration:none;font-weight:900;font-size:19px}.shop{background:#0a9a2a;color:#fff}.orders{background:#fff;color:#065f1a;border:2px solid #dfe8dc}.sell{background:#dff2d8;color:#065f1a}.three i{display:block;font-size:36px;font-style:normal;margin-bottom:8px}.head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px 4px}.head b{font-size:29px}.head a{color:#0a9a2a;text-decoration:none;font-weight:bold;font-size:18px}.pslider{overflow:hidden}.ptrack{display:flex;gap:12px;width:max-content;animation:move 35s linear infinite;padding:10px 12px}.pcard{background:#fff;border-radius:18px;padding:10px;display:flex;gap:12px;min-width:92vw;max-width:92vw;box-shadow:0 2px 10px #0001}.pcard img{width:42%;height:190px;object-fit:cover;border-radius:14px}.pinfo{flex:1;display:flex;flex-direction:column;gap:6px;font-size:18px}.prow{display:flex;justify-content:space-between}.prow b{font-size:26px}.fresh{background:#0a9a2a;color:#fff;padding:5px 12px;border-radius:8px;font-size:15px;height:fit-content}.price{color:#0a9a2a;font-weight:900;font-size:27px}.price small{color:#333;font-size:17px}.stars{color:#0a9a2a}.add{margin-top:auto;background:#0a9a2a;color:#fff;text-align:center;padding:13px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:19px}.bottomnav{position:fixed;bottom:0;left:0;right:0;background:#fff;display:flex;justify-content:space-around;padding:10px 0 14px;border-top:1px solid #ddd;z-index:99}.bottomnav a{text-decoration:none;color:#444;font-size:16px;text-align:center}.bottomnav a i{display:block;font-size:28px;font-style:normal}.bottomnav a.active{color:#0a9a2a;font-weight:900}</style>"
    h += "<div class='top'><div class='trow'><div><div class='logo'>🌿 Farmer<span>Link</span></div><div class='tag'>Fresh from Kenyan Farms</div></div><a class='bell' href='/notifications'>🔔<span class='badge'>3</span></a></div>"
    h += "<div class='search'><form action='/market' method='get' style='display:flex;flex:1'><input name='search' placeholder='Search fresh produce'><button>⚙️</button></form></div></div>"
    h += "<div class='slider'><div class='track'><img src='https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=700'><div class='ad'><b>YOUR COMPANY HERE</b><span>Advertise to Farmers</span></div><img src='https://images.unsplash.com/photo-1542838132-92c53300491e?w=700'><img src='https://images.unsplash.com/photo-1560493676-04071c5f467b?w=700'><img src='https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=700'><div class='ad'><b>YOUR COMPANY HERE</b><span>Advertise to Farmers</span></div><img src='https://images.unsplash.com/photo-1542838132-92c53300491e?w=700'><img src='https://images.unsplash.com/photo-1560493676-04071c5f467b?w=700'></div></div>"
    h += "<div class='three'><a class='shop' href='/market'><i>🛒</i>Shop Now</a><a class='orders' href='/my_orders'><i>📋</i>My Orders</a><a class='sell' href='/login-page'><i>🌱</i>Sell Produce</a></div>"
    h += "<div class='head'><b>Fresh Near You</b><a href='/market'>See All &gt;</a></div>"
    h += "<div class='pslider'><div class='ptrack'>" + cards + cards + "</div></div>"
    h += "<div class='bottomnav'><a class='active' href='/'><i>🏠</i>Home</a><a href='/market'><i>▦</i>Categories</a><a href='/my_orders'><i>📋</i>My Orders</a><a href='/login-page'><i>👤</i>Profile</a></div>"
    return render_template_string(h)
@app.route('/notifications')
def notifications():
    msg = session.get('last_notify', 'Welcome to FarmerLink! Post your crop today and start selling.')
    h = STYLE + "<div class='wrap'><div class='card'><h2>🔔 Notifications</h2><p>" + msg + "</p><p>Reminder: Post your fresh crop today, buyers are waiting.</p><a class='btn' href='/'>BACK HOME</a></div></div>"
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
    try:
        otp_typed = (request.form.get('otp') or '').strip()
        otp_real = str(session.get('otp') or '').strip()
        if otp_typed == '' or otp_typed != otp_real:
            h = STYLE
            h += "<div class='wrap'><div class='card'><h2>Wrong OTP</h2>"
            h += "<p>OTP was: " + otp_real + " - You typed: " + otp_typed + "</p>"
            h += "<a class='btn' href='/login-page'>Try Again</a></div></div>"
            return render_template_string(h)
        session['user'] = session.get('temp') or 'User'
        session.pop('otp', None)
        session['last_notify'] = "Congratulations! You are now a member of FarmerLink. Welcome!"
        return redirect('/dashboard')
    except Exception as e:
        return f"<h2>OTP Error: {e}</h2><a href='/login-page'>Go Back</a>"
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
# ===== CONFIG - DEVELOPER COMMISSION =====
# You are the platform, not the seller. Buyer pays YOU, you keep commission, farmer gets rest.
PAYBILL = "9188111"
COMMISSION_RATE = 0.02  # 2% - change to 0.01 for 1% if you want

def calc_commission(total):
    try:
        total = float(total or 0)
    except:
        total = 0
    comm = round(total * COMMISSION_RATE)
    farmer_gets = round(total - comm)
    return total, comm, farmer_gets

# ===== ORDER FLOW =====
@app.route('/order/<int:i>')
def op(i):
    items = load(DB)
    if not (0 <= i < len(items)):
        return redirect('/market')
    it = items[i]
    total, comm, farmer_gets = calc_commission(float(it.get('price') or 0) if str(it.get('price','')).replace('.','',1).isdigit() else 0)
    h = STYLE + "<div class='wrap'><div class='card'><h2>Order " + it.get('item','') + "</h2>"
    h += "<p>From " + it.get('farmer','') + " - KES " + str(it.get('price','')) + " per " + it.get('unit','Kg') + "</p>"
    h += "<p class='small'>Platform fee 10% included. Farmer receives KES " + str(farmer_gets) + "</p>"
    h += "<form action='/place_order/" + str(i) + "' method='post'>"
    h += "<label>Your Name</label><input name='buyer_name' required>"
    h += "<label>Your Phone (254...)</label><input name='buyer_phone' required>"
    h += "<label>Qty</label><input name='want_qty' value='1' required>"
    h += "<button>PLACE ORDER</button></form></div></div>" + nav('m')
    return render_template_string(h)

@app.route('/place_order/<int:i>', methods=['POST'])
def po(i):
    o = load(ORDERS)
    o.append({'listing_id': i, 'buyer_name': request.form.get('buyer_name',''), 'buyer_phone': request.form.get('buyer_phone',''), 'qty': request.form.get('want_qty',''), 'status': 'Pending', 'paid': 'Not Paid', 'rating': 0})
    save(ORDERS, o)
    # Notification saved for inbox + WhatsApp alert
    items = load(DB)
    it = items[i] if 0 <= i < len(items) else {}
    farmer_phone = cp(it.get('phone',''))
    session['last_notify'] = "New order: " + str(it.get('item','')) + " from " + request.form.get('buyer_name','') + ". Pay to Paybill " + PAYBILL
    # Redirect to pay page - new order id is last index
    return redirect('/pay/' + str(len(o)-1))

@app.route('/pay/<int:oid>')
def pay(oid):
    orders = load(ORDERS)
    items = load(DB)
    o = orders[oid] if 0 <= oid < len(orders) else {}
    it = items[o.get('listing_id')] if o.get('listing_id') is not None and 0 <= o.get('listing_id',0) < len(items) else {}
    try:
        qty = float(o.get('qty') or 1)
    except:
        qty = 1
    try:
        unit_price = float(it.get('price') or 0)
    except:
        unit_price = 0
    total, comm, farmer_gets = calc_commission(unit_price * qty)
    h = STYLE + "<div class='wrap'><div class='card'><h2>💚 Pay with M-PESA</h2>"
    h += "<p>Secure payment to <b>FarmerLink Platform</b></p>"
    h += "<p style='font-size:28px'><b>Paybill: " + PAYBILL + "</b><br>Account: <b>ORD-" + str(oid) + "</b><br>Amount: <b>KES " + str(int(total)) + "</b></p>"
    h += "<p>1. M-PESA > Lipa na M-PESA > Paybill<br>2. Paybill: " + PAYBILL + "<br>3. Account: ORD-" + str(oid) + "<br>4. Amount: KES " + str(int(total)) + "</p>"
    h += "<p class='small'>Commission (10%): KES " + str(int(comm)) + " | Farmer gets: KES " + str(int(farmer_gets)) + "</p>"
    h += "<a class='btn' style='background:#25D366' href='/my_orders'>✅ I HAVE PAID - VIEW MY ORDERS</a>"
    h += "<a class='btn btn-blue' href='https://wa.me/254700000000?text=I have paid ORD-" + str(oid) + " via Paybill " + PAYBILL + "'>📲 Confirm on WhatsApp</a>"
    h += "</div></div>" + nav('o')
    return render_template_string(h)

# ===== MY ORDERS + CHAT INBOX + NOTIFICATIONS =====
@app.route('/my_orders')
def my_orders():
    orders = load(ORDERS)
    items = load(DB)
    html = STYLE + "<div class='wrap'><h2>📦 My Orders</h2>"
    # Notification banner
    if session.get('last_notify'):
        html += "<div class='card' style='background:#ffe600'><h2>🔔 Notification</h2><p>" + session.pop('last_notify') + "</p></div>"
    if not orders:
        html += "<div class='card'><p>No orders yet. Tap ORDER NOW on any product.</p><a class='btn' href='/market'>GO TO MARKET</a></div>"
    for idx, o in enumerate(orders):
        it = items[o.get('listing_id')] if o.get('listing_id') is not None and 0 <= o.get('listing_id',0) < len(items) else {}
        farmer_phone = cp(it.get('phone','')) if it else ''
        try:
            total, comm, farmer_gets = calc_commission(float(it.get('price') or 0) * float(o.get('qty') or 1))
        except:
            total, comm, farmer_gets = 0, 0, 0
        html += "<div class='card'><h2>" + str(it.get('item','Product')) + "</h2>"
        html += "<p>Qty: " + str(o.get('qty')) + " | Total: KES " + str(int(total)) + " | Status: " + str(o.get('status')) + " | Paid: " + str(o.get('paid')) + "</p>"
        html += "<p>Farmer: " + str(it.get('farmer','')) + " | " + str(it.get('location','')) + "</p>"
        html += "<div class='contact'><a class='wa' href='https://wa.me/" + farmer_phone + "?text=Hi, about my order for " + str(it.get('item','')) + " (ORD-" + str(idx) + ")'>💬 CHAT FARMER</a>"
        html += "<a class='call' href='tel:" + str(it.get('phone','')) + "'>CALL</a></div>"
        html += "<a class='btn' style='background:#0a7a2e' href='/pay/" + str(idx) + "'>💚 PAY WITH M-PESA - Paybill " + PAYBILL + "</a>"
        html += "<a class='btn btn-blue' href='/inbox'>📩 INBOX</a></div>"
    html += "<a class='btn' href='/market'>BACK TO MARKET</a></div>" + nav('o')
    return render_template_string(html)

@app.route('/inbox')
def inbox():
    try:
        if 'user' not in session:
            return redirect('/login-page')
        me = session.get('user')
        try:
            members = list(MOCK_USERS.keys())
        except:
            members = ['Admin', 'Farmer John', 'Mary']
        if me in members:
            members.remove(me)
        h = STYLE
        h += "<div class='wrap'><div class='card' style='max-width:600px;padding:0;overflow:hidden'>"
        h += "<div style='padding:16px'><h2 style='margin:0'>💬 Chats</h2><input placeholder='🔍 Search members...' style='width:100%;padding:10px;border-radius:20px;border:1px solid #ddd;background:#f0f2f5;margin-top:10px'></div>"
        for m in members:
            first = m[0].upper()
            h += f"<a href='/chat/{m}' style='display:flex;align-items:center;gap:12px;padding:12px 16px;text-decoration:none;color:#000;border-top:1px solid #f0f0f0'><div style='width:50px;height:50px;border-radius:50%;background:#1877f2;color:white;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:bold'>{first}</div><div><div style='font-weight:600'>{m}</div><div style='color:#65676b;font-size:13px'>Tap to chat</div></div></a>"
        h += "<div style='padding:16px;text-align:center'><a href='/dashboard' class='btn'>Back</a></div></div></div>"
        return render_template_string(h)
    except Exception as e:
        return f"<h2>Inbox Error: {e}</h2><a href='/dashboard'>Go Back</a>"

# ===== FIX TOMATO WITH COW IMAGE - RUN ONCE =====
@app.route('/fix_tomato_once')
def fix_tomato():
    items = load(DB)
    kept = [x for x in items if x.get('item','').lower().strip() != 'tomato']
    if not DATABASE_URL:
        save(DB, kept)
    else:
        # Postgres: delete only tomato rows
        c = get_db(); cur = c.cursor()
        cur.execute("DELETE FROM listings WHERE LOWER(TRIM(item)) = 'tomato'")
        c.commit(); c.close()
    return f"Fixed! Before: {len(items)} After: {len(kept)} - Only Tomato removed. Old data kept. Now DELETE this route."

# ===== MISSING ROUTES THAT CAUSED CRASHES =====
@app.route('/add', methods=['POST'])
def add_listing():
    if 'user' not in session:
        return redirect('/login-page')
    u = session['user']
    items = load(DB)
    photo = ""
    if 'photo' in request.files:
        f = request.files['photo']
        if f and f.filename:
            path = 'static/uploads/' + str(random.randint(1000,9999)) + '_' + f.filename
            f.save(path)
            photo = path
    new = {'farmer': u['name'], 'phone': u['phone'], 'location': u['location'], 'country': u['country'], 'type': request.form.get('type','Crop'), 'item': request.form.get('item',''), 'details': request.form.get('details',''), 'qty': request.form.get('qty',''), 'unit': request.form.get('unit','Kg'), 'grade': request.form.get('grade',''), 'harvest': request.form.get('harvest',''), 'price': request.form.get('price',''), 'photo': photo, 'status2': 'Available', 'rating_avg': 'New'}
    items.append(new)
    if DATABASE_URL:
        c = get_db(); cur = c.cursor()
        cur.execute("INSERT INTO listings (farmer, phone, location, country, type, item, details, qty, price, photo, unit, status2, harvest, grade, rating_avg) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)", (new['farmer'], new['phone'], new['location'], new['country'], new['type'], new['item'], new['details'], new['qty'], new['price'], new['photo'], new['unit'], new['status2'], new['harvest'], new['grade'], new['rating_avg']))
        c.commit(); c.close()
    else:
        save(DB, items)
    return redirect('/dashboard')

@app.route('/delete/<int:i>')
def delete_listing(i):
    items = load(DB)
    if 0 <= i < len(items):
        del items[i]
        if DATABASE_URL:
            c = get_db(); cur = c.cursor()
            cur.execute("DELETE FROM listings WHERE id = (SELECT id FROM listings ORDER BY id ASC LIMIT 1 OFFSET %s)", (i,))
            c.commit(); c.close()
        else:
            save(DB, items)
    return redirect('/dashboard')

@app.route('/mark_sold/<int:i>')
def mark_sold(i):
    items = load(DB)
    if 0 <= i < len(items):
        items[i]['status2'] = 'Sold'
        if not DATABASE_URL:
            save(DB, items)
        else:
            c = get_db(); cur = c.cursor()
            cur.execute("UPDATE listings SET status2='Sold' WHERE id = (SELECT id FROM listings ORDER BY id ASC LIMIT 1 OFFSET %s)", (i,))
            c.commit(); c.close()
    return redirect('/dashboard')

@app.route('/edit/<int:i>')
def edit_listing(i):
    return redirect('/dashboard')

@app.route('/report/<int:i>')
def report_listing(i):
    r = load(REPORTS)
    r.append({'idx': i})
    save(REPORTS, r)
    return redirect('/market')

@app.route('/logout')
def logout():
    session.clear()
    return redirect('/')

CHATS = {}
@app.route('/chat/<name>', methods=['GET', 'POST'])
def chat_page(name):
    if 'user' not in session:
        return redirect('/login-page')
    me = session.get('user')
    key = tuple(sorted([me, name]))
    if key not in CHATS:
        CHATS[key] = []
    if request.method == 'POST':
        msg = (request.form.get('msg') or '').strip()
        if msg:
            CHATS[key].append((me, msg))
        return redirect(f'/chat/{name}')
    h = STYLE
    h += f"<div class='wrap'><div class='card' style='max-width:600px;padding:0;overflow:hidden'>"
    h += f"<div style='padding:14px;background:#1877f2;color:white'><a href='/inbox' style='color:white;text-decoration:none'>← Back</a> <b> {name}</b></div>"
    h += "<div style='padding:16px;min-height:300px'>"
    if not CHATS[key]:
        h += "<p style='color:#65676b;text-align:center'>No messages yet. Say hello!</p>"
    for who, txt in CHATS[key]:
        if who == me:
            h += f"<div style='text-align:right;margin:6px 0'><span style='background:#1877f2;color:white;padding:8px 12px;border-radius:18px;display:inline-block'>{txt}</span></div>"
        else:
            h += f"<div style='margin:6px 0'><b>{who}</b><br><span style='background:#f0f2f5;padding:8px 12px;border-radius:18px;display:inline-block'>{txt}</span></div>"
    h += "</div>"
    h += f"<form action='/chat/{name}' method='POST' style='display:flex;gap:8px;padding:12px'><input name='msg' placeholder='Type a message...' required style='flex:1;padding:10px;border-radius:20px;border:1px solid #ddd'><button class='btn'>Send</button></form>"
    h += "</div></div>"
    return render_template_string(h)

CHATS = {}
@app.route('/chat/<name>')
def chat_page2(name):
    if 'user' not in session:
        return redirect('/login-page')
    me = session.get('user')
    h = STYLE
    h += f"<div class='wrap'><div class='card'><a href='/inbox'>← Back</a><h2>Chat with {name}</h2><p>You: {me}</p><p style='color:#65676b'>Chat is ready! Type your message below.</p><form method='POST' action='/chat/{name}'><input name='msg' placeholder='Type...' style='width:70%;padding:10px'><button class='btn'>Send</button></form></div></div>"
    return render_template_string(h)

@app.route('/chat/<name>', methods=['POST'])
def chat_send(name):
    return redirect(f'/chat/{name}')
    
if __name__ == '__main__':
    app.run(debug=True)
