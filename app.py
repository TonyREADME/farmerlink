from flask import Flask, request, redirect, session, render_template_string
import json, os, hashlib, random, psycopg2, requests, uuid
from psycopg2.extras import RealDictCursor
app=Flask(__name__); app.secret_key='farmerlink-2026'
os.makedirs('data',exist_ok=True); os.makedirs('static/uploads',exist_ok=True)
DB='data/listings.json'; USERS='data/users.json'; ORDERS='data/orders.json'; REPORTS='data/reports.json'
DATABASE_URL=os.environ.get('DATABASE_URL'); PAYBILL='9188111'; COMMISSION_RATE=0.05
ADMIN_KEY='Tony2026'
def get_db(): return psycopg2.connect(DATABASE_URL,cursor_factory=RealDictCursor)
def init_db():
 if not DATABASE_URL: return
 c=get_db(); cur=c.cursor()
 cur.execute("CREATE TABLE IF NOT EXISTS listings (id SERIAL PRIMARY KEY,farmer TEXT,phone TEXT,location TEXT,country TEXT,type TEXT,item TEXT,details TEXT,qty TEXT,price TEXT,photo TEXT)")
 cur.execute("CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY,name TEXT,location TEXT,country TEXT,pin TEXT)")
 cur.execute("CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY,listing_id INTEGER,buyer_name TEXT,buyer_phone TEXT,qty TEXT,status TEXT DEFAULT 'Pending',paid TEXT DEFAULT 'Not Paid',rating INTEGER DEFAULT 0)")
 cur.execute("CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY,idx INTEGER)")
 for col in ["unit TEXT DEFAULT 'Kg'","status2 TEXT DEFAULT 'Available'","harvest TEXT DEFAULT ''","grade TEXT DEFAULT ''","rating_avg TEXT DEFAULT 'New'"]:
  cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS "+col)
 cur.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS photo TEXT DEFAULT ''")
 c.commit(); c.close()
init_db()
def load(p):
 if not DATABASE_URL:
  try:
   with open(p) as f: return json.load(f)
  except: return []
 c=get_db(); cur=c.cursor(); t={DB:'listings',USERS:'users',ORDERS:'orders',REPORTS:'reports'}[p]
 cur.execute("SELECT * FROM "+t+(" ORDER BY id ASC" if t in ('listings','orders') else ""))
 rows=[dict(r) for r in cur.fetchall()]; c.close()
 return [{'idx':r['idx']} for r in rows] if p==REPORTS else rows
def save(p,data):
 if not DATABASE_URL:
  with open(p,'w') as f: json.dump(data,f)
  return
 c=get_db(); cur=c.cursor()
 if p==USERS:
  for u in data: cur.execute("INSERT INTO users (phone,name,location,country,pin,photo) VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (phone) DO UPDATE SET name=EXCLUDED.name,location=EXCLUDED.location,country=EXCLUDED.country,pin=EXCLUDED.pin,photo=EXCLUDED.photo",(u['phone'],u['name'],u['location'],u['country'],u['pin'],u.get('photo','')))
 if p==ORDERS:
  cur.execute("DELETE FROM orders")
  for o in data: cur.execute("INSERT INTO orders (listing_id,buyer_name,buyer_phone,qty,status,paid,rating) VALUES (%s,%s,%s,%s,%s,%s,%s)",(o.get('listing_id'),o.get('buyer_name'),o.get('buyer_phone'),o.get('qty'),o.get('status','Pending'),o.get('paid','Not Paid'),o.get('rating',0)))
 if p==REPORTS:
  cur.execute("DELETE FROM reports")
  for r in data: cur.execute("INSERT INTO reports (idx) VALUES (%s)",(r.get('idx',0),))
 c.commit(); c.close()
def hp(p): return hashlib.sha256(p.encode()).hexdigest()
def cp(p):
 p=''.join(filter(str.isdigit,str(p or ''))); return '254'+p[1:] if p.startswith('0') else p
C=["Kenya","Uganda","Tanzania","Nigeria","Ghana","South Africa","Ethiopia","Rwanda","India","USA","UK","Other"]
CUR={"Kenya":"Ksh","Uganda":"UGX","Tanzania":"TZS","Nigeria":"NGN","Ghana":"GHS","South Africa":"ZAR","Ethiopia":"ETB","Rwanda":"RWF","India":"INR","USA":"USD","UK":"GBP","Other":"USD"}
STYLE="""<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="manifest" href="/manifest.json"><meta name="theme-color" content="#0a7a0a"><title>FarmerLink</title><style>
.header{background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:#fff;padding:28px 15px;text-align:center;border-radius:0 0 30px 30px;border-bottom:10px solid #ff8800}
.header h1{font-size:54px;margin:0;font-weight:900}.header p{font-size:26px}.wrap{padding:18px}
.card{background:#fff;border-radius:20px;padding:24px;margin:18px 0}h2{font-size:34px;color:#0a7a0a;border-left:10px solid #ff8800;padding-left:12px}
p,label{font-size:24px}input,select,textarea{width:100%;font-size:24px;padding:18px;margin:10px 0;border:3px solid #2ecc71;border-radius:14px;box-sizing:border-box}
button,.btn{display:block;width:100%;font-size:26px;font-weight:900;background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:#fff;padding:20px;border:none;border-radius:14px;margin:12px 0;text-align:center;text-decoration:none;box-sizing:border-box}
.btn-orange{background:#ff8800}.del{background:#cc0000}.card img{width:100%;border-radius:16px}.price{font-size:28px;color:#ff8800;font-weight:900}
.contact{display:flex;gap:10px}.contact a{flex:1;font-size:20px;padding:16px;border-radius:12px;text-align:center;color:#fff;text-decoration:none;font-weight:900}
.call{background:#0a7a0a}.wa{background:#25D366}.sms{background:#ff8800}.report{background:#555;color:#fff;font-size:20px;padding:14px;border-radius:10px;text-align:center;display:block;margin-top:10px;text-decoration:none}
.small{font-size:20px;text-align:center;color:#555}.small-link{font-size:22px;color:#ff8800;font-weight:bold}
.bottomnav{position:fixed;bottom:0;left:0;right:0;background:#fff;display:flex;justify-content:space-around;padding:14px 0;border-top:3px solid #ff8800}
.bottomnav a{text-decoration:none;color:#555;font-size:19px;text-align:center;font-weight:bold}.bottomnav a.active{color:#0a7a0a}
.strip{overflow:hidden}.track{display:flex;gap:14px;width:max-content;animation:move 25s linear infinite}
@keyframes move{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.cats{display:flex;justify-content:space-around;text-align:center;margin:18px 0}.cats a{text-decoration:none;color:#0a6a1a;font-size:19px;font-weight:bold}
.cats span{display:block;font-size:42px;background:#fff3e0;border:4px solid #ff8800;width:88px;height:88px;line-height:88px;border-radius:50%}
.profile{width:170px;height:170px;object-fit:cover;border-radius:50%;border:6px solid #ff8800;display:block;margin:10px auto}</style>"""
def nav(a):
 return "<div class='bottomnav'><a href='/'"+(" class='active'" if a=='h' else "")+">🏠<br>Home</a><a href='/market'"+(" class='active'" if a=='m' else "")+">🛒<br>Market</a><a href='/my_orders'"+(" class='active'" if a=='o' else "")+">📦<br>Orders</a><a href='/notifications'>🔔<br>Alerts</a><a href='/dashboard'>👤<br>Profile</a></div>"
def src(photo): return photo if photo and photo.startswith('data:') else ('/'+photo if photo else '')
def card(it,i,can=False,order=True):
 s=src(it.get('photo','') or ''); img="<img src='"+s+"'>" if s else "<div style='font-size:70px;text-align:center;background:#dff5df;border-radius:16px;padding:30px'>🌱</div>"
 sold=it.get('status2')=='Sold'; h="<div class='card'>"+img+"<h2>"+str(it.get('item',''))+"</h2>"
 h+="<p>"+str(it.get('farmer',''))+" | 📍 "+str(it.get('location',''))+" | "+("<b style='color:red'>SOLD</b>" if sold else "<b style='color:green'>Available</b>")+"</p>"
 h+="<p>"+str(it.get('details',''))+"</p><p class='price'>"+str(it.get('qty',''))+" "+str(it.get('unit','Kg') or 'Kg')+" | "+CUR.get(it.get('country','Other'),'Ksh')+" "+str(it.get('price',''))+"</p>"
 if not sold:
  h+="<div class='contact'><a class='call' href='tel:"+str(it.get('phone',''))+"'>CALL</a><a class='wa' href='https://wa.me/"+cp(it.get('phone',''))+"'>WHATSAPP</a><a class='sms' href='sms:"+str(it.get('phone',''))+"'>SMS</a></div>"
  if order: h+="<a class='btn btn-orange' href='/order/"+str(i)+"'>ORDER NOW</a>"
 if can: h+="<a class='btn del' href='/delete/"+str(i)+"'>DELETE</a><a class='small-link' href='/mark_sold/"+str(i)+"'>Mark Sold</a>"
 return h+"<a class='report' href='/report/"+str(i)+"'>Report</a></div>"
@app.route('/')
def home():
 items=load(DB); orders=load(ORDERS); fresh=[i for i in range(len(items)-1,-1,-1) if items[i].get('status2')!='Sold'][:10]
 counts={}
 for o in orders:
  if o.get('listing_id') is not None: counts[o['listing_id']]=counts.get(o['listing_id'],0)+1
 top=[i for i in sorted(counts,key=lambda x:counts[x],reverse=True) if 0<=i<len(items)][:6] or fresh[:6]
 def mini(i):
  it=items[i]; s=src(it.get('photo','') or '')
  img="<img src='"+s+"' style='width:100%;height:150px;object-fit:cover;border-radius:14px'>" if s else "<div style='height:150px;background:#dff5df;border-radius:14px;font-size:60px;text-align:center;line-height:150px'>🌱</div>"
  return "<a href='/order/"+str(i)+"' style='min-width:220px;background:#fff;border-radius:16px;padding:12px;text-decoration:none;color:#000'>"+img+"<p><b>"+str(it.get('item',''))+"</b><br><span style='color:#ff8800;font-weight:900'>Ksh "+str(it.get('price',''))+"</span><br>📍 "+str(it.get('location',''))+"</p></a>"
 strip="".join(mini(i) for i in fresh) or "<p>No products yet. Farmers, add yours.</p>"
 h=STYLE+"<div class='header'><a href='/notifications' style='float:right;font-size:42px;text-decoration:none'>🔔</a><h1>FarmerLink</h1><p>Fresh From Farmers</p><form action='/market'><input name='search' placeholder='Search crops, animals, location...'></form></div><div class='wrap'>"
 h+="<h2>Advertised For You</h2><div class='strip'><div class='track'>"+strip+strip+"</div></div>"
 h+="<div class='cats'><a href='/market?search=Crop'><span>🌽</span>Crops</a><a href='/market?search=Animals'><span>🐄</span>Animals</a><a href='/market?search=Seeds'><span>🌱</span>Seeds</a><a href='/notifications'><span>🔔</span>Alerts</a></div>"
 h+="<div class='cats'><a href='/login-page'><span>👨‍🌾</span>Farmer</a><a href='/market'><span>🛒</span>Market</a><a href='/my_orders'><span>📦</span>Orders</a><a href='/dashboard'><span>👤</span>Profile</a></div>"
 h+="<h2>Fresh Near You</h2>"+("".join(card(items[i],i) for i in fresh[:6]) or "<p>No products yet.</p>")
 h+="<h2>Top selling items</h2>"+("".join(card(items[i],i) for i in top) or "<p>No sales yet.</p>")
 return render_template_string(h+"</div>"+nav('h'))
@app.route('/notifications')
def notifications():
 return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>🔔 Notifications</h2><p>"+session.get('last_notify','Welcome to FarmerLink! Post your crop today.')+"</p><a class='btn' href='/'>BACK HOME</a></div></div>"+nav('h'))
@app.route('/login-page')
def lp():
 o="".join("<option>"+c+"</option>" for c in C)
 return render_template_string(STYLE+"<div class='header'><h1>Farmer Login</h1><p>Secure - PIN is Private</p></div><div class='wrap'><div class='card'><form action='/login' method='post'><label>Name</label><input name='name' required><label>Phone +254...</label><input name='phone' required><label>Country</label><select name='country'>"+o+"</select><label>Location</label><input name='location' required><label>PIN</label><input name='pin' type='password' required><button>CONTINUE</button></form></div></div>")
@app.route('/login',methods=['POST'])
def login():
 f=request.form; u=load(USERS); ex=[x for x in u if x['phone']==f['phone']]
 if ex and ex[0]['pin']!=hp(f['pin']): return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>Wrong PIN</h2><a class='btn' href='/login-page'>Try Again</a></div></div>")
 if not ex:
  u.append({'name':f['name'],'phone':f['phone'],'location':f['location'],'country':f['country'],'pin':hp(f['pin']),'photo':''}); save(USERS,u); ex=[u[-1]]
 session['temp']={'name':f['name'],'phone':f['phone'],'location':f['location'],'country':f['country'],'photo':ex[0].get('photo','') or ''}
 session['otp']=str(random.randint(1000,9999))
 return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>Enter OTP</h2><p>DEMO OTP: <b style='font-size:40px;color:green'>"+session['otp']+"</b></p><form action='/verify_otp' method='post'><input name='otp' required><button>VERIFY OTP</button></form></div></div>")
@app.route('/verify_otp',methods=['POST'])
def vo():
 if request.form.get('otp','').strip()!=str(session.get('otp','')): return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>Wrong OTP</h2><a class='btn' href='/login-page'>Try Again</a></div></div>")
 session['user']=session.get('temp'); session.pop('otp',None); session['last_notify']='Welcome to FarmerLink!'
 return redirect('/dashboard')
@app.route('/profile_photo',methods=['POST'])
def profile_photo():
 if 'user' not in session: return redirect('/login-page')
 f=request.files.get('photo')
 if f and f.filename:
  path='static/uploads/profile_'+str(random.randint(1000,9999))+'_'+f.filename; f.save(path)
  u=session['user']; u['photo']=path; session['user']=u; users=load(USERS)
  for x in users:
   if x['phone']==u['phone']: x['photo']=path
  save(USERS,users)
 return redirect('/dashboard')
@app.route('/dashboard')
def dash():
 if 'user' not in session: return redirect('/login-page')
 u=session['user']; items=load(DB); my=[x for x in items if x['phone']==u['phone']]; s=src(u.get('photo','') or '')
 pic="<img class='profile' src='"+s+"'>" if s else "<div class='profile' style='background:#fff3e0;font-size:80px;text-align:center;line-height:170px'>👨‍🌾</div>"
 h=STYLE+"<div class='header'>"+pic+"<h1>Welcome, "+u['name']+"!</h1><p>"+u['country']+" | "+u['location']+"<br>My Listings: "+str(len(my))+"</p></div><div class='wrap'>"
 h+="<div class='card'><h2>My Profile Photo</h2><form action='/profile_photo' method='post' enctype='multipart/form-data'><input type='file' name='photo' accept='image/*' required><button class='btn-orange'>ADD PROFILE PHOTO</button></form></div>"
 h+="<div class='card'><h2>Add Crop To Sell</h2><form action='/add' method='post' enctype='multipart/form-data'><label>Type</label><select name='type'><option>Crop</option><option>Animals</option><option>Seeds</option></select><label>Name</label><input name='item' required><label>Details</label><textarea name='details'></textarea><label>Qty</label><input name='qty' required><label>Unit</label><select name='unit'><option>Kg</option><option>90 kg bag</option><option>50 kg bag</option><option>Crate</option><option>Bunch</option></select><label>Grade</label><select name='grade'><option>Grade 1 - Best</option><option>Grade 2 - Good</option><option>Grade 3 - Fair</option></select><label>Harvest Date</label><input name='harvest' type='date'><label>Price</label><input name='price' type='number' required><label>Product Photo</label><input type='file' name='photo' accept='image/*'><button>ADD FOR SALE</button></form></div>"
 h+="<h2>My Products</h2>"+("".join(card(it,items.index(it),True,False) for it in my) or "<p>No listings yet.</p>")
 return render_template_string(h+"<a class='btn' href='/market'>VIEW MARKET</a><a class='btn btn-orange' href='/my_orders'>MY ORDERS</a><a class='btn del' href='/logout'>LOG OUT</a></div>"+nav('h'))
@app.route('/market')
def market():
 q=request.args.get('search','').lower(); full=load(DB); items=[x for x in full if x.get('status2')!='Sold']
 if q: items=[x for x in items if q in (str(x.get('type',''))+str(x.get('item',''))+str(x.get('location',''))+str(x.get('country',''))+str(x.get('farmer',''))).lower()]
 h=STYLE+"<div class='header'><h1>GLOBAL MARKET</h1><p>Buy From Farmers Anywhere</p></div><div class='wrap'><form><input name='search' placeholder='Search...' value='"+q+"'><button>SEARCH</button></form>"
 h+="".join(card(it,full.index(it)) for it in items) or "<p>No products found.</p>"
 return render_template_string(h+"<a class='btn' href='/login-page'>I AM A FARMER</a><a class='btn btn-orange' href='/'>HOME</a></div>"+nav('m'))
@app.route('/order/<int:i>')
def op(i):
 items=load(DB)
 if not (0<=i<len(items)): return redirect('/market')
 it=items[i]; h=STYLE+"<div class='wrap'>"+card(it,i,False,False)+"<div class='card'><h2>Order "+str(it.get('item',''))+"</h2><form action='/place_order/"+str(i)+"' method='post'><label>Your Name</label><input name='buyer_name' required><label>Your Phone</label><input name='buyer_phone' required><label>Qty</label><input name='want_qty' value='1' required><button class='btn-orange'>PLACE ORDER</button></form></div></div>"
 return render_template_string(h+nav('m'))
@app.route('/place_order/<int:i>',methods=['POST'])
def po(i):
 o=load(ORDERS); o.append({'listing_id':i,'buyer_name':request.form.get('buyer_name',''),'buyer_phone':request.form.get('buyer_phone',''),'qty':request.form.get('want_qty','1'),'status':'Pending','paid':'Not Paid','rating':0}); save(ORDERS,o)
 items=load(DB); session['last_notify']="New order: "+str(items[i].get('item','') if 0<=i<len(items) else '')
 return redirect('/pay/'+str(len(o)-1))
@app.route('/pay/<int:oid>')
def pay(oid):
    orders = load(ORDERS)
    items = load(DB)
    o = orders[oid] if 0 <= oid < len(orders) else {}
    it = items[o['listing_id']] if o.get('listing_id') is not None and 0 <= o['listing_id'] < len(items) else {}
    try:
        total = int(float(it.get('price') or 0) * float(o.get('qty') or 1))
    except:
        total = 0
    h = STYLE
    h += "<div class='header'><h1>FarmerLink</h1><p>Fresh From Farmers</p></div>"
    h += "<div class='wrap'><div class='card' style='text-align:center'>"
    h += "<div style='font-size:70px'>🌱</div>"
    h += "<h2 style='border:none;text-align:center'>Pay KES " + str(total) + "</h2>"
    h += "<p>Choose <b style='color:green'>Safaricom M-PESA</b> or <b style='color:red'>Airtel Money</b><br>on the next page.<br>You will get a PIN prompt.</p>"
    h += "<form action='/pay_prompt/" + str(oid) + "' method='post'>"
    h += "<label style='text-align:left;display:block'>Your Phone</label>"
    h += "<input name='phone' value='" + str(o.get('buyer_phone', '')) + "' placeholder='0712 345 678' required>"
    h += "<button>📲 SEND PIN PROMPT<br>M-PESA / AIRTEL</button>"
    h += "</form>"
    h += "<p class='small'>Or manual: Paybill <b>" + PAYBILL + "</b><br>Account <b>ORD-" + str(oid) + "</b></p>"
    h += "<a class='btn btn-orange' href='/my_orders'>✅ I HAVE PAID</a>"
    h += "</div></div>"
    return render_template_string(h + nav('o'))

@app.route('/pay_prompt/<int:oid>', methods=['POST'])
def pay_prompt(oid):
    orders = load(ORDERS)
    items = load(DB)
    o = orders[oid]
    it = items[o['listing_id']]
    try:
        total = float(it.get('price') or 0) * float(o.get('qty') or 1)
    except:
        total = 0
    base = 'https://pay.pesapal.com/v3/api'
    r = requests.post(base + '/Auth/RequestToken', json={
        'consumer_key': os.environ.get('PESAPAL_KEY'),
        'consumer_secret': os.environ.get('PESAPAL_SECRET')
    }).json()
    token = r.get('token')
    if not token:
        return 'Pesapal keys missing or wrong in Render: ' + str(r)
    order = {
        'id': 'ORD-' + str(oid) + '-' + uuid.uuid4().hex[:6],
        'currency': 'KES',
        'amount': total,
        'description': 'FarmerLink ' + str(it.get('item', '')),
        'callback_url': request.host_url + 'my_orders',
        'notification_id': os.environ.get('PESAPAL_IPN_ID'),
        'billing_address': {
            'phone_number': cp(request.form.get('phone', '')),
            'first_name': o.get('buyer_name', 'Buyer')
        }
    }
    r = requests.post(base + '/Transactions/SubmitOrderRequest', json=order, headers={'Authorization': 'Bearer ' + token}).json()
    if r.get('redirect_url'):
        return redirect(r['redirect_url'])
    return 'Payment error: ' + str(r)
@app.route('/my_orders')
def my_orders():
 orders=load(ORDERS); items=load(DB); h=STYLE+"<div class='wrap'><h2>📦 My Orders</h2>"
 if session.get('last_notify'): h+="<div class='card' style='background:#fff3e0'><h2>🔔 Notification</h2><p>"+session.pop('last_notify')+"</p></div>"
 if not orders: h+="<div class='card'><p>No orders yet.</p><a class='btn' href='/market'>GO TO MARKET</a></div>"
 for idx,o in enumerate(orders):
  it=items[o['listing_id']] if o.get('listing_id') is not None and 0<=o['listing_id']<len(items) else {}
  h+="<div class='card'><h2>"+str(it.get('item','Product'))+"</h2><p>Qty: "+str(o.get('qty'))+" | Status: "+str(o.get('status'))+"</p><div class='contact'><a class='wa' href='https://wa.me/"+cp(it.get('phone',''))+"'>💬 CHAT FARMER</a><a class='call' href='tel:"+str(it.get('phone',''))+"'>CALL</a></div><a class='btn btn-orange' href='/pay/"+str(idx)+"'>💚 PAY - Paybill "+PAYBILL+"</a></div>"
 return render_template_string(h+"<a class='btn' href='/market'>BACK TO MARKET</a></div>"+nav('o'))
@app.route('/add',methods=['POST'])
def add_listing():
 if 'user' not in session: return redirect('/login-page')
 u=session['user']; photo=''; f=request.files.get('photo')
 if f and f.filename: photo='static/uploads/'+str(random.randint(1000,9999))+'_'+f.filename; f.save(photo)
 new={'farmer':u['name'],'phone':u['phone'],'location':u['location'],'country':u['country'],'type':request.form.get('type','Crop'),'item':request.form.get('item',''),'details':request.form.get('details',''),'qty':request.form.get('qty',''),'unit':request.form.get('unit','Kg'),'grade':request.form.get('grade',''),'harvest':request.form.get('harvest',''),'price':request.form.get('price',''),'photo':photo,'status2':'Available','rating_avg':'New'}
 if DATABASE_URL:
  c=get_db(); cur=c.cursor(); cur.execute("INSERT INTO listings (farmer,phone,location,country,type,item,details,qty,price,photo,unit,status2,harvest,grade,rating_avg) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",tuple(new[k] for k in ['farmer','phone','location','country','type','item','details','qty','price','photo','unit','status2','harvest','grade','rating_avg'])); c.commit(); c.close()
 else:
  items=load(DB); items.append(new); save(DB,items)
 session['last_notify']="Your product "+new['item']+" is now live!"
 return redirect('/')
@app.route('/delete/<int:i>')
def delete_listing(i):
 if DATABASE_URL:
  c=get_db(); cur=c.cursor(); cur.execute("DELETE FROM listings WHERE id=(SELECT id FROM listings ORDER BY id ASC LIMIT 1 OFFSET %s)",(i,)); c.commit(); c.close()
 else:
  items=load(DB)
  if 0<=i<len(items): del items[i]; save(DB,items)
 return redirect('/dashboard')
@app.route('/mark_sold/<int:i>')
def mark_sold(i):
 if DATABASE_URL:
  c=get_db(); cur=c.cursor(); cur.execute("UPDATE listings SET status2='Sold' WHERE id=(SELECT id FROM listings ORDER BY id ASC LIMIT 1 OFFSET %s)",(i,)); c.commit(); c.close()
 return redirect('/dashboard')
@app.route('/report/<int:i>')
def report_listing(i):
 r=load(REPORTS); r.append({'idx':i}); save(REPORTS,r); return redirect('/market')
@app.route('/logout')
def logout(): session.clear(); return redirect('/')
@app.route('/delete_all_once')
def delete_all_once():
 if request.args.get('key')!='farmerlink-2026': return 'Wrong key'
 if DATABASE_URL:
  c=get_db(); cur=c.cursor()
  for t in ['orders','reports','listings','users']: cur.execute("DELETE FROM "+t)
  c.commit(); c.close()
 else:
  for p in [DB,USERS,ORDERS,REPORTS]: save(p,[])
 session.clear(); return "All old farmer data deleted. <a href='/'>Go Home</a>"
@app.route('/icon-<int:s>.png')
def icon(s):
 import zlib,struct
 def px(x,y):
  for cx,cy,r,c in [(0.35,0.34,0.16,b'\x2e\xcc\x71'),(0.55,0.28,0.18,b'\x27\xae\x60'),(0.70,0.36,0.14,b'\xff\x88\x00')]:
   if (x/s-cx)**2+(y/s-cy)**2<r*r: return c
  if s*0.42<y<s*0.52 and s*0.20<x<s*0.80: return b'\xff\x88\x00'
  if s*0.52<y<s*0.80 and s*(0.20+(y/s-0.52)*0.35)<x<s*(0.80-(y/s-0.52)*0.35):
   return b'\xff\xff\xff' if int(x/(s*0.09))%2==0 else b'\xff\x88\x00'
  return b'\x0a\x7a\x0a'
 raw=b''.join(b'\x00'+b''.join(px(x,y) for x in range(s)) for y in range(s))
 def chunk(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
 png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',s,s,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
 return png,200,{'Content-Type':'image/png'}
@app.route('/manifest.json')
def manifest():
 return {"name":"FarmerLink","short_name":"FarmerLink","start_url":"/","scope":"/","display":"standalone","background_color":"#ffffff","theme_color":"#0a6a1a","icons":[{"src":"/icon-192.png","sizes":"192x192","type":"image/png","purpose":"any"},{"src":"/icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]}
@app.route('/sw.js')
def sw():
    return app.response_class("self.addEventListener('fetch',function(e){});",mimetype='application/javascript')
@app.after_request
def add_pwa(r):
    if r.content_type and 'text/html' in r.content_type:
        try:
            h=r.get_data(as_text=True)
            if 'manifest.json' not in h:
                h=h.replace('</style>',"</style><link rel='manifest' href='/manifest.json'><meta name='theme-color' content='#0a6a1a'><script>if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js')}</script>",1)
                r.set_data(h)
        except:
            pass
    return r
ADMIN_KEY='Tony2026'
VISITS={'count':0}
@app.before_request
def count_visit():
    if request.path=='/':
        VISITS['count']+=1
@app.route('/ceo')
def ceo():
    if request.args.get('key')!=ADMIN_KEY:
        return 'Wrong CEO key'
    users=load(USERS)
    items=load(DB)
    try:
        orders=load(ORDERS)
    except:
        orders=[]
    sold=len([x for x in items if x.get('status2')=='Sold'])
    h=STYLE+"<div class='header'><h1>CEO Admin</h1><p>Farmers: "+str(len(users))+" | Listings: "+str(len(items))+" | Sold: "+str(sold)+" | Orders: "+str(len(orders))+" | Visits: "+str(VISITS['count'])+"</p></div><div class='wrap'>"
    h+="<div class='card'><h2>All Farmers Using App</h2>"
    for i,u in enumerate(users,1):
        h+="<p>"+str(i)+". "+str(u.get('name',''))+" - "+str(u.get('phone',''))+" - "+str(u.get('location',''))+", "+str(u.get('country',''))+"</p>"
    h+="</div><h2>Delete Sold or Fake</h2>"
    for i,it in enumerate(items):
        h+="<div class='card'><h2>"+str(it.get('item',''))+"</h2><p>"+str(it.get('farmer',''))+" | "+str(it.get('phone',''))+"<br>"+str(it.get('location',''))+" | Ksh "+str(it.get('price',''))+"<br>Status: "+str(it.get('status2','Available'))+"</p>"
        h+="<a class='btn del' href='/ceo_delete/"+str(i)+"?key="+ADMIN_KEY+"'>DELETE THIS PRODUCT</a>"
        h+="<a class='btn btn-orange' href='/ceo_sold/"+str(i)+"?key="+ADMIN_KEY+"'>MARK AS SOLD</a></div>"
    return render_template_string(h+"</div>")
@app.route('/ceo_delete/<int:i>')
def ceo_delete(i):
    if request.args.get('key')!=ADMIN_KEY:
        return 'Wrong CEO key'
    if DATABASE_URL:
        c=get_db(); cur=c.cursor(); cur.execute("DELETE FROM listings WHERE id=(SELECT id FROM listings ORDER BY id ASC LIMIT 1 OFFSET %s)",(i,)); c.commit(); c.close()
    return redirect('/ceo?key='+ADMIN_KEY)
@app.route('/ceo_sold/<int:i>')
def ceo_sold(i):
    if request.args.get('key')!=ADMIN_KEY:
        return 'Wrong CEO key'
    if DATABASE_URL:
        c=get_db(); cur=c.cursor(); cur.execute("UPDATE listings SET status2='Sold' WHERE id=(SELECT id FROM listings ORDER BY id ASC LIMIT 1 OFFSET %s)",(i,)); c.commit(); c.close()
    return redirect('/ceo?key='+ADMIN_KEY)
if __name__=='__main__':
    app.run(debug=True)
