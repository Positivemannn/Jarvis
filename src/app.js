/* Jarvis autonome : aucune dépendance à Claude. Le cerveau se choisit dans les réglages. */
const $=id=>document.getElementById(id),T=()=>Date.now(),DAY=864e5;
function el(t,c,x){const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
const pad=n=>String(n).padStart(2,"0"),hm=t=>{const d=new Date(t);return d.getHours()+"h"+pad(d.getMinutes())};
const JOURS=["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"],MOIS=["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const dayLong=t=>{const d=new Date(t);return JOURS[d.getDay()]+" "+d.getDate()+" "+MOIS[d.getMonth()]};
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+"-"+(d.getMonth()+1)+"-"+d.getDate()};

/* ---------- état (reste sur l'appareil) ---------- */
const SAVE="jarvis-web-1",CFG="jarvis-web-cfg";
let G={xp:0,day:"",n:0,streak:0,bonus:"",log:[],tasks:[],voice:true};
try{const s=JSON.parse(localStorage.getItem(SAVE)||"null");if(s&&typeof s.xp==="number")G=Object.assign(G,s)}catch(_){}
/* la clé d'IA est saisie par Norman dans les réglages et ne quitte son navigateur que vers le fournisseur choisi */
let C={provider:"gemini",key:{gemini:"",anthropic:"",openai:""},model:{gemini:"gemini-3.8-flash",anthropic:"claude-opus-5-5",openai:""}};
try{const s=JSON.parse(localStorage.getItem(CFG)||"null");if(s&&s.key){C.provider=s.provider||C.provider;Object.assign(C.key,s.key);Object.assign(C.model,s.model||{})}}catch(_){}
const save=()=>{try{localStorage.setItem(SAVE,JSON.stringify(G))}catch(_){}},saveCfg=()=>{try{localStorage.setItem(CFG,JSON.stringify(C))}catch(_){}};
const DAILY=5,RANKS=["Stagiaire","Apprenti","Pilote","Stratège","Architecte","Maestro","Légende"];
const lvlOf=x=>Math.floor(Math.sqrt(Math.max(0,x)/100))+1,baseOf=l=>100*(l-1)*(l-1),rankOf=l=>RANKS[Math.min(RANKS.length-1,Math.floor((l-1)/5))];
function today(){const k=dayKey(T());if(G.day!==k){if(!(G.day===dayKey(T()-DAY)&&G.n>0))G.streak=0;G.day=k;G.n=0}}
function xp(pts,label){today();const l0=lvlOf(G.xp);if(G.n===0)G.streak=(G.streak||0)+1;G.n++;G.xp+=pts;let t="+"+pts+" XP · "+label;
  if(G.n>=DAILY&&G.bonus!==G.day){G.bonus=G.day;G.xp+=100;t+=" · Défi du jour réussi, +100 XP"}const l1=lvlOf(G.xp);if(l1>l0)t+=" · Niveau "+l1+" ("+rankOf(l1)+") !";
  G.log.unshift({t:T(),l:label,x:pts});G.log.length=Math.min(G.log.length,40);save();renderTop();const o=$("orb");o.classList.add("win");setTimeout(()=>o.classList.remove("win"),1400);return t}
function renderTop(){today();const l=lvlOf(G.xp),a=baseOf(l),b=baseOf(l+1);$("lvlT").replaceChildren(el("b",null,"Niveau "+l),document.createTextNode(" · "+rankOf(l)+(G.streak>1?" · 🔥 "+G.streak+" jours":"")));
  $("barI").style.width=Math.round((G.xp-a)/(b-a)*100)+"%";$("lvlS").textContent="Défi du jour "+Math.min(G.n,DAILY)+"/"+DAILY+(G.bonus===G.day?" ✅":"")+" · "+(b-G.xp)+" XP avant niv. "+(l+1)}

/* ---------- outils (version 1 : tâches du jour, sur l'appareil) ---------- */
const TOOLS=[
 {name:"ajouter_tache",description:"Ajoute une tâche à la liste de Norman. titre = la tâche en quelques mots.",schema:{type:"object",properties:{titre:{type:"string"}},required:["titre"],additionalProperties:false},
  run(i){const t=String(i.titre||"").trim();if(!t)throw new Error("titre vide");G.tasks.push({id:T().toString(36),t,at:T(),done:0});save();renderTasks();return "Ajouté : "+t}},
 {name:"terminer_tache",description:"Norman dit qu'il a fait une tâche de sa liste. titre = mots de la tâche. Lui donne ses points.",schema:{type:"object",properties:{titre:{type:"string"}},required:["titre"],additionalProperties:false},
  run(i){const q=String(i.titre||"").toLowerCase(),k=G.tasks.find(x=>!x.done&&x.t.toLowerCase().includes(q));if(!k)return "Aucune tâche ouverte ne correspond.";return finish(k)}},
 {name:"lister_taches",description:"Renvoie les tâches ouvertes de Norman.",schema:{type:"object",properties:{},additionalProperties:false},run(){return G.tasks.filter(x=>!x.done).map(x=>x.t)}}
];
function finish(k){k.done=T();const m=xp(40,k.t);push("xp",m);renderTasks();return m}
const RULES=()=>"Tu es Jarvis, l'assistant personnel de Norman. Il te parle comme au téléphone : réponds en français, en le tutoyant, direct, en 1 à 3 phrases courtes faites pour être dites à voix haute, sans liste, sans markdown, sans tiret long. Quand il demande une action, utilise l'outil. N'invente rien : si tu ne sais pas ou si tu n'as pas l'outil (mails et agenda ne sont pas encore branchés ici), dis-le. Les points ne se gagnent que par des actions réelles.\nNous sommes "+dayLong(T())+", il est "+hm(T())+". Tâches ouvertes : "+(G.tasks.filter(x=>!x.done).map(x=>x.t).join(" ; ")||"aucune")+". Niveau "+lvlOf(G.xp)+", "+G.n+" action(s) aujourd'hui sur un défi de "+DAILY+".";

/* ---------- cerveau : un adaptateur par fournisseur, même contrat ---------- */
/* contrat : brain(history:[{role:"user"|"assistant",text}]) -> texte final, en exécutant les outils */
async function post(url,headers,body){const r=await fetch(url,{method:"POST",headers:Object.assign({"content-type":"application/json"},headers),body:JSON.stringify(body)});let j=null;try{j=await r.json()}catch(_){}
  if(!r.ok){const e=new Error(j&&j.error&&j.error.message||("HTTP "+r.status));e.status=r.status;throw e}return j}
const exec=async(name,input)=>{const t=TOOLS.find(x=>x.name===name);if(!t)return {err:"outil inconnu"};try{return {ok:await t.run(input||{})}}catch(e){return {err:String(e.message||e)}}};
const gSchema=t=>{const p=Object.assign({},t.schema);delete p.additionalProperties;return Object.keys(p.properties||{}).length?{name:t.name,description:t.description,parameters:p}:{name:t.name,description:t.description}};
const BRAINS={
 gemini:{label:"Gemini (Google, clé gratuite)",async run(history){const key=C.key.gemini,contents=history.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.text}]}));
   for(let turn=0;turn<6;turn++){const r=await post("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(C.model.gemini)+":generateContent",{"x-goog-api-key":key},
       {systemInstruction:{parts:[{text:RULES()}]},contents,tools:[{functionDeclarations:TOOLS.map(gSchema)}]});
     const c=r.candidates&&r.candidates[0]&&r.candidates[0].content,parts=c&&c.parts||[];if(!parts.length)return "Je n'ai pas de réponse à ça.";
     const calls=parts.filter(x=>x.functionCall);if(!calls.length)return parts.filter(x=>x.text&&!x.thought).map(x=>x.text).join(" ").trim();
     contents.push({role:"model",parts});const res=[];for(const x of calls){const o=await exec(x.functionCall.name,x.functionCall.args),fr={name:x.functionCall.name,response:o.err!=null?{erreur:o.err}:{resultat:o.ok}};if(x.functionCall.id)fr.id=x.functionCall.id;res.push({functionResponse:fr})}
     contents.push({role:"user",parts:res})}return "Je m'arrête là, trop d'étapes."}},
 anthropic:{label:"Claude (Anthropic)",async run(history){const key=C.key.anthropic,msgs=history.map(m=>({role:m.role,content:m.text}));
   for(let turn=0;turn<6;turn++){const r=await post("https://api.anthropic.com/v1/messages",{"x-api-key":key,"anthropic-version":"2023-06-01","anthropic-dangerous-direct-browser-access":"true"},
       {model:C.model.anthropic,max_tokens:16000,output_config:{effort:"low"},system:RULES(),messages:msgs,tools:TOOLS.map(t=>({name:t.name,description:t.description,input_schema:t.schema,strict:true}))});
     if(r.stop_reason==="refusal")return "Je ne peux pas répondre à ça.";
     if(r.stop_reason!=="tool_use")return (r.content||[]).filter(b=>b.type==="text").map(b=>b.text).join(" ").trim();
     msgs.push({role:"assistant",content:r.content});const res=[];for(const b of r.content)if(b.type==="tool_use"){const o=await exec(b.name,b.input);res.push({type:"tool_result",tool_use_id:b.id,content:JSON.stringify(o.err!=null?o.err:o.ok),is_error:o.err!=null})}
     msgs.push({role:"user",content:res})}return "Je m'arrête là, trop d'étapes."}},
 openai:{label:"ChatGPT (OpenAI)",async run(history){const key=C.key.openai,msgs=[{role:"system",content:RULES()}].concat(history.map(m=>({role:m.role,content:m.text})));
   for(let turn=0;turn<6;turn++){const r=await post("https://api.openai.com/v1/chat/completions",{authorization:"Bearer "+key},{model:C.model.openai,messages:msgs,tools:TOOLS.map(t=>({type:"function",function:{name:t.name,description:t.description,parameters:t.schema}}))});
     const m=r.choices&&r.choices[0]&&r.choices[0].message;if(!m)return "";if(!m.tool_calls||!m.tool_calls.length)return String(m.content||"").trim();
     msgs.push(m);for(const c of m.tool_calls){let inp={};try{inp=JSON.parse(c.function.arguments||"{}")}catch(_){}const o=await exec(c.function.name,inp);msgs.push({role:"tool",tool_call_id:c.id,content:JSON.stringify(o.err!=null?{erreur:o.err}:o.ok)})}}return "Je m'arrête là, trop d'étapes."}}
};
const ready=()=>!!(C.key[C.provider]&&C.model[C.provider]);

/* ---------- écran ---------- */
const LOG=$("log");let busy=false,listening=false,speaking=false,callOn=false,hist=[],tasksEl=null;
function push(cls,txt){const d=el("div",cls,txt);LOG.append(d);d.scrollIntoView({block:"end"});return d}
function renderTasks(){if(!tasksEl){tasksEl=el("div");tasksEl.style.cssText="display:flex;flex-direction:column;gap:8px";LOG.prepend(tasksEl)}const f=document.createDocumentFragment();
  for(const k of G.tasks.filter(x=>!x.done).slice(0,4)){const c=el("div","sug"),g=el("div","g",k.t);const a=el("button","btn go","Fait");a.type="button";a.onclick=()=>finish(k);c.append(g,a);f.append(c)}
  if(!ready())f.append(el("div","ai","Bonjour Norman. Avant de parler, choisis mon cerveau et colle ta clé dans ⚙️. Elle reste sur cet appareil."));
  tasksEl.replaceChildren(f)}
function setStatus(m){$("orb").className=listening?"listen":busy?"think":speaking?"speak":"";$("call").className="btn"+(callOn?" on":"");$("call").textContent=callOn?"📞 Raccrocher":"📞 Mode appel";
  $("st").textContent=m||(listening?"Je t'écoute.":busy?"Je réfléchis…":speaking?"Touche pour me couper.":callOn?"En ligne.":REC?"Touche et parle.":"Micro indisponible dans ce navigateur : écris.")}
async function ask(q){if(busy||!q)return;stopSpeak();push("me",q);if(!ready()){push("ai","Choisis mon cerveau et colle ta clé dans ⚙️.");return}
  busy=true;setStatus();const out=push("ai","…");hist.push({role:"user",text:q});let txt="";
  try{txt=await BRAINS[C.provider].run(hist.slice(-12))||"C'est fait.";hist.push({role:"assistant",text:txt})}
  catch(e){hist.pop();txt=e.status===401||e.status===403?"Ta clé est refusée par "+BRAINS[C.provider].label+". Vérifie-la dans ⚙️.":e.status===400&&C.provider==="gemini"&&/API key/i.test(e.message)?"Ta clé Gemini est refusée. Vérifie-la dans ⚙️.":e.status===404?"Ce nom de modèle n'existe pas chez "+BRAINS[C.provider].label+". Corrige-le dans ⚙️.":e.status===429?"Trop de demandes ou crédit épuisé chez "+BRAINS[C.provider].label+".":e.status?"Erreur du fournisseur : "+e.message:"Pas de réseau, ou le fournisseur refuse l'appel depuis un navigateur."}
  out.textContent=txt;out.scrollIntoView({block:"nearest"});busy=false;setStatus();speak(txt)}

/* ---------- voix : micro direct du navigateur, voix du système ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let REC=null,heard="";
if(SR){REC=new SR();REC.lang="fr-FR";REC.interimResults=true;REC.continuous=false;
  REC.onstart=()=>{listening=true;heard="";setStatus()};
  REC.onresult=e=>{let s="";for(const r of e.results)s+=r[0].transcript;heard=s;$("ta").value=s};
  REC.onerror=e=>{if(e.error==="not-allowed"||e.error==="service-not-allowed"){callOn=false;setStatus("Micro refusé : autorise-le pour ce site dans les réglages du navigateur.")}};
  REC.onend=()=>{listening=false;const q=heard.trim();heard="";$("ta").value="";setStatus();if(q)ask(q);else if(callOn&&!busy&&!speaking)setTimeout(listen,300)}}
function listen(){if(!REC||listening||busy)return;try{REC.start()}catch(_){}}
function stopSpeak(){if(window.speechSynthesis)speechSynthesis.cancel();speaking=false}
function speak(t){const again=()=>{speaking=false;setStatus();if(callOn)setTimeout(listen,250)};if(!G.voice||!window.speechSynthesis||!t){again();return}
  const u=new SpeechSynthesisUtterance(t.slice(0,1500));u.lang="fr-FR";const v=speechSynthesis.getVoices().find(v=>/^fr/i.test(v.lang));if(v)u.voice=v;u.onend=again;u.onerror=again;speaking=true;setStatus();speechSynthesis.speak(u)}
$("orb").onclick=()=>{if(speaking){stopSpeak();setStatus();if(callOn)listen();return}if(!REC){$("ta").focus();return}if(listening)REC.stop();else listen()};
$("call").onclick=()=>{callOn=!callOn;if(callOn){stopSpeak();listen()}else{stopSpeak();if(listening)REC.abort()}setStatus()};
$("in").onsubmit=e=>{e.preventDefault();const q=$("ta").value.trim();if(q){$("ta").value="";ask(q)}};

/* ---------- réglages ---------- */
function sheet(){$("sheet").hidden=false;$("sT").textContent="Jarvis";const f=document.createDocumentFragment(),l=lvlOf(G.xp);
  f.append(el("p","note","Niveau "+l+" · "+rankOf(l)+" · "+G.xp+" XP. Les points ne viennent que de ce que tu fais vraiment."));
  f.append(el("h3",null,"Cerveau"));const sel=el("select","f");for(const k in BRAINS){const o=el("option",null,BRAINS[k].label);o.value=k;sel.append(o)}sel.value=C.provider;sel.onchange=()=>{C.provider=sel.value;saveCfg();sheet();renderTasks()};f.append(sel);
  const lk=el("label","l","Ta clé "+BRAINS[C.provider].label),ik=el("input","f");ik.type="password";ik.autocomplete="off";ik.value=C.key[C.provider];ik.oninput=()=>{C.key[C.provider]=ik.value.trim();saveCfg();renderTasks()};
  const lm=el("label","l","Modèle"),im=el("input","f");im.value=C.model[C.provider];im.placeholder="nom exact du modèle";im.oninput=()=>{C.model[C.provider]=im.value.trim();saveCfg();renderTasks()};f.append(lk,ik,lm,im);
  f.append(el("p","note","La clé est gardée dans ce navigateur et n'est envoyée qu'au fournisseur choisi. Ne la colle jamais dans une discussion."));
  const v=el("button","btn",G.voice?"🔊 Voix : oui":"🔇 Voix : non");v.type="button";v.onclick=()=>{G.voice=!G.voice;if(!G.voice)stopSpeak();save();sheet()};f.append(v);
  f.append(el("h3",null,"Dernières actions"));for(const x of G.log.slice(0,12)){const r=el("div","li");r.append(el("span",null,x.l),el("b",null,"+"+x.x+" XP"));f.append(r)}
  $("sBody").replaceChildren(f)}
$("bSet").onclick=sheet;$("lvl").onclick=sheet;$("sX").onclick=()=>{$("sheet").hidden=true};
renderTop();renderTasks();setStatus();window.__j={get G(){return G},get C(){return C}};
