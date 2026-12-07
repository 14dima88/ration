import pathlib, subprocess, sys

root = pathlib.Path(".")
old = pathlib.Path("ration-iphone")
if not old.is_dir():
    print("nothing to move"); sys.exit(0)

# 1. the app files move to the repository root, so Pages serves them
for f in sorted(old.iterdir()):
    subprocess.run(["git", "mv", str(f), f.name], check=True)
old.rmdir()

p = pathlib.Path("index.html")
s = p.read_text(encoding="utf-8")

def sub(a, b, why):
    global s
    if a not in s:
        print("already applied or not found:", why)
        return
    s = s.replace(a, b, 1)

sub('''  try { await GeminiAI.json('Ответь только JSON: {"ok":true}', {}); $("keyStatus").textContent = "Работает. Модель: "+GeminiAI.model(); }
  catch (e) { $("keyStatus").textContent = (ERR[e.code] || "Проверка не прошла.") + (e.detail ? " Ответ Google: "+e.detail : ""); }
  finally { $("keySave").disabled = false; }''',
'''  let failed = null;
  try { await GeminiAI.json('Ответь только JSON: {"ok":true}', {}); $("keyStatus").textContent = "Работает. Модель: "+GeminiAI.model(); }
  catch (e) { failed = e; $("keyStatus").textContent = (ERR[e.code] || "Проверка не прошла.") + (e.detail ? " Ответ Google: "+e.detail : ""); }
  finally { $("keySave").disabled = false; }
  // a key Google rejected is not kept: otherwise settings say the AI is on while every request fails
  if (failed && (failed.code === "bad_key" || failed.code === "no_key")) {
    GeminiAI.setKey(""); showKey();
    $("keyStatus").textContent = "Ключ не сохранён: Google его не принял. Скопируй его целиком или создай новый." + (failed.detail ? " Ответ Google: "+failed.detail : "");
  }''', "bad key")

sub('  if (!sample) { $("askStatus").textContent = ERR.not_granted; return; }',
'''  if (!sample) {
    // show what was sent, so it does not seem to vanish; the text stays in the field to retry
    const mine = bubble("", true); say(mine, msg || (voice ? "🎤 Голосовое сообщение" : "Фото"));
    if (pic) mine.prepend(el("div",{className:"pics"+(pic.photos.length > 1 ? " multi" : "")}, ...pic.photos.map(ph => el("img",{src:ph.url, alt:"Отправленное фото", onload: toEnd}))));
    toEnd(); $("askStatus").textContent = ERR.not_granted; return;
  }''', "no key message")

sub('''$("uAdd").onclick = () => {
  const g = num($("uG").value); if (!ready || !g) return;''',
'''$("uAdd").onclick = () => {
  if (!ready) return;
  const g = num($("uG").value);
  if (!g) { const f = $("uG"); f.focus(); f.select?.(); toast("Укажи количество в граммах"); return; }''', "0 gram")

p.write_text(s, encoding="utf-8")
for f in ("apply-fix.py",):
    pathlib.Path(f).unlink(missing_ok=True)
print("done")
