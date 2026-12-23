import React, { useEffect, useState } from 'react';
import { FileText, RefreshCw } from 'lucide-react';

export default function WantedRequestInbox({ client, mode = 'staff' }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState('');
  const [email, setEmail] = useState('');
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  async function load() {
    if (!client) { setLoading(false); return; }
    setLoading(true);
    const { data, error } = await client.rpc('list_wanted_request_inbox');
    setRows(data || []); setNotice(error ? 'Request inbox is unavailable. Check the database migration and access permissions.' : '');
    setLoading(false);
  }
  useEffect(() => { load(); }, [client]);
  async function open(id) {
    setSelected(id); setEmail(''); setHistory([]);
    const { data, error } = await client.rpc('wanted_request_history', { p_request_id: id });
    if (error) setNotice('Could not load activity history.'); else setHistory(data || []);
  }
  async function change(id, status) {
    setBusy(true);
    const { error } = await client.rpc('update_wanted_request_status', { p_request_id: id, p_status: status });
    setBusy(false);
    if (error) { setNotice(error.message); return; }
    await load(); await open(id);
  }
  async function assign(event, id) {
    event.preventDefault(); setBusy(true);
    const { error } = await client.rpc('assign_wanted_request', { p_request_id: id, p_staff_email: email.trim() });
    setBusy(false);
    if (error) { setNotice(error.message); return; }
    await load(); await open(id);
  }
  return <section className="panel wanted-inbox" id="staff-wanted-requests">
    <div className="panel-heading"><div><span className="eyebrow">PRIVATE REQUESTS</span><h2>{mode === 'admin' ? 'Property request inbox' : 'Assigned property requests'}</h2><p>{mode === 'admin' ? 'Review visitor requests and assign a verified staff member.' : 'Only requests assigned to your staff account appear here.'}</p></div>
    <button className="secondary-button" type="button" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
    {notice && <p role="status" className="setup-note">{notice}</p>}
    {loading ? <p>Loading requests…</p> : !rows.length ? <p>No requests available.</p> : <div className="wanted-inbox-list">{rows.map(row => <article key={row.id}>
      <div className="wanted-inbox-title"><FileText size={18}/><div><b>{row.property_type} · {row.listing_type === 'sale' ? 'Buy' : 'Rent'}</b><small>{[row.city,row.state,row.country].filter(Boolean).join(', ')} · {new Date(row.created_at).toLocaleDateString('en-NG')}</small></div><span>{row.status || 'New'}</span></div>
      <button type="button" className="secondary-button" onClick={() => selected === row.id ? setSelected('') : open(row.id)}>{selected === row.id ? 'Hide details' : 'View request'}</button>
      {selected === row.id && <div className="wanted-inbox-detail"><p><b>{row.requester_name}</b> · <a href={'mailto:' + row.requester_email}>{row.requester_email}</a> · <a href={'tel:' + row.requester_phone}>{row.requester_phone}</a></p>
        <p>Budget {row.budget == null ? 'Flexible' : '₦' + Number(row.budget).toLocaleString('en-NG')}{row.bedrooms != null ? ' · Bedrooms ' + row.bedrooms : ''}{row.land_size ? ' · ' + row.land_size : ''}</p>
        <p>{row.details}</p>
        {mode === 'admin' && <form onSubmit={event => assign(event,row.id)}><label>Verified staff account email<input type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="staff@example.com"/></label><button className="primary-button" disabled={busy}>Assign request</button></form>}
        {row.staff_user_id && <div className="row-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => change(row.id,'contacted')}>Mark contacted</button><button type="button" className="secondary-button" disabled={busy} onClick={() => change(row.id,'closed')}>Close request</button></div>}
        <h3>Activity</h3>{history.length ? <ul>{history.map((entry,index) => <li key={index}>{entry.action} · {new Date(entry.created_at).toLocaleString('en-NG')}</li>)}</ul> : <p>No assignment activity yet.</p>}
      </div>}
    </article>)}</div>}
  </section>;
}
