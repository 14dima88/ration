// Two-way sync with the user's own server, so Claude can read and add diary entries.
// The address and code are kept apart from the diary, so backups never contain them.
const RationSync = (() => {
  const CFG = "tarelka-sync", MARK = "tarelka-synced";
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  let app = null, running = null, again = false, timer = 0;

  const config = () => read(CFG, {url: "", code: "", on: false});
  const makeCode = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, "0")).join("");

  // the diary as separate records, so two sides can add food on the same day without overwriting each other
  function flatten(store){
    const out = {};
    if (store.goal) out.goal = JSON.stringify(store.goal);
    for (const [id, doc] of Object.entries(store)) {
      if (id.startsWith("d-")) for (const i of doc.items || []) out["item:" + id.slice(2) + ":" + i.id] = JSON.stringify(i);
      if (id === "catalog") for (const p of doc.items || []) out["prod:" + p.id] = JSON.stringify(p);
    }
    return out;
  }
  function put(store, key, value){
    if (key === "goal") { const next = {...store}; value ? next.goal = value : delete next.goal; return next; }
    const [kind, a, b] = key.split(":");
    const doc = kind === "item" ? "d-" + a : "catalog", id = kind === "item" ? b : a;
    const list = [...(store[doc]?.items || [])], at = list.findIndex(i => i.id === id);
    if (!value) { if (at >= 0) list.splice(at, 1); }
    else if (at >= 0) list[at] = value;
    else kind === "item" ? list.push(value) : list.unshift(value);
    return {...store, [doc]: {items: list}};
  }

  async function round(cfg){
    let mark = read(MARK, null);
    // a different server, or an empty phone with old bookkeeping: start over instead of deleting anything
    if (!mark || mark.url !== cfg.url || (!app.saved() && Object.keys(mark.base).length)) mark = {url: cfg.url, since: 0, base: {}};
    for (let step = 0; step < 500; step++) {
      const flat = flatten(app.get());
      const changed = [...new Set([...Object.keys(flat), ...Object.keys(mark.base)])].filter(k => flat[k] !== mark.base[k]);
      const batch = changed.slice(0, 40);
      const stop = new AbortController(), limit = setTimeout(() => stop.abort(), 20000);
      let res, body;
      try {
        res = await fetch(cfg.url + "/api/sync", {method: "POST", signal: stop.signal,
          headers: {"Content-Type": "application/json", Authorization: "Bearer " + cfg.code},
          body: JSON.stringify({since: mark.since, changes: batch.map(k => ({k, v: flat[k] ? JSON.parse(flat[k]) : null}))})});
        body = await res.json().catch(() => null);
      } finally { clearTimeout(limit); }
      if (res.status === 401) throw new Error("code");
      if (res.status === 503) throw new Error("setup");
      if (!res.ok || !Array.isArray(body?.changes)) throw new Error("server");
      // disconnected or reconnected while waiting
      const now = config(); if (!now.on || now.url !== cfg.url) return;
      if (body.reset) { mark = {url: cfg.url, since: 0, base: {}}; continue; }
      for (const k of batch) flat[k] ? mark.base[k] = flat[k] : delete mark.base[k];
      let store = app.get(), local = flatten(store), touched = false;
      for (const {k, v} of body.changes) {
        const remote = v ? JSON.stringify(v) : undefined;
        if (local[k] === remote) { remote ? mark.base[k] = remote : delete mark.base[k]; continue; }
        if (local[k] !== mark.base[k]) continue; // edited here meanwhile: send ours next
        store = put(store, k, v); touched = true;
        remote ? mark.base[k] = remote : delete mark.base[k];
      }
      mark.since = body.seq;
      if (touched && !app.set(store)) throw new Error("storage");
      if (!keep(MARK, mark)) throw new Error("storage");
      if (!body.more && changed.length <= batch.length) {
        const rest = flatten(app.get());
        if (![...new Set([...Object.keys(rest), ...Object.keys(mark.base)])].some(k => rest[k] !== mark.base[k])) return;
      }
    }
  }

  function now(){
    clearTimeout(timer);
    const cfg = config();
    if (!app || !cfg.on || !app.ready()) return Promise.resolve();
    if (running) { again = true; return running; }
    app.status("Синхронизирую…");
    running = round(cfg).then(() => app.status("Синхронизировано в " + new Date().toLocaleTimeString("ru-RU", {hour: "2-digit", minute: "2-digit"})))
      .catch(e => app.status({code: "Сервер не принял код доступа.", setup: "Сервер ещё не настроен: проверь базу DB и секрет CODE.",
        storage: "Не удалось сохранить данные на телефоне.", server: "Сервер ответил ошибкой. Проверь адрес."}[e.message] || "Нет связи с сервером. Записи отправятся позже.", true))
      .finally(() => { running = null; if (again) { again = false; now(); } });
    return running;
  }
  const soon = () => { clearTimeout(timer); timer = setTimeout(now, 1200); };

  function start(hooks){
    app = hooks;
    document.addEventListener("visibilitychange", () => { if (!document.hidden) now(); });
    window.addEventListener("online", now);
    setInterval(() => { if (!document.hidden) now(); }, 30000);
    now();
  }
  return {config, save: c => keep(CFG, c), makeCode, start, now, soon};
})();
