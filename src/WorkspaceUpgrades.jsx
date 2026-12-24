import React,{useEffect,useState} from 'react';
import { CheckCircle2, Circle, ClipboardList, History, ArrowRight } from 'lucide-react';
import './workspace-upgrades.css';

export function DocumentVersions({client}) {
 const [rows,setRows]=useState([]),[error,setError]=useState(''),[open,setOpen]=useState(false),[query,setQuery]=useState('');
 useEffect(()=>{if(!open||!client)return;let active=true;
  client.from('landlord_document_versions').select('*').order('created_at',{ascending:false}).limit(100).then(({data,error})=>{if(active){setRows(data||[]);setError(error?.message||'');}});
  return ()=>{active=false;};
 },[open,client]);
 const filtered=rows.filter(r=>(r.document_key+' '+r.content).toLowerCase().includes(query.toLowerCase()));
 return <section className="panel upgrade-panel"><button type="button" className="upgrade-toggle" onClick={()=>setOpen(!open)} aria-expanded={open}><History size={19}/> Document version history</button>
 {open&&<><p>Previous saved custom wording, with the date it was saved. Up to 100 recent versions.</p><input aria-label="Search document versions" placeholder="Search versions" value={query} onChange={e=>setQuery(e.target.value)}/>{error&&<p role="alert">{error}</p>}
 {filtered.map(r=><details className="upgrade-record" key={r.id}><summary>{r.document_key} · {new Date(r.created_at).toLocaleString()}</summary><pre className="document-snapshot">{r.content}</pre></details>)}{!filtered.length&&!error&&<p>No matching versions yet.</p>}</>}</section>;
}

export function TenantOnboarding({tenants,payments,client,onNavigate}) {
 const [signed,setSigned]=useState(null),[error,setError]=useState('');
 useEffect(()=>{if(!client)return;let active=true;
  client.from('tenancy_signatures').select('tenant_id,document_type,document_version,signer_role').then(({data,error})=>{if(active){setSigned(data||[]);setError(error?.message||'');}});
  return ()=>{active=false;};
 },[client,tenants]);
 return <section className="panel upgrade-panel"><span className="eyebrow">TENANCY OPERATIONS</span><h2><ClipboardList size={20}/> Tenant onboarding</h2><p>Review the recorded steps for each tenancy.</p>
 {error&&<p role="alert">Signature status unavailable.</p>}
 {tenants.map(t=>{const all=(signed||[]).filter(s=>s.tenant_id===t.id&&s.document_type==='tenancy_agreement'); const latest=Math.max(0,...all.map(s=>s.document_version)); const signatures=all.filter(s=>s.document_version===latest);
 const steps=[['Contact email',!!t.email,'Tenants'],['Property assigned',!!t.property_id,'Tenants'],['Landlord signature',signatures.some(s=>s.signer_role==='landlord'),'Documents & signatures'],['Tenant signature',signatures.some(s=>s.signer_role==='tenant'),'Documents & signatures'],['Payment recorded',payments.some(p=>p.tenant_id===t.id&&p.status==='paid'),'Payments & charges']];
 return <details className="upgrade-record" key={t.id}><summary>{t.full_name} · {steps.filter(s=>s[1]).length}/{steps.length} recorded</summary>
 {steps.map(([label,done,target])=><button type="button" className="upgrade-step" key={label} onClick={()=>onNavigate(target)}>{done?<CheckCircle2 size={16}/>:<Circle size={16}/>}<span>{label}</span><ArrowRight size={14}/></button>)}</details>;
 })}{!tenants.length&&<p>Add a tenant to begin.</p>}</section>;
}
export function DeliverySummary({client}) {
 const [rows,setRows]=useState(null),[error,setError]=useState('');
 useEffect(()=>{if(!client)return;let active=true;
  client.from('tenant_packet_deliveries').select('status,provider_status').order('created_at',{ascending:false}).limit(250).then(({data,error})=>{
   if(active){setRows(data||[]);setError(error?.message||'');}
  });
  return ()=>{active=false;};
 },[client]);
 const counts=[['Delivered',r=>r.provider_status==='delivered'],['Bounced / complained',r=>['bounced','complained'].includes(r.provider_status)],['Failed to send',r=>r.status==='failed'],['Awaiting confirmation',r=>r.status!=='failed'&&['unknown','delivery_delayed',null].includes(r.provider_status)]];
 return <section className="panel upgrade-panel"><span className="eyebrow">DELIVERY OVERVIEW</span><h2>Document email activity</h2>
 <p>Latest 250 attempts. Provider events require the Resend webhook.</p>
 {error?<p role="alert">{error}</p>:rows===null?<p>Loading…</p>:<div className="delivery-summary">{counts.map(([label,test])=><div key={label}><strong>{rows.filter(test).length}</strong><span>{label}</span></div>)}</div>}</section>;
}
