(function () {
  const config = window.DILEK_AGACI_CONFIG;
  if (!config?.supabaseUrl || !config?.supabasePublishableKey || !window.supabase) {
    toast('Supabase bağlantı bilgileri bulunamadı.');
    return;
  }

  const client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey);
  const inviteCode = new URLSearchParams(window.location.search).get('invite');
  const cloud = {
    user: null,
    activeTree: null,
    ready: false,
    poller: null,
    authMode: 'signin'
  };

  const integrationStyle = document.createElement('style');
  integrationStyle.textContent = `
    .dp-auth-gate{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:22px;background:rgba(36,78,70,.48);backdrop-filter:blur(7px)}
    .dp-auth-gate[hidden],.dp-account-bar[hidden]{display:none!important}
    .dp-auth-card{width:min(430px,100%);padding:25px;border:1px solid #d1bfb1;border-radius:18px;background:#fff5e8;color:#244e46;box-shadow:0 24px 90px rgba(36,78,70,.28);font-family:'IBM Plex Sans',Arial,sans-serif}
    .dp-auth-card h2{margin:0 0 6px;font:400 31px/1.1 Georgia,serif;color:#214f43}
    .dp-auth-card>p{margin:4px 0 18px;color:#65746b;font:14px/1.5 'IBM Plex Sans',Arial,sans-serif}
    .dp-auth-tabs{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:0 0 20px;padding:4px;border-radius:11px;background:#eadfd1}
    .dp-auth-tab{min-height:41px;border:0;border-radius:8px;background:transparent;color:#65746b}
    .dp-auth-tab.active{background:#fffaf2;color:#285b4d;box-shadow:0 3px 12px rgba(36,78,70,.1)}
    .dp-auth-card label{font-size:12px;font-weight:600}
    .dp-auth-card input{margin-bottom:5px}
    .dp-auth-message{min-height:20px;margin:10px 0 0!important;color:#b65752!important;font-size:13px!important}
    .dp-invite-note{margin:0 0 16px;padding:10px 12px;border-radius:9px;background:#f3d6d4;color:#8a4542;font:13px/1.45 'IBM Plex Sans',Arial,sans-serif}
    .dp-account-bar{position:fixed;z-index:20;top:10px;right:12px;display:flex;align-items:center;gap:7px;padding:7px;border:1px solid #d7cabc;border-radius:12px;background:rgba(250,244,233,.94);box-shadow:0 8px 25px rgba(36,78,70,.12);backdrop-filter:blur(8px);font:12px 'IBM Plex Sans',Arial,sans-serif}
    .dp-account-email{max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#65746b}
    .dp-account-bar button{border:1px solid #cdbca9;border-radius:7px;background:#fffaf2;padding:7px 9px}
    .dp-account-bar .dp-invite-button{background:#285b4d;color:#fff9ef;border-color:#285b4d}
    @media(max-width:650px){.dp-account-email{display:none}.dp-account-bar{top:6px;right:6px}.dp-auth-card{padding:20px}}
  `;
  document.head.append(integrationStyle);

  document.body.insertAdjacentHTML('beforeend', `
    <div class="dp-auth-gate" id="dpAuthGate">
      <section class="dp-auth-card" aria-labelledby="dpAuthTitle">
        <div class="dp-auth-tabs" id="dpAuthTabs">
          <button class="dp-auth-tab active" type="button" data-mode="signin">Giriş yap</button>
          <button class="dp-auth-tab" type="button" data-mode="signup">Hesap aç</button>
        </div>
        <div class="dp-invite-note" id="dpInviteNote" ${inviteCode ? '' : 'hidden'}>Bu ortak ağaca davetlisin. Giriş yaptıktan sonra otomatik olarak katılacaksın.</div>
        <h2 id="dpAuthTitle">Ağacımıza dön</h2>
        <p id="dpAuthCopy">Ortak ağacı görmek ve süslemek için hesabına giriş yap.</p>
        <form id="dpAuthForm">
          <label for="dpEmail">E-posta</label>
          <input id="dpEmail" type="email" autocomplete="email" required placeholder="sen@example.com">
          <label for="dpPassword">Şifre</label>
          <input id="dpPassword" type="password" autocomplete="current-password" minlength="6" required placeholder="En az 6 karakter">
          <button class="primary" id="dpAuthSubmit" type="submit">Giriş yap</button>
        </form>
        <p class="dp-auth-message" id="dpAuthMessage" role="status"></p>
        <button class="primary" id="dpCreateTree" type="button" hidden>Doğruluk Payı ağacını oluştur</button>
      </section>
    </div>
    <div class="dp-account-bar" id="dpAccountBar" hidden>
      <span class="dp-account-email" id="dpAccountEmail"></span>
      <button class="dp-invite-button" id="dpInviteButton" type="button" hidden>Davet linki</button>
      <button id="dpLogoutButton" type="button">Çıkış</button>
    </div>
  `);

  const ui = {
    gate: document.getElementById('dpAuthGate'),
    tabs: document.getElementById('dpAuthTabs'),
    title: document.getElementById('dpAuthTitle'),
    copy: document.getElementById('dpAuthCopy'),
    form: document.getElementById('dpAuthForm'),
    email: document.getElementById('dpEmail'),
    password: document.getElementById('dpPassword'),
    submit: document.getElementById('dpAuthSubmit'),
    message: document.getElementById('dpAuthMessage'),
    createTree: document.getElementById('dpCreateTree'),
    accountBar: document.getElementById('dpAccountBar'),
    accountEmail: document.getElementById('dpAccountEmail'),
    inviteButton: document.getElementById('dpInviteButton'),
    logoutButton: document.getElementById('dpLogoutButton')
  };

  const main = document.querySelector('main');
  main.inert = true;

  function setAuthMessage(message) {
    ui.message.textContent = message || '';
  }

  function setAuthMode(mode) {
    cloud.authMode = mode;
    const signup = mode === 'signup';
    ui.tabs.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('active', button.dataset.mode === mode);
    });
    ui.title.textContent = signup ? 'Aramıza katıl' : 'Ağacımıza dön';
    ui.copy.textContent = signup
      ? 'Hesabını oluştur; davet edildiğin ortak ağaca hemen katıl.'
      : 'Ortak ağacı görmek ve süslemek için hesabına giriş yap.';
    ui.submit.textContent = signup ? 'Hesap aç' : 'Giriş yap';
    ui.password.autocomplete = signup ? 'new-password' : 'current-password';
    setAuthMessage('');
  }

  function friendlyError(message) {
    const value = String(message || '').toLowerCase();
    if (value.includes('invalid login')) return 'E-posta veya şifre doğru görünmüyor.';
    if (value.includes('already registered')) return 'Bu e-postayla zaten bir hesap var.';
    if (value.includes('password')) return 'Şifre en az 6 karakter olmalı.';
    if (value.includes('email')) return 'Geçerli bir e-posta adresi yazmalısın.';
    if (value.includes('row-level security')) return 'Bu işlem için yetkin yok.';
    return 'Bir şey ters gitti. Lütfen yeniden dene.';
  }

  function showAuth() {
    ui.gate.hidden = false;
    ui.form.hidden = false;
    ui.tabs.hidden = false;
    ui.createTree.hidden = true;
    ui.accountBar.hidden = true;
    main.inert = true;
  }

  function showTree() {
    ui.gate.hidden = true;
    ui.accountBar.hidden = false;
    ui.accountEmail.textContent = cloud.user?.email || 'Üye';
    ui.inviteButton.hidden = cloud.activeTree?.owner_id !== cloud.user?.id;
    main.inert = false;
  }

  function showTreeSetup() {
    ui.gate.hidden = false;
    ui.form.hidden = true;
    ui.tabs.hidden = true;
    ui.createTree.hidden = false;
    ui.title.textContent = inviteCode ? 'Davet bağlantısı geçersiz' : 'Ortak ağaç henüz kurulmamış';
    ui.copy.textContent = inviteCode
      ? 'Bu davet kullanılamadı. Ağaç sahibinden yeni bir bağlantı iste.'
      : 'İlk ağacı bu hesapla oluşturabilirsin. Bu hesap ağacın sahibi olacak.';
    ui.accountBar.hidden = false;
    ui.accountEmail.textContent = cloud.user?.email || 'Üye';
    ui.inviteButton.hidden = true;
    main.inert = true;
  }

  function decodeRow(row) {
    let payload = null;
    try {
      const parsed = JSON.parse(row.message);
      if (parsed && parsed.dp_version === 9) payload = parsed;
    } catch {}

    if (payload) {
      return {
        _remoteId: row.id,
        kind: payload.kind,
        design: payload.design ?? null,
        x: Number(payload.x ?? row.position_x ?? 380),
        y: Number(payload.y ?? row.position_y ?? 250),
        page: Number(payload.page ?? 0),
        from: payload.from || '',
        to: payload.to || '',
        message: payload.message || ''
      };
    }

    const rawX = Number(row.position_x ?? 50);
    const rawY = Number(row.position_y ?? 45);
    return {
      _remoteId: row.id,
      kind: row.item_type === 'gift' ? 'gift' : row.item_type === 'wish' ? 'letter' : 'pink',
      design: row.item_type === 'gift' ? 0 : null,
      x: rawX <= 100 ? rawX * 7.6 : rawX,
      y: rawY <= 100 ? rawY * 6.5 : rawY,
      page: 0,
      from: '',
      to: '',
      message: row.item_type === 'ornament' ? '' : String(row.message || '')
    };
  }

  function encodeItem(item) {
    return JSON.stringify({
      dp_version: 9,
      kind: item.kind,
      design: item.design ?? null,
      x: Number(item.x),
      y: Number(item.y),
      page: Number(item.page || 0),
      from: item.from || '',
      to: item.to || '',
      message: item.message || ''
    });
  }

  async function loadCloudItems(silent = false) {
    if (!cloud.activeTree) return;
    const { data, error } = await client
      .from('tree_items')
      .select('*')
      .eq('tree_id', cloud.activeTree.id)
      .order('created_at', { ascending: true });

    if (error) {
      if (!silent) toast('Ağaç yüklenemedi: ' + friendlyError(error.message));
      return;
    }

    items = (data || []).map(decodeRow);
    if (page > lastPage()) page = lastPage();
    cloud.ready = true;
    render();
  }

  async function saveToCloud() {
    render();
    if (!cloud.ready || !cloud.activeTree || !cloud.user) return;
    const pending = items.filter((item) => !item._remoteId && !item._saving);
    if (!pending.length) {
      await loadCloudItems(true);
      return;
    }

    for (const item of pending) {
      item._saving = true;
      const itemType = item.kind === 'gift' ? 'gift' : item.message ? 'wish' : 'ornament';
      const { error } = await client.from('tree_items').insert({
        tree_id: cloud.activeTree.id,
        created_by: cloud.user.id,
        item_type: itemType,
        message: encodeItem(item),
        position_x: Number(item.x),
        position_y: Number(item.y)
      });
      if (error) {
        delete item._saving;
        toast('Kaydedilemedi: ' + friendlyError(error.message));
        return;
      }
    }

    await loadCloudItems(true);
  }

  save = saveToCloud;

  async function redeemInvite() {
    if (!inviteCode) return;
    const { error } = await client.rpc('redeem_tree_invite', { p_code: inviteCode });
    if (error) {
      toast(error.message.includes('fully used') ? 'Bu davet artık kullanılamıyor.' : 'Davet bağlantısı geçersiz veya süresi dolmuş.');
      return;
    }
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('invite');
    history.replaceState({}, '', cleanUrl);
    toast('Ortak ağaca katıldın! 🎄');
  }

  async function loadTrees() {
    const { data, error } = await client
      .from('trees')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      toast('Ağaç bilgileri yüklenemedi: ' + friendlyError(error.message));
      return;
    }

    cloud.activeTree = data?.[0] || null;
    if (!cloud.activeTree) {
      items = [];
      render();
      showTreeSetup();
      return;
    }

    showTree();
    await loadCloudItems();
  }

  async function applySession(session) {
    cloud.user = session?.user || null;
    cloud.ready = false;
    clearInterval(cloud.poller);
    items = [];
    page = 0;
    render();

    if (!cloud.user) {
      cloud.activeTree = null;
      showAuth();
      return;
    }

    ui.accountEmail.textContent = cloud.user.email || 'Üye';
    await redeemInvite();
    await loadTrees();
    cloud.poller = window.setInterval(() => {
      if (cloud.activeTree && !document.getElementById('modal').open) loadCloudItems(true);
    }, 6000);
  }

  ui.tabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-mode]');
    if (button) setAuthMode(button.dataset.mode);
  });

  ui.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setAuthMessage('');
    ui.submit.disabled = true;
    const label = ui.submit.textContent;
    ui.submit.textContent = 'Bekle…';
    const email = ui.email.value.trim();
    const password = ui.password.value;
    const result = cloud.authMode === 'signup'
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: window.location.href } })
      : await client.auth.signInWithPassword({ email, password });
    ui.submit.disabled = false;
    ui.submit.textContent = label;

    if (result.error) {
      setAuthMessage(friendlyError(result.error.message));
      return;
    }
    if (cloud.authMode === 'signup' && !result.data.session) {
      setAuthMessage('E-postana gelen doğrulama bağlantısına tıkla.');
    }
  });

  ui.createTree.addEventListener('click', async () => {
    ui.createTree.disabled = true;
    ui.createTree.textContent = 'Oluşturuluyor…';
    const { error } = await client.from('trees').insert({
      name: 'Doğruluk Payı Yeni Yıl Ağacı',
      owner_id: cloud.user.id
    });
    ui.createTree.disabled = false;
    ui.createTree.textContent = 'Doğruluk Payı ağacını oluştur';
    if (error) {
      setAuthMessage('Ağaç oluşturulamadı: ' + friendlyError(error.message));
      return;
    }
    await loadTrees();
    toast('Ortak ağacımız hazır! 🎄');
  });

  ui.inviteButton.addEventListener('click', async () => {
    ui.inviteButton.disabled = true;
    const { data: code, error } = await client.rpc('create_tree_invite', {
      p_tree_id: cloud.activeTree.id,
      p_max_uses: null,
      p_expires_at: null
    });
    ui.inviteButton.disabled = false;
    if (error) {
      toast('Davet linki oluşturulamadı.');
      return;
    }
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('invite', code);
    try {
      await navigator.clipboard.writeText(url.toString());
      toast('Davet linki kopyalandı 🔗');
    } catch {
      window.prompt('Bu davet linkini kopyala:', url.toString());
    }
  });

  ui.logoutButton.addEventListener('click', () => client.auth.signOut());

  const resetButton = document.getElementById('reset');
  resetButton.textContent = 'Yenile';
  resetButton.onclick = () => loadCloudItems();
  resetButton.parentElement.firstChild.textContent = 'Supabase ile ortak ağacımız · ';

  client.auth.onAuthStateChange((_event, session) => applySession(session));
  client.auth.getSession().then(({ data }) => applySession(data.session));
})();
