import React,{useState,useEffect} from 'react';
import {Ribbon,themes} from './CelebrationBanner';
import {askConfirmation} from './WorkspaceSafety';

const local = date=>new Date(Date.parse(date)+3600000).toISOString().slice(0,16);
const utc = value=>new Date(value+':00+01:00').toISOString();
const format = date=>new Date(date).toLocaleString('en-GB',{timeZone:'Africa/Lagos',dateStyle:'medium',timeStyle:'short'});
const empty={theme:'christmas',greeting:themes.christmas[1],starts_at:'',ends_at:'',enabled:true};

export default function CelebrationAdmin({client}){
  const [draft,set]=useState(empty);
  const [rows,list]=useState([]);
  const [busy,lock]=useState(false);
  const [message,notify]=useState('');
  const [now,tick]=useState(Date.now);
  const table=()=>client.from('site_celebrations');
  async function load(){
    const {data,error}=await table().select('*').order('starts_at',{ascending:false});
    if(error) notify('Schedule unavailable. Check the site celebrations migration and admin access.');
    else list(data);
  }
  useEffect(()=>{
    load();
    const timer=setInterval(()=>tick(Date.now()),15000);
    return ()=>clearInterval(timer);
  },[client]);
  async function save(event){
    event.preventDefault();
    const {id,...fields}=draft;
    if(!fields.greeting.trim()) return notify('Enter a greeting.');
    if(fields.ends_at<=fields.starts_at) return notify('Choose an end time after the start.');
    fields.greeting=fields.greeting.trim();
    fields.starts_at=utc(fields.starts_at);
    fields.ends_at=utc(fields.ends_at);
    if(fields.enabled && Date.parse(fields.ends_at)<=Date.now()) return notify('Choose a future end time.');
    await change(id?table().update(fields).eq('id',id):table().insert(fields));
  }
  async function change(query){
    lock(true);
    try {
      const {error}=await query.select('id').single();
      if(error) return notify(error.code==='23P01'?'This period overlaps another celebration. Change the dates or pause the other greeting.':'Unable to save. Check access and try again.');
      set(empty);
      tick(Date.now());
      notify('Schedule updated.');
      await load();
    } finally {lock(false);}
  }
  async function remove(row){
    if(await askConfirmation({title:'Delete celebration?',message:row.greeting,confirmLabel:'Delete'}))
      await change(table().delete().eq('id',row.id));
  }
  const field=key=>({value:draft[key],onChange:e=>set({...draft,[key]:e.target.value})});
  return <section className="management holiday-admin">
    <header><span className="eyebrow">PUBLIC WEBSITE</span><h1>Festive celebrations</h1>
      <p>Schedule a greeting below the website header. Each schedule runs once, in Nigeria time (WAT, UTC+1).</p></header>
    <form key={draft.id||'new'} className="panel" onSubmit={save}>
      <h2>{draft.id?'Edit celebration':'New celebration'}</h2>
      <label>Occasion<select value={draft.theme} onChange={e=>set({...draft,theme:e.target.value,greeting:themes[e.target.value][1]})}>
        {Object.entries(themes).map(([key,[title]])=><option key={key} value={key}>{title}</option>)}
      </select></label>
      <label>Greeting<input required maxLength={100} {...field('greeting')}/></label>
      <div className="holiday-times">{['starts_at','ends_at'].map(key=><label key={key}>{key==='starts_at'?'Starts':'Ends'} (WAT)
        <input required type="datetime-local" {...field(key)}/></label>)}</div>
      <label className="holiday-toggle"><input type="checkbox" checked={draft.enabled} onChange={e=>set({...draft,enabled:e.target.checked})}/> Enable during these dates</label>
      <strong>Website preview</strong>
      <Ribbon {...draft}/>
      <div className="holiday-actions">
        <button className="primary-button" disabled={busy}>{draft.id?'Save changes':'Save celebration'}</button>
        {draft.id&&<button className="secondary-button" type="button" onClick={()=>set(empty)}>Cancel</button>}
      </div>
    </form>
    {message&&<p role="status">{message}</p>}
    <section className="panel"><h2>Celebration calendar</h2>
      {!rows.length&&!message&&<p>No celebrations scheduled.</p>}
      {rows.map(row=><article key={row.id}>
        <strong>{themes[row.theme][0]} · {!row.enabled?'Paused':now<Date.parse(row.starts_at)?'Scheduled':now<Date.parse(row.ends_at)?'Live':'Ended'}</strong>
        <p>{row.greeting}</p><small>{format(row.starts_at)} – {format(row.ends_at)} WAT</small>
        <div className="holiday-actions">
          <button className="secondary-button" disabled={busy} onClick={()=>{
            notify('');
            set({...row,starts_at:local(row.starts_at),ends_at:local(row.ends_at)});
            window.scrollTo(0,0);
          }}>Edit</button>
          <button className="secondary-button" disabled={busy} onClick={()=>remove(row)}>Delete</button>
        </div>
      </article>)}
    </section>
  </section>;
}
