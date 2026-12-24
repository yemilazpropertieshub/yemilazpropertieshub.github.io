import React,{useEffect,useState} from 'react';

export function PropertyActivity({client,ownerId}){
 const [rows,setRows]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;if(client&&ownerId)client.from('audit_events').select('id,table_name,record_id,action,created_at').eq('owner_id',ownerId).order('created_at',{ascending:false}).limit(50).then(({data,error})=>{if(live){setRows(data||[]);if(error)setError(error.message);}});return()=>{live=false;};},[client,ownerId]);
 return <section className="panel property-activity"><span className="eyebrow">PORTFOLIO HISTORY</span><h2>Recent property activity</h2>
 {error?<p role="alert">{error}</p>:rows===null?<p>Loading activity…</p>:rows.length===0?<p>No recorded activity yet.</p>:rows.map(r=><article key={r.id}><b>{r.action==='INSERT'?'Created':r.action==='UPDATE'?'Updated':'Removed'} · {r.table_name.replaceAll('_',' ')}</b><small>{new Date(r.created_at).toLocaleString()}</small></article>)}</section>;
}
