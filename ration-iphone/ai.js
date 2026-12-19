// Gemini with the user's own key. The key is kept apart from the diary, so backups never contain it.
const GeminiAI = (() => {
  const STORE = "tarelka-gemini";
  // "smart" asks the strongest free model first and lets it think; "fast" asks the quickest one
  const SMART = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
  const FAST = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.1-flash-lite", "gemini-3.8-flash"];
  // the live preview uses the lightest models, so it does not eat the quota of the ones that answer
  const LIVE = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
  // typed and spoken requests in "smart" mode, and words that must be written down exactly
  const WORDS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
  // "auto": easy requests go to the quick model, hard ones to the strong one, and a slow answer is overtaken by the quick one
  // Groq: a second free provider. Its Whisper writes down speech; its text models stand in when Gemini is slow or out of quota
  const GROQ = "ration-groq";
  // which models an account may use differs: the key check asks Groq and keeps the list
  const GROQ_MODELS = "ration-groq-models";
  const SMART_PREF = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "minimaxai/minimax-m2.7", "llama-3.3-70b-versatile", "openai/gpt-oss-20b"];
  const FAST_PREF = ["openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3.8-27b", "openai/gpt-oss-120b"];
  const GROQ_TEXT_FREE = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  const WHISPER_PREF = ["whisper-large-v3-turbo", "whisper-large-v3"];
  const groqHas = () => { try { return JSON.parse(localStorage.getItem(GROQ_MODELS) || "null"); } catch { return null; } };
  const pick = (pref, n) => { const has = groqHas(); return (has ? pref.filter(m => has.includes(m)) : pref).slice(0, n); };
  const groqSmart = () => pick(SMART_PREF, 1).map(m => "groq:" + m);
  const groqFast = () => { const s1 = pick(SMART_PREF, 1)[0]; return pick(FAST_PREF.filter(m => m !== s1), 2).map(m => "groq:" + m); };
  const whisperModel = () => pick(WHISPER_PREF, 1)[0] || "whisper-large-v3-turbo";
  const groqKey = () => { try { return localStorage.getItem(GROQ) || ""; } catch { return ""; } };
  const setGroqKey = v => { try { v ? localStorage.setItem(GROQ, v) : localStorage.removeItem(GROQ); localStorage.removeItem(GROQ_MODELS); return true; } catch { return false; } };
  let vocab = [];
  const MODE = "ration-ai-mode2";
  const mode = () => { try { const m = localStorage.getItem(MODE); return m === "fast" || m === "smart" ? m : "auto"; } catch { return "auto"; } };
  const setMode = m => { try { localStorage.setItem(MODE, m); } catch {} };
  // how speech is written down: "gemini" (recording sent to Gemini) or "apple" (the phone's own recognition, words appear at once)
  const VOICE = "ration-voice3";
  // "auto": the phone writes the words at once and a recording goes along, so Gemini can correct misheard words
  const voice = () => { const d = groqKey() ? "groq" : "keyboard"; try { const v = localStorage.getItem(VOICE); return v === "gemini" || v === "apple" || v === "auto" || v === "groq" || v === "keyboard" ? v : d; } catch { return d; } };
  const setVoice = v => { try { localStorage.setItem(VOICE, v === "apple" || v === "gemini" || v === "auto" || v === "groq" ? v : "keyboard"); if (v === "auto") { localStorage.removeItem(NOBOTH); localStorage.removeItem(DEAF); } } catch {} };
  // set when Apple's recognizer heard nothing on this phone: from then on the recording way is used
  const DEAF = "ration-appledeaf";
  const appleDeaf = () => { try { return localStorage.getItem(DEAF) === "1"; } catch { return false; } };
  const markDeaf = () => { try { localStorage.setItem(DEAF, "1"); } catch {} };
  // set when this phone refused to listen and record at the same time
  const NOBOTH = "ration-noboth";
  const noBoth = () => { try { return localStorage.getItem(NOBOTH) === "1"; } catch { return false; } };
  const markNoBoth = () => { try { localStorage.setItem(NOBOTH, "1"); } catch {} };
  const appleSpeech = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
  // on iPhone and iPad, recording at the same time takes the sound away from Apple's recognizer
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // the last voice events, shown in settings, so a problem can be seen on the phone itself
  const LOGKEY = "ration-voicelog";
  const voiceLog = () => { try { return JSON.parse(localStorage.getItem(LOGKEY) || "[]"); } catch { return []; } };
  const log = m => { try { const l = voiceLog(); l.push(new Date().toLocaleTimeString("ru-RU") + " " + m); localStorage.setItem(LOGKEY, JSON.stringify(l.slice(-25))); } catch {} };
  function think(model, smart, photo){
    if (model === "gemini-4-hydrogen") return photo ? "medium" : "low";
    if (model === "gemini-3.8-flash") return smart && photo ? "medium" : "low";
    return smart ? "low" : "minimal";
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

  // one request to one model; resolves with the full text
  async function once(model, parts, signal, opts){
    if (model.startsWith("groq:")) return groqOnce(model.slice(5), parts, signal, opts);
    const {smart, photo, asJson, onText, claim} = opts;
    const stop = new AbortController(); let timedOut = false;
    const abort = () => stop.abort();
    const timer = setTimeout(() => { timedOut = true; stop.abort(); }, smart ? (photo ? 45000 : 30000) : (photo ? 30000 : 20000));
    signal.addEventListener("abort", abort);
    try {
      if (signal.aborted) throw fail("cancelled");
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + (onText ? ":streamGenerateContent?alt=sse" : ":generateContent"), {
        method: "POST", signal: stop.signal,
        headers: {"Content-Type": "application/json", "x-goog-api-key": key()},
        body: JSON.stringify({contents: [{role: "user", parts}],
          generationConfig: {thinkingConfig: {thinkingLevel: think(model, smart, photo)}, ...(asJson ? {responseMimeType: "application/json"} : {})}})
      });
      const body = r.ok && onText ? null : await r.json().catch(() => null);
      if (r.ok) {
        // the first model to start writing wins; the others are stopped
        const text = onText ? await stream(r, t => { if (claim()) onText(t); }) : words(body);
        if (!text) throw fail("request");
        return text;
      }
      const msg = String((Array.isArray(body) ? body[0] : body)?.error?.message || "").slice(0, 200);
      if (/location is not supported/i.test(msg)) throw fail("region", msg);
      if (r.status === 401 || /api key/i.test(msg)) throw fail("bad_key", msg);
      if (r.status === 429) { rest_.set(model, Date.now() + 60000); throw fail("rate_limited", msg); }
      if (r.status === 404) missing.add(model);
      if (r.status === 403 || r.status >= 500) rest_.set(model, Date.now() + 60000);
      if (r.status === 403 || r.status === 404 || r.status >= 500 || /thinking/i.test(msg)) throw fail("no_model", msg);
      throw fail("request", msg);
    } catch (e) {
      if (signal.aborted) throw fail("cancelled");
      if (timedOut) { rest_.set(model, Date.now() + 60000); throw fail("no_model"); }
      if (e.code) throw e;
      throw fail("offline");
    } finally { clearTimeout(timer); signal.removeEventListener("abort", abort); }
  }

  // OpenAI-style chat at Groq; text only
  async function groqOnce(model, parts, signal, {onText, claim, standalone=false}){
    if (!groqKey() || parts.some(p => p.inline_data)) throw fail("no_model");
    const stop = new AbortController(); let timedOut = false;
    const abort = () => stop.abort(); signal.addEventListener("abort", abort);
    const timer = setTimeout(() => { timedOut = true; stop.abort(); }, 25000);
    try {
      if (signal.aborted) throw fail("cancelled");
      const text = parts.map(p => p.text || "").join("\n");
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST", signal: stop.signal,
        headers: {"Content-Type": "application/json", "Authorization": "Bearer " + groqKey()},
        body: JSON.stringify({model, stream: !!onText, temperature: 0.2, messages: [{role: "user", content: text}], ...(model.startsWith("openai/") ? {reasoning_effort: "low"} : {}),
          ...(standalone ? {response_format:{type:"json_object"},max_completion_tokens:1600} : {})})
      });
      if (!r.ok) {
        const body = await r.json().catch(() => null), msg = String(body?.error?.message || "").slice(0, 200);
        if (standalone) throw fail(r.status===401?"bad_groq_key":r.status===429?"groq_limit":r.status===403?"groq_access":r.status===404?"groq_missing":"groq_request");
        // a Groq problem never stops the answer: the next model is asked
        if (r.status === 429 || r.status >= 500) rest_.set("groq:" + model, Date.now() + 60000);
        if (r.status === 404) missing.add("groq:" + model);
        throw fail(r.status === 401 ? "no_model" : "request", "Groq: " + msg);
      }
      let all = "";
      if (onText) {
        const reader = r.body.getReader(), decode = new TextDecoder(); let rest = "";
        const take = line => { if (!line.startsWith("data:") || line.includes("[DONE]")) return; try { const piece = JSON.parse(line.slice(5)).choices?.[0]?.delta?.content || ""; if (piece) { all += piece; if (claim()) onText(all); } } catch {} };
        for (;;) { const {done, value} = await reader.read(); if (done) break; const lines = (rest + decode.decode(value, {stream: true})).split("\n"); rest = lines.pop(); lines.forEach(take); }
        take(rest);
      } else all = (await r.json())?.choices?.[0]?.message?.content || "";
      if (!all) throw fail("request");
      return all;
    } catch (e) {
      if (signal.aborted) throw fail("cancelled");
      if (timedOut) { rest_.set("groq:" + model, Date.now() + 60000); throw fail("no_model"); }
      if (e.code) throw e;
      throw fail("offline");
    } finally { clearTimeout(timer); signal.removeEventListener("abort", abort); }
  }

  // Whisper at Groq: accurate speech to text; the product names help it spell food right
  // on silence Whisper makes up words from its own prompt ("Перец 150 грамм"): a silent clip is not sent at all
  async function hasSpeech(wav){
    const s = new Int16Array((await wav.arrayBuffer()).slice(44)), win = 320; let n = 0, loud = 0;
    for (let i = 0; i + win <= s.length; i += win) { let e = 0; for (let j = i; j < i + win; j++) e += s[j] * s[j]; n++; if (Math.sqrt(e / win) > 330) loud++; }
    return n > 0 && loud / n > 0.05;
  }
  async function whisper(wav, signal){
    if (signal?.aborted) throw fail("cancelled");
    if (!(await hasSpeech(wav))) return "";
    if (signal?.aborted) throw fail("cancelled");
    const f = new FormData();
    f.append("file", wav, "voice.wav"); f.append("model", whisperModel()); f.append("language", "ru"); f.append("temperature", "0"); f.append("response_format", "verbose_json");
    if (vocab.length) f.append("prompt", ("Продукты: " + vocab.slice(0, 40).join(", ")).slice(0, 600));
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000), abort = () => stop.abort();
    signal?.addEventListener("abort", abort);
    try {
      const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {method: "POST", signal: stop.signal, headers: {"Authorization": "Bearer " + groqKey()}, body: f});
      if (!r.ok) throw fail("request", "Groq Whisper " + r.status);
      used = "groq whisper"; const j = await r.json();
      // segments Whisper itself doubts (no speech, low confidence, looping text) are dropped
      if (!Array.isArray(j?.segments)) return String(j?.text || "").trim();
      return j.segments.filter(g => !(g.no_speech_prob > 0.6 || (g.avg_logprob < -1 && g.no_speech_prob > 0.2) || g.compression_ratio > 2.4)).map(g => g.text).join("").trim();
    } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
  }

  // asks Groq which models this key may use, keeps them and reports the choice
  async function checkGroq(){
    if (!groqKey()) throw fail("not_granted");
    let r;
    try { r = await fetch("https://api.groq.com/openai/v1/models", {headers: {"Authorization": "Bearer " + groqKey()}}); } catch { throw fail("offline"); }
    if (!r.ok) { const b = await r.json().catch(() => null); throw fail(r.status === 401 ? "bad_key" : "request", String(b?.error?.message || r.status).slice(0, 200)); }
    const ids = ((await r.json())?.data || []).filter(m => m.active !== false).map(m => m.id);
    try { localStorage.setItem(GROQ_MODELS, JSON.stringify(ids)); } catch {}
    return {smart: pick(SMART_PREF, 1)[0] || "", fast: pick(FAST_PREF, 1)[0] || "", whisper: pick(WHISPER_PREF, 1)[0] || "", all: ids};
  }

  const usable = list => { const l = list.filter(m => !missing.has(m) && !(rest_.get(m) > Date.now())); return l.length ? l : list; };

  // which models answer and when the backup joins in
  function plan(kind, simple){
    const m = mode(), photo = kind === "photo";
    if (kind === "words") return {a: LIVE, smart: false};
    // writing down a recording is easy work: the quick model first, a stronger one if it is slow
    if (kind === "final") return {a: FAST, smart: false, b: WORDS, after: 5000};
    if (m === "fast") return {a: FAST, smart: false};
    // a photo is read by the strong model; the quick one only steps in when it is really stuck, its reading of labels is worse
    if (photo) return {a: SMART, smart: true, b: FAST, after: 25000};
    if (m === "auto" && simple) return {a: FAST, smart: false, b: FAST.slice(1), after: 5000};
    return {a: WORDS, smart: true, b: FAST, after: m === "auto" ? 5000 : 15000};
  }

  // a lane walks its models in turn; a second lane with quick models starts if the first is slow to answer
  async function ask(parts, outer, {kind = "quick", asJson = false, onText = null, simple = false} = {}){
    if (outer?.aborted) throw fail("cancelled");
    if (!key()) throw fail("not_granted");
    const photo = kind === "photo", p = plan(kind, simple);
    // text-only requests also have Groq: as the quick backup and as the last resort
    if (groqKey() && !parts.some(x => x.inline_data)) { p.a = [...p.a, ...groqSmart()]; p.b = [...groqFast(), ...(p.b || [])]; p.after = Math.min(p.after || 4000, 4000); }
    const signal = outer || new AbortController().signal;
    let owner = 0, lastErr = fail("no_model"), hedge = 0;
    const ctl = [new AbortController(), new AbortController()];
    const relay = () => ctl.forEach(c => c.abort()); signal.addEventListener("abort", relay);
    const lane = async (id, list, smart) => {
      const claim = () => { if (!owner) { owner = id; ctl[2 - id].abort(); clearTimeout(hedge); } return owner === id; };
      for (const model of list) {
        if (owner && owner !== id) throw fail("lost");
        try {
          const text = await once(model, parts, ctl[id - 1].signal, {smart, photo, asJson, onText, claim});
          if (!claim()) throw fail("lost");
          return {text, model};
        } catch (e) {
          if (e.code === "region" || e.code === "bad_key") throw e;
          if (e.code === "cancelled" || e.code === "lost") throw e;
          if (owner === id) throw e; // it had started writing: do not mix answers
          lastErr = e; if (e.code === "offline") throw e;
        }
      }
      throw lastErr;
    };
    try {
      const first = usable(p.a), backup = p.b ? usable(p.b).filter(m => m !== first[0]) : [];
      let started2 = false, pending = 0;
      const res = await new Promise((ok, no) => {
        const start2 = () => { if (!backup.length || started2 || owner || signal.aborted) return; started2 = true; clearTimeout(hedge); run(2, backup, false); };
        const run = (id, list, smart) => {
          pending++;
          lane(id, list, smart).then(ok, e => {
            if (e.code === "region" || e.code === "bad_key") return no(e);
            if (e.code !== "lost" && e.code !== "cancelled") lastErr = e;
            pending--; if (id === 1) start2();
            if (pending === 0) no(signal.aborted ? fail("cancelled") : lastErr);
          });
        };
        run(1, first, p.smart);
        if (backup.length) hedge = setTimeout(start2, p.after);
      });
      used = res.model; return res.text;
    } finally { clearTimeout(hedge); signal.removeEventListener("abort", relay); }
  }

  async function json(prompt, opts = {}){
    const parts = [];
    for (const img of [].concat(opts.images || [])) parts.push({inline_data: {mime_type: img.type || "image/jpeg", data: await base64(img)}});
    if (opts.audio) parts.push({inline_data: {mime_type: "audio/wav", data: await base64(opts.audio)}});
    parts.push({text: prompt});
    return parse(await ask(parts, opts.signal, {kind: opts.images ? "photo" : "quick", simple: !opts.images && !!opts.simple, asJson: true, onText: opts.onText}));
  }

  // Standalone Groq: one text, no diary or Gemini fallback.
  async function groqText(message, signal = new AbortController().signal){
    if (!groqKey()) throw fail("no_groq_key");
    if (signal.aborted) throw fail("cancelled");
    if (typeof message!=="string" || !message.trim() || message.length>1800) throw fail("groq_length");
    const models = pick(GROQ_TEXT_FREE,GROQ_TEXT_FREE.length);
    if (!models.length) throw fail("groq_access");
    const instruction = 'Отвечай кратко по-русски. Ответ строго JSON: {"reply":"ответ","items":[{"name":"продукт","grams":0,"kcal":0,"protein":0,"fat":0,"carbs":0}]}. '+
      'Предлагай черновик только для однозначно съеденной еды или явной просьбы записать, если известен вес. Если неясно, уточни. Уважай сырое и готовое состояние. БЖУ и калории указывай на всю порцию, как оценку. '+
      'Для вопроса items — пустой список. Не меняй цели, не редактируй, не удаляй и не копируй записи. Не утверждай, что что-то записано. Дневник и история чата тебе недоступны. '+
      'Запись привязана к открытому дню и приёму пищи; если пользователь указал другие, попроси выбрать их в приложении и верни пустой список. Сообщение: ';
    for (const model of models) {
      try {
        const res = parse(await groqOnce(model,[{text:instruction+JSON.stringify(message.trim())}],signal,{standalone:true}));
        if (signal.aborted) throw fail("cancelled");
        const bounds = {grams:5000,kcal:12000,protein:2000,fat:2000,carbs:3000};
        if (typeof res?.reply!=="string" || res.reply.length>1200 || !Array.isArray(res.items) || res.items.length>12 ||
          res.items.some(i=>typeof i?.name!=="string" || !i.name.trim() || i.name.length>120 || i.grams<1 ||
          Object.entries(bounds).some(([k,max])=>typeof i[k]!=="number" || !Number.isFinite(i[k]) || i[k]<0 || i[k]>max)))
          throw fail("invalid_json");
        used = "groq:"+model;
        return {reply:res.reply.trim(),items:res.items.map(i=>({name:i.name.trim(),...Object.fromEntries(Object.keys(bounds).map(k=>[k,i[k]]))}))};
      } catch (e) { if (e.code!=="groq_missing" || model===models[models.length-1]) throw e; }
    }
  }

  const groqRecording = () => voice() === "groq" || (voice() === "auto" && !!groqKey() && !key());
  async function transcribe(wav, signal, final = false){
    const only = groqRecording();
    if (signal?.aborted) throw fail("cancelled");
    if (only && !groqKey()) throw fail("no_groq_key");
    if (final && groqKey() && voice() !== "gemini") {
      try { const t = await whisper(wav, signal); log("Whisper: " + (t ? "готово" : "пусто")); if (t || only) return t; }
      catch (e) { if (signal?.aborted) throw fail("cancelled"); if (only) { log("Whisper не ответил: " + (e.detail || e.code)); throw e; } log("Whisper не ответил, пишет Gemini"); }
    }
    const text = (await ask([{inline_data: {mime_type: "audio/wav", data: await base64(wav)}},
      {text: "Запиши дословно, что сказано. Обычно это русская (иногда украинская) речь о еде: команда записать продукт, его вес или объём. Числа пиши цифрами, полностью, не теряя ни одной цифры (шестьдесят три = 63), единицы пиши словами (грамм, миллилитров), название продукта не пропускай. Начало и конец фразы важны. Верни только текст без кавычек и пояснений. Если речи нет, верни слово ПУСТО."}], signal, {kind: final ? "final" : "words"})).trim();
    return text === "ПУСТО" ? "" : text;
  }

  // recording -> 16 kHz mono WAV, a format Gemini accepts from every browser
  async function toWav(blob){
    const Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx();
    let audio;
    try { audio = await ctx.decodeAudioData(await blob.arrayBuffer()); }
    finally { ctx.close().catch(()=>{}); }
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

  const getMic = () => navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}});
  const hiddenMic = () => document.visibilityState === "hidden";
  const releaseMic = stream => { for (const track of stream?.getTracks() || []) { try { track.stop(); } catch {} } };
  const stopRecorder = rec => { try { if (rec && rec.state !== "inactive") rec.stop(); } catch {} };

  // Each recording owns its permission request, stream and callbacks.
  function geminiDictation(){
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null;
    let current = null, permission = null, state = "idle";
    const on = {partial() {}, state() {}, audio: null};
    const set = (s, reason) => { state = s; on.state({state: s, reason}); };
    const cleanup = s => { clearTimeout(s.live); clearTimeout(s.limit); clearTimeout(s.stopWait); s.preview.abort(); releaseMic(s.stream); s.stream = null; };
    const finish = (s, reason) => { if (current === s) { current = null; cleanup(s); set("idle", reason); } s.done(); };
    const cancel = () => {
      const s = current; if (!s) return;
      try { finish(s); } finally { stopRecorder(s.rec); }
    };
    const stopCapture = s => {
      if (current !== s || state === "processing" || s.stopWait) return;
      s.stopWait = setTimeout(() => finish(s, "upstream_error"), 2400);
      stopRecorder(s.rec);
    };
    return {
      onPartial: f => on.partial = f, onState: f => on.state = f, onAudio: f => on.audio = f,
      active: () => current !== null,
      async start(){
        if (current || hiddenMic()) return;
        if (permission) { set("idle","permission_pending"); return; }
        const viaGroq = groqRecording();
        if (viaGroq ? !groqKey() : !key()) { set("idle", viaGroq ? "no_groq_key" : "no_key"); return; }
        const s = {preview: new AbortController()};
        s.finished = new Promise(done => s.done = done);
        current = s; set("starting");
        let stream;
        try { permission = getMic(); stream = await permission; }
        catch { finish(s, "not_granted"); return; }
        finally { permission = null; }
        if (current !== s || hiddenMic()) {
          releaseMic(stream); if (current === s) finish(s);
          return;
        }
        s.stream = stream;
        const chunks = [];
        try {
          const rec = s.rec = new MediaRecorder(stream);
          rec.ondataavailable = e => { if (current === s && e.data.size) chunks.push(e.data); };
          rec.onstop = async () => {
            if (current !== s) return;
            if (hiddenMic()) { cancel(); return; }
            cleanup(s); set("processing");
            let wav;
            try { wav = await toWav(new Blob(chunks, {type: rec.mimeType})); }
            catch { finish(s, "upstream_error"); return; }
            if (current !== s) return;
            if (hiddenMic()) { cancel(); return; }
            finish(s, "done"); on.audio?.(wav);
          };
          rec.onerror = () => { finish(s, "upstream_error"); stopRecorder(rec); };
          rec.start(1000); set("listening");
        } catch { finish(s, "upstream_error"); stopRecorder(s.rec); return; }
        // while the person speaks, the recording so far is written down again and again, with a pause between passes to spare the free quota
        const pass = async () => {
          const signal = s.preview.signal, isLive = () => current === s && !signal.aborted && !hiddenMic();
          if (!isLive()) return;
          if (chunks.length >= 2) {
            try {
              const clip = await toWav(new Blob(chunks.slice(), {type: s.rec.mimeType}));
              if (!isLive()) return;
              const text = viaGroq ? await whisper(clip, signal) : await transcribe(clip, signal);
              if (isLive() && text) on.partial({text});
            } catch {}
          }
          if (isLive()) s.live = setTimeout(pass, chunks.length < 2 ? 700 : viaGroq ? 4000 : 2500);
        };
        s.live = setTimeout(pass, 1500);
        s.limit = setTimeout(() => stopCapture(s), 60000);
      },
      // the last word is often still being spoken when the button is pressed: record a moment longer
      async stop(){
        const s = current; if (!s) return;
        if (state === "starting") { cancel(); return; }
        if (s.rec?.state === "recording" && !s.stopping) {
          s.stopping = true; await new Promise(r => setTimeout(r, 600));
          stopCapture(s);
        }
        await s.finished;
      },
      cancel
    };
  }

  // the phone's own speech recognition: the words appear while the person speaks
  function appleDictation(SR){
    let current = null, state = "idle", broken = false;
    const on = {partial() {}, final() {}, state() {}, fail() {}, empty: () => false};
    const set = (s, reason) => { state = s; on.state({state: s, reason}); };
    const finish = (s, reason) => {
      if (current === s) { current = null; clearTimeout(s.limit); clearTimeout(s.startWait); clearTimeout(s.stopWait); set("idle", reason); }
      s.done();
    };
    const abort = s => { try { s.rec?.abort(); } catch {} };
    const cancel = s => { if (current === s) { s.cancelled = true; try { finish(s); } finally { abort(s); } } };
    const lateStart = s => {
      if (current === s && !hiddenMic()) return false;
      if (current === s) cancel(s);
      // A native recognizer can report permission/start after the first abort.
      else if (s.cancelled) abort(s);
      return true;
    };
    const complete = s => {
      if (current !== s) return;
      if (hiddenMic()) { cancel(s); return; }
      log("Apple: конец, слов " + (s.said ? s.said.split(/\s+/).length : 0) + (s.userStop ? ", нажата кнопка" : ", сам"));
      if (s.failed && !s.userStop) { finish(s); on.fail(); return; }
      set("processing");
      if (s.said) { on.final({text: " " + s.said}); finish(s, "done"); }
      else finish(s, on.empty(!s.heard && !s.userStop && Date.now() - s.began < 1500, s.userStop) ? "done" : "silent");
    };
    const stopSession = (s, userStop) => {
      if (current !== s || s.stopWait) return;
      s.userStop = !!userStop;
      clearTimeout(s.startWait);
      // WebKit can fail to fire onend; use the words it already returned and free the next attempt.
      s.stopWait = setTimeout(() => { complete(s); abort(s); }, 1400);
      try { s.rec.stop(); } catch { complete(s); abort(s); }
    };
    return {
      onPartial: f => on.partial = f, onFinal: f => on.final = f, onState: f => on.state = f, onFail: f => on.fail = f, onEmpty: f => on.empty = f,
      broken: () => broken, active: () => state !== "idle",
      async start(){
        if (current || hiddenMic()) return;
        const s = {said:"", began:Date.now()};
        s.finished = new Promise(done => s.done = done);
        current = s; set("starting");
        let rec;
        try { rec = s.rec = new SR(); } catch { broken = true; finish(s); return on.fail(); }
        rec.lang = "ru-RU"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
        const heardStart = () => {
          if (lateStart(s) || state !== "starting" || s.stopWait) return;
          clearTimeout(s.startWait); log("Apple: слушаю"); set("listening");
        };
        rec.onstart = heardStart;
        rec.onresult = e => {
          if (lateStart(s)) return;
          heardStart();
          let text = "";
          for (let i = 0; i < e.results.length; i++) text += (i ? " " : "") + e.results[i][0].transcript.trim();
          s.said = text.trim(); if (!s.heard) log("Apple: пошли слова"); s.heard = true; if (!s.failed && s.said) on.partial({text: s.said});
        };
        rec.onerror = e => {
          if (current !== s) return;
          log("Apple: ошибка " + e.error);
          // the phone refused the recognizer before anything was heard: go back to the recording way
          if (!s.heard && ["not-allowed","service-not-allowed","language-not-supported","audio-capture"].includes(e.error)) { broken = true; s.failed = true; }
        };
        rec.onend = () => complete(s);
        s.startWait = setTimeout(() => { if (current === s) { finish(s, "apple_unavailable"); abort(s); } }, 12000);
        s.limit = setTimeout(() => stopSession(s,false), 60000);
        try { rec.start(); } catch { broken = true; finish(s); return on.fail(); }
      },
      async stop(){ const s = current; if (!s) return; stopSession(s,true); await s.finished; },
      cancel(){ if (current) cancel(current); }
    };
  }

  // a quiet recording next to the phone's recognition; gives the WAV when stopped
  function sideRecorder(){
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null;
    let current = null;
    const cancel = () => {
      const s = current; if (!s) return;
      current = null; clearTimeout(s.stopWait); releaseMic(s.stream); stopRecorder(s.rec); s.done?.(false);
    };
    return {
      async start(){
        cancel();
        if (hiddenMic()) return;
        const s = {chunks:[]}; current = s;
        try {
          const stream = await getMic();
          if (current !== s || hiddenMic()) { releaseMic(stream); if (current === s) cancel(); return; }
          s.stream = stream; s.rec = new MediaRecorder(stream);
          s.rec.ondataavailable = e => { if (current === s && e.data.size) s.chunks.push(e.data); };
          s.rec.start(500); s.from = Date.now();
        } catch (e) { if (current === s) { cancel(); throw e; } }
      },
      async stop(){
        const s = current;
        if (s?.rec?.state !== "recording") { cancel(); return null; }
        const stopped = await new Promise(ok => {
          s.done = ok; s.rec.onstop = () => ok(true);
          s.stopWait = setTimeout(() => ok(false),1600);
          try { s.rec.stop(); } catch { ok(false); }
        });
        if (current !== s) return null;
        clearTimeout(s.stopWait); releaseMic(s.stream); s.stream = null;
        if (!stopped) { current = null; return null; }
        try {
          if (Date.now() - s.from < 600 || !s.chunks.length) return null;
          const wav = await toWav(new Blob(s.chunks, {type: s.rec.mimeType}));
          return current === s ? wav : null;
        } catch { return null; }
        finally { if (current === s) current = null; }
      },
      cancel
    };
  }

  // one microphone button; the Apple way falls back to the recording way on any refusal
  function dictation(){
    const g = geminiDictation(), SR = appleSpeech();
    if (!g && !SR) return null;
    const a = SR ? appleDictation(SR) : null, side = a && g ? sideRecorder() : null;
    let cur = g || a, both = false, finishing = false, generation = 0, fallbackTimer = 0,
      onFinal = () => {}, onAudio = () => {}, onSwitch = () => {}, onState = () => {};
    const later = () => {
      const gen = generation;
      clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(() => { fallbackTimer = 0; if (gen === generation && g) { cur = g; g.start(); } }, 0);
    };
    // Apple heard nothing: switch to the recording way at once, so the person only has to say it again
    const toRecording = why => { log(why + ", дальше запись Gemini"); markDeaf(); onSwitch(); later(); };
    const fallback = () => {
      side?.cancel(); if (both) markNoBoth(); both = false;
      if (g && (key() || groqRecording())) { log("Apple отказал, включаю запись"); cur = g; g.start(); }
      else onState({state:"idle",reason:"apple_unavailable"});
    };
    a?.onFail(fallback);
    a?.onFinal(async ({text}) => {
      const gen = generation, hasSide = both; both = false;
      if (hasSide) finishing = true;
      const wav = hasSide ? await side.stop() : null;
      if (gen === generation) { finishing = false; if (!hiddenMic()) onFinal({text, audio: wav}); }
    });
    a?.onEmpty((quickEnd,userStop) => {
      if (!both) { if (!userStop && voice() === "auto" && g && (key() || groqRecording())) { toRecording("Apple ничего не расслышал"); return true; } return false; }
      // Apple heard nothing while recording ran: this device does not allow both, so next time Apple works alone
      markNoBoth(); log("Apple ничего не услышал при записи, дальше без записи");
      if (quickEnd) { both = false; side.cancel(); later(); return true; }
      const gen = generation; both = false; finishing = true;
      side.stop().then(wav => { if (gen === generation) { finishing = false; if (!hiddenMic()) onAudio(wav); } }); return true;
    });
    g?.onAudio(wav => onAudio(wav));
    return {
      onPartial: f => { g?.onPartial(f); a?.onPartial(f); },
      onFinal: f => onFinal = f,
      onState: f => { onState = f; g?.onState(f); a?.onState(f); },
      onAudio: f => onAudio = f,
      onSwitch: f => onSwitch = f,
      active: () => !!(fallbackTimer || finishing || g?.active() || a?.active()),
      async start(){
        if (hiddenMic()) return;
        const gen = ++generation;
        clearTimeout(fallbackTimer); fallbackTimer = 0; finishing = false; side?.cancel();
        const v = voice(); log("старт, режим " + v + (isIOS ? " (iPhone)" : ""));
        if (v !== "gemini" && v !== "groq" && a && !a.broken() && !(v === "auto" && g && (appleDeaf() || groqKey()))) {
          cur = a; both = false;
          await a.start();
          if (gen === generation && v === "auto" && side && !isIOS && !noBoth() && a.active()) { both = true; log("запись параллельно"); side.start().catch(() => { if (gen === generation) { both = false; log("запись не включилась"); } }); }
          return;
        }
        if (v === "apple" && (!a || a.broken()) && !key()) { onState({state:"idle",reason:"apple_unavailable"}); return; }
        if ((v === "groq" || v === "gemini") && !g) { onState({state:"idle", reason:"unavailable"}); return; }
        cur = g || a; return cur.start();
      },
      async stop(){
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = 0; return; }
        return (a?.active() ? a : cur).stop();
      },
      cancel(){ ++generation; clearTimeout(fallbackTimer); fallbackTimer = 0; both = false; finishing = false; side?.cancel(); g?.cancel(); a?.cancel(); }
    };
  }

  return {voiceLog, log, isIOS: () => isIOS, groqKey, setGroqKey, checkGroq, groqText, groqRecording, setVocab: l => { vocab = l; }, key, setKey, json, dictation, transcribe, peek, model: () => used, mode, setMode, voice, setVoice, appleSpeech: () => !!appleSpeech()};
})();
