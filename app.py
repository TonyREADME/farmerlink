import os, json
from flask import Flask, request, redirect, session, render_template_string
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.secret_key = "farmerlink-bungoma-beautiful-secure-2026"
UPLOAD_FOLDER = "static/uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs("static", exist_ok=True)
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
DATA_FILE = "farmerlink_data.json"
FARMERS_FILE = "farmers.json"

def load_data():
    if not os.path.exists(DATA_FILE): return []
    try:
        with open(DATA_FILE) as f: return json.load(f)
    except: return []
def save_data(d):
    with open(DATA_FILE,"w") as f: json.dump(d,f,indent=2)
def load_farmers():
    if not os.path.exists(FARMERS_FILE): return {}
    try:
        with open(FARMERS_FILE) as f: return json.load(f)
    except: return {}
def save_farmers(d):
    with open(FARMERS_FILE,"w") as f: json.dump(d,f,indent=2)

STYLE = """
<style>
*{box-sizing:border-box}
body{font-family:'Segoe UI',Arial,sans-serif;background:#f6fbf7;margin:0;padding:0;color:#111}
.header{background:linear-gradient(135deg,#14532d,#22c55e);color:white;text-align:center;padding:32px 16px 28px;border-radius:0 0 28px 28px;box-shadow:0 8px 20px rgba(0,0,0,.15)}
.header h1{margin:0;font-size:36px;letter-spacing:1px}
.header p{margin:6px 0;opacity:.95}
.pill{display:inline-block;background:rgba(255,255,255,.2);padding:6px 14px;border-radius:20px;font-size:13px;margin-top:8px}
.wrap{max-width:920px;margin:18px auto;padding:0 14px 30px}
.card{background:white;border-radius:20px;padding:20px;box-shadow:0 6px 18px rgba(0,0,0,.07);margin-bottom:16px}
input,select,textarea{width:100%;padding:13px;margin:8px 0;border:1.5px solid #e5e7eb;border-radius:12px;font-size:15px;background:#f9fafb}
input:focus{border-color:#22c55e;outline:none;background:white}
.btn{display:block;text-align:center;padding:15px;border-radius:14px;text-decoration:none;font-weight:800;margin:10px 0;border:none;cursor:pointer;width:100%;font-size:16px;box-shadow:0 4px 10px rgba(0,0,0,.08)}
.btn-green{background:linear-gradient(135deg,#15803d,#22c55e);color:white}
.btn-yellow{background:linear-gradient(135deg,#facc15,#f59e0b);color:#111}
.btn-dark{background:#111827;color:white}
.btn-outline{background:white;color:#15803d;border:2px solid #15803d}
.small{font-size:13px;color:#6b7280;line-height:1.5}
.badge{background:#dcfce7;color:#166534;padding:5px 11px;border-radius:20px;font-size:12px;font-weight:800}
.badge2{background:#fef3c7;color:#92400e;padding:5px 11px;border-radius:20px;font-size:12px;font-weight:800}
.crop-img{width:100%;height:210px;object-fit:cover;border-radius:16px}
.price{font-size:22px;font-weight:900;color:#15803d}
.topbar{display:flex;justify-content:space-between;align-items:center;background:white;padding:12px 16px;box-shadow:0 2px 10px rgba(0,0,0,.06);position:sticky;top:0;z-index:10}
.topbar a{color:#15803d;text-decoration:none;font-weight:800;font-size:14px}
.lock{background:#fef9c3;padding:13px;border-radius:12px;text-align:center;font-size:14px;border:1px dashed #f59e0b}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
@media(max-width:600px){.grid{grid-template-columns:1fr}.header h1{font-size:30px}}
.feature{display:flex;gap:10px;align-items:center;background:#f0fdf4;padding:12px;border-radius:14px;margin:8px 0}
.icon{font-size:24px}
</style>
"""

@app.route("/")
def home():
    user=session.get("farmer_name")
    return render_template_string(STYLE+f"""
    <div class="header"><div style="font-size:50px">🌾</div><h1>FARMERLINK</h1><p>Connecting Farmers Directly to Buyers — No Middleman</p><span class="pill">📍 Bungoma • Kenya 🇰🇪 • 🔒 SECURED & VERIFIED</span></div>
    <div class="wrap">
    <div class="card" style="text-align:center">
    <h2 style="margin:0">Fresh From Bungoma Farms 🥬</h2><p class="small">Buy directly from the farmer. Better price for farmer, fresher food for you.</p>
    {'<p><b>👋 Hello, '+user+' ✅</b> <a href="/logout">Logout</a></p>' if user else ''}
    <div class="grid">
    <a class="btn btn-green" href="/register" style="margin:0">👨‍🌾<br>I AM A<br>FARMER<br><span style="font-weight:400;font-size:13px">Add Crop • Earn More</span></a>
    <a class="btn btn-yellow" href="/buy" style="margin:0">🛒<br>I AM A<br>BUYER<br><span style="font-weight:400;font-size:13px">Buy Fresh • Save Money</span></a>
    </div>
    {'<a class="btn btn-dark" href="/add">➕ Add New Crop</a><a class="btn btn-outline" href="/my_crops">📦 My Crops & Buyer Requests</a>' if user else ''}
    </div>
    <div class="grid">
    <div class="card"><div class="feature"><span class="icon">🔒</span><div><b>Phone Hidden</b><br><span class="small">Buyers must request to see it</span></div></div></div>
    <div class="card"><div class="feature"><span class="icon">🔑</span><div><b>PIN Protected</b><br><span class="small">Only you can manage your crops</span></div></div></div>
    </div>
    <div class="card"><h3 style="margin:0">✨ Why FarmerLink?</h3><p class="small">✅ No middleman — Farmer gets full price<br>✅ Fresh today — Direct from Kongoni, Kimilili, Webuye<br>✅ Fast — Call or WhatsApp farmer in 1 click</p></div>
    <p style="text-align:center" class="small">Made with ❤️ in Bungoma, Kenya</p>
    </div>
    """)

@app.route("/register", methods=["GET","POST"])
def register():
    msg=""
    if request.method=="POST":
        name=request.form.get("name","").strip(); phone=request.form.get("phone","").strip(); pin=request.form.get("pin","").strip()
        if len(pin)!=4 or not pin.isdigit(): msg="⚠️ PIN must be exactly 4 numbers!"
        elif len(phone)<10: msg="⚠️ Enter valid phone like 0712345678"
        else:
            farmers=load_farmers()
            if phone in farmers:
                if check_password_hash(farmers[phone]["pin"], pin):
                    session["farmer_phone"]=phone; session["farmer_name"]=farmers[phone]["name"]; return redirect("/")
                else: msg="❌ Wrong PIN for this phone!"
            else:
                farmers[phone]={"name":name,"pin":generate_password_hash(pin)}; save_farmers(farmers)
                session["farmer_phone"]=phone; session["farmer_name"]=name; return redirect("/")
    return render_template_string(STYLE+f"""
    <div class="topbar"><a href="/">← Home</a><span>🔒 Secure</span></div>
    <div class="wrap"><div class="card" style="text-align:center"><div style="font-size:48px">👨‍🌾</div><h2>Farmer Login / Register</h2><p class="small">New? Choose a 4-digit PIN.<br>Returning? Use same phone + PIN.</p><p style="color:red;font-weight:bold">{msg}</p>
    <form method="POST" style="text-align:left"><label class="small">Full Name</label><input name="name" placeholder="e.g Tony Weby" required><label class="small">Phone Number</label><input name="phone" placeholder="0712345678" required><label class="small">4-Digit PIN (Keep Secret)</label><input name="pin" placeholder="••••" maxlength="4" type="password" required><button class="btn btn-green">🔒 Continue Securely</button></form>
    <div class="lock">🔒 Your PIN is encrypted. Even we cannot see it.</div></div></div>
    """)

@app.route("/logout")
def logout(): session.clear(); return redirect("/")

@app.route("/add", methods=["GET","POST"])
def add():
    if "farmer_phone" not in session: return redirect("/register")
    if request.method=="POST":
        data=load_data(); file=request.files.get("photo"); fname=""
        if file and file.filename:
            fname=secure_filename(file.filename); file.save(os.path.join(app.config['UPLOAD_FOLDER'], fname))
        data.append({"id":len(data)+1,"farmer":session.get("farmer_name"),"phone":session.get("farmer_phone"),"crop":request.form.get("crop"),"quantity":request.form.get("quantity"),"price":request.form.get("price"),"location":request.form.get("location"),"photo":fname,"requests":[]}); save_data(data); return redirect("/buy")
    return render_template_string(STYLE+"""
    <div class="topbar"><a href="/">← Home</a><a href="/logout">Logout</a></div>
    <div class="wrap"><div class="card"><h2>➕ Add Your Crop</h2><p class="small">Add beautiful photo — buyers buy with eyes first!</p>
    <form method="POST" enctype="multipart/form-data"><input name="crop" placeholder="🌽 Crop e.g Maize" required><input name="quantity" placeholder="📦 Quantity e.g 100 Kg" required><input name="price" placeholder="💰 Price per Kg e.g 50" required><input name="location" placeholder="📍 Location e.g Kongoni, Bungoma" required><label class="small">📸 Photo of your crop</label><input type="file" name="photo" accept="image/*"><button class="btn btn-green">✅ Publish Crop</button></form></div></div>
    """)

@app.route("/buy")
def buy():
    crops=load_data(); search=request.args.get("q","").lower()
    if search: crops=[c for c in crops if search in c.get("crop","").lower() or search in c.get("location","").lower()]
    cards=""
    for c in reversed(crops):
        img=f"/static/uploads/{c['photo']}" if c.get("photo") else "https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=800"
        cards+=f"""<div class="card"><img class="crop-img" src="{img}"><div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><h3 style="margin:0">{c.get('crop')}</h3><span class="badge">{c.get('location')}</span></div><p class="small">👨‍🌾 {c.get('farmer')} • 📦 {c.get('quantity')}</p><p><span class="price">KSh {c.get('price')}</span> <span class="small">per Kg</span> <span class="badge2">🔒 Phone Hidden</span></p><a class="btn btn-yellow" href="/request/{c.get('id')}">🔓 Request Farmer's Contact</a></div>"""
    if not cards: cards="<div class='card'><p>🌱 No crops yet. Farmers, be the first to add!</p></div>"
    return render_template_string(STYLE+f"""
    <div class="topbar"><a href="/">← Home</a><a href="/register">Farmer Login</a></div>
    <div class="wrap"><div class="card"><h2 style="margin:0">🛒 Fresh Market</h2><p class="small">Beautiful, fresh, direct from Bungoma farms</p><form><input name="q" placeholder="🔍 Search Maize, Kongoni..." value="{request.args.get('q','')}"><button class="btn btn-green">Search</button></form></div>{cards}</div>
    """)

@app.route("/request/<int:cid>", methods=["GET","POST"])
def req_contact(cid):
    crops=load_data(); crop=next((c for c in crops if c.get("id")==cid),None)
    if not crop: return redirect("/buy")
    if request.method=="POST":
        bname=request.form.get("bname","").strip(); bphone=request.form.get("bphone","").strip()
        if len(bphone)>=10 and bname:
            crop.setdefault("requests",[]).append({"buyer":bname,"phone":bphone}); save_data(crops)
            return render_template_string(STYLE+f"""
            <div class="wrap"><div class="card" style="text-align:center"><div style="font-size:48px">✅</div><h2>Contact Unlocked!</h2><p>{crop.get('farmer')} • {crop.get('crop')} • KSh {crop.get('price')}</p><h2 style="color:#15803d">📞 {crop.get('phone')}</h2>
            <a class="btn btn-green" href="tel:{crop.get('phone')}">📞 Call Farmer Now</a>
            <a class="btn btn-dark" href="https://wa.me/254{crop.get('phone')[-9:]}?text=Hello%20I%20want%20to%20buy%20your%20{crop.get('crop')}">💬 WhatsApp Farmer</a>
            <p class="small">Farmer also got your number: {bphone}. Be respectful, only call about buying.</p><a href="/buy">← Back to Market</a></div></div>
            """)
    return render_template_string(STYLE+f"""
    <div class="wrap"><div class="card" style="text-align:center"><div style="font-size:48px">🔒</div><h2>Request Contact</h2><p>To protect <b>{crop.get('farmer')}</b> from scammers,<br>enter your details to see number for <b>{crop.get('crop')}</b>.</p><div class="lock">🔒 Your details go ONLY to this farmer.</div>
    <form method="POST" style="text-align:left"><input name="bname" placeholder="Your Name" required><input name="bphone" placeholder="Your Phone 0712345678" required><button class="btn btn-yellow">🔓 Show Farmer's Number</button></form></div></div>
    """)

@app.route("/my_crops")
def my_crops():
    if "farmer_phone" not in session: return redirect("/register")
    crops=[c for c in load_data() if c.get("phone")==session.get("farmer_phone")]
    html=""
    for c in crops:
        reqs="<br>".join([f"👤 {r['buyer']} - {r['phone']}" for r in c.get("requests",[])]) or "No requests yet"
        html+=f"<div class='card'><h3>{c.get('crop')} - {c.get('quantity')}</h3><p>KSh {c.get('price')} • {c.get('location')}<br><b>Buyer Requests:</b><br>{reqs}</p><a href='/delete/{c.get('id')}' style='color:red;font-weight:bold'>🗑️ Delete My Crop</a></div>"
    if not html: html="<div class='card'><p>You have no crops yet.</p></div>"
    return render_template_string(STYLE+f"<div class='topbar'><a href='/'>← Home</a></div><div class='wrap'><h2>📦 My Crops - {session.get('farmer_name')}</h2>{html}</div>")

@app.route("/delete/<int:cid>")
def delete_crop(cid):
    if "farmer_phone" not in session: return redirect("/register")
    data=[c for c in load_data() if not (c.get("id")==cid and c.get("phone")==session.get("farmer_phone"))]; save_data(data); return redirect("/my_crops")

if __name__=="__main__": app.run(host="0.0.0.0", port=8550, debug=True)
