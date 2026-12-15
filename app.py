import os, requests
from flask import Flask, request, redirect, render_template_string
app = Flask(__name__)
SUPABASE_URL = "https://xctnhrehvhbpxpyuqjch.supabase.co"
SUPABASE_KEY = "sb_publishable_8U6YHk0d3lXQnXuFNWKAcw_n274hEPJ"
HEADERS = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}", "Content-Type": "application/json", "Prefer": "return=representation"}
HTML = """
<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font-family:Arial; background:#e8f5e9; margin:0; padding:15px}
h1{font-size:42px; text-align:center; color:#1b5e20; margin:5px}
p.sub{font-size:22px; text-align:center; color:#2e7d32; font-weight:bold}
.card{background:white; border-radius:20px; padding:20px; margin:15px 0; box-shadow:0 4px 10px #0002}
label{font-size:24px; font-weight:bold; color:#333; display:block; margin-top:15px}
input{width:100%; font-size:26px; padding:18px; margin-top:8px; border:3px solid #4caf50; border-radius:15px; box-sizing:border-box}
button{width:100%; font-size:30px; font-weight:bold; padding:20px; background:#2e7d32; color:white; border:none; border-radius:15px; margin-top:20px}
.farmer{background:#f1f8e9; border-left:8px solid #2e7d32; padding:15px; border-radius:15px; margin:12px 0}
.farmer b{font-size:28px; color:#1b5e20}
.farmer span{font-size:24px; color:#333; display:block; margin-top:4px}
.del{color:red; font-size:22px; text-decoration:none; font-weight:bold}
</style></head><body>
<h1>🌾 FARMERLINK</h1><p class="sub">Bungoma Farmers Market</p>
<div class="card">
<form method="post" action="/add">
<label>Farmer Name</label><input name="name" required placeholder="e.g. Tony Weby">
<label>Phone</label><input name="phone" required placeholder="0712...">
<label>Location</label><input name="location" placeholder="e.g. Bungoma Town">
<label>Crop</label><input name="crop" required placeholder="e.g. Maize">
<label>Kg Available</label><input name="kg" required placeholder="e.g. 100">
<label>Price per Kg (KSh)</label><input name="price" required placeholder="e.g. 50">
<button type="submit">✅ ADD FARMER</button>
</form></div>
<h1 style="font-size:32px">👨‍🌾 Farmers Today</h1>
{% for f in farmers %}
<div class="farmer"><b>{{f['name']}}</b><span>📞 {{f['phone']}} | 📍 {{f['location']}}</span><span>🌾 {{f['crop']}} — {{f['kg']}} Kg @ KSh {{f['price']}}</span><a class="del" href="/delete/{{f['id']}}">🗑️ Delete</a></div>
{% endfor %}
{% if not farmers %}<p style="font-size:24px; text-align:center">No farmers yet. Add the first one above!</p>{% endif %}
</body></html>
"""
@app.route("/")
def home():
    try:
        r = requests.get(f"{SUPABASE_URL}/rest/v1/farmers?select=*&order=created_at.desc", headers=HEADERS, timeout=10)
        farmers = r.json() if r.status_code==200 else []
    except: farmers=[]
    return render_template_string(HTML, farmers=farmers)
@app.route("/add", methods=["POST"])
def add():
    data={k: request.form.get(k,"") for k in ["name","phone","location","crop","kg","price"]}
    try: requests.post(f"{SUPABASE_URL}/rest/v1/farmers", headers=HEADERS, json=data, timeout=10)
    except: pass
    return redirect("/")
@app.route("/delete/<id>")
def delete(id):
    try: requests.delete(f"{SUPABASE_URL}/rest/v1/farmers?id=eq.{id}", headers=HEADERS, timeout=10)
    except: pass
    return redirect("/")
if __name__=="__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT",5000)))
