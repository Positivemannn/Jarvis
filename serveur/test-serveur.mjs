import fs from 'fs';
let src=fs.readFileSync('/mnt/project-files/transversal/jarvis/serveur/worker.js','utf8');
fs.mkdirSync('/tmp/wt',{recursive:true});fs.copyFileSync('/mnt/project-files/transversal/jarvis/serveur/brain.js','/tmp/wt/brain.js');fs.copyFileSync('/mnt/project-files/transversal/jarvis/serveur/mcp.js','/tmp/wt/mcp.js');try{fs.symlinkSync('/tmp/wbuild/node_modules','/tmp/wt/node_modules')}catch(_){}
fs.writeFileSync('/tmp/wt/w.mjs',src+'\nexport { raw };');
const W=(await import('/tmp/wt/w.mjs')).default;
const {raw}=await import('/tmp/wt/w.mjs');
// KV mock
const kv=new Map();const JV={async get(k,t){const v=kv.get(k);if(v==null)return null;return t==='json'?JSON.parse(v):v},async put(k,v){kv.set(k,v)},async delete(k){kv.delete(k)}};
const env={GOOGLE_CLIENT_ID:'cid.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'sekret',JV};
const b64u=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const calls=[];
globalThis.fetch=async(url,opt={})=>{url=String(url);calls.push([opt.method||'GET',url]);
 if(url.includes('/v1/claude_code/routines/')){globalThis.lastFire={url,h:opt.headers,b:JSON.parse(opt.body)};return new Response('{}',{status:200})}
 if(url.startsWith('https://api.anthropic.com/v1/messages')){globalThis.lastClaude=JSON.parse(opt.body);return new Response(JSON.stringify({id:'msg_1',type:'message',role:'assistant',model:'claude-haiku-5-5',content:[{type:'text',text:JSON.stringify({text:'Demain 10h : rendez-vous.',actions:[{k:'reply',id:'t1',who:'Jean Dupont',texte:'Bonjour Jean,\n\nOK.\n\nSig',to:[],sj:'',titre:'',debut:'',fin:'',lieu:'',t:'',h:'',b:''}]})}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:10,output_tokens:10}}),{status:200,headers:{'Content-Type':'application/json','request-id':'r1'}})}
 const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json'}});
 if(url.startsWith('https://oauth2.googleapis.com/token')){const p=new URLSearchParams(opt.body);
   if(p.get('grant_type')==='authorization_code'){if(p.get('code')!=='CODE')return J({error:'x'},400);return J({access_token:'AT1',expires_in:3599,refresh_token:'RT1',scope:'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar',id_token:'h.'+b64u({aud:env.GOOGLE_CLIENT_ID,sub:'123',email:'test@example.com'})+'.s'})}
   if(p.get('grant_type')==='refresh_token'){if(p.get('refresh_token')!=='RT1')return J({error:'bad'},400);return J({access_token:'AT2',expires_in:3599})}}
 if(url.includes('/threads?'))return J({threads:[{id:'t1'}]});
 if(url.includes('/threads/t1?format=metadata'))return J({id:'t1',messages:[{id:'m1',threadId:'t1',internalDate:'1700000000000',labelIds:['UNREAD','INBOX'],snippet:'Salut &#39;toi',payload:{headers:[{name:'From',value:'"Dupont, Jean" <jean@x.fr>'},{name:'Subject',value:'Bonjour'}]}}]});
 if(url.includes('/threads/t1?format=full'))return J({id:'t1',messages:[{id:'m1',threadId:'t1',internalDate:'1700000000000',payload:{mimeType:'multipart/alternative',headers:[{name:'From',value:'Jean <jean@x.fr>'},{name:'To',value:'test@example.com'}],parts:[{mimeType:'text/plain',body:{data:Buffer.from('Héllo ça va ?').toString('base64url')}},{mimeType:'application/pdf',filename:'a.pdf',body:{}}]}}]});
 if(url.includes('/messages/m1?format=metadata'))return J({id:'m1',threadId:'t1',payload:{headers:[{name:'From',value:'Jean <jean@x.fr>'},{name:'Subject',value:'Bonjour é'},{name:'Message-ID',value:'<abc@x>'}]}});
 if(url.endsWith('/messages/send')&&opt.method==='POST'){const b=JSON.parse(opt.body);globalThis.sentRaw=Buffer.from(b.raw,'base64url').toString();globalThis.sentThread=b.threadId;return J({id:'s1'})}
 if(/\/drafts\/d9$/.test(url)&&opt.method==='DELETE'){globalThis.delD=1;return new Response(null,{status:204})}
 if(url.endsWith('/drafts')&&opt.method==='POST'){const b=JSON.parse(opt.body);globalThis.lastRaw=Buffer.from(b.message.raw,'base64url').toString();globalThis.lastThread=b.message.threadId;return J({id:'d1',message:{id:'dm1'}})}
 if(url.includes('/calendarList?'))return J({items:[{id:'primary@x',summary:'Moi',backgroundColor:'#f00',primary:true}]});
 if(url.endsWith('/calendars/primary/events')&&opt.method==='POST'){globalThis.lastEv=JSON.parse(opt.body);return J({id:'ev9'})}
 if(url.includes('/calendars/primary/events?'))return J({accessRole:'owner',items:[{id:'e1',summary:'RDV',start:{dateTime:'2026-12-19T09:00:00+01:00'},end:{dateTime:'2026-12-19T10:00:00+01:00'}},{id:'e2',status:'cancelled'}]});
 if(url.includes('/calendarList/primary'))return J({backgroundColor:'#0f0'});
 return J({error:{message:'unmocked '+url}},500)};
const ok=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('ok',m)};
// login
let r=await W.fetch(new Request('https://jarvis.t.workers.dev/login'),env);
ok(r.status===302,'login redirect');const loc=new URL(r.headers.get('Location'));ok(loc.host==='accounts.google.com'&&loc.searchParams.get('code_challenge_method')==='S256','auth url');
const ck=r.headers.get('Set-Cookie').split(';')[0];const state=loc.searchParams.get('state');
// bad state
r=await W.fetch(new Request('https://jarvis.t.workers.dev/callback?code=CODE&state=zzz',{headers:{Cookie:ck}}),env);ok(r.status===400,'bad state refused');
r=await W.fetch(new Request('https://jarvis.t.workers.dev/callback?code=CODE&state='+state,{headers:{Cookie:ck}}),env);
ok(r.status===302,'callback redirect');const to=r.headers.get('Location');ok(to.startsWith('https://positivemannn.github.io/Jarvis/#c='),'to app');
const [u,k]=Buffer.from(to.split('#c=')[1],'base64').toString().split(' ');ok(u==='https://jarvis.t.workers.dev/api'&&/^[0-9a-f]{64}$/.test(k),'link format');
ok(!JSON.stringify([...kv.values()]).includes('RT1'),'refresh token not stored in clear');ok(![...kv.keys()].some(x=>x.includes(k)),'session stored hashed');
const call=async(a,p)=>{const r=await W.fetch(new Request(u,{method:'POST',body:JSON.stringify({k,a,p})}),env);ok(r.headers.get('Access-Control-Allow-Origin')==='https://positivemannn.github.io','cors '+a);return r.json()};
let j=await call('hello');ok(j.ok&&j.d.cfg.me==='test@example.com'&&j.d.cfg.sendReply===true,'hello');
j=await call('cfg_set',{c:{prenom:'Test',tpl:'Bonjour ,\n\n\n\nSig',me:'pirate@x.com',sendReply:true}});ok(j.ok,'cfg_set');j=await call('hello');ok(j.d.cfg.prenom==='Test'&&j.d.cfg.me==='test@example.com'&&j.d.cfg.sendReply===true,'hello merges profile, keeps me/sendReply');
j=await call('brain',{id:'abc123'});ok(j.ok&&j.d.on===false&&!globalThis.lastFire,'brain off without routine config');
env.CERVEAU_URL='https://api.anthropic.com/v1/claude_code/routines/trig_X/fire';env.CERVEAU_JETON='tok';env.CERVEAU_POUR='autre@example.com';
j=await call('brain',{id:'abc123'});ok(j.ok&&j.d.on===false&&!globalThis.lastFire,'brain refused for another account');
j=await call('hello');ok(j.d.cfg.brain==='none','hello brain none for others');
env.CERVEAU_POUR='TEST@example.com';j=await call('hello');ok(j.d.cfg.brain==='routine','hello brain routine for owner');
j=await call('brain',{id:'abc123'});ok(j.ok&&j.d.on===true&&j.d.code===200&&globalThis.lastFire.b.text==='DEMANDE abc123'&&globalThis.lastFire.h.authorization==='Bearer tok','brain fires owner routine');
j=await call('brain',{id:'../x'});ok(globalThis.lastFire.b.text.indexOf('../x')<0,'brain id sanitized');
j=await call('think',{req:{id:'r1',q:'que dois-je faire demain'}});ok(j.ok===false&&/pas encore branché/.test(j.error),'think without key refused');
env.ANTHROPIC_API_KEY='sk-test';j=await call('hello');ok(j.d.cfg.brain==='api','hello brain api when key');
j=await call('think',{req:{id:'r1',q:'réponds à Jean',hidden:'Il est en train de répondre au fil Gmail id t1.',ctx:{card:'',tasks:['Boîte | Pitch'],b:['pb = Boîte']}}});
ok(j.ok&&j.d.text.startsWith('Demain')&&j.d.actions.length===1&&j.d.actions[0].k==='reply'&&j.d.actions[0].id==='t1'&&!('lieu' in j.d.actions[0]),'think returns text and cleaned actions');
ok(globalThis.lastClaude.model==='claude-haiku-5-5'&&!globalThis.lastClaude.tools&&/Sig/.test(globalThis.lastClaude.system)&&/fil_ouvert/.test(globalThis.lastClaude.messages[0].content)&&/Bonjour é|t1/.test(globalThis.lastClaude.messages[0].content),'claude request: haiku, no tools, signature, open thread');
ok(globalThis.lastClaude.output_config&&globalThis.lastClaude.output_config.format&&globalThis.lastClaude.output_config.effort==='low','structured output + low effort');
for(const k of [...kv.keys()].filter(k=>k.startsWith('n:')))kv.set(k,'200');j=await call('think',{req:{id:'r2',q:'x'}});ok(j.ok===false&&/plafond/.test(j.error),'daily cap');
j=await call('search_threads',{query:'in:inbox'});ok(j.ok&&j.d.threads[0].messages[0].sender==='jean@x.fr'&&j.d.threads[0].messages[0].labelIds[0]==='UNREAD'&&j.d.threads[0].messages[0].snippet==="Salut 'toi",'search '+JSON.stringify(j).slice(0,200));
j=await call('get_thread',{threadId:'t1'});ok(j.ok&&j.d.messages[0].plaintextBody==='Héllo ça va ?'&&j.d.messages[0].attachments[0].filename==='a.pdf','thread body');
j=await call('create_draft',{replyToMessageId:'m1',body:'Bien le bonjour Jean,\nMerci !'});ok(j.ok&&j.d.id==='d1'&&globalThis.lastThread==='t1','draft reply');
ok(/In-Reply-To: <abc@x>/.test(lastRaw)&&/Subject: =\?UTF-8\?B\?/.test(lastRaw)&&/^To: Jean <jean@x.fr>/m.test(lastRaw),'draft headers');
const bodyB64=lastRaw.split('\r\n\r\n')[1].replace(/\r\n/g,'');ok(Buffer.from(bodyB64,'base64').toString()==='Bien le bonjour Jean,\nMerci !','draft body utf8');
j=await call('list_calendars');ok(j.ok&&j.d.calendars[0].primary,'calendars');
j=await call('list_events',{startTime:'2026-12-19T00:00:00Z',endTime:'2026-12-20T00:00:00Z'});ok(j.ok&&j.d.events.length===1&&j.d.events[0].color==='#0f0','events');
j=await call('send_reply',{messageId:'m1',body:'x'});ok(!j.ok&&/aucun code/.test(j.error),'send refused without code');
j=await call('code_state');ok(j.ok&&j.d.on&&!j.d.set&&!j.d.blocked,'code_state empty');
j=await call('set_code',{code:'12a456'});ok(!j.ok,'bad code format refused');
j=await call('set_code',{code:'123456'});ok(j.ok,'set_code');ok(!JSON.stringify([...kv.values()]).includes('123456'),'code not stored in clear');
j=await call('set_code',{code:'654321'});ok(!j.ok,'code cannot be replaced');
j=await call('check_code',{code:'000000'});ok(!j.ok&&/encore 4/.test(j.error),'wrong code counted');
j=await call('check_code',{code:'123456'});ok(j.ok,'right code resets count');
j=await call('send_reply',{messageId:'m1',body:'Merci Jean',code:'123456',draftId:'d9'});ok(j.ok&&j.d.to==='jean@x.fr'&&globalThis.sentThread==='t1'&&/^To: Jean <jean@x.fr>/m.test(globalThis.sentRaw)&&/In-Reply-To: <abc@x>/.test(globalThis.sentRaw)&&globalThis.delD===1,'send_reply sends to sender in thread and drops draft');
for(let i=0;i<5;i++)await call('check_code',{code:'999999'});j=await call('code_state');ok(j.d.blocked,'blocked after 5 wrong');
j=await call('send_reply',{messageId:'m1',body:'x',code:'123456'});ok(!j.ok&&/bloqué/.test(j.error),'blocked even with right code');
for(const k of [...kv.keys()].filter(k=>k.startsWith('e:')))kv.delete(k);
j=await call('state_set',{s:{lvl:3}});j=await call('state_get');ok(j.ok&&j.d.s.lvl===3,'state');
// token refresh after expiry
kv.delete('t:123');j=await call('list_calendars');ok(j.ok,'refresh path');ok(calls.some(c=>c[1].includes('oauth2')&&c[0]==='POST'),'refresh called');
// bad key
r=await W.fetch(new Request(u,{method:'POST',body:JSON.stringify({k:'0'.repeat(64),a:'hello'})}),env);j=await r.json();ok(j.code==='bad_key','bad key');
j=await call('logout');r=await W.fetch(new Request(u,{method:'POST',body:JSON.stringify({k,a:'hello'})}),env);j=await r.json();ok(j.code==='bad_key','logout works');

// ---------- MCP : Jarvis dans ChatGPT / Claude ----------
import crypto from 'crypto';
const B='https://jarvis.t.workers.dev';
r=await W.fetch(new Request(B+'/.well-known/oauth-protected-resource/mcp'),env);j=await r.json();ok(j.resource===B+'/mcp'&&j.authorization_servers[0]===B,'mcp resource metadata');
r=await W.fetch(new Request(B+'/.well-known/oauth-authorization-server'),env);j=await r.json();ok(j.registration_endpoint===B+'/register'&&j.code_challenge_methods_supported[0]==='S256','mcp auth server metadata');
r=await W.fetch(new Request(B+'/mcp',{method:'POST',body:'{}'}),env);ok(r.status===401&&/resource_metadata=/.test(r.headers.get('WWW-Authenticate')),'mcp 401 without token');
r=await W.fetch(new Request(B+'/register',{method:'POST',body:JSON.stringify({redirect_uris:['http://evil.com/cb']})}),env);ok(r.status===400,'register refuses http redirect');
r=await W.fetch(new Request(B+'/register',{method:'POST',body:JSON.stringify({client_name:'Claude',redirect_uris:['https://claude.ai/api/mcp/auth_callback']})}),env);j=await r.json();ok(r.status===201&&/^jc_/.test(j.client_id),'register');const cid=j.client_id;
const ver='v'.repeat(50),chal=crypto.createHash('sha256').update(ver).digest('base64url');
const au=new URL(B+'/authorize');au.search=new URLSearchParams({client_id:cid,redirect_uri:'https://claude.ai/api/mcp/auth_callback',response_type:'code',code_challenge:chal,code_challenge_method:'S256',state:'ST'});
r=await W.fetch(new Request(B+'/authorize?client_id=jc_x&redirect_uri=https://claude.ai/api/mcp/auth_callback'),env);ok(/inconnue/.test(await r.text()),'authorize unknown client');
{const a2=new URL(au);a2.searchParams.set('redirect_uri','https://evil.com/cb');r=await W.fetch(new Request(a2.toString()),env);}ok(/inconnue/.test(await r.text()),'authorize wrong redirect');
r=await W.fetch(new Request(au.toString()),env);let h=await r.text();ok(r.status===200&&/Continuer avec Google/.test(h)&&/claude\.ai/.test(h),'consent page');
const pid=/name="p" value="([0-9a-f]+)"/.exec(h)[1],tt=/name="t" value="([0-9a-f]+)"/.exec(h)[1];
let fd=new URLSearchParams({p:pid,t:'bad'});r=await W.fetch(new Request(B+'/authorize',{method:'POST',body:fd,headers:{'Content-Type':'application/x-www-form-urlencoded'}}),env);ok(/expiré/.test(await r.text()),'consent bad token');
fd=new URLSearchParams({p:pid,t:tt});r=await W.fetch(new Request(B+'/authorize',{method:'POST',body:fd,headers:{'Content-Type':'application/x-www-form-urlencoded'}}),env);
ok(r.status===302&&new URL(r.headers.get('Location')).host==='accounts.google.com','consent -> google');
const sc=r.headers.getSetCookie();const jst=sc.find(c=>c.startsWith('jst=')).split(';')[0],jmcp=sc.find(c=>c.startsWith('jmcp=')).split(';')[0];
const st2=new URL(r.headers.get('Location')).searchParams.get('state');
r=await W.fetch(new Request(B+'/callback?code=CODE&state='+st2,{headers:{Cookie:jst+'; '+jmcp}}),env);
const back=new URL(r.headers.get('Location'));ok(r.status===302&&back.origin+back.pathname==='https://claude.ai/api/mcp/auth_callback'&&back.searchParams.get('state')==='ST','callback -> client with code');
const code=back.searchParams.get('code');
const tok=async o=>{const r=await W.fetch(new Request(B+'/token',{method:'POST',body:new URLSearchParams(o),headers:{'Content-Type':'application/x-www-form-urlencoded'}}),env);return [r.status,await r.json()]};
let [s1,tj]=await tok({grant_type:'authorization_code',code,code_verifier:'w'.repeat(50),client_id:cid});ok(s1===400,'token refuses bad verifier (and burns code)');
// redo quickly for a fresh code
r=await W.fetch(new Request(au.toString()),env);h=await r.text();
fd=new URLSearchParams({p:/name="p" value="([0-9a-f]+)"/.exec(h)[1],t:/name="t" value="([0-9a-f]+)"/.exec(h)[1]});r=await W.fetch(new Request(B+'/authorize',{method:'POST',body:fd,headers:{'Content-Type':'application/x-www-form-urlencoded'}}),env);
const sc2=r.headers.getSetCookie();r=await W.fetch(new Request(B+'/callback?code=CODE&state='+new URL(r.headers.get('Location')).searchParams.get('state'),{headers:{Cookie:sc2.map(c=>c.split(';')[0]).join('; ')}}),env);
const code2=new URL(r.headers.get('Location')).searchParams.get('code');
[s1,tj]=await tok({grant_type:'authorization_code',code:code2,code_verifier:ver,client_id:cid,redirect_uri:'https://claude.ai/api/mcp/auth_callback'});ok(s1===200&&/^[0-9a-f]{64}$/.test(tj.access_token)&&tj.refresh_token,'token issued');
[s1]=await tok({grant_type:'authorization_code',code:code2,code_verifier:ver});ok(s1===400,'code single use');
ok(!JSON.stringify([...kv.keys()]).includes(tj.access_token),'access token stored hashed');
let [s2,tj2]=await tok({grant_type:'refresh_token',refresh_token:tj.refresh_token,client_id:cid});ok(s2===200&&tj2.access_token!==tj.access_token,'refresh rotates');
[s2]=await tok({grant_type:'refresh_token',refresh_token:tj.refresh_token});ok(s2===400,'old refresh refused');
const AT=tj2.access_token;
const rpc=async(method,params,id=1)=>{const r=await W.fetch(new Request(B+'/mcp',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id,method,params}),headers:{Authorization:'Bearer '+AT,'Content-Type':'application/json'}}),env);return r.status===202?null:r.json()};
j=await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'t',version:'1'}});ok(j.result.protocolVersion==='2025-06-18'&&j.result.capabilities.tools,'mcp initialize');
r=await W.fetch(new Request(B+'/mcp',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'}),headers:{Authorization:'Bearer '+AT}}),env);ok(r.status===202,'mcp notification 202');
j=await rpc('tools/list');ok(j.result.tools.length===7,'mcp tools/list');
kv.set('g:123',JSON.stringify({bn:{pb:'Ma Boîte'},tasks:[{id:'a1',t:'Envoyer devis',h:'pb',done:0}]}));
j=await rpc('tools/call',{name:'jarvis_journee',arguments:{}});const jr=j.result.structuredContent;
ok(!j.result.isError&&jr.agenda.length===1&&jr.mails[0].id==='t1'&&jr.taches[0].immeuble==='Ma Boîte'&&jr.immeubles.some(x=>/Ma Boîte/.test(x)),'mcp journee '+JSON.stringify(jr).slice(0,160));
j=await rpc('tools/call',{name:'jarvis_ajouter_tache',arguments:{texte:'Relancer Jean',immeuble:'ma boîte',echeance:'2026-12-22'}});ok(j.result.structuredContent.ajoutee&&JSON.parse(kv.get('g:123')).tasks[1].due==='2026-12-22','mcp add task');
j=await rpc('tools/call',{name:'jarvis_ajouter_tache',arguments:{texte:'x',immeuble:'zzz'}});ok(j.result.isError,'mcp add task unknown building');
j=await rpc('tools/call',{name:'jarvis_terminer_tache',arguments:{id:'a1'}});ok(j.result.structuredContent.faite&&JSON.parse(kv.get('g:123')).tasks[0].done>0,'mcp done task');
j=await rpc('tools/call',{name:'jarvis_lire_fil',arguments:{id:'t1'}});ok(j.result.structuredContent.messages[0].texte==='Héllo ça va ?','mcp read thread');
globalThis.lastRaw='';j=await rpc('tools/call',{name:'jarvis_brouillon_reponse',arguments:{id:'t1',texte:'Merci Jean'}});ok(j.result.structuredContent.envoye===false&&/In-Reply-To/.test(globalThis.lastRaw),'mcp draft only');
j=await rpc('tools/call',{name:'jarvis_creneau',arguments:{titre:'Café',debut:'2026-12-21T10:00',fin:'2026-12-21T11:00'}});ok(j.result.structuredContent.cree&&globalThis.lastEv.start.dateTime==='2026-12-21T09:00:00.000Z','mcp event in Paris time');
j=await rpc('tools/call',{name:'jarvis_creneau',arguments:{titre:'Été',debut:'2026-07-01T10:00',fin:'2026-07-01T11:00'}});ok(globalThis.lastEv.start.dateTime==='2026-07-01T08:00:00.000Z','mcp event summer time');
j=await rpc('tools/call',{name:'send_reply',arguments:{}});ok(j.error,'mcp no hidden tools');
r=await W.fetch(new Request(B+'/mcp',{method:'POST',body:'{}',headers:{Authorization:'Bearer '+tj.access_token}}),env);ok(r.status===200||r.status===401,'old access token still valid until expiry (accepted)');
