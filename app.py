from flask import Flask, request, redirect, session, render_template_string
import json, os, hashlib
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.secret_key = 'farmerlink-global-secure-2026'
app.config['UPLOAD_FOLDER'] = 'static/uploads'
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs('data', exist_ok=True)
DB='data/listings.json'; USERS='data/users.json'; REPORTS='data/reports.json'

def load(p,d=[]):
    if os.path.exists(p):
        try:
            with open(p) as f: return json.load(f)
        except: return d
    return d
def save(p,data):
    with open(p,'w') as f: json.dump(data,f)
def hash_pin(pin): return hashlib.sha256(pin.encode()).hexdigest()
def clean_phone(ph):
    ph=''.join(filter(str.isdigit,ph))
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
</style>
"""
def country_opts(): return "".join([f"<option>{c}</option>" for c in COUNTRIES])
def listing_card(it, idx=None, can_del=False):
    img=f"<img src='/{it['photo']}'>" if it.get('photo') else ""
    ph=clean_phone(it['phone']); cur=CURRENCIES.get(it.get('country','Other 🌍'),'Ksh')
    contact=f"<div class='contact'><a class='call' href='tel:{it['phone']}'>📞 CALL</a><a class='wa' href='https://wa.me/{ph}?text=Hi {it['farmer']}, I saw your {it['item']} on FARMERLINK. I want to buy.' target='_blank'>💬 WHATSAPP</a><a class='sms' href='sms:{it['phone']}'>✉️ SMS</a></div>"
    delbtn=f"<a class='btn del' href='/delete/{idx}'>🗑️ DELETE MY LISTING</a>" if can_del else ""
    rep=f"<a class='report' href='/report/{idx}'>⚠️ Report This Listing If Fake / Unsafe</a>" if idx is not None else ""
    return f"<div class='card'>{img}<h2>{it['type']} - {it['item']}</h2><p>👤 {it['farmer']} | 📍 {it['location']} | {it.get('country','')} | ✅ Verified Farmer</p><p>{it['details']}</p><p class='price'>Qty: {it['qty']} | Price: {cur} {it['price']}</p>{contact}{delbtn}{rep}</div>"

@app.route('/')
def home():
    return render_template_string(STYLE+"""
    <div class='header'><h1>🌾 FARMERLINK 🌍</h1><p>Global Marketplace - Farmers & Buyers Worldwide</p><span class='badge'>🔒 SAFETY FIRST</span></div>
    <div class='wrap'>
    <div class='safety'><h2>🛡️ Stay Safe - Read This!</h2><p>✅ NEVER share your PIN with anyone<br>✅ Meet in a public place<br>✅ Check product before paying<br>✅ Use WhatsApp / Call inside the app<br>✅ Report fake sellers immediately</p></div>
    <div class='card' style='text-align:center'><h2>👋 Welcome! Who Are You?</h2>
    <a class='btn' href='/login-page'>👨‍🌾 I AM A FARMER<br><span style='font-size:22px'>Join from Any Country & Sell Globally</span></a>
    <a class='btn btn-blue' href='/market'>🛒 I AM A BUYER<br><span style='font-size:22px'>Buy From Farmers Worldwide</span></a>
    <p>🌍 Kenya • Uganda • Tanzania • Nigeria • Ghana • India • USA • UK • + More</p></div></div>""")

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
    u=session['user']; items=load(DB,[]); cards=""
    for i,it in enumerate(items): cards+=listing_card(it,i,it['phone']==u['phone'])
    if not cards: cards="<p style='text-align:center'>No listings yet. Be first in the world!</p>"
    return render_template_string(STYLE+f"""
    <div class='header'><h1>Welcome, {u['name']}! 👋</h1><p>🌍 {u['country']} | 📍 {u['location']} | 🔒 Securely Logged In</p></div>
    <div class='wrap'><div class='card'><h2>➕ Add Crop / Animals / Seeds To Sell Globally</h2>
    <form action='/add' method='post' enctype='multipart/form-data'>
    <label>What Are You Selling?</label><select name='type'><option>🌽 Crop</option><option>🐄 Animals</option><option>🌱 Seeds</option></select>
    <label>Name</label><input name='item' placeholder='Maize / Cow / Bean Seeds' required>
    <label>Details - Be Honest For Safety</label><textarea name='details' placeholder='Fresh, healthy...'></textarea>
    <label>Quantity</label><input name='qty' placeholder='100 Kg' required>
    <label>Price</label><input name='price' type='number' required>
    <label>📸 Upload Product Photo</label><input type='file' name='photo' accept='image/*'>
    <button>ADD FOR SALE GLOBALLY ✅</button></form></div>
    <div class='safety'><h2>🛡️ Safety Reminder</h2><p>Never send money before seeing product. Meet in public. Report suspicious sellers.</p></div>
    <h2>🛒 Global Market - Talk & Buy Worldwide</h2>{cards}
    <a class='btn btn-blue' href='/market'>🌍 VIEW GLOBAL MARKET</a><a class='btn del' href='/logout'>🚪 LOG OUT SECURELY</a></div>""")

@app.route('/market')
def market():
    items=load(DB,[]); cards=""
    for i,it in enumerate(items): cards+=listing_card(it,i,False)
    if not cards: cards="<p style='text-align:center'>No products yet worldwide. Check later!</p>"
    return render_template_string(STYLE+f"<div class='header'><h1>🛒 GLOBAL MARKET 🌍</h1><p>Buy From Farmers Anywhere - Call / WhatsApp / SMS</p></div><div class='wrap'><div class='safety'><p>🛡️ <b>Safe Buying:</b> Talk first on WhatsApp, check photo, meet in public, never share PIN or bank code.</p></div>{cards}<a class='btn' href='/login-page'>👨‍🌾 I AM A FARMER</a><a class='btn btn-blue' href='/'>⬅️ HOME</a></div>")

@app.route('/add', methods=['POST'])
def add():
    if 'user' not in session: return redirect('/login-page')
    u=session['user']; photo=""
    f=request.files.get('photo')
    if f and f.filename:
        fn=secure_filename(f.filename); photo=os.path.join(app.config['UPLOAD_FOLDER'],fn); f.save(photo)
    items=load(DB,[]); items.append({'farmer':u['name'],'phone':u['phone'],'location':u['location'],'country':u['country'],'type':request.form['type'],'item':request.form['item'],'details':request.form['details'],'qty':request.form['qty'],'price':request.form['price'],'photo':photo}); save(DB,items)
    return redirect('/dashboard')
@app.route('/delete/<int:idx>')
def delete(idx):
    if 'user' not in session: return redirect('/login-page')
    items=load(DB,[])
    if 0<=idx<len(items) and items[idx]['phone']==session['user']['phone']: del items[idx]; save(DB,items)
    return redirect('/dashboard')
@app.route('/report/<int:idx>')
def report(idx):
    reps=load(REPORTS,[]); reps.append({'idx':idx}); save(REPORTS,reps)
    return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>✅ Thank You - Report Received</h2><p>Our safety team will review this listing. For your safety, do not contact this seller if you feel unsafe.</p><a class='btn' href='/market'>Back To Market</a></div></div>")
@app.route('/logout')
def logout(): session.clear(); return redirect('/')
if __name__=='__main__': app.run(host='0.0.0.0',port=10000)
