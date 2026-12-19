// Home recipes: ingredient nutrition is a snapshot per 100 g; cooked yield changes density, not totals.
(() => {
  "use strict";
  const nutrients = ["kcal","p","f","c"], captions = ["Ккал","Белки, г","Жиры, г","Углеводы, г"];
  const meals = {breakfast:"Завтрак",lunch:"Обед",dinner:"Ужин",snack:"Перекус"};
  const decimal = (x,limit,positive=false) => {
    if(typeof x!=="number"&&typeof x!=="string") return NaN;
    const s=String(x).trim().replace(",",".");
    if(!/^\d*\.?\d+$/.test(s)||s.length>16) return NaN;
    const n=Number(s); return n<=limit && (!positive || n>0) ? n : NaN;
  };
  const clean = (x,n) => typeof x==="string" && x.trim() && x.trim().length<=n ? x.trim() : "";
  const d1 = n => Math.round((n+Number.EPSILON)*10)/10;
  const fr = n => Number(n).toLocaleString("ru-RU",{maximumFractionDigits:1});
  const per = n => fr(Math.round(n.kcal))+" ккал · Б "+fr(d1(n.p))+" · Ж "+fr(d1(n.f))+" · У "+fr(d1(n.c));
  const clone = x => JSON.parse(JSON.stringify(x));
  const uuid = () => window.crypto?.randomUUID?.() || ("rc-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
  function ingredient(x){
    if(!x||!clean(x.name,100)) throw Error("Укажи название ингредиента (до 100 знаков).");
    const result={name:x.name.trim(),g:decimal(x.g,20000,true)};
    if(!Number.isFinite(result.g)) throw Error("Вес ингредиента должен быть больше нуля и не больше 20 000 г.");
    nutrients.forEach((k,i)=>{
      const v=decimal(x[k],i===0?1000:100);
      if(!Number.isFinite(v)) throw Error("Проверь поле «"+captions[i]+"» на 100 г: "+(i===0?"от 0 до 1000 ккал.":"от 0 до 100 г."));
      result[k]=v;
    });
    return result;
  }
  function calculate(recipe){
    if(!["raw","cooked"].includes(recipe?.mode)) throw Error("Укажи тип блюда.");
    if(!Array.isArray(recipe.ingredients)||!recipe.ingredients.length||recipe.ingredients.length>100) throw Error("Добавь от одного до 100 ингредиентов.");
    const total={kcal:0,p:0,f:0,c:0}; let rawG=0;
    for(const obj of recipe.ingredients){const x=ingredient(obj);rawG+=x.g;for(const k of nutrients)total[k]+=x[k]*x.g/100;}
    const yieldG=recipe.mode==="cooked"?decimal(recipe.cookedG,100000,true):rawG;
    if(!Number.isFinite(yieldG)||yieldG<=0) throw Error("Взвесь готовое блюдо без посуды и укажи вес от 0 до 100 000 г (не ноль).");
    const per100=Object.fromEntries(nutrients.map(k=>[k,total[k]*100/yieldG]));
    if(per100.kcal>1000.00001 || ["p","f","c"].some(k=>per100[k]>100.00001)) throw Error("Проверь вес готового блюда и значения ингредиентов: результат на 100 г невозможен.");
    return {total,rawG,yieldG,per100};
  }
  function portion(recipe,g){
    g=decimal(g,20000,true);
    if(!Number.isFinite(g)) throw Error("Введи вес порции: больше 0 и не больше 20 000 г.");
    const {per100}=calculate(recipe);
    if(nutrients.some(k=>per100[k]*g/100>20000)) throw Error("Порция слишком большая для дневника. Проверь вес.");
    return {name:recipe.name,g,...Object.fromEntries(nutrients.map(k=>[k,k==="kcal"?Math.round(per100[k]*g/100):d1(per100[k]*g/100)]))};
  }
  let host=null,dialog,body,status,ctx,route,selected,editing,original,dirty=false,ingredientDraft,ingredientIndex=-1,expected,working=false;
  const h = (tag,props={},...children)=>{const a=document.createElement(tag);Object.assign(a,props);a.append(...children);return a;};
  const text=(tag,s,cls="")=>h(tag,{className:cls,textContent:s});
  const btn=(s,fn,cls="")=>h("button",{type:"button",textContent:s,className:"rc-btn "+cls,onclick:fn});
  const field=(s,v,fn,opt={})=>{
    const i=h("input",{type:"text",value:v??"",inputMode:opt.numeric?"decimal":"text",maxLength:opt.numeric?16:(opt.max||100),placeholder:opt.placeholder||"",autocomplete:"off",oninput:e=>fn(e.target.value)});
    return h("label",{className:"rc-field"},text("span",s),i);
  };
  const call = (action,err) => {if(action===false) throw Error(err);};
  const rows=()=>{const r=host.read(); if(!Array.isArray(r)) throw Error("Не удалось прочитать список рецептов.");return r;};
  const find=id=>rows().find(x=>x?.id===id);
  function entries(){
    return rows().filter(r=>r&&typeof r.id==="string"&&clean(r.name,100)).filter(r=>{try{calculate(r);return true;}catch{return false;}});
  }
  function catalogProducts(){
    if(!host) return [];
    return entries().map(r=>({id:"recipe:"+r.id,recipeId:r.id,fromRecipe:true,name:r.name,...calculate(r).per100,portion:100,code:""}));
  }
  function install(settings){
    if(!settings||["read","save","add","products"].some(k=>typeof settings[k]!=="function")) throw Error("Missing recipe store adapter");
    host=settings;
    if(!dialog){
      dialog=h("dialog",{id:"rationRecipesDlg",className:"rc-modal"});
      dialog.setAttribute("aria-label","Мои рецепты");
      body=h("div",{className:"rc-body"}); status=h("p",{className:"rc-status"});
      status.setAttribute("role","status");status.setAttribute("aria-live","polite");dialog.append(body,status);document.body.append(dialog);
      dialog.addEventListener("cancel",e=>{e.preventDefault();requestLeave(()=>dialog.close());});
    }
    return api;
  }
  function open(context={}){
    if(!host) throw Error("Recipe module is not installed");
    if(dialog.open) return;
    const day=context.day||context.date,meal=context.meal;
    ctx={day,meal};working=false;dirty=false;editing=null;
    dialog.showModal();
    try { if(context.id&&find(context.id)) detail(context.id); else library(); }
    catch(e){ page("Мои рецепты","",btn("Закрыть",()=>dialog.close()));error(e); }
  }
  const msg=s=>{status.textContent=s;status.hidden=!s;};
  const error=e=>{msg(e.message||"Не удалось сохранить. Попробуй ещё раз.");status.scrollIntoView({block:"nearest"});};
  function requestLeave(leave){
    if(working) return;
    if((dirty||route==="ingredient")&&!window.confirm("Выйти без сохранения изменений?"))return;
    dirty=false;leave();
  }
  function page(title,intro,back){
    msg("");body.replaceChildren();
    const hd=text("h2",title);hd.tabIndex=-1;
    const header=h("header",{className:"rc-header"},h("div",{},text("small","РАЦИОН  /  КУХНЯ","rc-eyebrow"),hd),back||btn("Закрыть",()=>requestLeave(()=>dialog.close()),"rc-quiet"));
    body.append(header);if(intro)body.append(text("p",intro,"rc-intro"));dialog.scrollTop=0;hd.focus({preventScroll:true});
  }
  function library(){
    route="library";editing=null;dirty=false;page("Мои рецепты","Домашние блюда с твоими ингредиентами и весом порции.");
    const saved=entries(),wrap=h("div",{className:"rc-list"});
    body.append(btn("＋ Новый рецепт",()=>editor(null),"rc-primary"),wrap);
    function show(q){wrap.replaceChildren();const results=saved.filter(r=>r.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
      if(!results.length){wrap.append(text("p",saved.length?"Ничего не найдено.":"Здесь появятся твои рецепты. Добавь ингредиенты один раз, потом записывай только вес порции.","rc-muted"));return;}
      results.forEach(r=>{const b=btn("",()=>detail(r.id),"rc-item");b.append(text("strong",r.name),text("small",per(calculate(r).per100)+" / 100 г"),text("span","›","rc-chevron"));wrap.append(b);});
    }
    if(saved.length>1)body.insertBefore(field("Найти рецепт","",show),wrap);
    show("");
  }
  function detail(id){
    const r=find(id);if(!r){library();msg("Рецепт уже удалён.");return;}
    route="detail";selected=id;dirty=false;const {per100,yieldG}=calculate(r);
    page(r.name,"Мой рецепт · "+(r.mode==="raw"?"Без приготовления":"После приготовления"),btn("К списку",library,"rc-quiet"));
    const facts=h("section",{className:"rc-card"},text("small","НА 100 Г","rc-eyebrow"),text("strong",per(per100),"rc-summary"),text("small","Вес всего блюда: "+fr(yieldG)+" г"));
    const parts=h("details",{className:"rc-card"},text("summary","Состав · "+r.ingredients.length));
    for(const x of r.ingredients)parts.append(h("div",{className:"rc-pair"},text("span",x.name),text("b",fr(x.g)+" г")));
    if(r.note)parts.append(text("p",r.note,"rc-muted"));
    const loggedDate=typeof ctx.day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(ctx.day)&&!isNaN(Date.parse(ctx.day+"T12:00:00"));
    const date=loggedDate?new Date(ctx.day+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"}):"";
    const place=Object.hasOwn(meals,ctx.meal)&&date ? meals[ctx.meal]+" · "+date : "";
    let grams="100";const output=text("p",per(portion(r,grams)),"rc-summary");output.setAttribute("aria-live","polite");
    let committed=false;
    const add=btn("Записать порцию",()=>{
      if(committed||working)return;
      try{
        if(!place)throw Error("Открой рецепты из нужного дня и приёма пищи.");
        const current=find(id);if(!current||JSON.stringify(current)!==JSON.stringify(r)){detail(id);msg("Рецепт изменился. Проверь новую порцию.");return;}
        const entry=portion(r,grams);working=true;add.disabled=true;
        call(host.add({...ctx,entry}),"Не удалось записать порцию. Дневник не изменён.");committed=true;
        dialog.close();if(typeof host.notify==="function")host.notify("Порция добавлена: "+r.name);
      }catch(e){if(!committed){error(e);add.disabled=false;}}finally{working=false;}
    },"rc-primary");
    const gfield=field("Вес порции, г",grams,v=>{grams=v;try{output.textContent=per(portion(r,v));add.disabled=!place;}catch(e){output.textContent=e.message;add.disabled=true;}},{numeric:true});
    add.disabled=!place;
    const portionEl=h("section",{className:"rc-card"},text("h3","Порция в дневник"),text("small",place||"Открой из дневника, чтобы выбрать день и приём."),gfield,output,add);
    const remove=btn("Удалить рецепт",()=>{const live=find(id);if(!live||JSON.stringify(live)!==JSON.stringify(r)){detail(id);msg("Список обновился. Проверь рецепт.");return;}
      if(!window.confirm("Удалить рецепт «"+r.name+"»? Ранее записанные порции останутся в дневнике."))return;
      try{call(host.save(rows().filter(x=>x?.id!==id)),"Не удалось удалить рецепт.");library();msg("Рецепт удалён.");}catch(e){error(e);}
    },"rc-danger");
    body.append(facts,parts,portionEl,h("div",{className:"rc-actions"},btn("Изменить рецепт",()=>editor(r)),remove));
  }
  function editor(r){
    editing=r?clone(r):{id:uuid(),name:"",mode:"cooked",cookedG:"",note:"",ingredients:[]};
    original=r?JSON.stringify(r):null;dirty=false;editorView();
  }
  function editorView(){
    route="editor";
    page(original?"Изменить рецепт":"Новый рецепт","Состав хранится отдельно от дневника.",btn("Назад",()=>requestLeave(()=>original?detail(editing.id):library()),"rc-quiet"));
    const name=field("Название блюда",editing.name,v=>{editing.name=v;dirty=true;},{placeholder:"Например, рис с овощами"});
    const note=field("Заметка (необязательно)",editing.note,v=>{editing.note=v;dirty=true;},{max:300,placeholder:"Например, без масла"});
    const summary=text("p","","rc-summary");summary.setAttribute("aria-live","polite");
    const refresh=()=>{try{const x=calculate(editing);summary.textContent="На 100 г: "+per(x.per100);}catch{summary.textContent="Расчёт появится после заполнения состава и веса.";}};
    const kind=h("select",{},h("option",{value:"cooked",textContent:"После приготовления"}),h("option",{value:"raw",textContent:"Без приготовления (по сумме весов)"}));
    kind.setAttribute("aria-label","Вид блюда");kind.value=editing.mode;
    const cooked=field("Вес готового блюда без посуды, г",editing.cookedG,v=>{editing.cookedG=v;dirty=true;refresh();},{numeric:true,placeholder:"Например, 650"});
    cooked.hidden=editing.mode==="raw";
    kind.onchange=()=>{editing.mode=kind.value;cooked.hidden=editing.mode==="raw";dirty=true;refresh();};
    const ingList=h("div",{className:"rc-list"});
    editing.ingredients.forEach((x,i)=>{const b=btn("",()=>ingredientView(i),"rc-item");b.append(text("strong",x.name),text("small",fr(x.g)+" г · "+per(x)+" / 100 г"),text("span","›","rc-chevron"));ingList.append(b);});
    const add=btn("＋ Добавить ингредиент",()=>ingredientView(-1));add.disabled=editing.ingredients.length>=100;
    body.append(name,h("section",{className:"rc-card"},text("h3","Ингредиенты"),ingList,add),h("section",{className:"rc-card"},h("label",{className:"rc-field"},text("span","Вид блюда"),kind),cooked,summary),note,btn("Сохранить рецепт",()=>{
      try{
        if(!clean(editing.name,100))throw Error("Укажи название блюда (до 100 знаков).");
        calculate(editing);const list=rows(),present=list.find(x=>x?.id===editing.id);
        if((original&&(!present||JSON.stringify(present)!==original))||(!original&&present))throw Error("Рецепт изменился в другом окне. Открой его заново.");
        const item={id:editing.id,name:editing.name.trim(),mode:editing.mode,cookedG:editing.mode==="raw"?null:decimal(editing.cookedG,100000,true),note:String(editing.note||"").trim().slice(0,300),ingredients:editing.ingredients.map(ingredient)};
        call(host.save(present?list.map(x=>x?.id===item.id?item:x):[item,...list]),"Не удалось сохранить рецепт.");dirty=false;detail(item.id);msg("Рецепт сохранён. Дневник не изменён.");
      }catch(e){error(e);}
    },"rc-primary"));refresh();
  }
  function ingredientView(index){
    ingredientIndex=index;ingredientDraft=index<0?{name:"",g:"",kcal:"",p:"",f:"",c:""}:clone(editing.ingredients[index]);
    expected=JSON.stringify(ingredientDraft);ingredientForm();
  }
  function ingredientForm(){
    route="ingredient";const d=ingredientDraft;
    page(ingredientIndex<0?"Новый ингредиент":"Изменить ингредиент","Сначала укажи пищевую ценность на 100 г, затем вес, который положил в блюдо.",btn("Назад",()=>{
      if(JSON.stringify(d)!==expected&&!window.confirm("Не сохранять изменения ингредиента?"))return;editorView();
    },"rc-quiet"));
    const catalog=host.products().filter(x=>x&&!x.fromRecipe&&typeof x.name==="string"&&nutrients.every((k,i)=>Number.isFinite(decimal(x[k],i===0?1000:100))));
    const searchWrap=h("div",{className:"rc-list"});
    const search=field("Найти в каталоге","",q=>show(q),{placeholder:"Название продукта"});
    function show(q){searchWrap.replaceChildren(); if(!q.trim())return;
      const matches=catalog.filter(x=>x.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).slice(0,12);
      if(!matches.length){searchWrap.append(text("small","Нет совпадений. Введи данные с этикетки ниже."));return;}
      matches.forEach(x=>{const b=btn("",()=>{d.name=x.name;for(const k of nutrients)d[k]=x[k];if(!d.g&&decimal(x.portion,20000,true)>0)d.g=x.portion;ingredientForm();},"rc-item");b.append(text("strong",x.name),text("small",per(x)+" / 100 г"));searchWrap.append(b);});
    }
    body.append(h("section",{className:"rc-card"},search,searchWrap),field("Название ингредиента",d.name,v=>d.name=v),text("h3","По этикетке на 100 г"),h("div",{className:"rc-nutrients"},...nutrients.map((k,i)=>field(captions[i],d[k],v=>d[k]=v,{numeric:true}))),field("Вес в рецепте, г",d.g,v=>d.g=v,{numeric:true}),btn("Готово",()=>{
      try{const item=ingredient(d);if(ingredientIndex<0)editing.ingredients.push(item);else editing.ingredients[ingredientIndex]=item;dirty=true;editorView();}catch(e){error(e);}
    },"rc-primary"));
    if(ingredientIndex>=0)body.append(btn("Убрать ингредиент",()=>{editing.ingredients.splice(ingredientIndex,1);dirty=true;editorView();},"rc-danger"));
  }
  const api=Object.freeze({install,open,products:catalogProducts,calculate,portion});window.RationRecipes=api;
})();
