(function () {
  const A = window.Antika, SB = A.SB;

  const money = function (v, c) { return A.fmtMoney(v, c || 'EGP'); };
  const when = function (iso) { try { return new Date(iso).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return iso; } };

  function kpi(label, value, hint) {
    return '<div class="card" style="padding:18px">' +
      '<div class="card-cat">' + A.esc(label) + '</div>' +
      '<div style="font-family:var(--display);font-size:32px;line-height:1.1;margin:6px 0 2px">' + A.esc(String(value)) + '</div>' +
      '<div class="small muted">' + A.esc(hint || '') + '</div></div>';
  }

  function bars(map) {
    const keys = Object.keys(map || {});
    if (!keys.length) return '<div class="empty">مفيش بيانات لسه.</div>';
    const top = Math.max.apply(null, keys.map(function (k) { return map[k]; })) || 1;
    return keys.map(function (k) {
      const w = Math.max(4, Math.round(map[k] / top * 100));
      return '<div style="display:flex;align-items:center;gap:10px;margin-bottom:9px">' +
        '<span style="min-width:110px;font-size:13px;color:#4b3f2f;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + A.esc(k) + '</span>' +
        '<span style="flex:1;height:9px;border-radius:999px;background:var(--ivory-2);overflow:hidden"><span style="display:block;height:100%;width:' + w + '%;background:linear-gradient(90deg,var(--gold-2),var(--gold))"></span></span>' +
        '<b style="min-width:40px;text-align:left;font-size:13px">' + map[k] + '</b></div>';
    }).join('');
  }

  const ACTIONS = {
    close_sold: 'قفل مزاد بكسب',
    close_unsold: 'قفل مزاد بدون بيع',
    cancel_bid: 'إلغاء مزايدة'
  };

  function logHTML(rows) {
    if (!rows || !rows.length) return '<div class="empty">مفيش عمليات إدارية مسجّلة لسه.</div>';
    return rows.map(function (r) {
      const det = r.detail || {};
      const bits = [];
      if (det.winner) bits.push('الفايز: ' + A.esc(det.winner));
      if (det.amount) bits.push(A.esc(String(det.amount)) + ' ' + A.esc(det.currency || ''));
      if (det.bidder) bits.push('المزايد: ' + A.esc(det.bidder));
      if (det.closed_as === 'admin') bits.push('بواسطة الإدارة');
      if (det.closed_as === 'seller') bits.push('بواسطة البائع');
      if (det.reason) bits.push('السبب: ' + A.esc(det.reason));
      return '<div class="feed-item"><div><span class="who">' + A.esc(ACTIONS[r.action] || r.action) + '</span> — ' + A.esc(r.title || '') +
        '<div class="small muted">' + (r.actor_email ? A.esc(r.actor_email) : '—') +
        (bits.length ? ' · ' + bits.join(' · ') : '') + '</div></div>' +
        '<time>' + A.esc(when(r.created_at)) + '</time></div>';
    }).join('');
  }

  function statusPill(s) {
    const map = { live: ['live', 'مفتوح'], accepted: ['accepted', 'اتقفل — فيه فايز'], closed: ['closed', 'اتقفل'] };
    const m = map[s] || ['pending_activation', s];
    return '<span class="status ' + m[0] + '">' + A.esc(m[1]) + '</span>';
  }

  function render(d) {
    const k = d.kpis || {};
    const per = d.per_auction || [];
    const bids = d.bids || [];
    const orders = d.orders || [];
    const days = {};
    (d.by_day || []).forEach(function (x) { days[x.day] = x.views; });

    const ordersHTML = orders.length ? orders.map(function (o) {
      return '<div class="panel" style="margin-bottom:12px;padding:16px">' +
        '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">' +
        '<b style="font-size:16px">' + A.esc(o.full_name) + '</b>' +
        '<span class="small muted">' + A.esc(when(o.created_at)) + '</span></div>' +
        '<div class="small muted" style="margin:4px 0 10px">' + A.esc(o.auction || '') + ' · ' + money(o.amount, o.currency) + '</div>' +
        '<div class="kv"><span>الموبايل</span><b><a href="tel:' + A.esc(o.phone) + '">' + A.esc(o.phone) + '</a></b></div>' +
        '<div class="kv"><span>العنوان</span><b style="max-width:65%;text-align:left">' + A.esc(o.address) + '</b></div>' +
        (o.notes ? '<div class="kv"><span>ملاحظات</span><b style="max-width:65%;text-align:left">' + A.esc(o.notes) + '</b></div>' : '') +
        '</div>';
    }).join('') : '<div class="empty">لسه مفيش بيانات تسليم من أي مشتري.</div>';

    const auctionsHTML = per.length ? per.map(function (a) {
      const bits = [statusPill(a.status), 'مشاهدات ' + (a.views || 0), 'مزايدات ' + (a.bids || 0)];
      if (a.highest_bid) bits.push('أعلى سعر ' + money(a.highest_bid, a.currency));
      if (a.top_bidder) bits.push(A.esc(a.top_bidder));
      if (a.winner) bits.push('الفائز: ' + A.esc(a.winner));
      if (a.order_id) bits.push('<b style="color:var(--sage)">بيانات تسليم موجودة</b>');
      return '<div class="row-card" style="grid-template-columns:1fr auto">' +
        '<div><div style="font-weight:800">' + A.esc(a.title) + '</div>' +
        '<div class="small muted" style="margin-top:3px">' + bits.join(' · ') + '</div></div>' +
        '<a class="btn btn-outline btn-sm" href="auction.html?id=' + encodeURIComponent(a.id) + '">افتح</a></div>';
    }).join('') : '<div class="empty">مفيش مزادات.</div>';

    const bidsHTML = bids.length ? bids.slice(0, 60).map(function (b) {
      return '<div class="feed-item"><div><span class="who">' + A.esc(b.bidder) + '</span> زايد بـ ' +
        '<span class="amt">' + money(b.amount, b.currency) + '</span>' +
        '<div class="small muted">' + A.esc(b.auction || '') + '</div></div>' +
        '<time>' + A.esc(when(b.created_at)) + '</time></div>';
    }).join('') : '<div class="empty">مفيش مزايدات.</div>';

    document.getElementById('stamp').textContent = 'آخر تحديث: ' + when(d.generated_at);
    document.getElementById('dash').innerHTML =
      '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px">' +
        kpi('مشاهدات', k.pageviews || 0, 'من غير زياراتنا') +
        kpi('متصفحات', k.visitors || 0, 'أجهزة مختلفة، من غير الإدارة') +
        kpi('النهاردة', k.today_pageviews || 0, (k.today_visitors || 0) + ' متصفح') +
        kpi('خرجوا من أول صفحة', k.single_page_sessions || 0, 'من غير أي تصفح تاني') +
        kpi('حسابات', k.signups || 0, 'بائع + مشتري') +
        kpi('مزادات مفتوحة', k.live_auctions || 0, 'من ' + (k.auctions || 0)) +
        kpi('مزايدات', k.bids || 0, '') +
        kpi('بيانات تسليم', k.orders || 0, (k.new_orders || 0) + ' جديد') +
      '</div>' +
      '<div class="panel" style="margin-top:20px"><h3 style="margin-bottom:12px">بيانات المشترين (تسليم وطلب)</h3>' + ordersHTML + '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:12px">المزادات: مشاهدات ومزايدات وفائزين</h3><div class="stack">' + auctionsHTML + '</div></div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:12px">آخر المزايدات (مين زايد بكام)</h3><div class="feed">' + bidsHTML + '</div></div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:12px">سجل الإدارة (مين قفل إيه وامتى)</h3><div class="feed">' + logHTML(d.log) + '</div></div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:12px">آخر 14 يوم</h3>' + bars(days) + '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:12px">مصادر الزيارة</h3>' + bars(d.by_source) + '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:12px">الصفحات الأكثر زيارة</h3>' + bars(d.by_path) + '</div>' +
      '<p class="hint" style="margin-top:16px">كل رقم هنا جاي من قاعدة البيانات مباشرة: المشاهدات من جدول أحداث الموقع، والمزايدات والأسعار والفائزين من جداول المزادات، وبيانات التسليم اللي المشتري بيكتبها بنفسه. مفيش أي رقم مُقدَّر أو تجريبي. وأرقام الزيارات مش فيها زياراتنا إحنا: أي متصفح داخل بحساب إدارة بيتعلّم تلقائيًا ومش بيتحسب في المشاهدات ولا المتصفحات.</p>';
  }

  async function load() {
    const box = document.getElementById('dash');
    box.innerHTML = '<div class="loading">بنحمّل الأرقام…</div>';
    const both = await Promise.all([SB.rpc('admin_dashboard'), SB.rpc('admin_log', { p_limit: 30 })]);
    const res = both[0], logRes = both[1];
    if (res.error) {
      const msg = (res.error.message || '') + (res.error.details || '');
      box.innerHTML = msg.indexOf('NOT_ADMIN') >= 0
        ? '<div class="notice warn"><span>🔒</span><div>الصفحة دي لصاحب الموقع بس. سجّل دخول بحساب الإدارة.</div></div>'
        : '<div class="notice err"><div>مش قادرين نحمّل البيانات دلوقتي.</div></div>';
      return;
    }
    const data = res.data || {};
    if (logRes && !logRes.error && Array.isArray(logRes.data)) data.log = logRes.data;
    render(data);
  }

  document.addEventListener('DOMContentLoaded', async function () {
    await A.renderChrome();
    const sess = await A.requireAuth();
    if (!sess) return;
    document.getElementById('reload').onclick = load;
    document.getElementById('logout').onclick = async function () { await SB.auth.signOut(); location.href = 'index.html'; };
    load();
  });
})();
