from flask import Flask,request,redirect,session,render_template_string
import json,os,hashlib,base64,random
import psycopg2
from psycopg2.extras import RealDictCursor
app=Flask(__name__)
app.secret_key='farmerlink-global-secure-2026'
os.makedirs('data',exist_ok=True)
os.makedirs('static/uploads',exist_ok=True)
DB='data/listings.json'
USERS='data/users.json'
REPORTS='data/reports.json'
ORDERS='data/orders.json'
DATABASE_URL=os.environ.get('DATABASE_URL')
def get_db():
    return psycopg2.connect(DATABASE_URL,cursor_factory=RealDictCursor)
def init_db():
    if not DATABASE_URL: return
    try:
        c=get_db();cur=c.cursor()
        cur.execute("CREATE TABLE IF NOT EXISTS listings (id SERIAL PRIMARY KEY, farmer TEXT, phone TEXT, location TEXT, country TEXT, type TEXT, item TEXT, details TEXT, qty TEXT, price TEXT, photo TEXT, status TEXT DEFAULT 'AVAILABLE')")
        cur.execute("CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY, name TEXT, location TEXT, country TEXT, pin TEXT)")
        cur.execute("CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, idx INTEGER)")
        cur.execute("CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, listing_id INTEGER, buyer_name TEXT, buyer_phone TEXT, qty TEXT, status TEXT DEFAULT 'Pending', paid TEXT DEFAULT 'Not Paid', rating INTEGER DEFAULT 0)")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'Kg'")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS status2 TEXT DEFAULT 'Available'")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS harvest TEXT DEFAULT ''")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS grade TEXT DEFAULT ''")
        cur.execute("ALTER TABLE listings ADD COLUMN IF NOT EXISTS rating_avg TEXT DEFAULT 'New'")
        c.commit();c.close()
    except Exception as e: print("DB init:",e)
init_db()
def load(p,d=[]):
    if not DATABASE_URL:
        if os.path.exists(p):
            try:
                with open(p) as f: return json.load(f)
            except: return d
        return d
    try:
        c=get_db();cur=c.cursor()
        if p==DB:
            cur.execute("SELECT * FROM listings ORDER BY id ASC")
            rows=cur.fetchall();c.close();out=[]
            for r in rows:
                r=dict(r);o={}
                o['farmer']=r.get('farmer') or '';o['phone']=r.get('phone') or '';o['location']=r.get('location') or '';o['country']=r.get('country') or '';o['type']=r.get('type') or '';o['item']=r.get('item') or '';o['details']=r.get('details') or '';o['qty']=r.get('qty') or '';o['price']=r.get('price') or '';o['photo']=r.get('photo') or '';o['unit']=r.get('unit') or 'Kg';o['status']=r.get('status') or 'AVAILABLE';o['status2']=r.get('status2') or 'Available';o['harvest']=r.get('harvest') or '';o['grade']=r.get('grade') or '';o['rating_avg']=r.get('rating_avg') or 'New';o['_db_id']=r['id'];out.append(o)
            return out
        if p==USERS:
            cur.execute("SELECT * FROM users");rows=cur.fetchall();c.close()
            return [{'name':dict(r).get('name') or '','phone':dict(r).get('phone') or '','location':dict(r).get('location') or '','country':dict(r).get('country') or '','pin':dict(r).get('pin') or ''} for r in rows]
        if p==REPORTS:
            cur.execute("SELECT idx FROM reports");rows=cur.fetchall();c.close();return [{'idx':dict(r)['idx']} for r in rows]
        if p==ORDERS:
            cur.execute("SELECT * FROM orders ORDER BY id ASC");rows=cur.fetchall();c.close();out=[]
            for r in rows:
                rr=dict(r);out.append({'id':rr.get('id'),'listing_id':rr.get('listing_id'),'buyer_name':rr.get('buyer_name') or '','buyer_phone':rr.get('buyer_phone') or '','qty':rr.get('qty') or '','status':rr.get('status') or 'Pending','paid':rr.get('paid') or 'Not Paid','rating':rr.get('rating') or 0})
            return out
    except Exception as e: print("load:",e);return d
    return d
def save(p,data):
    if not DATABASE_URL:
        with open(p,'w') as f: json.dump(data,f)
        return
    try:
        c=get_db();cur=c.cursor()
        if p==USERS:
            for u in data:
                cur.execute("INSERT INTO users (phone,name,location,country,pin) VALUES (%s,%s,%s,%s,%s) ON CONFLICT (phone) DO UPDATE SET name=EXCLUDED.name, location=EXCLUDED.location, country=EXCLUDED.country, pin=EXCLUDED.pin",(u['phone'],u['name'],u['location'],u['country'],u['pin']))
        if p==REPORTS:
            cur.execute("DELETE FROM reports")
            for r in data: cur.execute("INSERT INTO reports (idx) VALUES (%s)",(r.get('idx',0),))
        if p==ORDERS:
            cur.execute("DELETE FROM orders")
            for o in data: cur.execute("INSERT INTO orders (listing_id,buyer_name,buyer_phone,qty,status,paid,rating) VALUES (%s,%s,%s,%s,%s,%s,%s)",(o.get('listing_id'),o.get('buyer_name'),o.get('buyer_phone'),o.get('qty'),o.get('status','Pending'),o.get('paid','Not Paid'),o.get('rating',0)))
        c.commit();c.close()
    except Exception as e: print("save:",e)
def save_new(item):
    if not DATABASE_URL:
        a=load(DB,[]);a.append(item);save(DB,a);return
    c=get_db();cur=c.cursor();cur.execute("INSERT INTO listings (farmer,phone,location,country,type,item,details,qty,price,photo,status,unit,status2,harvest,grade,rating_avg) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'AVAILABLE',%s,'Available',%s,%s,'New')",(item['farmer'],item['phone'],item['location'],item['country'],item['type'],item['item'],item['details'],item['qty'],item['price'],item['photo'],item.get('unit','Kg'),item.get('harvest',''),item.get('grade','')));c.commit();c.close()
def del_idx(idx):
    a=load(DB,[])
    if not (0<=idx<len(a)): return
    if not DATABASE_URL: del a[idx];save(DB,a);return
    d=a[idx].get('_db_id')
    if d:
        c=get_db();cur=c.cursor();cur.execute("DELETE FROM listings WHERE id=%s",(d,));c.commit();c.close()
def upd_idx(idx,nd):
    a=load(DB,[])
    if not (0<=idx<len(a)): return
    if not DATABASE_URL: a[idx].update(nd);save(DB,a);return
    d=a[idx].get('_db_id')
    if d:
        c=get_db();cur=c.cursor();cur.execute("UPDATE listings SET item=%s, details=%s, qty=%s, price=%s, unit=%s, harvest=%s, grade=%s WHERE id=%s",(nd.get('item'),nd.get('details'),nd.get('qty'),nd.get('price'),nd.get('unit','Kg'),nd.get('harvest',''),nd.get('grade',''),d));c.commit();c.close()
def sold_idx(idx):
    a=load(DB,[])
    if not (0<=idx<len(a)): return
    if not DATABASE_URL: a[idx]['status2']='Sold';save(DB,a);return
    d=a[idx].get('_db_id')
    if d:
        c=get_db();cur=c.cursor();cur.execute("UPDATE listings SET status2='Sold' WHERE id=%s",(d,));c.commit();c.close()
def hp(p): return hashlib.sha256(p.encode()).hexdigest()
def cp(p):
    p=''.join(filter(str.isdigit,str(p or '')))
    return '254'+p[1:] if p.startswith('0') else p
C=["Kenya","Uganda","Tanzania","Nigeria","Ghana","South Africa","Ethiopia","Rwanda","India","USA","UK","Other"]
CUR={"Kenya":"Ksh","Uganda":"UGX","Tanzania":"TZS","Nigeria":"NGN","Ghana":"GHS","South Africa":"ZAR","Ethiopia":"ETB","Rwanda":"RWF","India":"INR","USA":"USD","UK":"GBP","Other":"USD"}
def T(k):
    sw=session.get('lang')=='sw'
    d={'welcome':'Karibu! Wewe Ni Nani?','farmer':'MIMI NI MKULIMA','buyer':'MIMI NI MNUNUZI','safety':'Kaa Salama - Soma Hii!','market':'SOKO LA KIMATAIFA','search':'TAFUTA'} if sw else {'welcome':'Welcome! Who Are You?','farmer':'I AM A FARMER','buyer':'I AM A BUYER','safety':'Stay Safe - Read This!','market':'GLOBAL MARKET','search':'SEARCH'}
    return d.get(k,k)
S="""<style>*{box-sizing:border-box}body{font-family:Arial;background:linear-gradient(#e8ffe8,#fff);margin:0;padding-bottom:100px}.header{background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:#fff;padding:35px 15px 45px;text-align:center;border-radius:0 0 30px 30px}.header h1{font-size:62px;margin:0;font-weight:900}.header p{font-size:28px;margin:8px 0;line-height:1.3}.wrap{padding:18px}.card{background:#fff;border-radius:20px;padding:26px;margin:20px 0;box-shadow:0 5px 20px rgba(0,0,0,.12);border:2px solid #d4f5d4}.safety{background:#fff3cd;border:3px solid #ffcc00;border-radius:20px;padding:20px;margin:20px 0}.safety h2{font-size:32px;color:#0a3d0a;margin:0}.safety p{font-size:26px;color:#333;line-height:1.4}h2{font-size:36px;color:#0a7a0a;line-height:1.2}p,label{font-size:26px;line-height:1.4}input,select,textarea{width:100%;font-size:26px;padding:20px;margin:12px 0;border:3px solid #2ecc71;border-radius:14px}button,.btn{display:block;width:100%;font-size:28px;font-weight:900;background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:#fff;padding:22px;border:none;border-radius:14px;margin:14px 0;text-align:center;text-decoration:none;line-height:1.2}.btn-blue{background:linear-gradient(135deg,#007bff,#00c6ff)}.btn-yellow{background:#ffe600;color:#000}.card img{width:100%;border-radius:16px}.price{font-size:30px;color:#0a7a0a;font-weight:900}.badge{background:#ffe600;color:#000;padding:12px 22px;border-radius:20px;font-size:24px;font-weight:900}.contact{display:flex;gap:10px}.contact a{flex:1;font-size:22px;padding:18px;border-radius:12px;text-align:center;color:#fff;text-decoration:none;font-weight:900}.call{background:#007bff}.wa{background:#25D366}.sms{background:#ff8800}.del{background:linear-gradient(135deg,#cc0000,#ff4444)}.report{background:#555;color:#fff;font-size:22px;padding:16px;border-radius:10px;text-align:center;display:block;margin-top:12px;text-decoration:none}.small{font-size:22px;text-align:center;color:#555}.owner-photo{width:170px;height:170px;object-fit:cover;border-radius:50%;border:5px solid #fff;margin:10px auto;display:block}.small-link{font-size:24px;color:#0a7a0a;margin-right:16px;font-weight:bold}.bottomnav{position:fixed;bottom:0;left:0;right:0;background:#fff;display:flex;justify-content:space-around;padding:16px 0;border-top:1px solid #ddd}.bottomnav a{text-decoration:none;color:#555;font-size:20px;text-align:center;font-weight:bold}.bottomnav a.active{color:#0a7a0a;font-weight:900}.features{display:flex;justify-content:space-around;text-align:center;margin:18px 0;font-size:22px;font-weight:bold}.lang{position:absolute;top:10px;right:10px;background:#fff;color:#0a6a1a;padding:10px 14px;border-radius:20px;font-weight:900;text-decoration:none;font-size:20px}</style>"""
def nav(a):
    return "<div class='bottomnav'><a href='/'"+(" class='active'" if a=='h' else "")+">Home</a><a href='/market'"+(" class='active'" if a=='m' else "")+">Market</a><a href='/my_orders'"+(" class='active'" if a=='o' else "")+">Chats</a><a href='/login-page'>Profile</a></div>"
def card(it,i,can=False,order=True):
    ph=cp(it.get('phone',''))
    cur=CUR.get(it.get('country','Other'),'Ksh')
    img="<img src='"+it.get('photo','')+"'>" if it.get('photo','').startswith('data:') else ("<img src='/"+it.get('photo','')+"'>" if it.get('photo','') else "")
    sold=it.get('status2')=='Sold'
    st="<b style='color:red'>SOLD</b>" if sold else "<b style='color:green'>Available</b>"
    con="" if sold else "<div class='contact'><a class='call' href='tel:"+it.get('phone','')+"'>CALL</a><a class='wa' href='https://wa.me/"+ph+"?text=Hi "+it.get('farmer','')+", I want to buy "+it.get('item','')+"' target='_blank'>WHATSAPP</a><a class='sms' href='sms:"+it.get('phone','')+"'>SMS</a></div>"
    ob="" if sold or not order else "<a class='btn' href='/order/"+str(i)+"'>ORDER NOW</a>"
    db="<a class='btn del' href='/delete/"+str(i)+"'>DELETE</a><a class='small-link' href='/edit/"+str(i)+"'>Edit</a> <a class='small-link' href='/mark_sold/"+str(i)+"'>Mark Sold</a>" if can else ""
    return "<div class='card'>"+img+"<h2>"+it.get('type','')+" - "+it.get('item','')+"</h2><p>"+it.get('farmer','')+" | "+it.get('location','')+" | "+it.get('country','')+" | Verified Farmer | "+st+"</p><p>Rating: "+str(it.get('rating_avg','New'))+" | Grade: "+it.get('grade','')+" | Harvest: "+it.get('harvest','')+"</p><p>"+it.get('details','')+"</p><p class='price'>Qty: "+it.get('qty','')+" "+it.get('unit','Kg')+" | Price: "+cur+" "+it.get('price','')+"</p>"+con+ob+db+"<a class='report' href='/report/"+str(i)+"'>Report If Fake</a></div>"


@app.route('/lang/<lg>')
def set_lang(lg):
    session['lang']=lg
    return redirect('/')
@app.route('/')
def home():
    l="<a class='lang' href='/lang/sw'>SW | EN</a>" if session.get('lang')!='sw' else "<a class='lang' href='/lang/en'>EN | SW</a>"
    h=S+"<div style='position:relative'>"+l+"<div class='header'><img class='owner-photo' src='/static/uploads/tonny.jpg'><h1>FARMERLINK</h1><p>Global Marketplace - Farmers and Buyers Worldwide</p><p style='font-size:26px'>By Developer - Webuye, Bungoma, Kenya</p><span class='badge'>SAFETY FIRST</span></div></div>"
    h+="<div class='wrap'><div class='safety'><h2>"+T('safety')+"</h2><p>NEVER share your PIN<br>Meet in public<br>Check product before paying<br>Report fake sellers</p></div>"
    h+="<div class='card' style='text-align:center'><h2>"+T('welcome')+"</h2><a class='btn' href='/login-page'>"+T('farmer')+"<br><span style='font-size:22px;font-weight:normal'>Sell Globally</span></a><a class='btn btn-blue' href='/market'>"+T('buyer')+"<br><span style='font-size:22px;font-weight:normal'>Buy Worldwide</span></a><p>Kenya - Uganda - Tanzania - Nigeria - Ghana - India - USA - UK</p><p><a href='/privacy'>Privacy and Terms</a></p></div><div class='features'><div>Fresh Produce</div><div>Trusted Trade</div><div>Worldwide Reach</div></div></div>"+nav('h')
    return render_template_string(h)
@app.route('/login-page')
def lp():
    o="".join(["<option>"+c+"</option>" for c in C])
    h=S+"<div class='header'><h1>Farmer Login</h1><p>Secure - PIN is Private</p></div><div class='wrap'><div class='card'><form action='/login' method='post'><label>Name</label><input name='name' required><label>Phone +254...</label><input name='phone' required><label>Country</label><select name='country'>"+o+"</select><label>Location</label><input name='location' required><label>PIN</label><input name='pin' type='password' required><button>CONTINUE</button></form></div></div>"
    return render_template_string(h)
@app.route('/login',methods=['POST'])
def login():
    f=request.form
    u=load(USERS,[])
    ex=[x for x in u if x['phone']==f['phone']]
    if ex and ex[0]['pin']!=hp(f['pin']): return render_template_string(S+"<div class='wrap'><div class='card'><h2>Wrong PIN</h2><a class='btn' href='/login-page'>Try Again</a></div></div>")
    if not ex:
        u.append({'name':f['name'],'phone':f['phone'],'location':f['location'],'country':f['country'],'pin':hp(f['pin'])});save(USERS,u)
    session['temp']={'name':f['name'],'phone':f['phone'],'location':f['location'],'country':f['country']}
    otp=str(random.randint(1000,9999));session['otp']=otp
    h=S+"<div class='wrap'><div class='card'><h2>Enter OTP Code</h2><p>DEMO OTP: <b style='font-size:40px;color:green'>"+otp+"</b></p><p class='small'>In real app this comes by SMS.</p><form action='/verify_otp' method='post'><input name='otp' required><button>VERIFY OTP</button></form></div></div>"
    return render_template_string(h)
@app.route('/verify_otp',methods=['POST'])
def vo():
    if request.form.get('otp')!=session.get('otp'): return render_template_string(S+"<div class='wrap'><div class='card'><h2>Wrong OTP</h2><a class='btn' href='/login-page'>Try Again</a></div></div>")
    session['user']=session.get('temp')
    return redirect('/dashboard')


@app.route('/dashboard')
def dash():
    if 'user' not in session: return redirect('/login-page')
    u=session['user'];items=load(DB,[]);my=[x for x in items if x['phone']==u['phone']]
    cards="".join([card(it,items.index(it),it['phone']==u['phone'],False) for it in items]) or "<p>No listings yet.</p>"
    h=S+"<div class='header'><h1>Welcome, "+u['name']+"!</h1><p>"+u['country']+" | "+u['location']+"</p><p>My Listings: "+str(len(my))+"</p></div><div class='wrap'><div class='card'><h2>Add Crop To Sell</h2>"
    h+="<form action='/add' method='post' enctype='multipart/form-data'><label>Type</label><select name='type'><option>Crop</option><option>Animals</option><option>Seeds</option></select><label>Name</label><input name='item' required><label>Details</label><textarea name='details'></textarea><label>Qty</label><input name='qty' required><label>Unit</label><select name='unit'><option>Kg</option><option>90 kg bag</option><option>50 kg bag</option><option>Crate</option><option>Bunch</option></select><label>Grade</label><select name='grade'><option>Grade 1 - Best</option><option>Grade 2 - Good</option><option>Grade 3 - Fair</option></select><label>Harvest Date</label><input name='harvest' type='date'><label>Price</label><input name='price' type='number' required><label>Photo</label><input type='file' name='photo' accept='image/*'><button>ADD FOR SALE</button></form></div>"
    h+="<h2>Global Market</h2>"+cards+"<a class='btn btn-blue' href='/market'>VIEW MARKET</a><a class='btn btn-yellow' href='/my_orders'>MY ORDERS</a><a class='btn del' href='/logout'>LOG OUT</a></div>"+nav('h')
    return render_template_string(h)
@app.route('/market')
def market():
    q=request.args.get('search','').lower()
    items=[x for x in load(DB,[]) if x.get('status2')!='Sold']
    if q: items=[x for x in items if q in (x.get('item','')+x.get('location','')+x.get('country','')+x.get('farmer','')).lower()]
    full=load(DB,[])
    cards="".join([card(it,full.index(it),False,True) for it in items]) or "<p>No products found.</p>"
    h=S+"<div class='header'><h1>"+T('market')+"</h1><p>Buy From Farmers Anywhere</p></div><div class='wrap'><form method='get' action='/market'><input name='search' placeholder='Search...'><button>"+T('search')+"</button></form>"+cards+"<a class='btn' href='/login-page'>I AM A FARMER</a><a class='btn btn-blue' href='/'>HOME</a></div>"+nav('m')
    return render_template_string(h)
@app.route('/order/<int:i>')
def op(i):
    it=load(DB,[])[i]
    h=S+"<div class='wrap'><div class='card'><h2>Order "+it.get('item','')+"</h2><p>From "+it.get('farmer','')+" - "+it.get('price','')+" per "+it.get('unit','Kg')+"</p><form method='post' action='/place_order/"+str(i)+"'><label>Your Name</label><input name='buyer_name' required><label>Your Phone</label><input name='buyer_phone' required><label>How many?</label><input name='want_qty' required><button>PLACE ORDER</button></form></div></div>"
    return render_template_string(h)
@app.route('/place_order/<int:i>',methods=['POST'])
def po(i):
    o=load(ORDERS,[]);o.append({'listing_id':i,'buyer_name':request.form.get('buyer_name',''),'buyer_phone':request.form.get('buyer_phone',''),'qty':request.form.get('want_qty',''),'status':'Pending','paid':'Not Paid','rating':0});save(ORDERS,o)
    a=load(ORDERS,[]);oid=a[-1]['id'] if a and a[-1].get('id') is not None else len(a)-1
    return redirect('/pay/'+str(oid))
@app.route('/pay/<int:oid>')
def pay(oid):
    h=S+"<div class='wrap'><div class='card'><h2>Pay with M-Pesa</h2><p>DEMO M-Pesa - Paybill 522522 | Account FARMERLINK | Till 123456</p><a class='btn' href='/mark_paid/"+str(oid)+"'>I HAVE PAID WITH M-PESA</a><a class='btn btn-blue' href='/my_orders'>Skip - Pay Cash</a></div></div>"
    return render_template_string(h)
@app.route('/mark_paid/<int:oid>')
def mp(oid):
    o=load(ORDERS,[])
    for x in o:
        if str(x.get('id'))==str(oid) or o.index(x)==oid: x['paid']='Paid via M-Pesa'
    save(ORDERS,o);return redirect('/my_orders')
@app.route('/my_orders')
def mo():
    o=load(ORDERS,[]);items=load(DB,[])
    h=S+"<div class='header'><h1>MY ORDERS</h1><p>Track - Pending / Accepted / Completed</p></div><div class='wrap'>"
    if not o: h+="<div class='card'><p>No orders yet.</p></div>"
    for idx,x in enumerate(o):
        nm=items[x['listing_id']].get('item','?') if 0<=x['listing_id']<len(items) else "?"
        oid=x.get('id') if x.get('id') is not None else idx
        h+="<div class='card'><h2>Order: "+nm+"</h2><p>Buyer: "+x['buyer_name']+" | Qty: "+x['qty']+"</p><p>Status: <b>"+x['status']+"</b> | Payment: <b>"+x['paid']+"</b></p><a class='btn' href='/update_order/"+str(oid)+"/Accepted'>Accept</a><a class='btn btn-blue' href='/update_order/"+str(oid)+"/Completed'>Completed</a><a class='small-link' href='/update_order/"+str(oid)+"/Cancelled'>Cancel</a> <a class='small-link' href='/rate/"+str(oid)+"'>Rate Farmer</a></div>"
    h+="<a class='btn' href='/market'>Back To Market</a></div>"+nav('o')
    return render_template_string(h)
@app.route('/update_order/<int:oid>/<st>')
def uo(oid,st):
    o=load(ORDERS,[])
    for x in o:
        if str(x.get('id'))==str(oid) or o.index(x)==oid: x['status']=st
    save(ORDERS,o);return redirect('/my_orders'@app.route('/rate/<int:oid>',methods=['GET','POST'])
def rate(oid):
    if request.method=='POST':
        o=load(ORDERS,[])
        for x in o:
            if str(x.get('id'))==str(oid) or o.index(x)==oid: x['rating']=int(request.form.get('stars','5'));x['status']='Completed'
        save(ORDERS,o);return redirect('/my_orders')
    return render_template_string(S+"<div class='wrap'><div class='card'><h2>Rate Farmer</h2><form method='post'><select name='stars'><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select><button>SUBMIT RATING</button></form></div></div>")
@app.route('/add',methods=['POST'])
def add():
    if 'user' not in session: return redirect('/login-page')
    u=session['user'];photo="";f=request.files.get('photo')
    if f and f.filename:
        d=f.read()
        if len(d)>900000: return render_template_string(S+"<div class='wrap'><div class='card'><h2>Photo Too Big!</h2><a class='btn' href='/dashboard'>Go Back</a></div></div>")
        photo="data:image/jpeg;base64,"+base64.b64encode(d).decode()
    save_new({'farmer':u['name'],'phone':u['phone'],'location':u['location'],'country':u['country'],'type':request.form['type'],'item':request.form['item'],'details':request.form['details'],'qty':request.form['qty'],'price':request.form['price'],'photo':photo,'unit':request.form.get('unit','Kg'),'harvest':request.form.get('harvest',''),'grade':request.form.get('grade','')})
    return redirect('/dashboard')
@app.route('/edit/<int:i>',methods=['GET','POST'])
def edit(i):
    if 'user' not in session: return redirect('/login-page')
    items=load(DB,[])
    if not (0<=i<len(items)) or items[i]['phone']!=session['user']['phone']: return redirect('/dashboard')
    it=items[i]
    if request.method=='POST':
        upd_idx(i,{'item':request.form['item'],'details':request.form['details'],'qty':request.form['qty'],'price':request.form['price'],'unit':request.form.get('unit','Kg'),'harvest':request.form.get('harvest',''),'grade':request.form.get('grade','')});return redirect('/dashboard')
    h=S+"<div class='wrap'><div class='card'><h2>Edit "+it.get('item','')+"</h2><form method='post'><input name='item' value='"+it.get('item','')+"' required><textarea name='details'>"+it.get('details','')+"</textarea><input name='qty' value='"+it.get('qty','')+"' required><input name='price' value='"+it.get('price','')+"' required><input name='harvest' type='date' value='"+it.get('harvest','')+"'><input name='grade' value='"+it.get('grade','')+"'><button>SAVE</button></form></div></div>"
    return render_template_string(h)
@app.route('/mark_sold/<int:i>')
def ms(i):
    items=load(DB,[])
    if 0<=i<len(items) and items[i]['phone']==session['user']['phone']: sold_idx(i)
    return redirect('/dashboard')
@app.route('/delete/<int:i>')
def dl(i):
    items=load(DB,[])
    if 0<=i<len(items) and items[i]['phone']==session['user']['phone']: del_idx(i)
    return redirect('/dashboard')
@app.route('/report/<int:i>')
def rep(i):
    return render_template_string(S+"<div class='wrap'><div class='card'><h2>Thank You - Report Received</h2><a class='btn' href='/market'>Back To Market</a></div></div>")
@app.route('/privacy')
def priv():
    return render_template_string(S+"<div class='wrap'><div class='card'><h2>Privacy - FarmerLink</h2><p>We do not sell your data. We do not show your PIN. M-Pesa is demo until Daraja keys added.</p><p>Developer, Webuye, Bungoma, Kenya</p><a class='btn' href='/'>Back Home</a></div></div>")
@app.route('/logout')
def lo():
    session.clear();return redirect('/')
if __name__=='__main__':
    app.run(host='0.0.0.0',port=10000)
