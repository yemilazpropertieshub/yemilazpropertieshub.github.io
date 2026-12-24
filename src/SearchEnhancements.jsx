import React, { useEffect, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { cityOptions, nigeriaStates, sameCity, sameState, matchesPropertyType, matchesIntendedUse } from './propertyCatalog';
import './search-enhancements.css';

export function listingMatches(p,f) {
  return (!f.country || sameCity(p.country || 'Nigeria',f.country))
    && (!f.state || sameState(p.state,f.state)) && (!f.city || sameCity(p.city,f.city))
    && (!f.area || [p.address,p.city,p.state].some(v=>String(v||'').toLowerCase().includes(f.area.toLowerCase())))
    && (!f.listing_type || p.listing_type===f.listing_type)
    && matchesPropertyType(p.property_type,f.property_type) && matchesIntendedUse(p,f.intended_use)
    && (!f.min || Number(p.price)>=Number(f.min)) && (!f.max || Number(p.price)<=Number(f.max));
}

export function SmartLocation({properties,value,onChange}) {
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const container=useRef(null);
  useEffect(()=>{
    if(!open)return;
    function outside(event){
      if(!container.current?.contains(event.target))setOpen(false);
    }
    document.addEventListener('pointerdown',outside,true);
    return()=>document.removeEventListener('pointerdown',outside,true);
  },[open]);
  const areas=[...new Set(properties.map(p=>p.address?.split(',')[0]?.trim()).filter(Boolean))];
  const groups=[['States',nigeriaStates],['Cities',cityOptions(properties)],['Listing areas',areas]];
  const q=query.toLowerCase().trim();
  const choose=(kind,name)=>{
    onChange({state:kind==='States'?name:'',city:kind==='Cities'?name:'',area:kind==='Listing areas'?name:''});
    setQuery('');setOpen(false);
  };
  return <div ref={container} className="smart-location" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){if(open && query.trim()!==(value.area||value.city||value.state||''))onChange({state:'',city:'',area:query.trim()});setOpen(false);}}}>
    <label>Location<input placeholder="State, city or area" value={open?query:(value.area||value.city||value.state||'')} onFocus={()=>{setQuery(value.area||value.city||value.state||'');setOpen(true);}}
      onChange={e=>{setQuery(e.target.value);setOpen(true);onChange({state:'',city:'',area:e.target.value});}}
      onKeyDown={e=>{if(e.key==='Escape')setOpen(false);if(e.key==='Enter'&&open){e.preventDefault();onChange({state:'',city:'',area:query.trim()});setOpen(false);}}}/>
    </label>
    {open && <div className="location-suggestions">
      {groups.map(([kind,items])=>{
        const matches=items.filter(x=>!q||x.toLowerCase().includes(q)).slice(0,8);
        return matches.length>0 && <div key={kind}><b>{kind}</b>{matches.map(name=><button type="button" key={name} onClick={()=>choose(kind,name)}><MapPin size={14}/>{name}<small>{properties.filter(p=>listingMatches(p,{[kind==='States'?'state':kind==='Cities'?'city':'area']:name})).length}</small></button>)}</div>;
      })}
      {q && <button type="button" onClick={()=>choose('Listing areas',query.trim())}>Search for “{query}”</button>}
      <button type="button" onClick={()=>choose('All','')}>All locations</button>
    </div>}
  </div>;
}

export function FilterChips({filters,onRemove,onClear}) {
  const labels={country:'Country',state:'State',city:'City',area:'Area',listing_type:'Listing',property_type:'Type',intended_use:'Use',min:'Min ₦',max:'Max ₦'};
  const active=Object.entries(filters).filter(([key,value])=>value && labels[key]);
  if(!active.length)return null;
  return <div className="filter-chips" aria-label="Active filters">{active.map(([key,value])=><button key={key} onClick={()=>onRemove(key)}>{labels[key]} · {value} <X size={14}/></button>)}<button onClick={onClear}>Clear all</button></div>;
}

export function EmptySearch({filters,onRemove,onClear,onRequest,properties=[]}) {
  const active=Object.entries(filters).filter(([,v])=>v);
  const suggestions=active.filter(([key])=>properties.some(p=>listingMatches(p,{...filters,[key]:''})));
  const labels={country:'country',state:'state',city:'city',area:'location',listing_type:'rent or sale',property_type:'property type',intended_use:'intended use',min:'minimum price',max:'maximum price'};
  return <div className="public-empty"><h3>No matching properties</h3>
    {suggestions.map(([key])=><button key={key} className="secondary-button" onClick={()=>onRemove(key)}>Remove {labels[key]} to see matches</button>)}
    <p>Remove a filter to widen your search, or request a property.</p>
    <FilterChips filters={filters} onRemove={onRemove} onClear={onClear}/>
    {!active.length && <p>No advertised listings are available in this view.</p>}
    <button className="secondary-button" onClick={onRequest}>Request a property</button>
  </div>;
}

export const priceLabel = p => p.listing_type==='sale' ? 'asking price' :
  ({year:'per year',month:'per month',week:'per week',day:'per day','one-time':'one-time'}[p.price_period] || 'period not specified');

export function SearchAlertButton({client,filters,onSignIn}) {
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [alerts,setAlerts]=useState(null);
  async function load() {
    if(!client)return;
    const {data:{user}}=await client.auth.getUser();
    if(!user){setAlerts(null);return;}
    const {data,error}=await client.from('property_search_alerts').select('id,filters,active').eq('user_id',user.id).order('created_at',{ascending:false});
    if(!error)setAlerts(data||[]);
  }
  useEffect(()=>{load().catch(()=>{});},[client]);
  async function save() {
    if(!client){setMessage('Search alerts are unavailable.');return;}
    setBusy(true);
    try {
      const {data:{user},error:authError}=await client.auth.getUser();
      if(authError||!user?.email){setMessage('Sign in to save an account alert.');return;}
      const clean=Object.fromEntries(Object.entries(filters).filter(([,v])=>v));
      const existing=(alerts||[]).find(a=>JSON.stringify(Object.entries(a.filters).sort())===JSON.stringify(Object.entries(clean).sort()));
      if(existing?.active){setMessage('This search already has an active alert.');return;}
      const {error}=existing
        ? await client.from('property_search_alerts').update({active:true}).eq('id',existing.id).eq('user_id',user.id)
        : await client.from('property_search_alerts').insert({user_id:user.id,email:user.email,filters:clean,active:true});
      if(error)throw error;
      setMessage('Alert enabled. New matches will appear in notifications once search alerts are activated.');await load();
    } catch {setMessage('Could not save the alert. Please try again.');}
    finally {setBusy(false);}
  }
  async function change(id,active) {
    setBusy(true);
    try {
      const {data:{user}}=await client.auth.getUser();
      if(!user)throw Error();
      const result=active===null ? await client.from('property_search_alerts').delete().eq('id',id).eq('user_id',user.id)
        : await client.from('property_search_alerts').update({active}).eq('id',id).eq('user_id',user.id);
      if(result.error)throw result.error;
      await load();setMessage('Alert updated.');
    } catch {setMessage('Could not update the alert.');} finally {setBusy(false);}
  }
  return <div className="search-alert-controls">
    <button className="secondary-button" type="button" disabled={busy} onClick={save}>Enable account alert</button>
    {message && <p role="status">{message} {message.startsWith('Sign in') && <button className="text-button" onClick={onSignIn}>Sign in</button>}</p>}
    {!!alerts?.length && <details><summary>Manage account alerts ({alerts.length})</summary>
      {alerts.map(a=><div className="alert-row" key={a.id}><span>{Object.values(a.filters).filter(Boolean).join(' · ')||'All listings'} {a.active?'':'(paused)'}</span>
        <button disabled={busy} onClick={()=>change(a.id,!a.active)}>{a.active?'Pause':'Resume'}</button>
        <button disabled={busy} onClick={()=>change(a.id,null)}>Remove</button></div>)}
    </details>}
  </div>;
}

export function ListingInformation({property}) {
  const fields=[['Intended use',property.intended_use],['Size',property.property_size],['Price period',priceLabel(property)]];
  return <div className="listing-information">
    <b>Listing information</b>
    <dl>{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}</dl>
    <small>{property.verification_status==='verified' ? 'Ownership review recorded. Confirm other details with the advertiser.' : 'Ownership has not been verified. Details are supplied by the advertiser.'}</small>
    <p>Confirm all fees and deposit terms with the advertiser before paying.</p>
  </div>;
}
