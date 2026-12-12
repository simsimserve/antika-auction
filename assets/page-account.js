(function () {
  const A = window.Antika, SB = A.SB;
  let me = null, profile = null;

  async function loadIntents() {
    const box = document.getElementById('intents');
    const { data, error } = await SB.from('payment_intents')
      .select('id,kind,amount,currency,status,created_at').order('created_at', { ascending: false }).limit(30);
    if (error) { box.innerHTML = '<div class="empty">' + A.esc(A.mapError(error)) + '</div>'; return; }
    if (!data.length) { box.innerHTML = '<div class="empty" style="padding:22px">مفيش طلبات دفع.</div>'; return; }
    const kindAr = { buyer_insurance: 'تأمين مشتري', account_switch: 'تبديل حساب', auction_winner: 'دفع مزاد' };
    box.innerHTML = data.map(function (i) {
      return '<div class="row-card" style="grid-template-columns:1fr auto"><div>' +
        '<div style="font-weight:800">' + (kindAr[i.kind] || i.kind) + ' — ' + A.fmtMoney(i.amount, i.currency) + '</div>' +
        '<div class="small muted">' + A.timeAgo(i.created_at) + ' · PayPal</div></div>' +
        '<span class="status ' + i.status + '">قيد التفعيل</span></div>';
    }).join('');
  }

  async function intent(kind, amount) {
    const { data, error } = await SB.rpc('create_payment_intent', { p_kind: kind, p_auction: null, p_amount: amount || null });
    if (error) { A.toast(A.mapError(error), 'err'); return; }
    A.toast('اتسجل طلب ' + A.fmtMoney(data.amount, data.currency) + ' — PayPal قيد التفعيل، مفيش تحصيل.', 'ok');
    loadIntents();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    await A.renderChrome();
    const s = await A.requireAuth();
    if (!s) return;
    me = s.user;
    profile = await A.getProfile(true);
    if (!profile) return;
    document.getElementById('p_name').value = profile.full_name || '';
    document.getElementById('p_phone').value = profile.phone || '';
    document.getElementById('p_email').value = profile.email || '';
    document.getElementById('p_role').value = profile.role === 'seller' ? 'بائع' : 'مشتري';

    document.getElementById('saveProfile').onclick = async function () {
      const msg = document.getElementById('profileMsg');
      const name = document.getElementById('p_name').value.trim();
      const phone = document.getElementById('p_phone').value.trim();
      if (name.length < 2) { msg.innerHTML = '<div class="notice err"><div>الاسم قصير جدًا.</div></div>'; return; }
      const { error } = await SB.from('profiles').update({ full_name: name, phone: phone || null }).eq('id', me.id);
      if (error) { msg.innerHTML = '<div class="notice err"><div>' + A.esc(A.mapError(error)) + '</div></div>'; return; }
      msg.innerHTML = '<div class="notice ok"><div>اتحفظ.</div></div>';
      A.getProfile(true);
    };

    document.getElementById('btnSwitch').onclick = function () { intent('account_switch', 5); };
    const r = document.getElementById('insRange');
    r.oninput = function () { document.getElementById('insVal').textContent = r.value + ' $'; };
    document.getElementById('btnInsurance').onclick = function () { intent('buyer_insurance', Number(r.value)); };

    loadIntents();
  });
})();
