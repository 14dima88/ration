// Gemini with the user's own key. The key is kept apart from the diary, so backups never contain it.
const GeminiAI = (() => {
  const STORE = "tarelka-gemini";
  // the quick model answers words and voice; photos go to the stronger one. Both think as little as allowed.
  const MODELS = {quick: ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.1-flash-lite", "gemini-3.8-flash"],
                  photo: ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.1-flash-lite"]};
  const THINK = m => m === "gemini-3.8-flash" ? "low" : "minimal";
  const good = {}, missing = new Set();
  let used = "";
  const key = () => { try { return localStorage.getItem(STORE) || ""; } catch { return ""; } };
  const setKey = v => { try { v ? localStorage.setItem(STORE, v) : localStorage.removeItem(STORE); return true; } catch { return false; } };
  const fail = (code, detail) => Object.assign(new Error(code), {code, detail});
  const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });

  function parse(text){
    const a = text.indexOf("{"), z = text.lastIndexOf("}");
    try { return JSON.parse(text.slice(a, z + 1)); } catch { throw fail("invalid_json"); }
  }

  // tries the models in turn: a missing, busy or exhausted one hands over to the next
  async function ask(parts, signal, {kind = "quick", asJson = false} = {}){
    if (!key()) throw fail("not_granted");
    let last = fail("no_model");
    const list = MODELS[kind].filter(m => !missing.has(m));
    for (const model of good[kind] ? [good[kind], ...list.filter(m => m !== good[kind])] : list.length ? list : MODELS[kind]) {
      const stop = new AbortController(); let timedOut = false;
      const abort = () => stop.abort();
      const timer = setTimeout(() => { timedOut = true; stop.abort(); }, kind === "photo" ? 40000 : 25000);
      signal?.addEventListener("abort", abort);
      try {
        if (signal?.aborted) throw fail("cancelled");
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
          method: "POST", signal: stop.signal,
          headers: {"Content-Type": "application/json", "x-goog-api-key": key()},
          body: JSON.stringify({contents: [{role: "user", parts}],
            generationConfig: {thinkingConfig: {thinkingLevel: THINK(model)}, ...(asJson ? {responseMimeType: "application/json"} : {})}})
        });
        const body = await r.json().catch(() => null);
        if (r.ok) {
          const text = (body?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
          if (!text) throw fail("request");
          used = good[kind] = model; return text;
        }
        const msg = String(body?.error?.message || "").slice(0, 200);
        if (/location is not supported/i.test(msg)) throw fail("region", msg);
        if (r.status === 401 || /api key/i.test(msg)) throw fail("bad_key", msg);
        if (r.status === 429) { last = fail("rate_limited", msg); continue; }
        if (r.status === 404) missing.add(model);
        if (r.status === 403 || r.status === 404 || r.status >= 500 || /thinking/i.test(msg)) { last = fail("no_model", msg); continue; }
        throw fail("request", msg);
      } catch (e) {
        if (signal?.aborted) throw fail("cancelled");
        if (timedOut) { last = fail("no_model"); continue; }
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
    return parse(await ask(parts, opts.signal, {kind: opts.images ? "photo" : "quick", asJson: true}));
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
    let rec = null, state = "idle", limit = 0, finished = Promise.resolve(), drop = false;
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
        const chunks = []; drop = false;
        rec = new MediaRecorder(stream);
        rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        finished = new Promise(done => rec.onstop = async () => {
          clearTimeout(limit); stream.getTracks().forEach(t => t.stop());
          if (drop) { set("idle"); return done(); }
          set("processing");
          try {
            const wav = await toWav(new Blob(chunks, {type: rec.mimeType}));
            // one request is twice as quick as writing the words down first
            if (on.audio) { set("idle", "done"); if (!drop) on.audio(wav); return done(); }
            const text = await ask([{inline_data: {mime_type: "audio/wav", data: await base64(wav)}},
              {text: "Запиши дословно, что сказано. Обычно это русская речь о еде. Верни только текст без кавычек и пояснений. Если речи нет, верни слово ПУСТО."}]);
            if (text.trim() !== "ПУСТО") on.final({text: " " + text.trim()});
            set("idle", text.trim() === "ПУСТО" ? "silent" : "done");
          } catch { set("idle", "upstream_error"); }
          done();
        });
        rec.start(); set("listening");
        limit = setTimeout(() => { if (rec.state === "recording") rec.stop(); }, 60000);
      },
      async stop(){ if (rec?.state === "recording") rec.stop(); await finished; },
      cancel(){ drop = true; if (rec?.state === "recording") rec.stop(); }
    };
  }

  return {key, setKey, json, dictation, model: () => used};
})();
