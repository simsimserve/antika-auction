(function () {
  const A = window.Antika, SB = A.SB;
  let all = [], cat = 'all';

  function cardHTML(a, i) {
    const t = A.timeLeft(a.ends_at);
    const img = (a.images && a.images[0]) || '';
    const cur = a.highest_bid || a.start_price;
    const pill = a.status === 'live'
      ? (t.over ? `<span class="pill">انتهى الوقت</span>` : `<span class="pill live">مزاد شغّال</span>`)
      : a.status === 'accepted' ? `<span class="pill done">اتقفل — فيه فائز</span>` : `<span class="pill">اتقفل</span>`;
    const n = a.bid_count || 0;
    const bidWord = n === 1 ? 'مزايدة واحدة' : n === 2 ? 'مزايدتان' : n >= 3 && n <= 10 ? `${n} مزايدات` : `${n} مزايدة`;
    const bidTag = n ? `<span class="bid-tag">${bidWord}</span>` : '';
    return `
    <a class="card reveal" data-tilt style="transition-delay:${Math.min(i, 8) * 45}ms" href="auction.html?id=${encodeURIComponent(a.id)}">
      <div class="card-media">
        ${img ? `<img src="${A.esc(img)}" alt="${A.esc(a.title)}" loading="lazy">` : ''}
        ${pill}${bidTag}
        <button class="card-share" type="button" data-share="${A.esc(a.id)}" title="شارك القطعة" aria-label="شارك القطعة" style="position:absolute;top:10px;left:10px;z-index:3;background:rgba(12,9,6,.74);color:#f6e9c9;border:0;border-radius:999px;padding:6px 11px;font:700 12px Tajawal,sans-serif;cursor:pointer;display:flex;align-items:center;gap:5px">شارك</button>
      </div>
      <div class="card-body">
        <div class="card-cat">${A.esc(a.category || 'قطعة نادرة')}</div>
        <div class="card-title">${A.esc(a.title)}</div>
        <div class="card-meta">
          <span class="avatar">${A.initials(a.seller_name)}</span>
          <span>${A.esc(a.seller_name)}</span>
        </div>
        <div class="card-foot">
          <div class="price">${A.fmtMoney(cur, a.currency)}
            <small>${a.highest_bid ? 'أعلى سعر — ' + A.esc(a.highest_bidder_name || '') : 'سعر الافتتاح'}</small>
          </div>
          <div class="countdown ${t.urgent && !t.over ? 'urgent' : ''}">${t.over ? 'انتهى' : 'باقي ' + t.text}</div>
        </div>
      </div>
    </a>`;
  }

  function shareItem(a) {
    var url = new URL('auction.html?id=' + encodeURIComponent(a.id), location.href).href;
    var price = a.highest_bid != null
      ? 'أعلى سعر ' + A.fmtMoney(a.highest_bid, a.currency)
      : 'سعر الافتتاح ' + A.fmtMoney(a.start_price, a.currency);
    var text = '«' + a.title + '» في مزاد أنتيكا' + '\n' + price + '\nشوف القطعة: ' + url + '\nأي استفسار عن طريق الموقع.';
    if (navigator.share) {
      navigator.share({ title: a.title, text: text, url: url }).catch(function () {});
      return;
    }
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }

  function render() {
    const grid = document.getElementById('grid');
    const list = cat === 'all' ? all : all.filter(a => a.category === cat);
    if (!list.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1">
        <h3>مفيش مزادات في القسم ده لسه</h3>
        <p>خليك أول واحد يعرض قطعة.</p>
        <a class="btn btn-gold" href="dashboard.html?tab=new">اعرض قطعتك</a></div>`;
      return;
    }
    grid.innerHTML = list.map(cardHTML).join('');
    grid.querySelectorAll('[data-share]').forEach(function (btn) {
      btn.onclick = function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var item = all.filter(function (x) { return x.id === btn.getAttribute('data-share'); })[0];
        if (item) shareItem(item);
      };
    });
    A.reveal(); A.tilt();
    if (A.fixSellerCtas) A.fixSellerCtas();
  }

  async function load() {
    const { data, error } = await SB.from('auctions')
      .select('id,title,category,seller_name,currency,start_price,highest_bid,highest_bidder_name,images,status,ends_at,created_at')
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) {
      document.getElementById('grid').innerHTML =
        `<div class="empty" style="grid-column:1/-1">مش قادرين نحمّل المزادات دلوقتي. جرّب تحديث الصفحة.</div>`;
      console.error(error);
      return;
    }
    all = data || [];
    // العرض العام بيوري المزادات الشغالة بس
    all = all.filter(function (a) { return a.status === 'live' && !A.timeLeft(a.ends_at).over; });

    const ids = all.map(a => a.id);
    if (ids.length) {
      const { data: bs } = await SB.from('bids').select('auction_id').in('auction_id', ids);
      const counts = {};
      (bs || []).forEach(b => { counts[b.auction_id] = (counts[b.auction_id] || 0) + 1; });
      all.forEach(a => { a.bid_count = counts[a.id] || 0; });
    }
    render();
    itemListLD(all);

    const live = all.filter(a => a.status === 'live');
    A.countTo(document.getElementById('statAuctions'), live.length);
    A.countTo(document.getElementById('statSellers'), new Set(all.map(a => a.seller_name)).size);
    A.countTo(document.getElementById('statBids'), all.reduce((s, a) => s + (a.bid_count || 0), 0));

    const hero = live.slice().sort(function (x, y) {
      const bx = x.highest_bid ? 1 : 0, by = y.highest_bid ? 1 : 0;
      if (by !== bx) return by - bx;
      return Number(y.highest_bid || y.start_price || 0) - Number(x.highest_bid || x.start_price || 0);
    })[0] || all[0];
    const heroCard = document.getElementById('heroCard');
    if (hero && hero.images && hero.images[0]) {
      heroCard.innerHTML = `
        <img src="${A.esc(hero.images[0])}" alt="${A.esc(hero.title)}">
        <span class="tag">${A.esc(hero.category || 'قطعة مميزة')}</span>
        <div class="info">
          <div class="t">${A.esc(hero.title)}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
            <span style="color:var(--gold-2);font-weight:800;font-size:18px">${A.fmtMoney(hero.highest_bid || hero.start_price, hero.currency)}</span>
            <a class="btn btn-gold btn-sm" href="auction.html?id=${encodeURIComponent(hero.id)}">زايد دلوقتي</a>
          </div>
        </div>`;
    } else {
      heroCard.innerHTML = `<div class="empty" style="height:100%;display:grid;place-items:center;background:transparent;border:none;color:#b8ab93">أول مزاد هيظهر هنا</div>`;
    }
    A.reveal(); A.tilt();
  }

  function itemListLD(list) {
    const items = list.slice(0, 20).map((a, i) => ({
      '@type': 'ListItem', 'position': i + 1,
      'item': {
        '@type': 'Product', 'name': a.title, 'category': a.category || 'تحف وأنتيكات',
        'image': (a.images && a.images[0]) || undefined,
        'offers': {
          '@type': 'Offer', 'price': Number(a.highest_bid || a.start_price || 0),
          'priceCurrency': a.currency || 'EGP',
          'availability': a.status === 'live' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
          'url': location.origin + location.pathname.replace(/[^/]+$/, '') + 'auction.html?id=' + a.id
        }
      }
    }));
    const old = document.getElementById('ld-itemlist');
    if (old) old.remove();
    if (!items.length) return;
    const s = document.createElement('script');
    s.type = 'application/ld+json'; s.id = 'ld-itemlist';
    s.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'ItemList', 'itemListElement': items });
    document.head.appendChild(s);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await A.renderChrome();
    document.querySelectorAll('#filters .chip').forEach(b => {
      b.onclick = () => {
        document.querySelectorAll('#filters .chip').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        cat = b.dataset.cat;
        render();
      };
    });
    load();
    setInterval(() => { if (all.length) render(); }, 30000);
  });
})();
