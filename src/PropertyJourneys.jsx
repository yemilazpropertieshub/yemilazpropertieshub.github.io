import React, { useEffect, useState } from 'react';
import { CalendarDays, Check, RefreshCw, Search, Route, ChevronDown, ArrowRight, ClipboardList } from 'lucide-react';
import './journeys.css';

const stages = ['contact','viewing','offer','agreement','payment','handover','complete','closed'];
const labels = {contact:'First contact',viewing:'Viewing',offer:'Offer / negotiation',agreement:'Agreement',payment:'Payment',handover:'Handover',complete:'Completed',closed:'Closed'};
const tasks = {
  rent: ['Viewing completed','Move-in costs itemised','Deposit terms recorded','Agreement reviewed','Payment receipt checked','Keys and condition recorded'],
  sale: ['Viewing completed','Offer reviewed','Ownership documents reviewed','Agreement reviewed','Payment evidence checked','Handover recorded']
};

export function ViewingReschedule({request,onSave}) {
  const format = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  };
  const [date,setDate] = useState(()=>format(request.requested_at));
  const [editing,setEditing] = useState(false);
  return editing ? <form onSubmit={e=>{e.preventDefault();onSave(request,date);setEditing(false);}}>
    <label>New viewing time<input type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/></label>
    <button className="secondary-button">Save time</button>
    <button type="button" className="text-button" onClick={()=>{setDate(format(request.requested_at));setEditing(false);}}>Cancel</button>
  </form> : <button className="secondary-button" onClick={()=>setEditing(true)}>Reschedule</button>;
}

export function LeaseTimeline({tenants,onNavigate}) {
  const today = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
  const horizon = new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10);
  const upcoming = tenants.filter(t=>t.lease_end && t.status !== 'expired' && t.lease_end <= horizon)
    .sort((a,b)=>a.lease_end.localeCompare(b.lease_end));
  return <section className="panel journey-panel">
    <div className="panel-heading"><div><span className="eyebrow">LEASE MANAGEMENT</span><h2>Renewal timeline</h2><p>Review expired leases and those ending within 30 days.</p></div>
      <button className="secondary-button" onClick={()=>onNavigate('Rent schedule')}>Rent schedule</button></div>
    {upcoming.length ? upcoming.map(t=><article className="journey-card" key={t.id}>
      <b>{t.full_name}</b><p>Lease ends {t.lease_end} · {t.lease_end < today ? 'Past end date' : 'Due for review'}</p>
      <button className="secondary-button" onClick={()=>onNavigate('Tenants')}>Review tenant record</button>
    </article>) : <p>No upcoming lease reviews in this period.</p>}
  </section>;
}

export function ShortStayCalendar({client}) {
  const [rows,setRows] = useState([]);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function refresh() {
    if(!client) return;
    const {data,error} = await client.rpc('my_short_stay_calendar');
    if(error) setMessage('Calendar unavailable. Apply the short-stay calendar migration.');
    else setRows(data || []);
  }
  useEffect(()=>{refresh();},[client]);
  async function change(id,status) {
    setBusy(true); setMessage('');
    const {error} = await client.rpc('update_short_stay_status',{p_id:id,p_status:status});
    setBusy(false);
    if(error) setMessage(error.message); else {setMessage('Stay status updated.'); await refresh();}
  }
  return <section className="panel journey-panel">
    <div className="panel-heading"><div><span className="eyebrow">SHORT-STAY HOSTING</span><h2>Short-stay calendar</h2><p>Review dates and confirm requests. Confirmed stays block overlapping dates.</p></div><button className="secondary-button" onClick={refresh}>Refresh</button></div>
    {message && <p role="status">{message}</p>}
    {rows.length ? rows.map(row=><article className="journey-card" key={row.enquiry_id}>
      <b>{row.property_name} · {row.guest_name}</b><p>{row.check_in} to {row.check_out} · {row.guests} guests · {row.status}</p>
      <div className="row-actions">
        {row.status==='requested' && <button className="primary-button" disabled={busy} onClick={()=>change(row.enquiry_id,'confirmed')}>Confirm stay</button>}
        {['requested','confirmed'].includes(row.status) && <button className="secondary-button" disabled={busy} onClick={()=>change(row.enquiry_id,'cancelled')}>Cancel request</button>}
        {row.status==='confirmed' && row.check_out<=new Date().toISOString().slice(0,10) && <button className="secondary-button" disabled={busy} onClick={()=>change(row.enquiry_id,'completed')}>Complete stay</button>}
      </div>
    </article>) : <p>No calendar requests yet. Earlier enquiries remain in the existing inbox.</p>}
  </section>;
}

function JourneyCard({journey,client,onSaved}) {
  const [draft,setDraft] = useState(journey);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const update = (key,value) => setDraft(d => ({...d,[key]:value}));
  const checks = tasks[journey.listing_type] || tasks.rent;
  const completed = checks.filter(task=>journey.checklist?.[task]).length;
  async function save(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    const {error} = await client.rpc('save_property_journey',{
      p_id:journey.enquiry_id,p_stage:draft.stage,
      p_offer:draft.offer_amount === '' || draft.offer_amount == null ? null : Number(draft.offer_amount),
      p_action:draft.next_action || '',p_due:draft.due_date || null,p_checklist:draft.checklist || {}
    });
    setBusy(false);
    if(error) setMessage(error.message); else {setMessage('Journey saved.');onSaved();}
  }
  return <details className="journey-card journey-record">
    <summary><span className="journey-record-icon"><Route size={20}/></span><span className="journey-record-title"><b>{journey.property_name}</b><small>{journey.listing_type === 'sale' ? 'Purchase' : 'Rent / lease'}{journey.due_date ? ' · Follow-up '+journey.due_date : ''}</small></span><span className="journey-badge">{labels[journey.stage]}</span><ChevronDown className="journey-chevron" size={18}/></summary>
    <div className="journey-progress"><span>Journey progress</span><div className="journey-progress-track">{stages.slice(0,6).map((stage,i)=><i key={stage} className={journey.stage !== 'closed' && i <= stages.indexOf(journey.stage) ? 'is-complete' : ''} title={labels[stage]}/>)}</div><small>{completed} of {checks.length} review items checked</small></div>
    <form onSubmit={save}>
      <div className="form-row">
        <label>Journey stage<select value={draft.stage} onChange={e=>update('stage',e.target.value)}>{stages.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
        <label>Offer amount (₦)<input type="number" min="0" step="0.01" value={draft.offer_amount ?? ''} onChange={e=>update('offer_amount',e.target.value)}/></label>
      </div>
      <div className="form-row">
        <label>Next action<input maxLength={500} value={draft.next_action || ''} onChange={e=>update('next_action',e.target.value)}/></label>
        <label>Follow-up date<input type="date" value={draft.due_date || ''} onChange={e=>update('due_date',e.target.value)}/></label>
      </div>
      <fieldset><legend>Review checklist</legend>{(tasks[journey.listing_type] || tasks.rent).map(task=><label className="journey-check" key={task}><input type="checkbox" checked={!!draft.checklist?.[task]} onChange={e=>update('checklist',{...draft.checklist,[task]:e.target.checked})}/>{task}</label>)}</fieldset>
      <div className="journey-form-actions"><button className="primary-button" disabled={busy}><Check size={15}/> {busy ? 'Saving…' : 'Save journey'}</button>
      {!['complete','closed'].includes(draft.stage) && <button type="button" className="secondary-button" onClick={()=>update('stage',stages[stages.indexOf(draft.stage)+1])}>Advance stage <ArrowRight size={15}/></button>}</div>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}

export default function PropertyJourneys({client}) {
  const [rows,setRows] = useState([]);
  const [error,setError] = useState('');
  const [filter,setFilter] = useState('all');
  const [query,setQuery] = useState('');
  const [sort,setSort] = useState('recent');
  const [loading,setLoading] = useState(true);
  const [refreshing,setRefreshing] = useState(false);
  async function refresh() {
    if(!client) {setLoading(false);setError('Property service connection unavailable.');return;}
    setRefreshing(true);
    try {
      const {data,error} = await client.rpc('my_property_journeys');
      if(error) setError('Journey tracker unavailable. Check the database migration.');
      else {setRows(data || []);setError('');}
    } catch {setError('Could not load journeys. Please try again.');}
    finally {setLoading(false);setRefreshing(false);}
  }
  useEffect(()=>{refresh();},[client]);
  const today = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
  const active = row=>!['complete','closed'].includes(row.stage);
  const due = row=>active(row) && row.due_date && row.due_date <= today;
  const metrics = [['all','All journeys',rows.length],['active','In progress',rows.filter(active).length],['due','Follow-ups due',rows.filter(due).length],['complete','Completed',rows.filter(r=>r.stage==='complete').length]];
  const visible = rows.filter(row=>{
    const matchesStage = filter === 'all' || filter === 'active' && active(row) || filter === 'due' && due(row) || row.stage === filter;
    return matchesStage && [row.property_name,labels[row.stage],row.next_action].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  }).sort((a,b)=>sort === 'name' ? (a.property_name || '').localeCompare(b.property_name || '') : sort === 'due' ? (a.due_date || '9999').localeCompare(b.due_date || '9999') : 0);
  return <section className="panel journey-panel property-journeys">
    <div className="journey-hero"><span className="journey-hero-icon"><Route size={25}/></span><div><span className="eyebrow">PROPERTY OPERATIONS</span><h2>Property journeys</h2><p>Manage enquiries from first contact through agreement, payment and handover.</p></div><button className="secondary-button" disabled={refreshing} onClick={refresh}><RefreshCw size={16}/> {refreshing ? 'Refreshing' : 'Refresh'}</button></div>
    <div className="journey-metrics">{metrics.map(([key,label,count])=><button type="button" key={key} className={filter===key ? 'is-selected' : ''} aria-pressed={filter===key} onClick={()=>setFilter(key)}><small>{label}</small><b>{count}</b></button>)}</div>
    <div className="journey-controls">
      <label>Search journeys<span className="journey-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Property or next action"/></span></label>
      <label>Stage<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All journeys</option><option value="active">In progress</option><option value="due">Follow-ups due</option>{stages.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
      <label>Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">Newest enquiries</option><option value="name">Property name</option><option value="due">Follow-up date</option></select></label>
    </div>
    {error && <p role="status" className="journey-error">{error}</p>}
    <div className="journey-list-heading"><h3>Journey register</h3><small>{visible.length} {visible.length===1 ? 'record' : 'records'}</small></div>
    {loading ? <p role="status">Loading journeys…</p> : visible.length ? <div className="journey-list">{visible.map(row=><JourneyCard key={row.enquiry_id} journey={row} client={client} onSaved={refresh}/>)}</div> :
      <div className="journey-empty"><ClipboardList size={28}/><h3>{rows.length ? 'No matching journeys' : 'No journeys yet'}</h3><p>{rows.length ? 'Try a different stage or search term.' : 'Listing enquiries will appear here when they are received.'}</p>{(filter!=='all' || query) && <button className="secondary-button" onClick={()=>{setFilter('all');setQuery('');}}>Clear filters</button>}</div>}
    <small className="journey-note">Checklist updates are private property notes. Payment and booking records remain in their existing workflows.</small>
  </section>;
}
