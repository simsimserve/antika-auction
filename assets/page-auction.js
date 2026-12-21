(function () {
  const A = window.Antika, SB = A.SB;
  const id = new URLSearchParams(location.search).get('id');
  let auction = null, bids = [], me = null, myProfile = null, channel = null, prevPrice = null, prevTopId = null, myOrder = null;

  const el = (s) => document.querySelector(s);

  async function boot() {
    await A.renderChrome();
    if (!id) { location.replace('index.html'); return; }
    const { data: s } = await SB.auth.getSession();
    me = s && s.session ? s.session.user : null;
    if (me) myProfile = await A.getProfile();

    await load();
    subscribe();
    setInterval(tick, 1000);
    setInterval(() => { if (!document.hidden) load(); }, 15000);
  }

  async function load() {
    const baseCols = 'id,title,description,category,era,condition,currency,start_price,min_increment,images,status,starts_at,ends_at,highest_bid,highest_bidder_name,winner_name,seller_name';
    const cols = me ? baseCols + ',seller_id,winner_id' : baseCols;
    const { data: a, error } = await SB.from('auctions').select(cols).eq('id', id).maybeSingle();
    if (error || !a) {
      el('#detail').innerHTML = `<div class="empty" style="grid-column:1/-1"><h3>المزاد مش موجود</h3><p>يمكن اتحذف أو الرابط غلط.</p><a class="btn btn-gold" href="index.html">رجوع للمزادات</a></div>`;
      return;
    }
    auction = a;
    const { data: b } = await SB.from('bids')
      .select('id,bidder_name,amount,created_at')
      .eq('auction_id', id).order('created_at', { ascending: false }).limit(40);
    if (me) {
      try { const r = await SB.rpc('my_order', { p_auction: id }); myOrder = r && r.data ? r.data : null; } catch (e) { myOrder = null; }
    }
    bids = b || [];
    const top = bids[0];
    const mine = me && myProfile && top && top.bidder_name === myProfile.full_name;
    if (prevTopId && top && top.id !== prevTopId && !mine) A.sound.chime();
    if (top) prevTopId = top.id;
    render();
  }

  function nextMin(a) {
    const base = a.highest_bid != null ? Number(a.highest_bid) : Number(a.start_price) - Number(a.min_increment);
    return base + Number(a.min_increment);
  }

  function render() {
    const a = auction;
    const t = A.timeLeft(a.ends_at);
    const isOwner = me && me.id === a.seller_id;
    const live = a.status === 'live' && !t.over;
    const cur = a.highest_bid != null ? a.highest_bid : a.start_price;
    const statusPill = a.status === 'accepted'
      ? `<span class="pill done">اتقفل — فيه فائز</span>`
      : a.status === 'closed'
        ? `<span class="pill">اتقفل بدون مزايدات</span>`
        : t.over ? `<span class="pill">انتهى الوقت</span>` : `<span class="pill live">مزاد شغّال</span>`;

    let actionBlock = '';
    if (a.status === 'accepted') {
      actionBlock = `<div class="notice ok"><span>🏆</span><div>
        <b>المزاد اتقفل.</b> الفائز: <b>${A.esc(a.winner_name || '')}</b> بسعر <b>${A.fmtMoney(a.highest_bid, a.currency)}</b>.
      </div></div>`;
      if (me && a.winner_id === me.id) {
        const o = myOrder || {};
        actionBlock += `
        <div class="panel" style="margin-top:12px;padding:16px">
          <h3 style="margin-bottom:6px;font-size:17px">${myOrder ? 'بيانات التسليم المسجّلة' : 'مبروك! اكتب بيانات التسليم'}</h3>
          <p class="hint" style="margin-bottom:12px">البيانات دي بتوصل لإدارة الموقع بس، وهي اللي بتُستخدم في التسليم.</p>
          <form id="orderForm">
            <div class="field"><label>الاسم بالكامل</label><input class="input" id="o_name" maxlength="80" required value="${A.esc(o.full_name || '')}"></div>
            <div class="field"><label>الموبايل</label><input class="input" id="o_phone" maxlength="30" required inputmode="tel" value="${A.esc(o.phone || '')}"></div>
            <div class="field"><label>العنوان بالتفصيل</label><textarea class="textarea" id="o_address" maxlength="400" required style="min-height:88px">${A.esc(o.address || '')}</textarea></div>
            <div class="field"><label>ملاحظات (اختياري)</label><input class="input" id="o_notes" maxlength="1000" value="${A.esc(o.notes || '')}"></div>
            <button class="btn btn-gold btn-block" type="submit" id="o_btn">${myOrder ? 'حدّث البيانات' : 'احفظ بيانات التسليم'}</button>
            <div id="o_msg" style="margin-top:10px"></div>
          </form>
        </div>`;
      }
    } else if (a.status === 'closed') {
      actionBlock = `<div class="notice warn"><div>المزاد اتقفل من غير أي مزايدة.</div></div>`;
    } else if (isOwner) {
      actionBlock = `<div class="notice info"><div>ده مزادك انت. مش مسموح لك تزايد عليه.</div></div>
        <button class="btn btn-dark btn-block" id="btnClose" style="margin-top:12px" ${t.over ? '' : ''}>
          اقفل المزاد واقبل آخر سعر${a.highest_bid ? ` (${A.fmtMoney(a.highest_bid, a.currency)})` : ''}
        </button>
        <p class="hint" style="margin-top:8px">لو مفيش مزايدات، المزاد بيتقفل بدون فائز.</p>`;
    } else if (!live) {
      actionBlock = `<div class="notice warn"><div>وقت المزاد خلص. البائع لسه بيقفل المزاد ويعلن الفائز.</div></div>`;
    } else if (!me) {
      actionBlock = `<div class="notice info"><div>سجّل دخول عشان تزايد على القطعة دي.</div></div>
        <a class="btn btn-gold btn-block" style="margin-top:12px" href="auth.html?next=${encodeURIComponent('auction.html?id=' + a.id)}">دخول / حساب جديد</a>`;
    } else {
      actionBlock = `
        <div class="field" style="margin-top:4px">
          <label>مزايدتك (أقل مبلغ ${A.fmtMoney(nextMin(a), a.currency)})</label>
          <input class="input" type="number" id="bidAmount" min="${nextMin(a)}" step="0.01" value="${nextMin(a)}" inputmode="decimal">
          <span class="hint">الزيادة الصغرى ${A.fmtMoney(a.min_increment, a.currency)} — المبلغ بيتحقق منه على السيرفر.</span>
        </div>
        <button class="btn btn-gold btn-block" id="btnBid">زايد الآن</button>
        <div id="bidMsg" style="margin-top:10px"></div>`;
    }

    const feed = bids.length ? bids.map((b, i) => `
      <div class="feed-item">
        <span class="avatar">${A.initials(b.bidder_name)}</span>
        <div>
          <div><span class="who">${A.esc(b.bidder_name)}</span>
            ${i === 0 ? ' وضع أعلى سعر حتى الآن' : ' زايد بـ'}
            <span class="amt">${A.fmtMoney(b.amount, a.currency)}</span></div>
        </div>
        <time>${A.timeAgo(b.created_at)}</time>
      </div>`).join('')
      : `<div class="empty" style="padding:24px">لسه مفيش مزايدات. كن أول واحد يزايد.</div>`;

    const pageUrl = new URL('auction.html?id=' + encodeURIComponent(a.id), location.href).href;
    const priceLine = a.highest_bid != null
      ? 'أعلى سعر ' + A.fmtMoney(a.highest_bid, a.currency) + (a.highest_bidder_name ? ' من ' + a.highest_bidder_name : '')
      : 'سعر الافتتاح ' + A.fmtMoney(a.start_price, a.currency);
    const shareText = '«' + a.title + '» في مزاد أنتيكا' + '\n' + priceLine +
      (a.status === 'live' && !t.over ? '\nالمزاد بينتهي ' + A.fmtDate(a.ends_at) : '') +
      '\nشوف القطعة: ' + pageUrl +
      '\nأي استفسار عن طريق الموقع.';
    const waHref = 'https://wa.me/?text=' + encodeURIComponent(shareText);
    const fbHref = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(pageUrl);

    const stepsBlock = live ? `
        <div class="panel steps-panel">
          <h3 style="margin-bottom:10px">إزاي تزايد في 3 خطوات</h3>
          <ol style="margin:0;padding-inline-start:20px;font-size:14.5px;line-height:2">
            <li>سجّل حساب مجاني (مشتري أو بائع) — دقيقة واحدة.</li>
            <li>اكتب مبلغك فوق أقل مبلغ مسموح، وأقل زيادة ${A.fmtMoney(a.min_increment, a.currency)}.</li>
            <li>اسمك وأعلى سعر بيظهروا على القطعة لحد ما الوقت يخلص.</li>
          </ol>
          <button class="btn btn-outline btn-block" style="margin-top:12px" id="askBtn">اسأل عن القطعة أو اطلب صور حقيقية</button>
        </div>` : '';

    const imgs = (a.images || []).filter(Boolean);
    const thumbs = imgs.map((src, i) =>
      `<button class="${i === 0 ? 'on' : ''}" data-src="${A.esc(src)}" data-idx="${i}"><img src="${A.esc(src)}" alt=""></button>`).join('');

    el('#detail').innerHTML = `
      <div>
        <div class="crumb small muted"><a href="index.html">المزادات</a> ← ${A.esc(a.title)}</div>
        <div class="gallery-main" id="galleryMain" data-parallax>
          <img id="mainImg" src="${A.esc(imgs[0] || '')}" alt="${A.esc(a.title)}">
          ${imgs.length > 1 ? `<span class="gallery-count" id="galleryCount">1 / ${imgs.length}</span>` : ''}
          <button class="gallery-zoom" id="zoomBtn" type="button" aria-label="تكبير الصورة">⤢</button>
        </div>
        <div class="thumbs">${thumbs}</div>
        <div class="panel head-panel">
          <div class="card-cat" style="margin-bottom:8px">${A.esc(a.category || 'قطعة نادرة')}${a.era ? ' · ' + A.esc(a.era) : ''}</div>
          <h1 style="margin-bottom:12px;font-size:clamp(26px,3.4vw,38px)">${A.esc(a.title)}</h1>
          <div class="card-meta" style="flex-wrap:wrap">
            ${statusPill}
            <span class="avatar">${A.initials(a.seller_name)}</span>
            <span>البائع: <b>${A.esc(a.seller_name)}</b></span>
          </div>
        </div>
        <div class="panel desc-panel">
          <p style="white-space:pre-wrap;font-size:16.5px;color:#2a2118">${A.esc(a.description)}</p>
          <div class="spec" style="margin-top:18px">
            <div><span>سعر الافتتاح</span><b>${A.fmtMoney(a.start_price, a.currency)}</b></div>
            <div><span>أقل زيادة</span><b>${A.fmtMoney(a.min_increment, a.currency)}</b></div>
            <div><span>بدأ المزاد</span><b>${A.fmtDate(a.starts_at)}</b></div>
            <div><span>ينتهي المزاد</span><b>${A.fmtDate(a.ends_at)}</b></div>
            <div><span>عدد الصور</span><b>${(a.images || []).length}</b></div>
          </div>
          <div class="details-grid">
            <div class="detail-item">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6c0 4.2-2.9 7.7-7 9-4.1-1.3-7-4.8-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>
              <div><span>حالة القطعة</span><b>${A.esc(a.condition || 'غير محددة')}</b></div>
            </div>
            <div class="detail-item">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.1 7-11a7 7 0 10-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>
              <div><span>مكان المعاينة</span><b>دمنهور أو الإسكندرية</b></div>
            </div>
            <div class="detail-item">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/></svg>
              <div><span>طريقة التسليم</span><b>اتفاق بعد إغلاق المزاد</b></div>
            </div>
            <div class="detail-item">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/></svg>
              <div><span>حالة الدفع</span><b>PayPal قيد التفعيل</b></div>
            </div>
          </div>
          <div class="seller-card">
            <span class="avatar">${A.initials(a.seller_name)}</span>
            <div class="seller-info">
              <b>${A.esc(a.seller_name)}</b>
              <span>بائع على أنتيكا · بيانات التواصل بتظهر بعد ما المزاد يقفل</span>
            </div>
            <button class="btn btn-outline btn-sm" type="button" id="askSeller">اسأل عن القطعة</button>
          </div>
          <div class="notice info" style="margin-top:18px"><span>🔒</span><div>السعر والمزايدات كلها بتتحقق على السيرفر. أي محاولة تعديل من المتصفح بترفض.</div></div>
        </div>
      </div>
      <div>
        <div class="panel bid-panel">
          <div class="muted small">${a.highest_bid != null ? 'أعلى سعر حتى الآن' : 'سعر الافتتاح'}</div>
          <div class="bid-now"><b id="curPrice">${A.fmtMoney(cur, a.currency)}</b>
            <span class="pill ${a.status === 'live' && !t.over ? 'live' : ''}" style="position:static">${a.status === 'live' && !t.over ? 'مفتوح' : 'مقفول'}</span>
          </div>
          ${a.highest_bidder_name ? `<div class="bidder-line"><span class="avatar">${A.initials(a.highest_bidder_name)}</span>
            <span><b>${A.esc(a.highest_bidder_name)}</b> هو صاحب أعلى سعر</span></div>` : ''}
          ${a.reserve_price ? `<div style="margin-top:10px;background:rgba(201,162,39,.10);border:1px solid var(--hair);border-radius:12px;padding:9px 12px;font-size:13px;line-height:1.75;color:#5b4a2a">أقل سعر مقبول للبيع ${A.fmtMoney(a.reserve_price, a.currency)} — البائع غير ملزم بقبول أي مزايدة أقل من كده.</div>` : ''}
          <div class="kv" style="margin-top:12px"><span>عدد المزايدات</span><b>${bids.length}</b></div>
          <div class="kv"><span>الوقت الباقي</span><b id="clock" class="${t.urgent ? 'countdown urgent' : 'countdown'}">${t.over ? 'انتهى' : t.text}</b></div>
          <div style="margin-top:16px">${actionBlock}</div>
          <div class="share-row" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px">
            <a class="btn btn-outline btn-sm" id="shareWa" target="_blank" rel="noopener" href="${waHref}" style="white-space:nowrap;font-size:12.5px">واتساب</a>
            <a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="${fbHref}" style="white-space:nowrap;font-size:12.5px">فيسبوك</a>
            <button class="btn btn-outline btn-sm" type="button" id="copyShare" style="white-space:nowrap;font-size:12.5px">نسخ النص</button>
          </div>
        </div>
        ${stepsBlock}
        <div class="panel feed-panel">
          <h3 style="margin-bottom:12px">سجل المزايدات</h3>
          <div class="feed" id="feed">${feed}</div>
        </div>
      </div>`;

    const oldBar = document.getElementById('bidbar');
    if (oldBar) oldBar.remove();
    document.body.classList.toggle('has-bidbar', !!live);
    if (live) {
      const bar = document.createElement('div');
      bar.id = 'bidbar';
      bar.className = 'bidbar';
      bar.innerHTML = '<button class="bidbar-ask" type="button" id="bidbarAsk" aria-label="الدعم">؟</button>' +
        '<div class="bidbar-info"><span class="bidbar-price" id="bidbarPrice">' + A.fmtMoney(cur, a.currency) +
        '</span><span class="bidbar-clock" id="bidbarClock">' + (t.over ? 'انتهى' : t.text) + '</span></div>' +
        '<button class="btn btn-gold" type="button" id="bidbarBtn">زايد الآن</button>';
      document.body.appendChild(bar);
      const ba = document.getElementById('bidbarAsk');
      if (ba) ba.onclick = function () {
        const sb = document.getElementById('supportBtn');
        const sp = document.getElementById('supportPanel');
        if (sb && (!sp || sp.style.display !== 'flex')) sb.click();
      };
      const bb = document.getElementById('bidbarBtn');
      if (bb) bb.onclick = function () {
        const amt = document.getElementById('bidAmount');
        const panel = document.querySelector('.bid-panel');
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (amt) setTimeout(function () { amt.focus(); }, 450);
      };
    }

    function openSupportForItem() {
      const sb = document.getElementById('supportBtn');
      const sp = document.getElementById('supportPanel');
      if (sb && (!sp || sp.style.display !== 'flex')) sb.click();
      const inp = document.getElementById('supInput');
      if (inp) { inp.value = 'عايز أسأل عن "' + (auction ? auction.title : '') + '": '; inp.focus(); }
    }
    function copyByHand(text) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) { return false; }
    }
    async function copyText(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await Promise.race([
            navigator.clipboard.writeText(text),
            new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1200))
          ]);
          return true;
        } catch (e) {}
      }
      return copyByHand(text);
    }
    function showShareFallback(text) {
      let box = document.getElementById('shareFallback');
      if (!box) {
        box = document.createElement('div');
        box.id = 'shareFallback';
        box.style.cssText = 'margin-top:10px;background:rgba(201,162,39,.08);border:1px solid var(--hair);border-radius:12px;padding:10px';
        box.innerHTML = '<div class="small" style="margin-bottom:6px">النص جاهز تحت — حدده وانسخه (Ctrl+C أو مطوّل بالضغط على الموبايل):</div>'
          + '<textarea id="shareFallbackText" class="textarea" readonly style="width:100%;min-height:96px;font-size:13px;line-height:1.7"></textarea>';
        const row = document.querySelector('.share-row');
        if (row && row.parentNode) row.parentNode.insertBefore(box, row.nextSibling);
        else document.body.appendChild(box);
      }
      const ta = document.getElementById('shareFallbackText');
      if (ta) { ta.value = text; ta.focus(); ta.select(); }
    }
    const copyBtn = document.getElementById('copyShare');
    if (copyBtn) copyBtn.onclick = async function () {
      const ok = await copyText(shareText);
      if (ok) {
        const box = document.getElementById('shareFallback');
        if (box) box.remove();
        A.toast('اتنسخ نص المشاركة واللينك', 'ok');
      } else {
        showShareFallback(shareText);
        A.toast('النسخ التلقائي مش متاح هنا — النص ظاهر تحت جاهز للنسخ.', 'err');
      }
    };
    const askSellerBtn = document.getElementById('askSeller');
    if (askSellerBtn) askSellerBtn.onclick = openSupportForItem;
    const askBtn = document.getElementById('askBtn');
    if (askBtn) askBtn.onclick = function () {
      const sb = document.getElementById('supportBtn');
      const sp = document.getElementById('supportPanel');
      if (sb && (!sp || sp.style.display !== 'flex')) sb.click();
      const inp = document.getElementById('supInput');
      if (inp) { inp.value = 'عايز أسأل عن "' + (auction ? auction.title : '') + '": '; inp.focus(); }
    };
    function openLightbox() {
      let lb = document.getElementById('lightbox');
      if (!lb) {
        lb = document.createElement('div');
        lb.id = 'lightbox';
        lb.className = 'lightbox';
        lb.innerHTML = '<button class="lightbox-close" type="button" aria-label="إغلاق">✕</button><img id="lightboxImg" alt="">';
        document.body.appendChild(lb);
        lb.addEventListener('click', function (e) {
          if (e.target === lb || e.target.classList.contains('lightbox-close')) lb.classList.remove('on');
        });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') lb.classList.remove('on'); });
      }
      const main = document.getElementById('mainImg');
      if (main) document.getElementById('lightboxImg').src = main.getAttribute('src');
      lb.classList.add('on');
    }
    document.querySelectorAll('.thumbs button').forEach(b => b.onclick = () => {
      document.querySelectorAll('.thumbs button').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      document.getElementById('mainImg').src = b.dataset.src;
      const c = document.getElementById('galleryCount');
      if (c && b.dataset.idx != null) c.textContent = (Number(b.dataset.idx) + 1) + ' / ' + document.querySelectorAll('.thumbs button').length;
    });
    const zoomBtn = document.getElementById('zoomBtn');
    if (zoomBtn) zoomBtn.onclick = function (e) { e.stopPropagation(); openLightbox(); };
    const mainImgEl = document.getElementById('mainImg');
    if (mainImgEl) mainImgEl.onclick = openLightbox;
    if (prevPrice !== null && String(prevPrice) !== String(cur)) {
      const cp = document.getElementById('curPrice');
      if (cp) { cp.classList.remove('price-pop'); void cp.offsetWidth; cp.classList.add('price-pop'); }
    }
    prevPrice = cur;
    A.tilt();
    const bb = document.getElementById('btnBid');
    if (bb) bb.onclick = placeBid;
    const bc = document.getElementById('btnClose');
    if (bc) bc.onclick = closeAuction;
    const of = document.getElementById('orderForm');
    if (of) of.onsubmit = submitOrder;
  }

  function tick() {
    if (!auction) return;
    const t = A.timeLeft(auction.ends_at);
    const c = document.getElementById('clock');
    if (c) { c.textContent = t.over ? 'انتهى' : t.text; c.className = 'countdown' + (t.urgent ? ' urgent' : ''); }
    const bc = document.getElementById('bidbarClock');
    if (bc) bc.textContent = t.over ? 'انتهى' : t.text;
  }

  async function submitOrder(e) {
    e.preventDefault();
    const btn = document.getElementById('o_btn');
    const box = document.getElementById('o_msg');
    const name = document.getElementById('o_name').value.trim();
    const phone = document.getElementById('o_phone').value.trim();
    const address = document.getElementById('o_address').value.trim();
    const notes = document.getElementById('o_notes').value.trim();
    btn.disabled = true; btn.textContent = 'بنحفظ…';
    const { error } = await SB.rpc('submit_order', { p_auction: auction.id, p_name: name, p_phone: phone, p_address: address, p_notes: notes || null });
    btn.disabled = false; btn.textContent = myOrder ? 'حدّث البيانات' : 'احفظ بيانات التسليم';
    if (error) {
      box.innerHTML = `<div class="notice err"><div>${A.esc(A.mapError(error))}</div></div>`;
      return;
    }
    A.toast('بيانات التسليم اتحفظت', 'ok');
    await load();
  }

  async function placeBid() {
    const btn = document.getElementById('btnBid');
    const box = document.getElementById('bidMsg');
    const amount = Number(document.getElementById('bidAmount').value);
    if (!amount || amount <= 0) { A.toast('اكتب مبلغ صحيح', 'err'); return; }
    btn.disabled = true; btn.textContent = 'بنرسل مزايدتك…';
    const { data, error } = await SB.rpc('place_bid', { p_auction: auction.id, p_amount: amount });
    btn.disabled = false; btn.textContent = 'زايد الآن';
    if (error) {
      box.innerHTML = `<div class="notice err"><div>${A.esc(A.mapError(error))}</div></div>`;
      return;
    }
    box.innerHTML = `<div class="notice ok"><div>تم! انت دلوقتي صاحب أعلى سعر: <b>${A.fmtMoney(amount, auction.currency)}</b></div></div>`;
    A.track('bid', { auction_id: auction.id });
    A.toast('مزايدتك اتسجلت', 'ok');
    await load();
  }

  async function closeAuction() {
    if (!confirm('متأكد إنك عايز تقفل المزاد وتقبل آخر سعر؟ الخطوة دي نهائية.')) return;
    const btn = document.getElementById('btnClose');
    btn.disabled = true; btn.textContent = 'بنقفل المزاد…';
    const { data, error } = await SB.rpc('close_auction', { p_auction: auction.id });
    if (error) {
      btn.disabled = false; btn.textContent = 'اقفل المزاد';
      A.toast(A.mapError(error), 'err');
      return;
    }
    A.track('auction_closed', { auction_id: auction.id });
    let mail = '';
    try {
      const { data: s } = await SB.auth.getSession();
      const res = await fetch(`${A.CFG.SUPABASE_URL}/functions/v1/notify-winner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.session.access_token },
        body: JSON.stringify({ auction_id: auction.id })
      });
      const j = await res.json();
      mail = j && j.sent ? 'ووصل إيميل للفائز.' : 'الإشعار داخل الموقع اتبعت، والإيميل قيد التفعيل.';
    } catch (e) { mail = 'الإشعار داخل الموقع اتبعت.'; }
    A.toast(data && data.winner_name ? `تم قفل المزاد. الفائز: ${data.winner_name}. ${mail}` : 'تم قفل المزاد بدون فائز.', 'ok');
    await load();
  }

  function subscribe() {
    channel = SB.channel('auction-' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bids', filter: `auction_id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'auctions', filter: `id=eq.${id}` }, () => load())
      .subscribe();
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
