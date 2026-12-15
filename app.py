from flask import Flask, request, redirect, session, render_template_string
import json, os, hashlib
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.secret_key = 'farmerlink-secret-2026-secure'
app.config['UPLOAD_FOLDER'] = 'static/uploads'
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs('data', exist_ok=True)
DB='data/listings.json'
USERS='data/users.json'

def load(p, d=[]):
    if os.path.exists(p):
        try:
            with open(p) as f: return json.load(f)
        except: return d
    return d
def save(p, data):
    with open(p,'w') as f: json.dump(data,f)
def hash_pin(pin): return hashlib.sha256(pin.encode()).hexdigest()

STYLE="""
<style>
*{box-sizing:border-box}
body{font-family:Arial,sans-serif;background:linear-gradient(#e8ffe8,#ffffff);margin:0;padding:0}
.header{background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:white;padding:30px 15px;text-align:center;border-radius:0 0 30px 30px;box-shadow:0 5px 20px rgba(0,0,0,.2)}
.header h1{font-size:48px;margin:0}
.header p{font-size:26px}
.wrap{padding:15px}
.card{background:white;border-radius:20px;padding:22px;margin:20px 0;box-shadow:0 5px 20px rgba(0,0,0,.12);border:2px solid #d4f5d4}
h2{font-size:34px;color:#0a7a0a;margin:5px 0}
p,label{font-size:26px}
input,select,textarea{width:100%;font-size:26px;padding:18px;margin:10px 0;border:3px solid #2ecc71;border-radius:14px;background:#f9fff9}
button,.btn{display:block;width:100%;font-size:30px;font-weight:bold;background:linear-gradient(135deg,#0a7a0a,#2ecc71);color:white;padding:20px;border:none;border-radius:14px;margin:15px 0;text-align:center;text-decoration:none;box-shadow:0 4px 12px rgba(0,0,0,.2)}
.card img{width:100%;border-radius:16px}
.price{font-size:32px;color:#0a7a0a;font-weight:bold}
.badge{background:#ffe600;color:#000;padding:8px 16px;border-radius:20px;font-size:24px;font-weight:bold}
.del{background:linear-gradient(135deg,#cc0000,#ff4444)}
.small{font-size:22px;text-align:center;color:#555}
</style>
"""

@app.route('/')
def home():
    return render_template_string(STYLE+"""
    <div class='header'><h1>🌾 FARMERLINK 🌾</h1><p>Beautiful • Secure • For Farmers</p><span class='badge'>🔒 SECURE LOGIN</span></div>
    <div class='wrap'><div class='card'>
    <h2>👋 Welcome Farmer</h2><p>Log in safely to sell your crops, animals & seeds</p>
    <form action='/login' method='post'>
    <label>👤 Farmer Name</label><input name='name' placeholder='e.g Tony Weby' required>
    <label>📞 Phone Number</label><input name='phone' placeholder='0712345678' required>
    <label>📍 Location</label><input name='location' placeholder='Bungoma' required>
    <label>🔒 Secret PIN (4 digits - Keep it secret!)</label><input name='pin' type='password' placeholder='e.g 1234' required>
    <button>CONTINUE ➡️</button>
    </form><p class='small'>🔒 Your PIN is private. Nobody can see or delete your listings without it.</p>
    </div></div>""")

@app.route('/login', methods=['POST'])
def login():
    name=request.form['name']; phone=request.form['phone']; loc=request.form['location']; pin=request.form['pin']
    users=load(USERS,[])
    u=[x for x in users if x['phone']==phone]
    if u:
        if u[0]['pin']!=hash_pin(pin): return render_template_string(STYLE+"<div class='wrap'><div class='card'><h2>❌ Wrong PIN</h2><p>That PIN is not correct for this phone. Try again.</p><a class='btn' href='/'>⬅️ BACK</a></div></div>")
    else:
        users.append({'name':name,'phone':phone,'location':loc,'pin':hash_pin(pin)}); save(USERS,users)
    session['user']={'name':name,'phone':phone,'location':loc}
    return redirect('/dashboard')

@app.route('/dashboard')
def dashboard():
    if 'user' not in session: return redirect('/')
    u=session['user']; items=load(DB,[])
    cards=""
    for i,it in enumerate(items):
        img=f"<img src='/{it['photo']}'>" if it.get('photo') else ""
        can_del = it['phone']==u['phone']
        delbtn=f"<a class='btn del' href='/delete/{i}'>🗑️ DELETE MY LISTING</a>" if can_del else ""
        cards+=f"<div class='card'>{img}<h2>{it['type']} - {it['item']}</h2><p>👤 {it['farmer']} | 📞 {it['phone']} | 📍 {it['location']}</p><p>{it['details']}</p><p class='price'>Qty: {it['qty']} | Price: Ksh {it['price']}</p>{delbtn}</div>"
    if not cards: cards="<p style='text-align:center'>No listings yet. Be the first!</p>"
    return render_template_string(STYLE+f"""
    <div class='header'><h1>Welcome, {u['name']}! 👋</h1><p>📍 {u['location']} | 📞 {u['phone']} | 🔒 Logged In Securely</p></div>
    <div class='wrap'><div class='card'><h2>➕ Add Crop / Animals / Seeds To Sell</h2>
    <form action='/add' method='post' enctype='multipart/form-data'>
    <label>What Are You Selling?</label><select name='type'><option>🌽 Crop</option><option>🐄 Animals</option><option>🌱 Seeds</option></select>
    <label>Name - e.g Maize, Cow, Bean Seeds</label><input name='item' required>
    <label>Details</label><textarea name='details' placeholder='Fresh, healthy, dry...'></textarea>
    <label>Quantity / Kg</label><input name='qty' placeholder='100 Kg or 2 Cows' required>
    <label>Price - Ksh</label><input name='price' type='number' placeholder='50' required>
    <label>📸 Upload Photo - Beautiful Photo</label><input type='file' name='photo' accept='image/*'>
    <button>ADD FOR SALE ✅</button></form></div>
    <h2>🛒 All Farmers Selling Now</h2>{cards}
    <a class='btn del' href='/logout'>🚪 LOG OUT SECURELY</a></div>""")

@app.route('/add', methods=['POST'])
def add():
    if 'user' not in session: return redirect('/')
    u=session['user']; photo=""
    f=request.files.get('photo')
    if f and f.filename:
        fn=secure_filename(f.filename); photo=os.path.join(app.config['UPLOAD_FOLDER'],fn); f.save(photo)
    items=load(DB,[]); items.append({'farmer':u['name'],'phone':u['phone'],'location':u['location'],'type':request.form['type'],'item':request.form['item'],'details':request.form['details'],'qty':request.form['qty'],'price':request.form['price'],'photo':photo}); save(DB,items)
    return redirect('/dashboard')

@app.route('/delete/<int:idx>')
def delete(idx):
    if 'user' not in session: return redirect('/')
    items=load(DB,[])
    if 0<=idx<len(items) and items[idx]['phone']==session['user']['phone']:
        del items[idx]; save(DB,items)
    return redirect('/dashboard')

@app.route('/logout')
def logout():
    session.clear(); return redirect('/')

if __name__=='__main__': app.run(host='0.0.0.0',port=10000)
