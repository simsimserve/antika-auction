/* صفحة قسم — بتحمّل مزادات القسم وتعرضها + بيانات منظمة Product/Offer */
(function () {
  const A = window.Antika, SB = A.SB;
  const cat = (document.body.getAttribute('data-cat') || '').trim();

  function cardHTML(a, i) {
    const t = A.timeLeft(a.ends_at);
    const img = (a.images && a.images[0]) || '';
    const cur = a.highest_bid || a.start_price;
    const pill = a.status === 'live'
      ? (t.over ? '<span class="pill">انتهى الوقت</span>' : '<span class="pill live">مزاد شغّال</span>')
      : a.status === 'accepted' ? '<span class="pill done">اتقفل — فيه فائز</span>' : '<span class="pill">اتقفل</span>';
    const n = a.bid_count || 0;
    const bidTag = n ? `<span class="bid-tag">${n === 1 ? 'مزايدة واحدة' : n + ' مزايدة'}</span>` : '';
    return `
    <a class="card reveal" data-tilt style="transition-delay:${Math.min(i, 8) * 45}ms" href="auction.html?id=${encodeURIComponent(a.id)}">
      <div class="card-media">
        ${img ? `<img src="${A.esc(img)}" alt="${A.esc(a.title)}" loading="lazy" decoding="async">` : ''}
        ${pill}${bidTag}
      </div>
      <div class="card-body">
        <div class="card-cat">${A.esc(a.category || 'قطعة نادرة')}</div>
        <div class="card-title">${A.esc(a.title)}</div>
        <div class="card-meta"><span class="avatar">${A.initials(a.seller_name)}</span><span>${A.esc(a.seller_name)}</span></div>
        <div class="card-foot">
          <div class="price">${A.fmtMoney(cur, a.currency)}<small>${a.highest_bid ? 'أعلى سعر — ' + A.esc(a.highest_bidder_name || '') : 'سعر الافتتاح'}</small></div>
          <div class="countdown ${t.urgent && !t.over ? 'urgent' : ''}">${t.over ? 'انتهى' : 'باقي ' + t.text}</div>
        </div>
      </div>
    </a>`;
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

  async function load() {
    const grid = document.getElementById('grid');
    if (!grid) return;
    let q = SB.from('auctions')
      .select('id,title,category,seller_name,currency,start_price,highest_bid,highest_bidder_name,images,status,ends_at,created_at')
      .order('created_at', { ascending: false })
      .limit(24);
    if (cat) q = q.eq('category', cat);
    const { data, error } = await q;
    if (error) {
      grid.innerHTML = '<div class="empty" style="grid-column:1/-1">مش قادرين نحمّل المزادات دلوقتي. جرّب تحديث الصفحة.</div>';
      return;
    }
    const list = data || [];
    const ids = list.map(a => a.id);
    if (ids.length) {
      const { data: bs } = await SB.from('bids').select('auction_id').in('auction_id', ids);
      const counts = {};
      (bs || []).forEach(b => { counts[b.auction_id] = (counts[b.auction_id] || 0) + 1; });
      list.forEach(a => { a.bid_count = counts[a.id] || 0; });
    }
    if (!list.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1">
        <h3>مفيش مزادات ${cat ? 'في قسم ' + A.esc(cat) : ''} دلوقتي</h3>
        <p>القسم لسه فاضي. لو عندك قطعة من النوع ده، اعرضها وكن أول واحد.</p>
        <a class="btn btn-gold" href="dashboard.html?tab=new">اعرض قطعتك</a></div>`;
      return;
    }
    grid.innerHTML = list.map(cardHTML).join('');
    A.reveal(); A.tilt();
    if (A.fixSellerCtas) A.fixSellerCtas();
    itemListLD(list);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await A.renderChrome();
    load();
  });
})();
