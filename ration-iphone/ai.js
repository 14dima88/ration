// Gemini with the user's own key. The key is kept apart from the diary, so backups never contain it.
const GeminiAI = (() => {
  const STORE = "tarelka-gemini";
  // "smart" asks the strongest free model first and lets it think; "fast" asks the quickest one
  const SMART = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
  const FAST = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.1-flash-lite", "gemini-3.8-flash"];
  const MODE = "ration-ai-mode";
  const mode = () => { try { return localStorage.getItem(MODE) === "fast" ? "fast" : "smart"; } catch { return "smart"; } };
  const setMode = m => { try { localStorage.setItem(MODE, m); } catch {} };
  function think(model, smart, photo){
    if (model === "gemini-4-hydrogen") return photo ? "medium" : "low";
    if (model === "gemini-3.8-flash") return smart && photo ? "medium" : "low";
    return smart && photo ? "low" : "minimal";
  }
  // a model that is missing or out of quota rests for a while, then is asked again
  const rest_ = new Map(), missing = new Set();
  let used = "";
  const key = () => { try { return localStorage.getItem(STORE) || ""; } catch { return ""; } };
  const setKey = v => { try { v ? localStorage.setItem(STORE, v) : localStorage.removeItem(STORE); return true; } catch { return false; } };
  const fail = (code, detail) => Object.assign(new Error(code), {code, detail});
  const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });

  function parse(text){
    const a = text.indexOf("{"), z = text.lastIndexOf("}");
    try { return JSON.parse(text.slice(a, z + 1)); } catch { throw fail("invalid_json"); }
  }

  const words = body => (body?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
  // reads the answer piece by piece and reports the text received so far
  async function stream(r, onText){
    let rest = "", all = "";
    const take = line => {
      if (!line.startsWith("data:")) return;
      let piece = ""; try { piece = words(JSON.parse(line.slice(5))); } catch {}
      if (piece) { all += piece; try { onText(all); } catch {} }
    };
    const feed = chunk => { const lines = (rest + chunk).split("\n"); rest = lines.pop(); lines.forEach(take); };
    if (r.body?.getReader) {
      const reader = r.body.getReader(), decode = new TextDecoder();
      for (;;) { const {done, value} = await reader.read(); if (done) break; feed(decode.decode(value, {stream: true})); }
      feed(decode.decode());
    } else feed(await r.text());
    take(rest); return all;
  }

  // the value of a text field in JSON that is still arriving
  function peek(text, field){
    const m = text.match(new RegExp('"' + field + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)'));
    if (!m) return "";
    try { return JSON.parse('"' + m[1].replace(/\\u[0-9a-fA-F]{0,3}$/, "") + '"'); } catch { return ""; }
  }

  // tries the models in turn: a missing, busy or exhausted one hands over to the next
  async function ask(parts, signal, {kind = "quick", asJson = false, onText = null} = {}){
    if (!key()) throw fail("not_granted");
    let last = fail("no_model");
    // plain transcription is always done quickly
    const photo = kind === "photo", smart = photo && mode() === "smart", all = smart ? SMART : FAST;
    const list = all.filter(m => !missing.has(m) && !(rest_.get(m) > Date.now()));
    for (const model of list.length ? list : all) {
      const stop = new AbortController(); let timedOut = false;
      const abort = () => stop.abort();
      const timer = setTimeout(() => { timedOut = true; stop.abort(); }, smart ? (photo ? 60000 : 35000) : (photo ? 40000 : 25000));
      signal?.addEventListener("abort", abort);
      try {
        if (signal?.aborted) throw fail("cancelled");
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + (onText ? ":streamGenerateContent?alt=sse" : ":generateContent"), {
          method: "POST", signal: stop.signal,
          headers: {"Content-Type": "application/json", "x-goog-api-key": key()},
          body: JSON.stringify({contents: [{role: "user", parts}],
            generationConfig: {thinkingConfig: {thinkingLevel: think(model, smart, photo)}, ...(asJson ? {responseMimeType: "application/json"} : {})}})
        });
        const body = r.ok && onText ? null : await r.json().catch(() => null);
        if (r.ok) {
          const text = onText ? await stream(r, onText) : words(body);
          if (!text) throw fail("request");
          used = model; return text;
        }
        const msg = String((Array.isArray(body) ? body[0] : body)?.error?.message || "").slice(0, 200);
        if (/location is not supported/i.test(msg)) throw fail("region", msg);
        if (r.status === 401 || /api key/i.test(msg)) throw fail("bad_key", msg);
        if (r.status === 429) { rest_.set(model, Date.now() + 60000); last = fail("rate_limited", msg); continue; }
        if (r.status === 404) missing.add(model);
        if (r.status === 403 || r.status >= 500) rest_.set(model, Date.now() + 60000);
        if (r.status === 403 || r.status === 404 || r.status >= 500 || /thinking/i.test(msg)) { last = fail("no_model", msg); continue; }
        // a model may refuse a kind of input that the next one accepts
        if (r.status === 400) { last = fail("request", msg); continue; }
        throw fail("request", msg);
      } catch (e) {
        if (signal?.aborted) throw fail("cancelled");
        if (timedOut) { rest_.set(model, Date.now() + 60000); last = fail("no_model"); continue; }
        if (e.code) throw e;
        throw fail("offline");
      } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
    }
    throw last;
  }

  async function json(prompt, opts = {}){
    const parts = [];
    if (opts.images) parts.push({inline_data: {mime_type: opts.images.type || "image/jpeg", data: await base64(opts.images)}});
    if (opts.audio) parts.push({inline_data: {mime_type: "audio/wav", data: await base64(opts.audio)}});
    parts.push({text: prompt});
    return parse(await ask(parts, opts.signal, {kind: opts.images ? "photo" : "quick", asJson: true, onText: opts.onText}));
  }

  async function transcribe(wav, signal){
    const text = (await ask([{inline_data: {mime_type: "audio/wav", data: await base64(wav)}},
      {text: "Запиши дословно, что сказано. Обычно это русская речь о еде. Верни только текст без кавычек и пояснений. Если речи нет, верни слово ПУСТО."}], signal, {kind: "words"})).trim();
    return text === "ПУСТО" ? "" : text;
  }

  // recording -> 16 kHz mono WAV, a format Gemini accepts from every browser
  async function toWav(blob){
    const Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx();
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer()); ctx.close();
    const rate = 16000, off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * rate)), rate);
    const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
    const data = (await off.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(44 + data.length * 2));
    const str = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    str(0, "RIFF"); v.setUint32(4, 36 + data.length * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, data.length * 2, true);
    data.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
    return new Blob([v], {type: "audio/wav"});
  }

  // microphone button: record, then let Gemini write down the words
  function dictation(){
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null;
    let rec = null, state = "idle", limit = 0, finished = Promise.resolve(), drop = false, live = 0, busy = false, ending = false;
    const on = {partial() {}, final() {}, state() {}, audio: null};
    const set = (s, reason) => { state = s; on.state({state: s, reason}); };
    return {
      onPartial: f => on.partial = f, onFinal: f => on.final = f, onState: f => on.state = f, onAudio: f => on.audio = f,
      active: () => state !== "idle",
      async start(){
        if (state !== "idle") return;
        if (!key()) { set("idle", "no_key"); return; }
        set("starting");
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({audio: true}); }
        catch { set("idle", "not_granted"); return; }
        const chunks = []; drop = false; ending = false; busy = false;
        rec = new MediaRecorder(stream);
        rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        finished = new Promise(done => rec.onstop = async () => {
          clearTimeout(limit); clearInterval(live); ending = true; stream.getTracks().forEach(t => t.stop());
          if (drop) { set("idle"); return done(); }
          set("processing");
          try {
            const wav = await toWav(new Blob(chunks, {type: rec.mimeType}));
            let text = null;
            try { text = await transcribe(wav); } catch {}
            if (drop) { set("idle"); return done(); }
            // the words could not be written down: send the recording itself
            if (text === null && on.audio) { set("idle", "done"); on.audio(wav); return done(); }
            if (text === null) throw 0;
            if (text) on.final({text: " " + text});
            set("idle", text ? "done" : "silent");
          } catch { set("idle", "upstream_error"); }
          done();
        });
        rec.start(1000); set("listening");
        // while the person speaks, the recording so far is written down again and again
        live = setInterval(async () => {
          if (busy || ending || chunks.length < 2) return; busy = true;
          try {
            const text = await transcribe(await toWav(new Blob(chunks.slice(), {type: rec.mimeType})));
            if (!ending && !drop && text) on.partial({text});
          } catch {} finally { busy = false; }
        }, 2500);
        limit = setTimeout(() => { if (rec.state === "recording") rec.stop(); }, 60000);
      },
      async stop(){ if (rec?.state === "recording") rec.stop(); await finished; },
      cancel(){ drop = true; clearInterval(live); if (rec?.state === "recording") rec.stop(); }
    };
  }

  return {key, setKey, json, dictation, transcribe, peek, model: () => used, mode, setMode};
})();
