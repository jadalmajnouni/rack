// Keeps this browser and the owner's account the same. The browser copy stays
// the one the app reads and writes, so Rack works offline and without an
// account; this file only carries changes back and forth.
//
// `account` is saved with the settings:
//   token  the session, empty once it has expired
//   user   whose wardrobe this browser holds
//   copy   which copy of that account; a new one starts empty
//   rev    the last change from the account that has been applied here
//   dirty  records changed here and not sent yet: { 'items/abc': n }
//
// If a record changed in both places, the change made here wins.

export function createSync({ url, account, persist, read, apply, changed, wait = 1500 }) {
  let running = null, timer, count = 0, failures = 0;

  function later(ms) {
    clearTimeout(timer);
    timer = setTimeout(async () => { await running; run(); }, ms);
    timer.unref?.(); // in tests, do not keep Node waiting
  }

  async function call(method, path, body) {
    let res;
    try {
      res = await fetch(url + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(account.token ? { authorization: `Bearer ${account.token}` } : {}) }, body });
    } catch { throw new Error('No connection. Changes are kept here and sent later.'); }
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    if (res.status === 401 && account.token) { account.token = ''; await persist(); }
    throw Object.assign(new Error(data.error || 'The account service could not be reached.'), { status: res.status });
  }

  async function pull() {
    for (let more = true; more;) {
      const page = await call('GET', `/records?since=${account.rev}`);
      for (const { kind, id, rev, data } of page.records) {
        if (!account.dirty[`${kind}/${id}`]) await apply(kind, id, data);
        account.rev = rev;
      }
      more = page.more;
      if (page.records.length) await persist();
    }
  }

  async function push() {
    let refused = null;
    for (const key of Object.keys(account.dirty)) {
      const mark = account.dirty[key];
      const [kind, id] = key.split('/');
      const record = read(kind, id);
      try {
        const { rev } = await call(record ? 'PUT' : 'DELETE', `/records/${kind}/${id}`, record && JSON.stringify(record));
        // Nothing else happened in between, so there is no need to fetch this back.
        if (rev === account.rev + 1) account.rev = rev;
        if (account.dirty[key] === mark) delete account.dirty[key];
        await persist();
      } catch (e) {
        // This record will never be accepted as it is, but the others can be.
        if (![400, 404, 413].includes(e.status)) throw e;
        refused = e;
      }
    }
    if (refused) throw refused;
  }

  // Resolves to true when everything is in step.
  function run() {
    clearTimeout(timer);
    if (!account.token) return Promise.resolve(false);
    running ??= (async () => {
      let error = '';
      changed({ busy: true, error });
      try { await pull(); await push(); failures = 0; } catch (e) {
        error = e.message;
        if (account.token && ![400, 404, 413].includes(e.status)) later(Math.min(30000 * 2 ** failures++, 600000));
      }
      running = null;
      changed({ busy: false, error });
      return !error;
    })();
    return running;
  }

  return {
    run,
    // Records a change made here. Called before the change goes to local storage,
    // so that an older version arriving meanwhile cannot replace it.
    async mark(kind, id) {
      if (!account.user) return;
      account.dirty[`${kind}/${id}`] = `${Date.now()}.${++count}`;
      await persist();
      later(wait);
    },
    async signIn(credential, existing) {
      const got = await call('POST', '/session', JSON.stringify({ credential }));
      if (account.user && account.user !== got.user) {
        throw new Error('This browser holds the wardrobe of another account. Sign in with that one, or sign out first.');
      }
      if (account.copy !== got.copy) {
        account.user = got.user;
        account.copy = got.copy;
        account.rev = 0;
        account.dirty = Object.fromEntries(existing.map((key) => [key, 'first']));
      }
      account.token = got.token;
      await persist();
      return run();
    },
    async signOut() { try { await call('DELETE', '/session'); } catch { /* it expires by itself */ } },
    deleteAccount: () => call('DELETE', '/account'),
  };
}
