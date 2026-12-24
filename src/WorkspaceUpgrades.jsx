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

export function TenantOnboarding({tenants=[],payments=[],client,onNavigate}) {
 const [signed,setSigned]=useState(null),[error,setError]=useState(''),[filter,setFilter]=useState('all'),[query,setQuery]=useState('');
 useEffect(()=>{if(!client)return;let active=true;
  client.from('tenancy_signatures').select('tenant_id,document_type,document_version,signer_role').then(({data,error})=>{if(active){setSigned(data||[]);setError(error?.message||'');}});
  return ()=>{active=false;};
 },[client,tenants]);
 const records=tenants.map(t=>{
  const all=(signed||[]).filter(s=>s.tenant_id===t.id&&s.document_type==='tenancy_agreement');
  const latest=Math.max(0,...all.map(s=>Number(s.document_version)||0));
  const signatures=all.filter(s=>Number(s.document_version)===latest);
  const known=!!client&&signed!==null&&!error;
  const steps=[['Contact email',!!t.email,'Tenants'],['Property assigned',!!t.property_id,'Tenants'],['Landlord signature',known?signatures.some(s=>s.signer_role==='landlord'):null,'Documents & signatures'],['Tenant signature',known?signatures.some(s=>s.signer_role==='tenant'):null,'Documents & signatures'],['Payment recorded',payments.some(p=>p.tenant_id===t.id&&p.status==='paid'),'Payments & charges']];
  const complete=steps.filter(s=>s[1]===true).length;
  return {tenant:t,steps,complete,ready:complete===steps.length};
 });
 const completed=records.filter(r=>r.ready).length;
 const visible=records.filter(r=>(filter==='all'||(filter==='complete'?r.ready:!r.ready))&&String(r.tenant.full_name||'').toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="panel upgrade-panel onboarding-panel">
  <header className="onboarding-heading"><span className="onboarding-icon"><ClipboardList size={24}/></span><div><span className="eyebrow">TENANCY OPERATIONS</span><h2>Tenant onboarding</h2><p>Track the steps recorded for each tenancy.</p></div></header>
  <div className="onboarding-stats"><div><strong>{records.length}</strong><span>Total tenancies</span></div><div><strong>{records.length-completed}</strong><span>Needs review</span></div><div><strong>{completed}</strong><span>Complete</span></div></div>
  <div className="onboarding-filters"><label>Find a tenant<input type="search" placeholder="Search tenant name" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <label>Show<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All tenancies</option><option value="pending">Needs review</option><option value="complete">Complete</option></select></label></div>
  {error&&<p role="alert">Signature status is unavailable. Refresh to try again.</p>}
  {visible.map(({tenant:t,steps,complete,ready})=><details className="upgrade-record onboarding-record" key={t.id}>
   <summary><span className="onboarding-avatar" aria-hidden="true">{String(t.full_name||'T').trim().slice(0,1).toUpperCase()}</span><span className="onboarding-record-info"><b>{t.full_name||'Tenant'}</b><small>{complete} of {steps.length} steps recorded</small><span className="onboarding-meter" aria-hidden="true"><i style={{width:complete/steps.length*100+'%'}}/></span></span><span className={'onboarding-badge '+(ready?'complete':'pending')}>{ready?'Complete':'Review'}</span><span className="onboarding-chevron" aria-hidden="true">⌄</span></summary>
   <div className="onboarding-steps">{steps.map(([label,done,target])=><button type="button" className="upgrade-step" key={label} onClick={()=>onNavigate(target)}>{done===true?<CheckCircle2 size={18}/>:<Circle size={18}/>}<span>{label}<small>{done===null?'Status unavailable':done?'Recorded':'Not recorded'}</small></span><ArrowRight size={16}/></button>)}</div>
  </details>)}
  {!visible.length&&<p className="onboarding-empty">{records.length?'No matching tenancies.':'Add a tenant to begin.'}</p>}
 </section>;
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
