import React,{useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {Search,LifeBuoy,Settings,ShieldCheck,Grid2X2,ArrowUp,X} from 'lucide-react';
import {askConfirmation} from './WorkspaceSafety';

const articles=[
 ['Getting started','Choose your account type at registration. Landlord-linked roles use the email recorded by the property manager.'],
 ['Payments and receipts','Arrange offline payments directly with the other party. Where enabled, online payments are verified through Paystack.'],
 ['Account security','Use account security to sign out other sessions. Enable multi-factor authentication in account settings when available.'],
 ['Property documents','Open your property workspace to manage documents and share permitted tenant packets.']
];
export function WorkspaceTools({client}){
 const [quickOpen,setQuickOpen]=useState(false);
 const [navTarget,setNavTarget]=useState(null);
 useEffect(()=>{
  const update=()=>setNavTarget(document.querySelector('.bottom-navigation-inner'));
  const observer=new MutationObserver(update);
  observer.observe(document.getElementById('root'),{childList:true,subtree:true});
  update();return()=>observer.disconnect();
 },[]);

 const [searchOpen,setSearchOpen]=useState(false),[query,setQuery]=useState(''),[results,setResults]=useState([]),[loading,setLoading]=useState(false);
 const [tools,setTools]=useState(false),[user,setUser]=useState(null),[prefs,setPrefs]=useState({notification_email:true,notification_in_app:true,categories:['payments','tenancy','messages','system']});
 const [adminTickets,setAdminTickets]=useState([]);
 const [message,setMessage]=useState(''),[tickets,setTickets]=useState([]),[events,setEvents]=useState([]),[tab,setTab]=useState('help');
 useEffect(()=>{if(!client)return;client.auth.getSession().then(({data})=>setUser(data.session?.user||null));const {data}=client.auth.onAuthStateChange((_,s)=>setUser(s?.user||null));return()=>data.subscription.unsubscribe();},[client]);
 useEffect(()=>{
  if(!searchOpen||query.trim().length<2){setResults([]);setLoading(false);return;}
  let cancelled=false;const timer=setTimeout(async()=>{
   setLoading(true);const q=query.trim().replace(/[%_,()]/g,' ').trim();
   const links=[...document.querySelectorAll('.nav-link,.portal-section-navigation button,.portal-section-navigation a')].map(el=>({label:el.textContent.trim(),action:()=>el.click()})).filter(x=>x.label.toLowerCase().includes(q.toLowerCase()));
   const records=[];
   if(client&&user&&q){
    for(const [table,label,field] of [['properties','Property','name'],['tenants','Tenant','full_name'],['service_charges','Payment','description'],['property_documents','Document','title']]){
     const {data}=await client.from(table).select('id,'+field).eq('owner_id',user.id).ilike(field,'%'+q+'%').limit(5);
     for(const row of data||[])records.push({label:label+' · '+row[field],action:()=>{const names={Property:'Properties',Tenant:'Tenants',Payment:'Payments & charges',Document:'Documents'};const target=[...document.querySelectorAll('.nav-link')].find(el=>el.textContent.trim().includes(names[label]));target?.click();window.dispatchEvent(new CustomEvent('workspace-notice',{detail:'Opened '+label.toLowerCase()+' section. Search for the record there.'}));}});
    }
   }
   if(!cancelled){setResults([...links,...records].slice(0,18));setLoading(false);}
  },250);return()=>{cancelled=true;clearTimeout(timer);};
 },[query,searchOpen,client,user]);
 useEffect(()=>{function key(e){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSearchOpen(v=>!v);}if(e.key==='Escape'){setSearchOpen(false);setTools(false);setQuickOpen(false);}}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
 async function loadTools(){
  setTools(true);setMessage('');
  if(!client||!user)return;
  const [p,t,e]=await Promise.all([client.from('workspace_preferences').select('*').eq('user_id',user.id).maybeSingle(),client.from('workspace_support_tickets').select('*').eq('user_id',user.id).order('created_at',{ascending:false}),client.from('account_access_events').select('created_at,event').eq('user_id',user.id).order('created_at',{ascending:false}).limit(10)]);
  if(p.data)setPrefs(p.data);setTickets(t.data||[]);setEvents(e.data||[]);
  const {data:isAdmin}=await client.rpc('is_platform_admin');
  if(isAdmin){const all=await client.from('workspace_support_tickets').select('*').order('created_at',{ascending:false}).limit(100);setAdminTickets(all.data||[]);}
 }
 async function savePrefs(){const {error}=await client.from('workspace_preferences').upsert({...prefs,user_id:user.id,updated_at:new Date().toISOString()});setMessage(error?error.message:'Preferences saved.');}
 async function ticket(e){e.preventDefault();const form=e.currentTarget;const f=new FormData(form);const {data,error}=await client.rpc('create_support_ticket',{p_subject:f.get('subject'),p_description:f.get('description')});setMessage(error?error.message:'Support request submitted.');if(!error){form.reset();const r=await client.from('workspace_support_tickets').select('*').eq('user_id',user.id).order('created_at',{ascending:false});setTickets(r.data||[]);}}
 return <><div className="workspace-tool-launchers">
 <div className="desktop-tool-launchers"><button onClick={()=>setSearchOpen(true)} aria-label="Search workspace"><Search size={18}/></button><button onClick={loadTools} aria-label="Help and preferences"><LifeBuoy size={18}/></button></div>
 <div className={"mobile-quick-tools"+(navTarget?" has-navigation":"")}>
 {quickOpen&&<div className="quick-tool-menu" id="quick-tool-menu">
 <button onClick={()=>{setQuickOpen(false);setSearchOpen(true);}}><Search size={18}/> Search workspace</button>
 <button onClick={()=>{setQuickOpen(false);loadTools();}}><LifeBuoy size={18}/> Help &amp; preferences</button>
 {<button onClick={()=>{setQuickOpen(false);window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}}><ArrowUp size={18}/> Back to top</button>}
 </div>}
 <button className="quick-tool-toggle" aria-expanded={quickOpen} onClick={()=>setQuickOpen(v=>!v)}>{quickOpen?<X size={19}/>:<Grid2X2 size={19}/>} {quickOpen?'Close':'Quick tools'}</button>
 </div></div>
 {navTarget&&createPortal(<div className="navigation-quick-tools">
 <button type="button" aria-expanded={quickOpen} onClick={()=>setQuickOpen(v=>!v)}>{quickOpen?<X size={20}/>:<Grid2X2 size={20}/>}<span>Tools</span></button>
 {quickOpen&&<div className="quick-tool-menu">
 <button onClick={()=>{setQuickOpen(false);setSearchOpen(true);}}><Search size={18}/> Search workspace</button>
 <button onClick={()=>{setQuickOpen(false);loadTools();}}><LifeBuoy size={18}/> Help &amp; preferences</button>
 <button onClick={()=>{setQuickOpen(false);window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}}><ArrowUp size={18}/> Back to top</button>
 </div>}
 </div>,navTarget)}
 {(searchOpen||tools)&&<div className="signout-overlay" onMouseDown={e=>{if(e.target===e.currentTarget){setSearchOpen(false);setTools(false);}}}><section className="signout-dialog workspace-tools-dialog" role="dialog" aria-modal="true" aria-label={searchOpen?'Workspace search':'Help and preferences'}>
 <button className="tools-close" onClick={()=>{setSearchOpen(false);setTools(false);}} aria-label="Close">×</button>
 {searchOpen?<><span className="eyebrow">WORKSPACE SEARCH</span><h2>Search your workspace</h2><input autoFocus placeholder="Search sections or records" value={query} onChange={e=>setQuery(e.target.value)}/><div className="tools-results">{loading&&<p>Searching…</p>}{results.map((r,i)=><button key={i} onClick={()=>{setSearchOpen(false);r.action();}}>{r.label}</button>)}{query.length>=2&&!loading&&!results.length&&<p>No matches found.</p>}</div></>:<>
 <span className="eyebrow">WORKSPACE SETTINGS</span><h2>Help and preferences</h2><div className="tools-tabs">{[['help','Help'],['preferences','Notifications'],['security','Security']].map(([k,l])=><button key={k} aria-pressed={tab===k} onClick={()=>setTab(k)}>{l}</button>)}</div>
 {tab==='help'&&<><input placeholder="Search help articles" value={query} onChange={e=>setQuery(e.target.value)}/>{articles.filter(a=>a.join(' ').toLowerCase().includes(query.toLowerCase())).map(([title,body])=><details key={title}><summary>{title}</summary><p>{body}</p></details>)}
 {user&&<><form data-draft="support-ticket" onSubmit={ticket}><h3>Contact support</h3><label>Subject<input name="subject" required minLength={4} maxLength={160}/></label><label>Details<textarea name="description" required minLength={10} maxLength={4000}/></label><button>Submit ticket</button></form>{tickets.map(t=><p key={t.id}>{t.subject} · {t.status}</p>)}</>}</>}
 {tab==='preferences'&&(user?<><label><input type="checkbox" checked={prefs.notification_email} onChange={e=>setPrefs({...prefs,notification_email:e.target.checked})}/> Email alerts</label><label><input type="checkbox" checked={prefs.notification_in_app} onChange={e=>setPrefs({...prefs,notification_in_app:e.target.checked})}/> In-app alerts</label>{['payments','tenancy','messages','system'].map(c=><label key={c}><input type="checkbox" checked={prefs.categories.includes(c)} onChange={e=>setPrefs({...prefs,categories:e.target.checked?[...prefs.categories,c]:prefs.categories.filter(x=>x!==c)})}/> {c}</label>)}<button onClick={savePrefs}>Save preferences</button><small>Preferences are stored for future notification delivery integration.</small></>:<p>Sign in to manage preferences.</p>)}
 {tab==='security'&&(user?<><h3><ShieldCheck size={16}/> Recent verified activity</h3>{events.map((e,i)=><p key={i}>{new Date(e.created_at).toLocaleString()}</p>)}<button onClick={async()=>{if(await askConfirmation({title:'Sign out other sessions?',message:'Other sessions will expire after their access tokens expire.',confirmLabel:'Sign out others'})){const {error}=await client.auth.signOut({scope:'others'});setMessage(error?'Could not sign out other sessions.':'Other sessions revoked.');}}}>Sign out other sessions</button></>:<p>Sign in to view activity.</p>)}
 {adminTickets.length>0&&<section><h3>Platform support queue</h3>{adminTickets.map(t=><article key={t.id}><b>{t.subject}</b><p>{t.description}</p><select value={t.status} aria-label={'Status for '+t.subject} onChange={async e=>{const status=e.target.value;const {error}=await client.rpc('review_support_ticket',{p_id:t.id,p_status:status});if(error)setMessage(error.message);else setAdminTickets(old=>old.map(x=>x.id===t.id?{...x,status}:x));}}>{['open','reviewing','resolved'].map(v=><option key={v}>{v}</option>)}</select></article>)}</section>}
 {message&&<p role="status">{message}</p>}</>}
 </section></div>}</>;
}
