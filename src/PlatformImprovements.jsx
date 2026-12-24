import { sameCity, sameState, matchesPropertyType, matchesIntendedUse } from './propertyCatalog';
import React, { useEffect, useState } from 'react';
import { CalendarDays, FileText, RefreshCw } from 'lucide-react';

export function LeadPipeline({client,onNavigate}) {
  const [leads,setLeads]=useState([]);
  const [error,setError]=useState('');
  const [filter,setFilter]=useState('all');
  const [busy,setBusy]=useState(false);
  async function refresh() {
    if(!client)return;
    const {data,error}=await client.rpc('my_lead_pipeline');
    if(error)setError('Lead follow-up is unavailable. Check the database migration.'); else {setLeads(data||[]);setError('');}
  }
  useEffect(()=>{refresh();},[client]);
  async function update(lead,status,date) {
    setBusy(true);
    const {error}=await client.rpc('set_lead_followup',{p_source:lead.source,p_id:lead.lead_id,p_status:status,p_date:date||null});
    setBusy(false);
    if(error)setError(error.message);else await refresh();
  }
  const statuses=['new','contacted','viewing','converted','closed'];
  const visible=leads.filter(l=>filter==='all'||l.status===filter);
  const due=leads.filter(l=>l.next_followup && l.next_followup<=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10) && !['converted','closed'].includes(l.status)).length;
  return <section className="panel lead-pipeline" id="lead-pipeline">
    <div className="panel-heading"><div><span className="eyebrow">LEAD MANAGEMENT</span><h2>Enquiry pipeline</h2><p>Track your listing enquiries and opted-in property requests privately.</p></div><button className="secondary-button" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div>
    {error && <p role="status">{error}</p>}
    <div className="lead-stages">{statuses.map(s=><button key={s} aria-pressed={filter===s} onClick={()=>setFilter(filter===s?'all':s)}><span>{s}</span><b>{leads.filter(l=>l.status===s).length}</b></button>)}</div>
    <p><CalendarDays size={15}/> {due} follow-ups due</p>
    <label>Filter stage <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All stages</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
    {visible.length ? visible.slice(0,50).map(l=><article className="lead-row" key={l.source+l.lead_id}>
      <div><b><FileText size={15}/> {l.label}</b><small>{l.source==='listing'?'Listing enquiry':'Property request'} · {new Date(l.received_at).toLocaleDateString('en-NG')}</small></div>
      <label>Stage<select disabled={busy} value={l.status} onChange={e=>update(l,e.target.value,l.next_followup)}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Follow-up date<input type="date" disabled={busy} value={l.next_followup||''} onChange={e=>update(l,l.status,e.target.value)}/></label>
      <button className="secondary-button" onClick={()=>onNavigate(l.source==='listing'?'Enquiries':'Property requests')}>Open inbox</button>
    </article>) : <p>No leads in this stage.</p>}
  </section>;
}

export function PropertyDiscovery({properties,onOpen}) {
  const [recent,setRecent]=useState(()=>{try{return JSON.parse(localStorage.getItem('yemilaz-recent')||'[]')}catch{return []}});
  useEffect(()=>{
    const update=()=>{try{setRecent(JSON.parse(localStorage.getItem('yemilaz-recent')||'[]'))}catch{}};
    window.addEventListener('yemilaz:recent',update);return()=>window.removeEventListener('yemilaz:recent',update);
  },[]);
  const viewed=recent.map(id=>properties.find(p=>p.id===id)).filter(Boolean).slice(0,4);
  const favorite=(()=>{try{return JSON.parse(localStorage.getItem('yemilaz-favourites')||'[]').map(id=>properties.find(p=>p.id===id)).filter(Boolean)}catch{return []}})();
  const reference=viewed[0]||favorite[0];
  const score=p=>reference?(p.city&&p.city===reference.city?3:0)+(p.property_type===reference.property_type?2:0)+(p.listing_type===reference.listing_type?1:0):0;
  const suggestions=reference?[...properties].filter(p=>p.id!==reference.id && p.status==='available' && score(p)>0).sort((a,b)=>score(b)-score(a)).slice(0,4):[];
  const group=(title,items)=>items.length>0&&<div><h3>{title}</h3><div className="discovery-items">{items.map(p=><button key={p.id} onClick={()=>onOpen(p)}><b>{p.name}</b><small>{[p.city,p.state,p.property_type].filter(Boolean).join(' · ')}</small></button>)}</div></div>;
  if(!viewed.length&&!suggestions.length)return null;
  return <section className="property-discovery"><span className="public-eyebrow">YOUR BROWSING</span><h2>Continue exploring</h2>
    {group('Recently viewed on this device',viewed)}{group('Similar to your recent activity',suggestions)}
  </section>;
}
export function rememberProperty(id) {
  try { const old=JSON.parse(localStorage.getItem('yemilaz-recent')||'[]');localStorage.setItem('yemilaz-recent',JSON.stringify([id,...old.filter(x=>x!==id)].slice(0,12)));window.dispatchEvent(new Event('yemilaz:recent')); } catch {}
}
export function TrustSnapshot({client}) {
  const [metrics,setMetrics]=useState([]);
  const [error,setError]=useState('');
  async function refresh(){
    if(!client)return;
    const result=await client.rpc('platform_trust_snapshot');
    if(result.error)setError('Trust summary unavailable. Check administrator access and the database migration.');
    else {setMetrics(result.data||[]);setError('');}
  }
  useEffect(()=>{refresh();},[client]);
  return <section className="panel lead-pipeline"><div className="panel-heading"><div><span className="eyebrow">PLATFORM SAFETY</span><h2>Trust and safety</h2><p>Review queues requiring administrator attention.</p></div><button className="secondary-button" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div>
    {error&&<p role="status">{error}</p>}<div className="lead-stages">{metrics.map(m=><div className="trust-count" key={m.metric}><span>{m.metric}</span><b>{m.total}</b></div>)}</div>
  </section>;
}
export function SavedSearchUpdates({properties,onApply,onChange}) {
  const [searches,setSearches]=useState(()=>{try{const x=JSON.parse(localStorage.getItem('yemilaz-saved-searches')||'[]');return Array.isArray(x)?x:[]}catch{return []}});
  const [checked,setChecked]=useState(()=>{try{return JSON.parse(localStorage.getItem('yemilaz-search-checks')||'{}')}catch{return {};}});
  const key=s=>JSON.stringify(s.filters);
  const match=(p,f)=>matchesIntendedUse(p,f.intended_use)&&(!f.country||sameCity(p.country || "Nigeria",f.country))&&(!f.state||sameState(p.state,f.state))&&(!f.city||sameCity(p.city,f.city))&&(!f.listing_type||p.listing_type===f.listing_type)&&matchesPropertyType(p.property_type,f.property_type)&&(!f.min||Number(p.price)>=Number(f.min))&&(!f.max||Number(p.price)<=Number(f.max));
  function toggle(s) {
    const next={...checked,[key(s)]:checked[key(s)]?null:new Date().toISOString()};
    setChecked(next);try{localStorage.setItem('yemilaz-search-checks',JSON.stringify(next))}catch{}
  }
  function remove(s) {
    const next=searches.filter(x=>x.savedAt!==s.savedAt || key(x)!==key(s));setSearches(next);onChange?.(next);
    try{localStorage.setItem('yemilaz-saved-searches',JSON.stringify(next))}catch{}
  }
  if(!searches.length)return null;
  return <details className="saved-search-updates"><summary>Saved search updates</summary>
    <p>Choose searches to check for new matching listings when you return on this device.</p>
    {searches.map(s=>{
      const since=checked[key(s)];
      const count=since?properties.filter(p=>match(p,s.filters)&&p.created_at&&new Date(p.created_at)>new Date(since)).length:0;
      return <article key={s.savedAt || key(s)}><b>{s.name}</b><span>{since?count+' new matches since enabled':'Updates off'}</span>
        <div className="rm-actions"><button className="secondary-button" onClick={()=>onApply(s.filters)}>Open search</button>
        <button className="secondary-button" aria-pressed={!!since} onClick={()=>toggle(s)}>{since?'Turn off updates':'Enable updates'}</button>
        <button className="secondary-button" onClick={()=>remove(s)}>Remove</button></div></article>;
    })}
  </details>;
}
