(function () {
  const A = window.Antika, SB = A.SB;

  function stat(label, value, hint) {
    return '<div class="card" style="padding:22px">' +
      '<div class="card-cat">' + A.esc(label) + '</div>' +
      '<div style="font-family:var(--display);font-size:38px;line-height:1.1;margin:6px 0 2px">' + A.esc(String(value)) + '</div>' +
      '<div class="small muted">' + A.esc(hint || '') + '</div></div>';
  }

  function bars(map, max) {
    const keys = Object.keys(map || {});
    if (!keys.length) return '<div class="empty">مفيش بيانات لسه.</div>';
    const top = max || Math.max.apply(null, keys.map(function (k) { return map[k]; })) || 1;
    return keys.map(function (k) {
      const w = Math.max(4, Math.round(map[k] / top * 100));
      return '<div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">' +
        '<span style="min-width:150px;font-size:13.5px;color:#4b3f2f">' + A.esc(k) + '</span>' +
        '<span style="flex:1;height:10px;border-radius:999px;background:var(--ivory-2);overflow:hidden">' +
        '<span style="display:block;height:100%;width:' + w + '%;background:linear-gradient(90deg,var(--gold-2),var(--gold))"></span></span>' +
        '<b style="min-width:44px;text-align:left;font-size:13.5px">' + map[k] + '</b></div>';
    }).join('');
  }

  async function load() {
    const box = document.getElementById('stats');
    const res = await SB.rpc('site_stats');
    const error = res.error, data = res.data;
    if (error) {
      const msg = (error.message || '') + (error.details || '');
      box.innerHTML = msg.indexOf('NOT_ADMIN') >= 0
        ? '<div class="notice warn"><span>🔒</span><div>الصفحة دي لحساب صاحب الموقع بس.</div></div>'
        : '<div class="notice err"><div>مش قادرين نحمّل الأرقام دلوقتي.</div></div>';
      return;
    }
    const s = data || {};
    const days = {};
    (s.by_day || []).forEach(function (d) { days[d.day] = d.views; });
    const topAuctions = {};
    (s.top_auctions || []).forEach(function (t) { topAuctions[t.title] = t.views; });
    box.innerHTML =
      '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr))">' +
        stat('مشاهدات الصفحات', s.pageviews || 0, 'من غير زيارات الإدارة') +
        stat('متصفحات فريدة', s.visitors || 0, 'من غير الإدارة') +
        stat('خرجوا من أول صفحة', s.single_page_sessions || 0, 'من غير أي تصفح تاني') +
        stat('مشاهدات النهاردة', s.today_pageviews || 0, 'من نص الليل') +
        stat('متصفحات النهاردة', s.today_visitors || 0, '') +
        stat('حسابات مسجلة', s.signups || 0, 'بائع + مشتري') +
        stat('مزايدات', s.bids || 0, 'كل المزادات') +
        stat('مزادات', s.auctions || 0, '') +
      '</div>' +
      '<div class="panel" style="margin-top:22px"><h3 style="margin-bottom:14px">الصفحات الأكثر زيارة</h3>' + bars(s.by_path) + '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:14px">مصادر الزيارة</h3>' + bars(s.by_source) + '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:14px">آخر 14 يوم</h3>' + bars(days) + '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-bottom:14px">القطع الأكثر مشاهدة</h3>' + bars(topAuctions) + '</div>' +
      '<p class="hint" style="margin-top:16px">مفيش تخزين لأي بيانات شخصية: بنسجّل نوع الحدث، اسم الصفحة، مصدر الزيارة، ونوع الجهاز، ومعرّف عشوائي بيتغير لو المستخدم مسح بيانات المتصفح.</p>';
  }

  document.addEventListener('DOMContentLoaded', async function () {
    await A.renderChrome();
    const sess = await A.requireAuth();
    if (!sess) return;
    load();
    document.getElementById('reload').onclick = load;
  });
})();
