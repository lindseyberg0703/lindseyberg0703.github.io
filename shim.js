/* Mijn planner – eigen opslag.
   Deze file geeft de planner en de Jellycat Journal dezelfde opslag-functies
   (db, assets, downloads) die ze eerst in Claude hadden, maar nu via Supabase.
   Vul hieronder je eigen Supabase-gegevens in (zie LEESMIJ.md). */
window.PLANNER_CONFIG = window.PLANNER_CONFIG || {
  supabaseUrl: 'https://bniguvbibjuxmviejcxc.supabase.co',
  supabaseKey: 'sb_publishable_cwyVEe6TjlEJfvygeCScFw_298BxBsM'
};

(function () {
  const CFG = window.PLANNER_CONFIG;
  const APP = (document.currentScript && document.currentScript.dataset.app) || 'planner';
  const BUCKET = 'photos';
  const configured = /^https:\/\//.test(CFG.supabaseUrl) || !!window.__SB_TEST;
  let sbP = null, userId = null, readyResolve, readyReject;
  const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });

  /* ---------- Supabase laden en inloggen ---------- */
  function loadSb() {
    if (!sbP && window.__SB_TEST) sbP = Promise.resolve(window.__SB_TEST);
    if (!sbP) sbP = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm')
      .then(m => m.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mijn-planner-auth' } }));
    return sbP;
  }
  async function tellSw(session) {
    try {
      const reg = await navigator.serviceWorker?.ready;
      reg?.active?.postMessage({ type: 'auth', url: CFG.supabaseUrl, key: CFG.supabaseKey, token: session?.access_token || '', uid: session?.user?.id || '' });
    } catch (e) {}
  }

  const css = `.lp-login{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:20px;background:#f7f1ed;font:16px/1.5 "DM Sans",system-ui,sans-serif;color:#3b2a2f}
.lp-login form{width:min(380px,100%);background:#fffcfa;border-radius:18px;padding:28px;box-shadow:0 10px 30px rgba(60,40,30,.12)}
.lp-login h1{font-family:"Cormorant Garamond",Georgia,serif;font-weight:500;font-size:34px;margin:0 0 4px}
.lp-login p{margin:0 0 16px;color:#8a7a70;font-size:14px}
.lp-login label{display:block;font-size:13px;color:#8a7a70;margin:12px 0 4px}
.lp-login input{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:12px 14px;border:1px solid #e7e5d9;border-radius:12px;background:#fff}
.lp-login button{margin-top:18px;width:100%;font:inherit;padding:13px;border:0;border-radius:12px;background:#5e5946;color:#fff;cursor:pointer}
.lp-login .lp-err{color:#a8584f;font-size:14px;margin-top:10px;min-height:1em}
.lp-login .lp-sw{background:none;color:#8f6b5f;margin-top:8px;padding:6px}`;

  function showLogin(sb) {
    return new Promise(resolve => {
      const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      const box = document.createElement('div'); box.className = 'lp-login';
      let mode = 'in';
      const draw = () => {
        box.innerHTML = `<form><h1>Mijn planner</h1><p>${mode === 'in' ? 'Log in om je planner te openen.' : 'Maak eenmalig je account aan.'}</p>
<label for="lp-e">E-mailadres</label><input id="lp-e" type="email" autocomplete="email" required>
<label for="lp-p">Wachtwoord</label><input id="lp-p" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="8" required>
<button type="submit">${mode === 'in' ? 'Inloggen' : 'Account aanmaken'}</button><div class="lp-err" role="alert"></div>
<button type="button" class="lp-sw">${mode === 'in' ? 'Nog geen account? Maak er een aan' : 'Ik heb al een account'}</button></form>`;
        box.querySelector('.lp-sw').onclick = () => { mode = mode === 'in' ? 'up' : 'in'; draw(); };
        box.querySelector('form').onsubmit = async e => {
          e.preventDefault();
          const email = box.querySelector('#lp-e').value.trim(), password = box.querySelector('#lp-p').value, err = box.querySelector('.lp-err');
          err.textContent = 'Even geduld…';
          const r = mode === 'in' ? await sb.auth.signInWithPassword({ email, password }) : await sb.auth.signUp({ email, password });
          if (r.error) { err.textContent = mode === 'in' ? 'Dat klopt niet helemaal. Controleer je e-mail en wachtwoord.' : 'Dat lukte niet: ' + r.error.message; return; }
          if (!r.data.session) { err.textContent = 'Check je mail en tik op de bevestigingslink. Log daarna hier in.'; mode = 'in'; return; }
          box.remove(); resolve(r.data.session);
        };
      };
      draw(); document.body.appendChild(box);
    });
  }

  async function start() {
    if (!configured) { readyReject(new Error('niet ingesteld')); return; }
    const sb = await loadSb();
    let { data: { session } } = await sb.auth.getSession();
    if (!session) session = await showLogin(sb);
    userId = session.user.id; tellSw(session);
    sb.auth.onAuthStateChange((_e, s) => { if (s) { userId = s.user.id; tellSw(s); } });
    readyResolve(sb);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  /* ---------- db: documenten en collecties ---------- */
  const T = 'docs';
  const snapDoc = (path, row, fromCache) => ({ id: path.split('/').pop(), exists: !!row, data: () => row ? Object.freeze(JSON.parse(JSON.stringify(row.data))) : undefined, metadata: { fromCache: !!fromCache, hasPendingWrites: false } });
  let channel = null; const listeners = new Set();
  function listen(sb, fn) {
    listeners.add(fn);
    if (!channel) {
      channel = sb.channel('docs-' + APP).on('postgres_changes', { event: '*', schema: 'public', table: T, filter: 'app=eq.' + APP }, p => listeners.forEach(f => f(p))).subscribe();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) listeners.forEach(f => f(null)); });
    }
    return () => listeners.delete(fn);
  }
  async function fetchPrefix(sb, prefix) {
    const out = []; let from = 0;
    for (;;) {
      const { data, error } = await sb.from(T).select('path,data').eq('app', APP).like('path', prefix + '/%').range(from, from + 999);
      if (error) throw error; out.push(...data.filter(r => r.path.split('/').length === prefix.split('/').length + 1));
      if (data.length < 1000) return out; from += 1000;
    }
  }
  async function fetchOne(sb, path) {
    const { data, error } = await sb.from(T).select('path,data').eq('app', APP).eq('path', path).maybeSingle();
    if (error) throw error; return data;
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  function docRef(path) {
    return {
      id: path.split('/').pop(), path,
      async get() { const sb = await ready; return snapDoc(path, await fetchOne(sb, path)); },
      async set(data) { const sb = await ready; const { error } = await sb.from(T).upsert({ user_id: userId, app: APP, path, data: JSON.parse(JSON.stringify(data)), updated_at: new Date().toISOString() }); if (error) throw error; },
      async update(patch) { const s = await this.get(); await this.set(Object.assign({}, s.exists ? s.data() : {}, patch)); },
      async delete() { const sb = await ready; const { error } = await sb.from(T).delete().eq('app', APP).eq('path', path); if (error) throw error; },
      onSnapshot(next, err) {
        let stop = () => {}, dead = false;
        ready.then(sb => {
          if (dead) return;
          const load = async () => { try { next(snapDoc(path, await fetchOne(sb, path))); } catch (e) { err && err(e); } };
          load(); const un = listen(sb, debounce(p => { if (!p || (p.new && p.new.path === path) || (p.old && p.old.path === path) || p.eventType === 'DELETE') load(); }, 250)); stop = un;
        }, e => err && err(e));
        return () => { dead = true; stop(); };
      }
    };
  }
  function colRef(path) {
    return {
      path,
      doc(id) { return docRef(path + '/' + id); },
      async get() { const sb = await ready; const rows = await fetchPrefix(sb, path); return { docs: rows.map(r => snapDoc(r.path, r)), metadata: { fromCache: false } }; },
      onSnapshot(next, err) {
        let stop = () => {}, dead = false;
        ready.then(sb => {
          if (dead) return;
          const load = async () => { try { const rows = await fetchPrefix(sb, path); next({ docs: rows.map(r => snapDoc(r.path, r)), metadata: { fromCache: false, hasPendingWrites: false } }); } catch (e) { err && err(e); } };
          load(); stop = listen(sb, debounce(() => load(), 400));
        }, e => err && err(e));
        return () => { dead = true; stop(); };
      }
    };
  }
  const db = { doc: docRef, collection: colRef };

  /* ---------- assets: foto's ---------- */
  const assets = {
    async upload(blob) {
      const sb = await ready;
      const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/-/g, '');
      const { error } = await sb.storage.from(BUCKET).upload(userId + '/' + id, blob, { contentType: blob.type || 'image/jpeg', upsert: true });
      if (error) throw error;
      return { id, url: '/_blob/' + id, sizeBytes: blob.size, contentType: blob.type };
    },
    async uploadWithId(id, blob) {
      const sb = await ready;
      const { error } = await sb.storage.from(BUCKET).upload(userId + '/' + id, blob, { contentType: blob.type || 'image/jpeg', upsert: true });
      if (error) throw error; return { id, url: '/_blob/' + id };
    },
    async delete(id) { const sb = await ready; await sb.storage.from(BUCKET).remove([userId + '/' + id]); },
    async list() { const sb = await ready; const { data } = await sb.storage.from(BUCKET).list(userId, { limit: 1000 }); return { assets: (data || []).map(f => ({ id: f.name, url: '/_blob/' + f.name })), usage: {} }; }
  };

  /* ---------- downloads: gewoon een bestand opslaan ---------- */
  const downloads = {
    async save({ filename, data, mimeType }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType || (filename.endsWith('.ics') ? 'text/calendar' : filename.endsWith('.json') ? 'application/json' : 'text/plain') });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
  };

  window.claude = {
    use(name) {
      if (name === 'downloads') return Promise.resolve(downloads);
      if (name === 'db') return ready.then(() => db, () => null);
      if (name === 'assets') return ready.then(() => assets, () => null);
      return Promise.resolve(null);
    }
  };
  window.plannerAuth = {
    async signOut() { const sb = await loadSb(); await sb.auth.signOut(); location.reload(); },
    ready
  };

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});

  /* Nieuwe versie online? Dan een balkje om te vernieuwen (alleen in het hoofdvenster). */
  if (location.protocol === 'https:' && window.top === window) {
    const sig = async () => {
      const r = await fetch(location.pathname, { cache: 'no-store' });
      const t = await r.text(); let h = 0;
      for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
      return t.length + ':' + h;
    };
    let base = null, shown = false;
    const check = async () => {
      if (shown) return;
      try {
        const now = await sig();
        if (base === null) { base = now; return; }
        if (now !== base) {
          shown = true;
          const b = document.createElement('button');
          b.textContent = 'Er staat een nieuwe versie klaar. Tik hier om te vernieuwen.';
          b.style.cssText = 'position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:99999;background:#5e5946;color:#f7f1ed;border:0;border-radius:999px;padding:12px 20px;font:500 15px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer;max-width:92vw';
          b.onclick = () => location.reload();
          document.body.appendChild(b);
        }
      } catch (e) {}
    };
    check();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 10 * 60 * 1000);
  }
})();
