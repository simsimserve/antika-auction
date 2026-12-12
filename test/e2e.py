import json, urllib.request, urllib.error, uuid, sys, os

API = "https://mwibowhglunvyduuwtnb.supabase.co"
ANON = open('/tmp/anon.txt').read().strip()
PW = open('/tmp/pw.txt').read().strip()
SELLER = "professormala.official+seller@gmail.com"
BUYER = "professormala.official@gmail.com"
out = {}

def req(method, path, body=None, token=None, ctype="application/json", raw=None):
    url = API + path
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("apikey", ANON)
    if token: r.add_header("Authorization", "Bearer " + token)
    if data is not None: r.add_header("Content-Type", ctype)
    try:
        with urllib.request.urlopen(r) as resp:
            txt = resp.read().decode()
            return resp.status, (json.loads(txt) if txt.strip() else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def signup(email, name, role, phone=None):
    return req("POST", "/auth/v1/signup", {"email": email, "password": PW,
        "data": {"full_name": name, "role": role, "phone": phone}})

# 1) seller
st, sres = signup(SELLER, "سمسم سات", "seller", "01277112492")
if st not in (200, 201): print("SELLER SIGNUP FAILED", st, sres); sys.exit(1)
seller_tok = sres["access_token"]; seller_id = sres["user"]["id"]
out["seller"] = {"status": st, "id": seller_id}

# 2) buyer
st, bres = signup(BUYER, "أحمد المشتري", "buyer")
if st not in (200, 201): print("BUYER SIGNUP FAILED", st, bres); sys.exit(1)
buyer_tok = bres["access_token"]; buyer_id = bres["user"]["id"]
out["buyer"] = {"status": st, "id": buyer_id}

# 3) profile rows created by trigger?
st, prof = req("GET", f"/rest/v1/profiles?id=eq.{seller_id}&select=full_name,role", token=seller_tok)
out["seller_profile"] = prof

# 4) upload images as seller
imgs = []
for f in ["/downloads/antika-lamp.jpg", "/downloads/antika-watch.jpg"]:
    p = f"{seller_id}/{uuid.uuid4().hex}.jpg"
    st, res = req("POST", "/storage/v1/object/auction-images/" + p, token=seller_tok,
                  ctype="image/jpeg", raw=open(f, "rb").read())
    out.setdefault("uploads", []).append({"status": st, "err": res if st >= 300 else None})
    imgs.append(f"{API}/storage/v1/object/public/auction-images/{p}")

# 5) create auction (server-side validation)
st, ares = req("POST", "/rest/v1/rpc/create_auction", {
    "p_title": "ساعة جيب نحاسية من الثلاثينيات",
    "p_description": "ساعة جيب نحاسية أصلية من ثلاثينيات القرن الماضي، المينا سليمة والحركة شغالة بانتظام. الخدوش بسيطة ومتناسبة مع العمر، ومعاها العلبة الجلدية الأصلية.",
    "p_category": "ساعات", "p_era": "أوائل القرن العشرين", "p_condition": "جيد جدًا",
    "p_currency": "USD", "p_start_price": 33, "p_min_increment": 5,
    "p_images": imgs, "p_duration_hours": 48}, token=seller_tok)
out["create_auction"] = {"status": st, "id": ares if st < 300 else None, "err": ares if st >= 300 else None}
if st >= 300: print(json.dumps(out, ensure_ascii=False, indent=1)); sys.exit(1)
auction_id = ares

# 6) two bids from the buyer
bids = []
for amount in (33, 77):
    st, r = req("POST", "/rest/v1/rpc/place_bid", {"p_auction": auction_id, "p_amount": amount}, token=buyer_tok)
    bids.append({"amount": amount, "status": st, "res": r})
out["bids"] = bids

# 7) security probes
probes = {}
st, r = req("POST", "/rest/v1/rpc/place_bid", {"p_auction": auction_id, "p_amount": 5}, token=buyer_tok)
probes["low_bid_rejected"] = {"status": st, "msg": r}
st, r = req("POST", "/rest/v1/rpc/place_bid", {"p_auction": auction_id, "p_amount": 100}, token=seller_tok)
probes["seller_bid_rejected"] = {"status": st, "msg": r}
st, r = req("POST", "/rest/v1/rpc/create_auction", {"p_title": "x", "p_description": "y", "p_category": "أخرى",
    "p_era": None, "p_condition": "جيد", "p_currency": "USD", "p_start_price": 5, "p_min_increment": 1,
    "p_images": ["https://evil.example.com/x.jpg"], "p_duration_hours": 24}, token=buyer_tok)
probes["buyer_create_rejected"] = {"status": st, "msg": r}
st, r = req("POST", "/rest/v1/bids", {"auction_id": auction_id, "bidder_id": buyer_id, "bidder_name": "hack", "amount": 1}, token=buyer_tok)
probes["direct_bid_insert_blocked"] = {"status": st, "msg": r}
st, r = req("PATCH", f"/rest/v1/auctions?id=eq.{auction_id}", {"highest_bid": 1}, token=buyer_tok)
probes["direct_price_update_blocked"] = {"status": st, "msg": r}
st, r = req("PATCH", f"/rest/v1/profiles?id=eq.{buyer_id}", {"role": "seller"}, token=buyer_tok)
probes["role_escalation_blocked"] = {"status": st, "msg": r}
out["security_probes"] = probes

# 8) seller closes the auction
st, c = req("POST", "/rest/v1/rpc/close_auction", {"p_auction": auction_id}, token=seller_tok)
out["close"] = {"status": st, "res": c}

# 9) winner email via edge function (server verified)
r = urllib.request.Request(f"{API}/functions/v1/notify-winner", data=json.dumps({"auction_id": auction_id}).encode(), method="POST")
r.add_header("apikey", ANON); r.add_header("Authorization", "Bearer " + seller_tok); r.add_header("Content-Type", "application/json")
try:
    with urllib.request.urlopen(r) as resp: out["notify"] = {"status": resp.status, "res": json.loads(resp.read().decode())}
except urllib.error.HTTPError as e: out["notify"] = {"status": e.code, "res": e.read().decode()}

# 10) buyer notifications + final auction row
st, n = req("GET", f"/rest/v1/notifications?select=kind,title,body,created_at&order=created_at.desc", token=buyer_tok)
out["buyer_notifications"] = n
st, a = req("GET", f"/rest/v1/auctions?id=eq.{auction_id}&select=id,status,highest_bid,highest_bidder_name,winner_name,winner_notified_at,images", token=buyer_tok)
out["auction_final"] = a

json.dump(out, open('/tmp/e2e.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps({k: out[k] for k in ("seller","buyer","seller_profile","uploads","create_auction","bids")}, ensure_ascii=False, indent=1))
