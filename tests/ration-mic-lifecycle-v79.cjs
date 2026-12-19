const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const assert=require("node:assert/strict");const{chromium,webkit,devices}=require("playwright");
const root=process.env.RATION_ROOT||path.join(__dirname,"..","ration-iphone"),engine=process.env.ENGINE||"chromium";
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,"http://127.0.0.1"),n=path.basename(u.pathname.endsWith("/")?"index.html":u.pathname);
  try{const b=fs.readFileSync(path.join(root,n));res.setHeader("content-type",mime[path.extname(n)]||"text/plain");res.end(n==="index.html"?b.toString().replace(/<link\s+rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/gi,""):b)}
  catch{res.writeHead(404).end()}
});
let browser,origin;
async function setup(mode){
  const c=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width:390,height:844},serviceWorkers:"block",reducedMotion:"reduce"});
  const p=await c.newPage(); p.setDefaultTimeout(7500);p.errors=[];
  p.on("pageerror",e=>p.errors.push(String(e)));
  await c.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
  await c.addInitScript(mode=>{
    localStorage.setItem("ration-voice3",mode);
    if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1","{}");
    if(mode==="gemini")localStorage.setItem("tarelka-gemini","fixture_mic_not_real_000000");
    let hidden=false;
    Object.defineProperties(document,{hidden:{get:()=>hidden,configurable:true},visibilityState:{get:()=>hidden?"hidden":"visible",configurable:true}});
    window.testHidden=value=>{hidden=value;document.dispatchEvent(new Event("visibilitychange"));};
    window.micFixture={recognizers:[],pending:[],rec:[],tracks:[],decodeWait:false,decoders:[],provider:[]};
    const m=window.micFixture;
    window.SpeechRecognition=class{
      start(){this.hot=false;this.starts=1;this.aborts=0;m.recognizers.push(this);}
      begin(){this.hot=true;this.onstart?.();}
      words(){this.onresult?.({results:[[{transcript:"Слова из отменённой записи"}]]});}
      abort(){this.aborts++;this.hot=false;queueMicrotask(()=>this.onend?.());}
      stop(){this.hot=false;queueMicrotask(()=>this.onend?.());}
    };
    Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:constraints=>{
      if(!constraints.audio) return Promise.reject(new Error("Unexpected camera request"));
      return new Promise(resolve=>m.pending.push(()=>{
        const tracks=[0,1].map(()=>({stops:0,readyState:"live",stop(){this.stops++;this.readyState="ended";}}));
        m.tracks.push(...tracks);
        resolve({getTracks:()=>tracks});
      }));
    }}});
    window.MediaRecorder=class{
      constructor(stream){this.stream=stream;this.state="inactive";this.mimeType="audio/webm";this.stops=0;m.rec.push(this);}
      start(){this.state="recording";}
      stop(){
        this.state="inactive";this.stops++;
        queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(["synthetic audio"],{type:this.mimeType})});this.onstop?.();});
      }
    };
    window.AudioContext=class{
      async decodeAudioData(){
        if(m.decodeWait)await new Promise(r=>m.decoders.push(r));
        return {duration:.1};
      }
      async close(){}
    };
    window.OfflineAudioContext=class{
      createBufferSource(){return {connect(){},start(){}};}
      async startRendering(){return {getChannelData:()=>new Float32Array(2)};}
    };
    const f=window.fetch.bind(window);window.fetch=(i,o)=>new URL(i instanceof Request?i.url:i,location.href).origin===location.origin?f(i,o):Promise.reject(new Error("Unexpected real provider request"));
  },mode);
  await p.goto(origin+"/ration/ration-iphone/");
  await p.locator('#meals button[data-meal="dinner"]').tap();
  await p.evaluate(()=>{
    GeminiAI.transcribe=(wav,signal)=>new Promise((resolve,reject)=>{
      const record={aborted:false,resolve};
      micFixture.provider.push(record);
      signal.addEventListener("abort",()=>{record.aborted=true;reject(new DOMException("Test abort","AbortError"));},{once:true});
    });
  });
  return [p,c];
}
const inspect=p=>p.evaluate(()=>({
  hidden:document.hidden, opened:document.querySelector("#askSheet").open, pressed:document.querySelector("#micBtn").getAttribute("aria-pressed"),
  text:document.querySelector("#askText").value,status:document.querySelector("#askStatus").textContent,
  cancelHidden:document.querySelector("#micCancel").hidden, attachmentHidden:document.querySelector("#askVoice").hidden,
  native:micFixture.recognizers.map(s=>({hot:s.hot,aborts:s.aborts})),
  recorders:micFixture.rec.map(s=>({state:s.state,stops:s.stops})),
  tracks:micFixture.tracks.map(t=>[t.readyState,t.stops]),
  pending:micFixture.pending.length, providers:micFixture.provider.map(x=>x.aborted)
}));
const tap=(p,id)=>p.locator(id).tap();
const paused=(s,open=true)=>{
  assert.equal(s.opened,open,JSON.stringify(s)); assert.equal(s.pressed,"false",JSON.stringify(s));
  assert.ok(s.cancelHidden&&s.attachmentHidden,JSON.stringify(s));
  assert.ok(s.native.every(x=>!x.hot)&&s.recorders.every(x=>x.state==="inactive")&&s.tracks.every(x=>x[0]==="ended"&&x[1]===1),JSON.stringify(s));
};
const openMic=p=>tap(p,"#rComposeMic");
const after=async p=>{await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));return inspect(p);};
const begin=(p,i)=>p.evaluate(i=>micFixture.recognizers[i].begin(),i);

async function native(){
  const [p,c]=await setup("apple");
  try{
    await openMic(p); await begin(p,0);
    assert.ok((await inspect(p)).native[0].hot);
    await p.locator("#askText").focus();
    await p.evaluate(()=>{
      document.querySelector("#chat").scrollTop=7;
      document.querySelector("#askText").blur();
      window.dispatchEvent(new Event("blur"));
    });
    let s=await after(p); assert.ok(s.native[0].hot && s.pressed==="true");
    await p.evaluate(()=>micFixture.recognizers[0].words());
    assert.match((await inspect(p)).text,/Слова/);
    await tap(p,"#askClose");
    s=await inspect(p);paused(s,false);assert.equal(s.native[0].aborts,1);assert.equal(s.text,"");
    await openMic(p);await begin(p,1);
    await p.evaluate(()=>testHidden(true));
    s=await inspect(p);paused(s);assert.equal(s.native[1].aborts,1);assert.match(s.status,/Микрофон выключен/);
    await p.evaluate(()=>{document.querySelector("#micBtn").click();testHidden(false);});
    s=await after(p);assert.equal(s.native.length,2);paused(s);
    await tap(p,"#micBtn");
    await begin(p,2);assert.ok((await inspect(p)).native[2].hot);
    await p.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
    s=await inspect(p);paused(s);assert.equal(s.native[2].aborts,1);
    assert.deepEqual(p.errors,[]);console.log("PASS Apple aborts by close/hidden/pagehide, no hidden start or auto-resume, ordinary focus/blur and scroll don't cancel");
  }finally{await c.close();}
}

async function nativeLate(){
  const [p,c]=await setup("apple");
  try{
    await openMic(p);
    assert.equal((await inspect(p)).pressed,"true");
    await p.evaluate(()=>{testHidden(true);testHidden(false);micFixture.recognizers[0].begin();micFixture.recognizers[0].words();});
    const s=await after(p);paused(s);assert.ok(s.native[0].aborts>=2);assert.equal(s.text,"");
    assert.equal(s.native.length,1);assert.deepEqual(p.errors,[]);
    console.log("PASS native permission/start granted after backgrounding is aborted again and late speech ignored");
  }finally{await c.close();}
}

const grant=p=>p.evaluate(()=>micFixture.pending.shift()());
const ready=p=>p.waitForFunction(()=>micFixture.rec.some(x=>x.state==="recording"));

async function recording(){
  const [p,c]=await setup("gemini");
  try{
    await openMic(p);await grant(p);await ready(p);
    await p.evaluate(()=>{document.querySelector("#askText").focus();document.querySelector("#askText").blur();window.dispatchEvent(new Event("blur"));});
    assert.equal((await inspect(p)).recorders[0].state,"recording");
    await tap(p,"#askClose");let s=await after(p);paused(s,false);
    assert.deepEqual(s.tracks,[["ended",1],["ended",1]]);assert.deepEqual(s.providers,[]);
    await openMic(p);await grant(p);await ready(p);
    await p.evaluate(()=>testHidden(true));
    s=await inspect(p);paused(s);assert.equal(s.tracks.length,4);assert.match(s.status,/Микрофон выключен/);assert.deepEqual(s.providers,[]);
    await p.evaluate(()=>testHidden(false));await after(p);assert.equal((await inspect(p)).recorders.length,2);
    await tap(p,"#micBtn");await grant(p);await ready(p);
    await p.evaluate(()=>document.dispatchEvent(new Event("freeze")));
    s=await after(p);paused(s);assert.equal(s.tracks.length,6);assert.deepEqual(s.providers,[]);
    assert.deepEqual(p.errors,[]);console.log("PASS MediaRecorder releases all tracks immediately on close/hidden/freeze, never transcribes cancelled clips, restarts only on explicit tap");
  }finally{await c.close();}
}

async function recordingLateAndTranscribe(){
  const [p,c]=await setup("gemini");
  try{
    await openMic(p);assert.equal((await inspect(p)).pending,1);
    await p.evaluate(()=>testHidden(true));paused(await inspect(p));
    await p.evaluate(()=>testHidden(false));await grant(p);
    let s=await after(p);paused(s);assert.deepEqual(s.tracks,[["ended",1],["ended",1]]);
    assert.equal(s.recorders.length,0);assert.deepEqual(s.providers,[]);
    // Normal stop may transcribe, but backgrounding must abort that live request and drop its late result.
    await tap(p,"#micBtn");await grant(p);await ready(p);
    await tap(p,"#micBtn");
    await p.waitForFunction(()=>micFixture.provider.length===1);
    await p.evaluate(()=>{testHidden(true);testHidden(false);micFixture.provider[0].resolve("Не вставлять");});
    s=await after(p);paused(s);assert.deepEqual(s.providers,[true]);assert.equal(s.text,"");
    // A canceled decode must not even start the provider.
    await tap(p,"#micBtn");await grant(p);await ready(p);
    await p.evaluate(()=>micFixture.decodeWait=true);
    await tap(p,"#micBtn");await p.waitForFunction(()=>micFixture.decoders.length===1);
    await p.evaluate(()=>{testHidden(true);testHidden(false);micFixture.decoders[0]();});
    s=await after(p);paused(s);assert.deepEqual(s.providers,[true]);assert.deepEqual(p.errors,[]);
    console.log("PASS pending permission late stream stops without recorder, in-flight provider is aborted, async decode and stale results never continue");
  }finally{await c.close();}
}

async function keyboard(){
  const [p,c]=await setup("keyboard");
  try{
    await openMic(p);
    await p.waitForFunction(()=>document.activeElement?.id==="askText");
    await p.locator("#askText").fill("Текст оставляю");
    await p.evaluate(()=>testHidden(true));
    assert.notEqual(await p.evaluate(()=>document.activeElement?.id),"askText");
    await p.evaluate(()=>testHidden(false));
    const s=await after(p); paused(s);assert.equal(s.text,"Текст оставляю");
    assert.equal(s.native.length,0);assert.equal(s.pending,0);assert.deepEqual(p.errors,[]);
    console.log("PASS iOS keyboard mode releases focused field without removing existing user text or acquiring a web mic");
  }finally{await c.close();}
}

(async()=>{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
  browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH})
    :await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try { for(const test of [native,nativeLate,recording,recordingLateAndTranscribe,keyboard]){
    try{await test();}catch(e){console.error(e);process.exitCode=1;}
  }}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
