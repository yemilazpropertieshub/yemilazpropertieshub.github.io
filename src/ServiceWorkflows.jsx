import React,{useEffect,useState} from 'react';
import { Activity, CalendarDays, Smartphone, ShieldCheck } from 'lucide-react';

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
 useEffect(()=>{if(!tenant)return;client.from('service_charges').select('id,description,amount,due_date,category,status').eq('tenant_id',tenant.id).eq('status','unpaid').then(({data,error})=>{if(error)setMessage(error.message);else setCharges((data||[]).filter(c=>c.category?.toLowerCase()==='rent'));});},[client,tenant?.id]);
 async function pay(id){
  const url=import.meta.env.VITE_BILLING_API_URL||import.meta.env.VITE_DOCUMENT_API_URL;
  if(!url){setMessage('Payment service is not configured.');return;}
  setBusy(true);
  try{const {data}=await client.auth.getSession();const response=await fetch(url.replace(/\/$/,'')+'/api/rent/initialize',{method:'POST',headers:{Authorization:'Bearer '+data.session?.access_token,'Content-Type':'application/json'},body:JSON.stringify({charge_id:id})});const result=await response.json();if(!response.ok)throw Error(result.error||'Checkout unavailable');window.location.assign(result.authorization_url);}
  catch(error){setMessage(error.message);}finally{setBusy(false);}
 }
 return <section className="panel upgrade-panel"><h2>Rent checkout</h2><p>Paystack test checkout. Payments are recorded after server verification.</p>
 {charges.map(c=><div className="upgrade-record" key={c.id}><b>{c.description}</b><p>₦{Number(c.amount).toLocaleString('en-NG')} · {c.due_date||'No due date'}</p><button className="primary-button" disabled={busy} onClick={()=>pay(c.id)}>Open test checkout</button></div>)}
 {!charges.length&&<p>No eligible unpaid rent shown.</p>}{message&&<p role="status">{message}</p>}</section>;
}

export function PlatformHealth({client}) {
 const [result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function check(){setBusy(true);setError('');try{
  const url=import.meta.env.VITE_DOCUMENT_API_URL;if(!url)throw Error('Document service URL is missing.');
  const {data}=await client.auth.getSession();const response=await fetch(url.replace(/\/$/,'')+'/api/operations/health',{headers:{Authorization:'Bearer '+data.session?.access_token}});if(!response.ok)throw Error('Health check unavailable or access denied.');setResult(await response.json());
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section className="panel upgrade-panel"><span className="eyebrow">PLATFORM OPERATIONS</span><h2><Activity size={20}/> Service health</h2><p>Check the document service, database connectivity and integration configuration.</p><button className="secondary-button" disabled={busy} onClick={check}>{busy?'Checking…':'Run health check'}</button>
 {error&&<p role="alert">{error}</p>}{result&&<dl>{Object.entries(result).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>}</section>;
}

export function InstallWorkspace(){
 const [prompt,setPrompt]=useState(null);
 useEffect(()=>{const handler=e=>{e.preventDefault();setPrompt(e);};window.addEventListener('beforeinstallprompt',handler);return()=>window.removeEventListener('beforeinstallprompt',handler);},[]);
 return <section className="panel upgrade-panel"><h2><Smartphone size={20}/> Mobile workspace</h2><p>Use the responsive workspace on your phone. On iPhone, open Safari’s Share menu and choose Add to Home Screen.</p>
 {prompt&&<button className="secondary-button" onClick={async()=>{await prompt.prompt();setPrompt(null);}}>Install workspace</button>}</section>;
}
