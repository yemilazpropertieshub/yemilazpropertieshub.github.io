import { cityOptions, nigeriaStates } from './propertyCatalog';
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BedDouble, Check, HeartHandshake, Home, MapPin, MessageCircle, Search, ShieldCheck, ShieldAlert, Users, X } from 'lucide-react';
import './roommates.css';
import { useRoomTools, RoomExtrasCard, RoomExtrasEditor, RoomViewings, roomRpc } from './RoomTools';

const blank = { display_name:'', city:'', state:'', budget_min:'', budget_max:'', move_date:'', preferences:'', introduction:'', visible:false };
const money = n => '₦' + Number(n || 0).toLocaleString('en-NG');
const rpc = async (client, name, args = {}) => {
  if (!client) throw new Error('Service unavailable. Please try again later.');
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};

export default function RoommateFinder({ client, auth, onSignIn, onBack, isAdmin = false }) {
  const [tab,setTab] = useState(()=>{
    const saved=history.state?.roomView;
    const allowed=['browse','safety',...(auth?['inbox','viewings']:[]),...(isAdmin?['reports']:[])];
    const tabLink=new URLSearchParams(location.search).get('tab');
    if(!saved && allowed.includes(tabLink))return tabLink;
    return saved?.user===(auth?.id||null)&&allowed.includes(saved.tab)?saved.tab:'browse';
  });
  useEffect(()=>{
    const save=()=>history.replaceState({...history.state,roomView:{tab,user:auth?.id||null}},'');
    window.addEventListener('pagehide',save);
    return ()=>window.removeEventListener('pagehide',save);
  },[tab,auth?.id]);
  const [kind,setKind] = useState(() => new URLSearchParams(window.location.search).get('kind') === 'seeker' ? 'seeker' : 'all');
  const [query,setQuery] = useState('');
  const [budget,setBudget] = useState('');
  const [posts,setPosts] = useState([]);
  const [mine,setMine] = useState([]);
  const [messages,setMessages] = useState([]);
  const [blocked,setBlocked] = useState([]);
  const [reports,setReports] = useState([]);
  const [editKind,setEditKind] = useState('seeker');
  const [draft,setDraft] = useState(blank);
  const [dialog,setDialog] = useState(null);
  const [feedback,setFeedback] = useState('');
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [available,setAvailable] = useState(true);
  const tools = useRoomTools(client,auth);
  tools.client=client;
  const [savedOnly,setSavedOnly]=useState(false);
  const load = useCallback(async () => {
    try {
      const list = await rpc(client,'browse_roommate_posts');
      setPosts(list || []); setAvailable(true);
      if (auth) {
        const [own,inbox,blocks] = await Promise.all(['my_roommate_posts','my_roommate_messages','my_blocked_roommates'].map(n => rpc(client,n)));
        setMine(own || []); setMessages(inbox || []); setBlocked(blocks || []);
      }
      if (isAdmin) setReports(await rpc(client,'open_roommate_reports') || []);
    } catch (e) { setAvailable(false); setFeedback('Roommate Finder is temporarily unavailable. Please try again later.'); }
    finally { setLoading(false); }
  },[client,auth,isAdmin]);
  useEffect(() => { load(); },[load]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!auth || loading || !available || url.searchParams.get('action') !== 'advertise') return;
    setEditKind('room'); setDraft({ ...blank, ...(mine.find(p => p.kind === 'room') || {}) }); setTab('edit');
    url.searchParams.delete('action'); window.history.replaceState({}, '', url);
  }, [auth, loading, available, mine]);
  function edit(k) {
    setEditKind(k); setDraft({ ...blank, ...(mine.find(p => p.kind === k) || {}) });
    setTab('edit'); setFeedback('');
  }
  async function run(action,success) {
    setBusy(true); setFeedback('');
    try { await action(); setDialog(null); setFeedback(success); await load(); await tools.refresh(); }
    catch(e) { setFeedback(e.message); }
    finally { setBusy(false); }
  }
  function save(e) {
    e.preventDefault();
    run(() => rpc(client,'save_roommate_post',{p_kind:editKind,p_name:draft.display_name,p_city:draft.city,p_state:draft.state,p_min:Number(draft.budget_min),p_max:Number(draft.budget_max),p_date:draft.move_date || null,p_preferences:draft.preferences,p_intro:draft.introduction,p_visible:draft.visible}),'Your changes have been saved.');
  }
  function submitDialog(e) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    if (dialog.type === 'viewing') { const date=new Date(f.get('view_time')); if(!Number.isNaN(date.getTime())) run(()=>roomRpc(client,'request_roommate_viewing',{p_post:dialog.id,p_time:date.toISOString()}),'Viewing requested.'); return; }
    if (dialog.type === 'message') run(() => rpc(client,'send_roommate_message',{p_post:dialog.id,p_body:f.get('body')}),'Private message sent.');
    if (dialog.type === 'reply') run(() => rpc(client,'reply_roommate_message',{p_message:dialog.id,p_body:f.get('body')}),'Reply sent.');
    if (dialog.type === 'report') run(() => rpc(client,'report_roommate_post',{p_post:dialog.id,p_reason:f.get('reason'),p_details:f.get('body')}),'Report submitted for review.');
    if (dialog.type === 'block') run(() => rpc(client,'block_roommate',{p_post:dialog.id}),'Member blocked.');
  }
  const update = (key,value) => setDraft(d => ({...d,[key]:value}));
  const visible = posts.filter(p => (!savedOnly || tools.extras[p.id]?.favourite) && (kind === 'all' || p.kind === kind) && (!query.trim() || [p.city,p.state,p.display_name,p.preferences].join(' ').toLowerCase().includes(query.trim().toLowerCase())) && (!budget || (p.budget_min <= Number(budget) && p.budget_max >= Number(budget))));
  const ownProfile = mine.find(p => p.kind === 'seeker');
  const matchScore = p => {
    if (!ownProfile || p.is_mine) return 0;
    let score = p.kind === 'room' ? 2 : 0;
    if (p.city.toLowerCase() === ownProfile.city.toLowerCase()) score += 4;
    else if (p.state.toLowerCase() === ownProfile.state.toLowerCase()) score += 2;
    if (p.budget_min <= ownProfile.budget_max && p.budget_max >= ownProfile.budget_min) score += 3;
    if (p.move_date && ownProfile.move_date) {
      const days=Math.abs(new Date(p.move_date)-new Date(ownProfile.move_date))/86400000;
      if(days<=14) score+=2; else if(days<=30) score+=1;
    }
    const tags=value=>String(value||'').toLowerCase().split(/[,;·]/).map(t=>t.trim()).filter(Boolean);
    if(tags(p.preferences).some(t=>tags(ownProfile.preferences).includes(t))) score+=2;
    return score;
  };
  visible.sort((a,b) => matchScore(b) - matchScore(a));
  const ownTab = k => { if (!auth) { if (k === 'room') { const url = new URL(window.location.href); url.searchParams.set('action', 'advertise'); window.history.replaceState({}, '', url); } onSignIn(); } else edit(k); };
  return <div className="roommate-page">
    <header className="roommate-header"><button className="rm-back" onClick={onBack}><ArrowLeft size={17}/> Website home</button><span>Yemilaz Properties</span></header>
    <main className="rm-main">
      <div className="rm-hero"><span className="rm-kicker"><Users size={16}/> COMMUNITY LIVING</span><h1>Roommate Finder</h1><p>Find a compatible housemate or advertise a room in a shared home.</p><div className="rm-actions"><button className="rm-primary" onClick={() => {setTab('browse');setKind('seeker');}}><Users size={17}/> Find a roommate</button><button className="rm-light" onClick={() => ownTab('room')}><BedDouble size={17}/> Advertise a room</button></div></div>
      <nav className="rm-tabs" aria-label="Roommate sections">
        <button className={tab==='browse'?'active':''} onClick={() => setTab('browse')}><Search size={16}/> Browse</button>
        <button className={tab==='edit'?'active':''} onClick={() => ownTab('seeker')}><Home size={16}/> My profiles</button>
        <button className={tab==='inbox'?'active':''} onClick={() => auth ? (setTab('inbox'),roomRpc(client,'mark_roommate_read').then(()=>tools.refresh()).catch(()=>{})) : onSignIn()}><MessageCircle size={16}/> Inbox {tools.unread>0 && <span>({tools.unread})</span>}</button>
        <button className={tab==='viewings'?'active':''} onClick={()=>auth ? setTab('viewings') : onSignIn()}>Viewings</button>
        <button className={tab==='safety'?'active':''} onClick={() => setTab('safety')}><ShieldCheck size={16}/> Safety</button>
        {isAdmin && <button className={tab==='reports'?'active':''} onClick={() => setTab('reports')}><ShieldAlert size={16}/> Reports</button>}
      </nav>
      {feedback && <p className="rm-feedback" role="status">{feedback}</p>}
      {tab==='browse' && <section><div className="rm-heading"><div><h2>Explore the community</h2><p>Search public profiles and available rooms by area and budget.</p></div><button className="rm-outline" onClick={() => ownTab('seeker')}>Create a profile <ArrowRight size={15}/></button></div>
        <div className="rm-actions"><button className="rm-outline" aria-pressed={savedOnly} onClick={()=>auth ? setSavedOnly(!savedOnly) : onSignIn()}>{savedOnly ? 'Show all posts' : 'Saved favourites'}</button></div>
        <div className="rm-filters"><label>Show<select value={kind} onChange={e => setKind(e.target.value)}><option value="all">All posts</option><option value="seeker">Roommates</option><option value="room">Rooms</option></select></label><label>Location<input value={query} onChange={e => setQuery(e.target.value)} placeholder="City or state"/></label><label>Monthly budget (₦)<input type="number" min="0" value={budget} onChange={e => setBudget(e.target.value)} placeholder="Any amount"/></label></div>
        {loading ? <p>Loading community posts…</p> : !available ? <p>Posts are currently unavailable.</p> : !visible.length ? <div className="rm-empty"><Users size={24}/><h3>No matching posts yet</h3><p>Try another location or create the first profile in your area.</p></div> : <div className="rm-grid">{visible.map(p => <article className="rm-card" key={p.id}><span className="rm-tag">{p.kind==='room'?<BedDouble size={15}/>:<Users size={15}/>} {p.kind==='room'?'Room available':'Looking for a roommate'}</span>{matchScore(p) >= 7 && <span className="rm-tag"><HeartHandshake size={15}/> Suggested match · {matchScore(p)} points</span>}<RoomExtrasCard post={p} tools={tools} auth={auth} run={run} onView={post=>auth ? setDialog({type:'viewing',id:post.id,name:post.display_name}) : onSignIn()}/><h3>{p.display_name}</h3><p className="rm-location"><MapPin size={15}/> {p.city}, {p.state}</p><b>{money(p.budget_min)} – {money(p.budget_max)} / month</b>{p.move_date && <p>Move date {p.move_date}</p>}<p>{p.introduction}</p>{p.preferences && <p><b>Preferences</b> · {p.preferences}</p>}{p.is_mine ? <button className="rm-outline" onClick={() => edit(p.kind)}>Edit my post</button> : <div className="rm-card-actions"><button className="rm-primary" onClick={() => auth ? setDialog({type:'message',id:p.id,name:p.display_name}) : onSignIn()}><MessageCircle size={15}/> Message</button><button className="rm-outline" onClick={() => auth ? setDialog({type:'report',id:p.id,name:p.display_name}) : onSignIn()}>Report</button><button className="rm-outline" onClick={() => auth ? setDialog({type:'block',id:p.id,name:p.display_name}) : onSignIn()}>Block</button></div>}</article>)}</div>}
      </section>}
      {tab==='edit' && <section className="rm-panel"><h2>My roommate profiles</h2><p>You can maintain both a roommate profile and a room advert alongside your existing account roles.</p><div className="rm-actions"><button className={editKind==='seeker'?'rm-primary':'rm-outline'} onClick={() => edit('seeker')}><Users size={16}/> Roommate profile</button><button className={editKind==='room'?'rm-primary':'rm-outline'} onClick={() => edit('room')}><BedDouble size={16}/> Room advert</button></div>
        <form className="rm-form" onSubmit={save}><datalist id="roommate-city-options">{cityOptions().map(city => <option key={city} value={city}/>)}</datalist><datalist id="roommate-state-options">{nigeriaStates.map(state => <option key={state} value={state}/>)}</datalist><div className="rm-fields"><label>Public display name<input required minLength={2} maxLength={80} value={draft.display_name} onChange={e=>update('display_name',e.target.value)}/></label><label>City<input required minLength={2} maxLength={80} list="roommate-city-options" value={draft.city} onChange={e=>update('city',e.target.value)}/></label><label>State<input required minLength={2} maxLength={80} list="roommate-state-options" value={draft.state} onChange={e=>update('state',e.target.value)}/></label><label>Move date<input type="date" value={draft.move_date || ''} onChange={e=>update('move_date',e.target.value)}/></label><label>Minimum monthly budget (₦)<input required type="number" min="0" max="2000000000" value={draft.budget_min} onChange={e=>update('budget_min',e.target.value)}/></label><label>Maximum monthly budget (₦)<input required type="number" min={draft.budget_min || 0} max="2000000000" value={draft.budget_max} onChange={e=>update('budget_max',e.target.value)}/></label></div>
        <label>Lifestyle or room preferences<input maxLength={160} placeholder="Quiet home, shared kitchen, furnished…" value={draft.preferences} onChange={e=>update('preferences',e.target.value)}/></label><label>Introduction<textarea required minLength={20} maxLength={1200} rows={5} value={draft.introduction} onChange={e=>update('introduction',e.target.value)} placeholder="Describe your needs or the room. Leave out phone numbers and exact addresses."/></label>
        <label className="rm-check"><input type="checkbox" checked={draft.visible} onChange={e=>update('visible',e.target.checked)}/> Show this post publicly</label><button className="rm-primary" disabled={busy}><Check size={16}/> Save profile</button></form>
        {editKind==='room' && <RoomExtrasEditor key={mine.find(p=>p.kind==='room')?.updated_at || 'new'} client={client} auth={auth} post={mine.find(p=>p.kind==='room')} tools={tools} onNotice={setFeedback}/>}</section>}
      {tab==='viewings' && <RoomViewings tools={tools} client={client} run={run}/>}
      {tab==='inbox' && <section><h2>Private inbox</h2><p>Messages are visible only to the participants.</p>{!messages.length ? <div className="rm-empty">No messages yet.</div> : messages.map(m=><article className="rm-panel rm-message" key={m.id}><b>{m.is_mine?'You':m.peer_name}</b><small>{new Date(m.created_at).toLocaleString()}</small><p>{m.body}</p><button className="rm-outline" onClick={()=>setDialog({type:'reply',id:m.id,name:m.peer_name})}>Reply</button></article>)}</section>}
      {tab==='safety' && <section className="rm-panel"><h2>Stay safe</h2><p>Keep contact details and exact addresses private until you are comfortable. Confirm the property and terms independently before paying.</p><h3>Blocked members</h3>{blocked.length ? blocked.map(b=><div className="rm-blocked" key={b.post_id}>{b.display_name}<button className="rm-outline" onClick={()=>run(()=>rpc(client,'unblock_roommate',{p_post:b.post_id}),'Member unblocked.')}>Unblock</button></div>) : <p>No blocked members.</p>}</section>}
      {tab==='reports' && isAdmin && <section className="rm-panel"><h2>Reported posts</h2>{reports.length ? reports.map(r=><article key={r.id}><b>{r.reason}</b><p>{r.details}</p><small>{new Date(r.created_at).toLocaleString()} · {r.post_id}</small>{r.post_id && <button className="rm-outline" disabled={busy} onClick={()=>run(()=>rpc(client,'resolve_roommate_report',{p_report:r.id,p_action:'hidden'}),'Post hidden.')}>Hide reported post</button>}<button className="rm-outline" disabled={busy} onClick={()=>run(()=>rpc(client,'resolve_roommate_report',{p_report:r.id,p_action:'dismissed'}),'Report dismissed.')}>Dismiss report</button></article>) : <p>No reports.</p>}</section>}
    </main>
    {dialog && <div className="rm-overlay" onMouseDown={e=>e.target===e.currentTarget && setDialog(null)}><section className="rm-dialog" role="dialog" aria-modal="true" aria-label={dialog.type}><button className="rm-close" aria-label="Close" onClick={()=>setDialog(null)}><X size={19}/></button><h2>{dialog.type==='viewing'?'Request a viewing':dialog.type==='message'?'Message '+dialog.name:dialog.type==='reply'?'Reply to '+dialog.name:dialog.type==='report'?'Report post':'Block '+dialog.name}</h2>
      <form className="rm-form" onSubmit={submitDialog}>{dialog.type==='report' && <label>Reason<select name="reason"><option value="misleading">Misleading</option><option value="unsafe">Unsafe</option><option value="spam">Spam</option><option value="other">Other</option></select></label>}
      {dialog.type==='viewing' ? <label>Proposed viewing time<input type="datetime-local" name="view_time" required/></label> : dialog.type==='block' ? <p>You and this member will no longer see each other’s posts or exchange messages.</p> : <label>{dialog.type==='report'?'Details':'Message'}<textarea name="body" required minLength={10} maxLength={dialog.type==='report'?1000:2000} rows={4}/></label>}
      {feedback && <p role="status">{feedback}</p>}<button className="rm-primary" disabled={busy}>{dialog.type==='viewing'?'Request viewing':dialog.type==='block'?'Confirm block':dialog.type==='report'?'Submit report':'Send message'}</button></form></section></div>}
  </div>;
}
