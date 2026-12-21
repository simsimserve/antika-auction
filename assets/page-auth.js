(function () {
  const A = window.Antika, SB = A.SB;
  const params = new URLSearchParams(location.search);
  let role = 'buyer';

  function nextUrl() {
    const n = params.get('next');
    return n && /^[a-z0-9._-]+\.html/i.test(n) ? n : 'dashboard.html';
  }
  function show(mode) {
    document.querySelectorAll('#seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    document.getElementById('loginForm').style.display = mode === 'login' ? 'flex' : 'none';
    document.getElementById('registerForm').style.display = mode === 'register' ? 'flex' : 'none';
  }
  function msg(el, text, kind) {
    el.innerHTML = `<div class="notice ${kind || 'err'}"><div>${A.esc(text)}</div></div>`;
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await A.renderChrome();
    show(params.get('mode') === 'register' ? 'register' : 'login');
    document.querySelectorAll('#seg button').forEach(b => b.onclick = () => show(b.dataset.mode));

    document.querySelectorAll('#rolePick .role').forEach(r => {
      r.onclick = () => {
        document.querySelectorAll('#rolePick .role').forEach(x => x.classList.remove('on'));
        r.classList.add('on');
        role = r.dataset.role;
        document.getElementById('buyerNote').style.display = role === 'buyer' ? 'flex' : 'none';
      };
    });

    const wantRole = params.get('role');
    if (wantRole === 'seller' || wantRole === 'buyer') {
      const r = document.querySelector('#rolePick .role[data-role="' + wantRole + '"]');
      if (r) r.click();
    }

    document.getElementById('loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById('li_btn');
      btn.disabled = true; btn.textContent = 'بيدخل…';
      const { error } = await SB.auth.signInWithPassword({
        email: document.getElementById('li_email').value.trim(),
        password: document.getElementById('li_pass').value
      });
      btn.disabled = false; btn.textContent = 'دخول';
      if (error) return msg(document.getElementById('li_msg'), A.mapError(error));
      location.href = nextUrl();
    };

    document.getElementById('registerForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById('rg_btn');
      const name = document.getElementById('rg_name').value.trim();
      const email = document.getElementById('rg_email').value.trim();
      const pass = document.getElementById('rg_pass').value;
      const phone = document.getElementById('rg_phone').value.trim();
      if (name.length < 2) return msg(document.getElementById('rg_msg'), 'اكتب اسمك الكامل.');
      if (pass.length < 10) return msg(document.getElementById('rg_msg'), 'الباسورد 10 حروف على الأقل.');

      btn.disabled = true; btn.textContent = 'بنعمل الحساب…';
      const { data, error } = await SB.auth.signUp({
        email, password: pass,
        options: { data: { full_name: name, role: role, phone: phone || null } }
      });
      btn.disabled = false; btn.textContent = 'إنشاء الحساب';
      if (error) return msg(document.getElementById('rg_msg'), A.mapError(error));
      A.track('signup');

      if (data.session) { location.href = nextUrl(); return; }
      const { error: e2 } = await SB.auth.signInWithPassword({ email, password: pass });
      if (!e2) { location.href = nextUrl(); return; }
      msg(document.getElementById('rg_msg'), 'تم إنشاء الحساب. سجّل دخول دلوقتي.', 'ok');
      show('login');
      document.getElementById('li_email').value = email;
    };
  });
})();
