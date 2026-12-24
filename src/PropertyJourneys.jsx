import React, { useEffect, useState } from 'react';
import { CalendarDays, Check, RefreshCw } from 'lucide-react';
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
    <div className="panel-heading"><div><span className="eyebrow">HOST WORKSPACE</span><h2>Short-stay calendar</h2><p>Review dates and confirm requests. Confirmed stays block overlapping dates.</p></div><button className="secondary-button" onClick={refresh}>Refresh</button></div>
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
  return <details className="journey-card">
    <summary><span><b>{journey.property_name}</b><small>{journey.listing_type === 'sale' ? 'Purchase' : 'Rent / lease'} · {labels[journey.stage]}</small></span><span className="journey-badge">{labels[journey.stage]}</span></summary>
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
      <button className="primary-button" disabled={busy}><Check size={15}/> Save journey</button>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}

export default function PropertyJourneys({client}) {
  const [rows,setRows] = useState([]);
  const [error,setError] = useState('');
  const [filter,setFilter] = useState('all');
  const [loading,setLoading] = useState(true);
  async function refresh() {
    if(!client) {setLoading(false);return;}
    const {data,error} = await client.rpc('my_property_journeys');
    if(error) setError('Journey tracker unavailable. Check the database migration.');
    else {setRows(data || []);setError('');}
    setLoading(false);
  }
  useEffect(()=>{refresh();},[client]);
  const today = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
  const active = row=>!['complete','closed'].includes(row.stage);
  const visible = rows.filter(row=>filter === 'all' || filter === 'due' && active(row) && row.due_date && row.due_date <= today || row.stage === filter);
  return <section className="panel journey-panel">
    <div className="panel-heading"><div><span className="eyebrow">PROPERTY OPERATIONS</span><h2>Property journeys</h2><p>Track listing enquiries through offers, agreements, payment and handover.</p></div><button className="secondary-button" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div>
    <p><CalendarDays size={15}/> {rows.filter(r=>active(r)&&r.due_date&&r.due_date<=today).length} follow-ups due</p>
    <label>Filter stage<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All journeys</option><option value="due">Follow-ups due</option>{stages.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
    {error && <p role="status">{error}</p>}
    {loading ? <p>Loading journeys…</p> : visible.length ? visible.map(row=><JourneyCard key={row.enquiry_id} journey={row} client={client} onSaved={refresh}/>) : <p>No journeys match this view.</p>}
    <small>Checklist updates are private workspace notes. Payment and booking records remain in their existing workflows.</small>
  </section>;
}
