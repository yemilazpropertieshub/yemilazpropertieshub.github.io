import React,{useEffect,useState} from 'react';
import { Activity, CalendarDays, Smartphone, ShieldCheck, Database, Mail, CreditCard, Bell, Users, Server, Clock, RefreshCw } from 'lucide-react';

export function ReminderSettings({client,profile}) {
 const [enabled,setEnabled]=useState(!!profile?.scheduled_email_reminders),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>setEnabled(!!profile?.scheduled_email_reminders),[profile?.scheduled_email_reminders]);
 async function save(){setBusy(true);const {error}=await client.from('landlord_profiles').update({scheduled_email_reminders:enabled}).eq('user_id',profile.user_id);setBusy(false);setMessage(error?error.message:'Reminder preference saved. Scheduled delivery requires the server job to be configured.');}
 return <section className="panel upgrade-panel"><h2><CalendarDays size={20}/> Scheduled email reminders</h2><p>Opt in to rent reminders three days before payment and lease reminders within 30 days of expiry.</p>
 <label className="checkbox-row"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Enable tenant reminder emails</label>
 <button type="button" className="secondary-button" disabled={busy||!profile?.user_id} onClick={save}>Save reminder preference</button>{message&&<p role="status">{message}</p>}</section>;
}

export function RentCheckout({client,tenant}) {
 const [charges,setCharges]=useState([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [receipts,setReceipts]=useState([]);
 const [online,setOnline]=useState(false);
 useEffect(()=>{if(tenant?.id)client.rpc('my_online_rent_options').then(({data})=>setOnline(!!data?.find(r=>r.tenant_id===tenant.id)?.online_enabled));},[client,tenant?.id]);

 useEffect(()=>{client.auth.getUser().then(({data})=>{if(data.user)client.from('rent_payment_intents').select('reference').eq('tenant_user_id',data.user.id).eq('status','paid').not('settlement_code','is',null).then(({data})=>setReceipts(data||[]));});},[client]);
 async function receipt(ref){try{const base=import.meta.env.VITE_DOCUMENT_API_URL?.replace(/\/$/,'');const {data}=await client.auth.getSession();const r=await fetch(base+'/api/settlements/receipt/'+ref,{headers:{Authorization:'Bearer '+data.session?.access_token}});if(!r.ok)throw Error();const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download='receipt-'+ref+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setMessage('Receipt unavailable.');}}

 useEffect(()=>{if(!tenant)return;client.from('service_charges').select('id,description,amount,due_date,category,status').eq('tenant_id',tenant.id).eq('status','unpaid').then(({data,error})=>{if(error)setMessage(error.message);else setCharges((data||[]).filter(c=>c.category?.toLowerCase()==='rent'));});},[client,tenant?.id]);
 async function report(id,note){const {error}=await client.rpc('report_offline_payment',{p_charge:id,p_note:note});setMessage(error?error.message:'Offline payment reported. Your landlord must confirm receipt.');}
 async function pay(id){
  const url=import.meta.env.VITE_BILLING_API_URL||import.meta.env.VITE_DOCUMENT_API_URL;
  if(!url){setMessage('Payment service is not configured.');return;}
  setBusy(true);
  try{const {data}=await client.auth.getSession();const response=await fetch(url.replace(/\/$/,'')+'/api/rent/initialize',{method:'POST',headers:{Authorization:'Bearer '+data.session?.access_token,'Content-Type':'application/json'},body:JSON.stringify({charge_id:id})});const result=await response.json();if(!response.ok)throw Error(result.error||'Checkout unavailable');window.location.assign(result.authorization_url);}
  catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 return <section className="panel upgrade-panel"><h2>Rent checkout</h2><p>Pay your landlord using the method you both agree on. {online?'Paystack is also available. Online payments are verified automatically.':'For offline payment, contact your landlord to arrange payment and confirmation.'}</p>
 {charges.map(c=><div className="upgrade-record" key={c.id}><b>{c.description}</b><p>₦{Number(c.amount).toLocaleString('en-NG')} · {c.due_date||'No due date'}</p><details><summary>Report an offline payment</summary><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);report(c.id,f.get('note'));}}><label>Payment reference or agreed details<input name="note" required minLength={3} maxLength={500}/></label><button className="secondary-button">Submit for confirmation</button></form></details>{online&&<button className="primary-button"  disabled={busy} onClick={()=>pay(c.id)}>Open Paystack checkout</button>}</div>)}
 {receipts.map(r=><button key={r.reference} className="secondary-button" onClick={()=>receipt(r.reference)}>Download paid rent receipt</button>)}{!charges.length&&<p>No eligible unpaid rent shown.</p>}{message&&<p role="status">{message}</p>}</section>;
}

export function PlatformHealth({client}) {
 const [result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function check(){setBusy(true);setError('');try{
  const url=import.meta.env.VITE_DOCUMENT_API_URL;if(!url)throw Error('Document service URL is missing.');
  const {data}=await client.auth.getSession();const response=await fetch(url.replace(/\/$/,'')+'/api/operations/health',{headers:{Authorization:'Bearer '+data.session?.access_token}});if(!response.ok)throw Error('Health check unavailable or access denied.');setResult(await response.json());
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 useEffect(()=>{
  let active=true;
  async function monitor(){
   if(document.visibilityState!=='visible')return;
   const url=import.meta.env.VITE_DOCUMENT_API_URL;if(!url||!client)return;
   try{
    const {data}=await client.auth.getSession();if(!data.session)return;
    const r=await fetch(url.replace(/\/$/,'')+'/api/operations/health',{headers:{Authorization:'Bearer '+data.session.access_token}});
    if(!r.ok)throw Error('Health monitoring is unavailable.');
    const dataResult=await r.json();
    if(active){setResult(dataResult);setError(dataResult.database!=='reachable'?'Database connectivity needs attention.':'');}
   }catch(e){if(active)setError(e.message);}
  }
  monitor();const timer=setInterval(monitor,60000);
  return()=>{active=false;clearInterval(timer);};
 },[client]);
 const cards=result?[
  {label:'Backend service',value:result.backend,good:result.backend==='online',icon:Server},
  {label:'Database',value:result.database,good:result.database==='reachable',icon:Database},
  {label:'Email delivery',value:result.emailConfigured===true?'Configured':'Not configured',good:result.emailConfigured===true,icon:Mail},
  {label:'Paystack',value:result.paystackMode,good:result.paystackMode==='live'||result.paystackMode==='test',icon:CreditCard},
  {label:'Verified sessions · 24h',value:result.verifiedSessionsLast24h,icon:Users},
  {label:'Failed reminder jobs',value:result.failedReminderJobs,good:result.failedReminderJobs===0,icon:Bell}
 ]:[];
 return <section className="panel upgrade-panel health-panel">
 <div className="health-heading"><div className="health-mark"><Activity size={24}/></div><div><span className="eyebrow">PLATFORM OPERATIONS</span><h2>Service health</h2></div></div>
 <p>Monitor service availability and integration settings across your workspace.</p>
 <button className="secondary-button health-refresh" disabled={busy} onClick={check}><RefreshCw size={16}/>{busy?'Checking…':'Run health check'}</button>
 {error&&<p role="alert" className="health-error">{error}</p>}
 {result&&<><div className="health-grid">{cards.map(({label,value,good,icon:Icon})=><article className="health-card" key={label}>
 <div className="health-card-top"><Icon size={19}/>{typeof good==='boolean'&&<span className={'health-badge '+(good?'ok':'attention')}>{good?'Ready':'Review'}</span>}</div>
 <span className="health-label">{label}</span><strong>{String(value??'Unknown')}</strong></article>)}</div>
 <p className="health-time"><Clock size={15}/> Last checked {result.checkedAt?new Date(result.checkedAt).toLocaleString():'Unknown'}</p>
 <small>Configuration checks do not confirm payment delivery or email receipt.</small></>}
 </section>;
}

export function InstallWorkspace(){
 const [prompt,setPrompt]=useState(null);
 useEffect(()=>{const handler=e=>{e.preventDefault();setPrompt(e);};window.addEventListener('beforeinstallprompt',handler);return()=>window.removeEventListener('beforeinstallprompt',handler);},[]);
 return <section className="panel upgrade-panel"><h2><Smartphone size={20}/> Mobile workspace</h2><p>Use the responsive workspace on your phone. On iPhone, open Safari’s Share menu and choose Add to Home Screen.</p>
 {prompt&&<button className="secondary-button" onClick={async()=>{await prompt.prompt();setPrompt(null);}}>Install workspace</button>}</section>;
}
