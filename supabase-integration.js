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
    memberships: [],
    ready: false,
    poller: null,
    authMode: 'signin'
  };

  const integrationStyle = document.createElement('style');
  integrationStyle.textContent = `
    .dp-auth-gate{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:22px;background:rgba(36,78,70,.48);backdrop-filter:blur(7px)}
    .dp-auth-gate[hidden],.dp-account-bar[hidden],.dp-members-gate[hidden]{display:none!important}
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
    .dp-members-gate{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:22px;background:rgba(36,78,70,.52);backdrop-filter:blur(7px)}
    .dp-members-card{width:min(620px,100%);max-height:min(720px,90dvh);overflow:auto;padding:24px;border:1px solid #d1bfb1;border-radius:18px;background:#fff5e8;color:#244e46;box-shadow:0 24px 90px rgba(36,78,70,.32);font-family:'IBM Plex Sans',Arial,sans-serif}
    .dp-members-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:16px}
    .dp-members-head h2{margin:0 0 5px;font:400 30px/1.1 Georgia,serif;color:#214f43}
    .dp-members-head p{margin:0;color:#65746b;font-size:14px;line-height:1.5}
    .dp-members-close{border:1px solid #cdbca9;border-radius:8px;background:#fffaf2;padding:8px 11px}
    .dp-member-list{display:grid;gap:9px}
    .dp-member-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:14px;padding:13px;border:1px solid #dfd1c3;border-radius:12px;background:#fffaf2}
    .dp-member-email{display:block;overflow:hidden;text-overflow:ellipsis;font-weight:600;white-space:nowrap}
    .dp-member-status{display:block;margin-top:3px;color:#65746b;font-size:12px}
    .dp-member-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px}
    .dp-member-actions button{border:1px solid #cdbca9;border-radius:7px;background:#fff;padding:7px 9px}
    .dp-member-actions .approve{border-color:#285b4d;background:#285b4d;color:#fff9ef}
    .dp-member-actions .danger{border-color:#d6a29e;color:#9e4a47}
    .dp-members-empty{padding:20px;border:1px dashed #cdbca9;border-radius:12px;color:#65746b;text-align:center}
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
        <div class="dp-invite-note" id="dpInviteNote" ${inviteCode ? '' : 'hidden'}>Bu ortak ağaca davetlisin. Giriş yaptıktan sonra katılım isteğin ağaç sahibine gönderilecek.</div>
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
      <button id="dpMembersButton" type="button" hidden>Üyeler</button>
      <button id="dpLogoutButton" type="button">Çıkış</button>
    </div>
    <div class="dp-members-gate" id="dpMembersGate" hidden>
      <section class="dp-members-card" role="dialog" aria-modal="true" aria-labelledby="dpMembersTitle">
        <div class="dp-members-head">
          <div>
            <h2 id="dpMembersTitle">Üye onayları</h2>
            <p>Katılmak isteyenleri onayla, reddet veya mevcut üyeleri çıkar.</p>
          </div>
          <button class="dp-members-close" id="dpMembersClose" type="button">Kapat</button>
        </div>
        <div class="dp-member-list" id="dpMemberList"></div>
      </section>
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
    membersButton: document.getElementById('dpMembersButton'),
    logoutButton: document.getElementById('dpLogoutButton'),
    membersGate: document.getElementById('dpMembersGate'),
    membersClose: document.getElementById('dpMembersClose'),
    memberList: document.getElementById('dpMemberList')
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
      ? 'Hesabını oluştur; davet edildiğin ortak ağaç için onay isteği gönder.'
      : 'Ortak ağacı görmek ve süslemek için hesabına giriş yap.';
    ui.submit.textContent = signup ? 'Hesap aç' : 'Giriş yap';
    ui.password.autocomplete = signup ? 'new-password' : 'current-password';
    setAuthMessage('');
  }

  function friendlyError(message) {
    const value = String(message || '').toLowerCase();
    if (value.includes('invalid login')) return 'E-posta veya şifre doğru görünmüyor.';
    if (value.includes('already registered')) return 'Bu e-postayla zaten bir hesap var.';
    if (value.includes('email not confirmed')) return 'E-postanı henüz doğrulamamışsın. Gelen kutundaki (ve spam klasöründeki) doğrulama bağlantısına tıkla.';
    if (value.includes('rate limit') || value.includes('security purposes')) return 'Çok fazla deneme yapıldı. Biraz bekleyip yeniden dene.';
    if (value.includes('not authorized')) return 'Doğrulama e-postası bu adrese gönderilemedi. Ağaç sahibine haber ver.';
    if (value.includes('password')) return 'Şifre en az 6 karakter olmalı.';
    if (value.includes('invalid') && value.includes('email')) return 'Geçerli bir e-posta adresi yazmalısın.';
    if (value.includes('row-level security')) return 'Bu işlem için yetkin yok.';
    return 'Bir şey ters gitti (' + (message || 'bilinmeyen hata') + ')';
  }

  function showAuth() {
    ui.gate.hidden = false;
    ui.form.hidden = false;
    ui.tabs.hidden = false;
    ui.createTree.hidden = true;
    ui.accountBar.hidden = true;
    ui.membersGate.hidden = true;
    main.inert = true;
  }

  function isOwner() {
    return cloud.activeTree?.owner_id === cloud.user?.id;
  }

  function showTree() {
    ui.gate.hidden = true;
    ui.accountBar.hidden = false;
    ui.accountEmail.textContent = cloud.user?.email || 'Üye';
    ui.inviteButton.hidden = !isOwner();
    ui.membersButton.hidden = !isOwner();
    main.inert = false;
  }

  function showPending(membership) {
    cloud.activeTree = null;
    ui.gate.hidden = false;
    ui.form.hidden = true;
    ui.tabs.hidden = true;
    ui.createTree.hidden = true;
    ui.title.textContent = 'Onayın bekleniyor';
    ui.copy.textContent = `${membership.tree_name || 'Ortak ağaç'} için katılım isteğin ağaç sahibine gönderildi. Onaylandığında bu ekran kendiliğinden açılacak.`;
    ui.accountBar.hidden = false;
    ui.accountEmail.textContent = cloud.user?.email || 'Üye';
    ui.inviteButton.hidden = true;
    ui.membersButton.hidden = true;
    main.inert = true;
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
    ui.membersButton.hidden = true;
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
        position_x: Math.round(Number(item.x)),
        position_y: Math.round(Number(item.y))
      });
      if (error) {
        delete item._saving;
        console.error('tree_items insert hatası:', error);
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
    toast('Katılım isteğin ağaç sahibine gönderildi.');
  }

  async function loadTrees() {
    const { data, error } = await client.rpc('get_my_tree_memberships');
    if (error) {
      toast('Ağaç bilgileri yüklenemedi: ' + friendlyError(error.message));
      return;
    }

    cloud.memberships = data || [];
    const approved = cloud.memberships.find((membership) => membership.status === 'approved' || membership.role === 'owner');
    const pending = cloud.memberships.find((membership) => membership.status === 'pending');

    if (!approved) {
      cloud.activeTree = null;
      items = [];
      render();
      if (pending) showPending(pending);
      else showTreeSetup();
      return;
    }

    cloud.activeTree = {
      id: approved.tree_id,
      name: approved.tree_name,
      owner_id: approved.owner_id
    };
    showTree();
    await loadCloudItems();
  }

  async function applySession(session) {
    cloud.user = session?.user || null;
    cloud.ready = false;
    cloud.memberships = [];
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
      else loadTrees();
    }, 6000);
  }

  function renderMembers(members) {
    ui.memberList.replaceChildren();
    const pendingCount = members.filter((member) => member.status === 'pending').length;
    ui.membersButton.textContent = pendingCount ? `Üyeler (${pendingCount})` : 'Üyeler';

    if (!members.length) {
      const empty = document.createElement('div');
      empty.className = 'dp-members-empty';
      empty.textContent = 'Henüz üye veya katılım isteği yok.';
      ui.memberList.append(empty);
      return;
    }

    members.forEach((member) => {
      const row = document.createElement('div');
      row.className = 'dp-member-row';

      const info = document.createElement('div');
      const email = document.createElement('span');
      email.className = 'dp-member-email';
      email.textContent = member.email || 'E-posta bulunamadı';
      const status = document.createElement('span');
      status.className = 'dp-member-status';
      status.textContent = member.role === 'owner'
        ? 'Ağaç sahibi'
        : member.status === 'pending' ? 'Onay bekliyor' : 'Onaylı üye';
      info.append(email, status);
      row.append(info);

      const actions = document.createElement('div');
      actions.className = 'dp-member-actions';
      if (member.role !== 'owner') {
        if (member.status === 'pending') {
          const approve = document.createElement('button');
          approve.className = 'approve';
          approve.type = 'button';
          approve.dataset.action = 'approve';
          approve.dataset.userId = member.user_id;
          approve.textContent = 'Onayla';

          const reject = document.createElement('button');
          reject.className = 'danger';
          reject.type = 'button';
          reject.dataset.action = 'reject';
          reject.dataset.userId = member.user_id;
          reject.textContent = 'Reddet';
          actions.append(approve, reject);
        } else {
          const remove = document.createElement('button');
          remove.className = 'danger';
          remove.type = 'button';
          remove.dataset.action = 'remove';
          remove.dataset.userId = member.user_id;
          remove.textContent = 'Üyeyi çıkar';
          actions.append(remove);
        }
      }
      row.append(actions);
      ui.memberList.append(row);
    });
  }

  async function loadMembers() {
    if (!isOwner()) return;
    ui.membersGate.hidden = false;
    ui.memberList.innerHTML = '<div class="dp-members-empty">Yükleniyor…</div>';
    const { data, error } = await client.rpc('list_tree_members', {
      p_tree_id: cloud.activeTree.id
    });
    if (error) {
      ui.memberList.innerHTML = '<div class="dp-members-empty">Üyeler yüklenemedi.</div>';
      toast(friendlyError(error.message));
      return;
    }
    renderMembers(data || []);
  }

  async function reviewMember(action, userId) {
    if (!isOwner()) return;
    if ((action === 'reject' || action === 'remove') && !window.confirm(
      action === 'reject' ? 'Bu katılım isteğini reddetmek istiyor musun?' : 'Bu üyeyi ağaçtan çıkarmak istiyor musun?'
    )) return;

    const { error } = await client.rpc('review_tree_member', {
      p_tree_id: cloud.activeTree.id,
      p_user_id: userId,
      p_action: action
    });
    if (error) {
      toast(friendlyError(error.message));
      return;
    }
    toast(action === 'approve' ? 'Üye onaylandı.' : action === 'reject' ? 'İstek reddedildi.' : 'Üye çıkarıldı.');
    await loadMembers();
  }

  ui.tabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-mode]');
    if (button) setAuthMode(button.dataset.mode);
  });

  ui.membersButton.addEventListener('click', loadMembers);
  ui.membersClose.addEventListener('click', () => { ui.membersGate.hidden = true; });
  ui.membersGate.addEventListener('click', (event) => {
    if (event.target === ui.membersGate) ui.membersGate.hidden = true;
  });
  ui.memberList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action][data-user-id]');
    if (button) reviewMember(button.dataset.action, button.dataset.userId);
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
