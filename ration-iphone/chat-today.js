/* A short local-only transcript and stable references to confirmed entries.
   No media, prompts, draft data, settings or diary snapshots are serialized here. */
(function(root){
  "use strict";
  const KEY="ration-chat-today-v1", MEALS=["breakfast","lunch","dinner","snack"], MAX=12, LEN=200;
  const day=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
  const empty=()=>({version:1,day:day(),meals:{}});
  const validIds=a=>Array.isArray(a)?[...new Set(a.filter(x=>typeof x==="string"&&/^[a-z0-9_-]{1,80}$/iu.test(x)))].slice(0,8):[];
  function cleanText(value){
    const t=String(value||"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
    if(!t||/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|[A-Za-z0-9_-]{24,}|(?:\d[ -]?){16,}|(?:парол|секрет|ключ|token|secret|api[\s_-]?key|clipboard)|^(?:\[фото\]|\[аудио\]|\[вложение\])/iu.test(t))return "";
    return t.length>LEN?t.slice(0,LEN-1)+"…":t;
  }
  function load(){
    try{
      const store=root.localStorage, raw=store.getItem(KEY);
      if(!raw)return empty();
      const parsed=JSON.parse(raw);
      if(parsed?.version!==1||parsed.day!==day()||!parsed.meals||typeof parsed.meals!=="object"){store.removeItem(KEY);return empty();}
      return parsed;
    }catch{return empty();}
  }
  function get(date,meal){
    if(date!==day()||!MEALS.includes(meal))return {rows:[],refs:[]};
    const part=load().meals[meal], rows=[];
    if(Array.isArray(part?.rows))for(const r of part.rows.slice(-MAX)){
      const t=cleanText(r?.text);
      if(t&&["me","assistant"].includes(r?.role))rows.push({text:t,role:r.role});
    }
    return {rows,refs:validIds(part?.refs)};
  }
  function change(date,meal,fn){
    if(date!==day()||!MEALS.includes(meal))return false;
    try{
      const store=root.localStorage, next=empty();
      for(const m of MEALS){
        const x=get(date,m);if(x.rows.length||x.refs.length)next.meals[m]=x;
      }
      const x=fn(next.meals[meal]||{rows:[],refs:[]});
      if(x?.rows.length||x?.refs.length)next.meals[meal]=x;else delete next.meals[meal];
      if(Object.keys(next.meals).length)store.setItem(KEY,JSON.stringify(next));else store.removeItem(KEY);
      return true;
    }catch{return false;}
  }
  function add(date,meal,role,text){
    const t=cleanText(text);
    if(!t||!["me","assistant"].includes(role))return false;
    return change(date,meal,x=>{
      if(x.rows.at(-1)?.text!==t||x.rows.at(-1)?.role!==role)x.rows=[...x.rows,{role,text:t}].slice(-MAX);
      return x;
    });
  }
  root.RationChatSession=Object.freeze({
    get,add,
    remember:(date,meal,ids)=>change(date,meal,x=>({...x,refs:validIds(ids)})),
    clear:(date,meal)=>date!==day()?true:change(date,meal,()=>null),
    prune:()=>{load();},
  });
})(window);

