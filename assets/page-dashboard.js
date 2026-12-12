(function () {
  let prevUnread = null;
  const A = window.Antika, SB = A.SB;
  let me = null, profile = null, uploaded = [];

  function pane(tab) {
    document.querySelectorAll('#tabs .tab').forEach(t => t.classList.toggle('on', t.dataset.tab === tab));
    document.querySelectorAll('.tabpane').forEach(p => p.style.display = p.id === 'tab-' + tab ? 'block' : 'none');
    if (tab === 'mine') loadMine();
    if (tab === 'bids') loadBids();
    if (tab === 'won') loadWon();
    if (tab === 'notifs') loadNotifs();
    history.replaceState(null, '', '?tab=' + tab);
  }

  function statusLabel(s) {
    return { live: 'مفتوح', accepted: 'اتقفل — فيه فائز', closed: 'اتقفل', cancelled: 'ملغي' }[s] || s;
  }

  async function loadMine() {
    const box = document.getElementById('mineList');
    const { data, error } = await SB.from('auctions').select('*').eq('seller_id', me.id).order('created_at', { ascending: false });
    if (error) { box.innerHTML = `<div class="empty">${A.esc(A.mapError(error))}</div>`; return; }
    if (!data.length) {
      box.innerHTML = `<div class="empty"><h3>لسه مفيش مزادات ليك</h3><p>ابدأ بأول قطعة.</p><button class="btn btn-gold" onclick="document.querySelector('[data-tab=new]').click()">مزاد جديد</button></div>`;
      return;
    }
    const liveCount = data.filter(a => a.status === 'live').length;
    const closedCount = data.length - liveCount;
    const bidTotal = data.reduce((sum, a) => sum + (Number(a.bid_count) || 0), 0);
    let top = null;
    data.forEach(a => { if (a.highest_bid != null && (!top || Number(a.highest_bid) > Number(top.highest_bid))) top = a; });
    box.innerHTML = `
      <div class="seller-stats">
        <div><b>${liveCount}</b><span>مزاد مفتوح</span></div>
        <div><b>${bidTotal}</b><span>مزايدة على قطعك</span></div>
        <div><b>${top ? A.fmtMoney(top.highest_bid, top.currency) : '—'}</b><span>أعلى مزايدة</span></div>
        <div><b>${closedCount}</b><span>مزاد مقفول</span></div>
      </div>
      <p class="small muted" style="margin:-4px 0 2px">الأرقام دي محسوبة من مزاداتك الحقيقية على الموقع، مش تقديرات.</p>
      ` + data.map(a => {
      const t = A.timeLeft(a.ends_at);
      const n = Number(a.bid_count) || 0;
      return `
      <div class="row-card">
        <img src="${A.esc((a.images || [])[0] || '')}" alt="">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <a href="auction.html?id=${a.id}" style="font-weight:800;font-size:16px">${A.esc(a.title)}</a>
            <span class="status ${a.status}">${statusLabel(a.status)}</span>
            ${a.status === 'live' ? `<span class="pill-mini">${t.over ? 'خلص وقته — محتاج إغلاق' : 'باقي ' + t.text}</span>` : ''}
          </div>
          <div class="small muted" style="margin-top:6px">
            ${a.highest_bid != null ? `أعلى سعر <b>${A.fmtMoney(a.highest_bid, a.currency)}</b> من ${A.esc(a.highest_bidder_name || '')}` : `سعر الافتتاح ${A.fmtMoney(a.start_price, a.currency)} — مفيش مزايدات لسه`}
          </div>
          <div class="small muted" style="margin-top:2px">${n ? n + ' مزايدة' : 'مفيش مزايدات'} · ينتهي ${A.fmtDate(a.ends_at)}</div>
        </div>
        <div class="row-actions">
          <a class="btn btn-outline btn-sm" href="auction.html?id=${a.id}">عرض</a>
          ${a.status === 'live' ? `<button class="btn btn-dark btn-sm" data-close="${a.id}">اقفل واقبل السعر</button>` : ''}
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closeAuction(b.dataset.close, b));
  }

  async function closeAuction(aid, btn) {
    if (!confirm('متأكد؟ قفل المزاد نهائي وبيقبل آخر سعر.')) return;
    btn.disabled = true; btn.textContent = '…';
    const { data, error } = await SB.rpc('close_auction', { p_auction: aid });
    if (error) { btn.disabled = false; btn.textContent = 'اقفل واقبل السعر'; A.toast(A.mapError(error), 'err'); return; }
    try {
      const { data: s } = await SB.auth.getSession();
      await fetch(`${A.CFG.SUPABASE_URL}/functions/v1/notify-winner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.session.access_token },
        body: JSON.stringify({ auction_id: aid })
      });
    } catch (e) {}
    A.toast(data && data.winner_name ? `اتقفل. الفائز: ${data.winner_name}` : 'اتقفل بدون فائز', 'ok');
    loadMine();
  }

  async function loadBids() {
    const box = document.getElementById('bidsList');
    const { data, error } = await SB.from('bids')
      .select('id,amount,created_at,auction_id,auctions(id,title,images,currency,status,ends_at,highest_bid,highest_bidder_name,winner_id)')
      .eq('bidder_id', me.id).order('created_at', { ascending: false }).limit(100);
    if (error) { box.innerHTML = `<div class="empty">${A.esc(A.mapError(error))}</div>`; return; }
    if (!data.length) { box.innerHTML = `<div class="empty"><h3>مفيش مزايدات لسه</h3><p>تصفّح المزادات وزايد على اللي يعجبك.</p><a class="btn btn-gold" href="index.html">تصفّح</a></div>`; return; }
    const seen = new Set();
    const rows = [];
    for (const b of data) {
      if (!b.auctions || seen.has(b.auction_id)) continue;
      seen.add(b.auction_id);
      const a = b.auctions;
      const leading = a.highest_bid != null && Number(a.highest_bid) === Number(b.amount) && a.status === 'live';
      rows.push(`
        <div class="row-card">
          <img src="${A.esc((a.images || [])[0] || '')}" alt="">
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <a href="auction.html?id=${a.id}" style="font-weight:800">${A.esc(a.title)}</a>
              <span class="status ${a.status}">${statusLabel(a.status)}</span>
              ${leading ? '<span class="status live">انت الأعلى دلوقتي</span>' : ''}
            </div>
            <div class="small muted" style="margin-top:4px">مزايدتك ${A.fmtMoney(b.amount, a.currency)} · الحالي ${A.fmtMoney(a.highest_bid || a.start_price || 0, a.currency)} · ${A.timeAgo(b.created_at)}</div>
          </div>
          <a class="btn btn-outline btn-sm" href="auction.html?id=${a.id}">عرض</a>
        </div>`);
    }
    box.innerHTML = rows.join('');
  }

  async function loadWon() {
    const box = document.getElementById('wonList');
    const { data, error } = await SB.from('auctions').select('*').eq('winner_id', me.id).order('accepted_at', { ascending: false });
    if (error) { box.innerHTML = `<div class="empty">${A.esc(A.mapError(error))}</div>`; return; }
    if (!data.length) { box.innerHTML = `<div class="empty"><h3>لسه مكسبتش مزاد</h3><p>زايد على قطعة، ولو البائع قبل سعرك هتلاقيها هنا.</p></div>`; return; }
    box.innerHTML = data.map(a => `
      <div class="row-card">
        <img src="${A.esc(a.images[0] || '')}" alt="">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <a href="auction.html?id=${a.id}" style="font-weight:800">${A.esc(a.title)}</a>
            <span class="status accepted">كسبت</span>
          </div>
          <div class="small muted" style="margin-top:4px">السعر النهائي ${A.fmtMoney(a.highest_bid, a.currency)} · ${A.timeAgo(a.accepted_at)}</div>
        </div>
        <button class="btn btn-gold btn-sm" data-pay="${a.id}">إتمام الدفع</button>
      </div>`).join('');
    box.querySelectorAll('[data-pay]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      const { data: r, error } = await SB.rpc('create_payment_intent', { p_kind: 'auction_winner', p_auction: b.dataset.pay, p_amount: null });
      b.disabled = false;
      if (error) { A.toast(A.mapError(error), 'err'); return; }
      A.toast(`اتسجل طلب دفع ${r.amount} ${r.currency === 'USD' ? '$' : 'ج.م'} — PayPal قيد التفعيل، مش هيتحصّل أي مبلغ دلوقتي.`, 'ok');
    });
  }

  async function loadNotifs() {
    const box = document.getElementById('notifList');
    const list = await A.loadNotifications(50);
    const unread = list.filter(n => !n.read_at).length;
    if (prevUnread !== null && unread > prevUnread) A.sound.chime();
    prevUnread = unread;
    if (!list.length) { box.innerHTML = `<div class="empty">مفيش إشعارات.</div>`; return; }
    box.innerHTML = list.map(n => `
      <div class="row-card" style="grid-template-columns:1fr auto;background:${n.read_at ? 'var(--paper)' : '#fffaf0'}">
        <div>
          <div style="font-weight:800">${A.esc(n.title)} ${n.read_at ? '' : '<span class="badge-dot">جديد</span>'}</div>
          <div class="small muted">${A.esc(n.body || '')}</div>
          <div class="small muted" style="margin-top:4px">${A.timeAgo(n.created_at)}</div>
        </div>
        ${n.auction_id ? `<a class="btn btn-outline btn-sm" href="auction.html?id=${n.auction_id}">افتح</a>` : ''}
      </div>`).join('');
  }

  async function uploadImages(files) {
    const urls = [];
    for (const f of files) {
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${me.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await SB.storage.from('auction-images').upload(path, f, { contentType: f.type, upsert: false });
      if (error) throw error;
      const { data } = SB.storage.from('auction-images').getPublicUrl(path);
      urls.push(data.publicUrl);
    }
    return urls;
  }

  function bindForm() {
    const input = document.getElementById('f_images');
    input.onchange = () => {
      uploaded = [];
      const prev = document.getElementById('preview');
      prev.innerHTML = '';
      const files = [...input.files].slice(0, 6);
      for (const f of files) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { A.toast('نوع الصورة غير مدعوم', 'err'); continue; }
        if (f.size > 5 * 1024 * 1024) { A.toast('الصورة أكبر من 5 ميجا', 'err'); continue; }
        const img = document.createElement('img');
        img.src = URL.createObjectURL(f);
        img.style.cssText = 'width:92px;height:70px;object-fit:cover;border-radius:10px;border:1px solid var(--line)';
        prev.appendChild(img);
      }
    };

    document.getElementById('newForm').onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById('newMsg');
      const btn = document.getElementById('f_submit');
      if (profile.role !== 'seller') {
        msg.innerHTML = `<div class="notice warn"><div>إنشاء المزادات لحسابات البائعين. تقدر تبدّل نوع حسابك من <a href="account.html">صفحة الحساب</a> (5 $ — قيد التفعيل).</div></div>`;
        return;
      }
      const files = [...document.getElementById('f_images').files].slice(0, 6);
      if (!files.length) { msg.innerHTML = `<div class="notice err"><div>لازم ترفع صورة واحدة على الأقل.</div></div>`; return; }
      btn.disabled = true; btn.textContent = 'بنرفع الصور…';
      try {
        const urls = await uploadImages(files);
        btn.textContent = 'بننشر المزاد…';
        const { data, error } = await SB.rpc('create_auction', {
          p_title: document.getElementById('f_title').value.trim(),
          p_description: document.getElementById('f_desc').value.trim(),
          p_category: document.getElementById('f_cat').value,
          p_era: document.getElementById('f_era').value.trim() || null,
          p_condition: document.getElementById('f_cond').value,
          p_currency: document.getElementById('f_cur').value,
          p_start_price: Number(document.getElementById('f_start').value),
          p_min_increment: Number(document.getElementById('f_inc').value),
          p_images: urls,
          p_duration_hours: Number(document.getElementById('f_dur').value)
        });
        if (error) throw error;
        A.track('auction_created', { auction_id: data });
        A.toast('المزاد اتنشر', 'ok');
        location.href = 'auction.html?id=' + data;
      } catch (err) {
        msg.innerHTML = `<div class="notice err"><div>${A.esc(A.mapError(err))}</div></div>`;
        btn.disabled = false; btn.textContent = 'نشر المزاد';
      }
    };
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await A.renderChrome();
    const s = await A.requireAuth();
    if (!s) return;
    me = s.user;
    profile = await A.getProfile(true);
    if (!profile) { document.querySelector('main').innerHTML = '<div class="empty">الملف الشخصي مش موجود. سجّل خروج وادخل تاني.</div>'; return; }
    document.getElementById('whoami').textContent = `${profile.full_name} · ${profile.email}`;
    document.getElementById('roleBadge').innerHTML =
      `<span class="status ${profile.role === 'seller' ? 'accepted' : 'live'}">${profile.role === 'seller' ? 'حساب بائع' : 'حساب مشتري'}</span>`;
    document.getElementById('markRead').onclick = async () => {
      const { error } = await SB.rpc('mark_notifications_read');
      if (error) return A.toast(A.mapError(error), 'err');
      loadNotifs(); A.refreshHeaderActions();
    };
    bindForm();
    document.querySelectorAll('#tabs .tab').forEach(t => t.onclick = () => pane(t.dataset.tab));
    const tab = new URLSearchParams(location.search).get('tab') || 'mine';
    pane(['mine', 'new', 'bids', 'won', 'notifs'].includes(tab) ? tab : 'mine');
  });
})();
