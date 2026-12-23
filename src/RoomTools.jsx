import React, { useEffect, useState } from 'react';
import { Bookmark, CalendarDays, MapPin, ShieldCheck, ImagePlus } from 'lucide-react';

export async function roomRpc(client, name, args={}) {
  if (!client) throw new Error('Service unavailable.');
  const { data, error } = await client.rpc(name,args);
  if (error) throw new Error(error.message);
  return data;
}
export function useRoomTools(client, auth) {
  const [extras,setExtras]=useState({});
  const [viewings,setViewings]=useState([]);
  const [unread,setUnread]=useState(0);
  const [photos,setPhotos]=useState({});
  async function refresh() {
    try {
      const rows=await roomRpc(client,'roommate_extras');
      setExtras(Object.fromEntries((rows||[]).map(r=>[r.post_id,r])));
      const paths=[...new Set((rows||[]).flatMap(r=>r.photo_paths||[]))];
      if(paths.length) {
        const {data}=await client.storage.from('roommate-photos').createSignedUrls(paths,3600);
        setPhotos(Object.fromEntries((data||[]).filter(x=>x.signedUrl).map(x=>[x.path,x.signedUrl])));
      } else setPhotos({});
      if(auth) {
        const [v,n]=await Promise.all([roomRpc(client,'my_roommate_viewings'),roomRpc(client,'roommate_unread')]);
        setViewings(v||[]);setUnread(Number(n||0));
      }
    } catch { /* Existing browsing remains available if extensions are not installed. */ }
  }
  useEffect(()=>{refresh(); if(!auth)return; const t=setInterval(refresh,60000);return()=>clearInterval(t);},[client,auth]);
  return {extras,viewings,unread,photos,refresh,setUnread};
}
export function RoomExtrasCard({post,tools,auth,run,onView}) {
  const e=tools.extras[post.id]||{};
  return <>
    {!!e.photo_paths?.some(p=>tools.photos[p]) && <div className="rm-photo-strip">{e.photo_paths.filter(p=>tools.photos[p]).map(p=><img key={p} src={tools.photos[p]} alt="Room photograph" loading="lazy"/>)}</div>}
    {e.verified && <span className="rm-tag"><ShieldCheck size={14}/> Identity verified</span>}
    {post.kind==='room' && <><span className="rm-tag">{e.status||'available'}</span>{e.deposit!=null && <small>Deposit ₦{Number(e.deposit).toLocaleString('en-NG')}</small>}{!!e.amenities?.length && <p> {e.amenities.join(' · ')}</p>}</>}
    <a className="rm-map-link" target="_blank" rel="noreferrer" href={'https://www.openstreetmap.org/search?query='+encodeURIComponent(post.city+', '+post.state+', Nigeria')}><MapPin size={14}/> Approximate area on map</a>
    {!post.is_mine && <div className="rm-card-actions">
      <button className="rm-outline" aria-pressed={!!e.favourite} onClick={()=>auth&&run(()=>roomRpc(tools.client,'toggle_roommate_favourite',{p_post:post.id,p_saved:!e.favourite}),e.favourite?'Removed from favourites.':'Saved to favourites.') } disabled={!auth}><Bookmark size={15}/>{e.favourite?'Saved':'Save'}</button>
      {post.kind==='room' && (!e.status||e.status==='available') && <button className="rm-outline" onClick={()=>onView(post)}><CalendarDays size={15}/> Request viewing</button>}
    </div>}
  </>;
}
export function RoomExtrasEditor({client,auth,post,tools,onNotice}) {
  const e=tools.extras[post?.id]||{};
  const [status,setStatus]=useState(e.status||'available');
  const [amenities,setAmenities]=useState((e.amenities||[]).join(', '));
  const [deposit,setDeposit]=useState(e.deposit??'');
  const [paths,setPaths]=useState(e.photo_paths||[]);
  const [files,setFiles]=useState([]);
  const [busy,setBusy]=useState(false);
  if(!post) return <p>Save your room advert first to add photos and availability.</p>;
  async function save() {
    setBusy(true);
    try {
      const next=[...paths];
      if(next.length+files.length>4) throw new Error('Choose at most four photos.');
      for(const file of files) {
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5242880) throw new Error('Use JPG, PNG or WebP under 5 MB.');
        const path=auth.id+'/'+crypto.randomUUID()+'.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type]);
        const {error}=await client.storage.from('roommate-photos').upload(path,file);
        if(error) throw error;
        next.push(path);
      }
      await roomRpc(client,'save_roommate_extras',{p_post:post.id,p_status:status,p_amenities:amenities.split(',').map(x=>x.trim()).filter(Boolean).slice(0,20),p_deposit:deposit===''?null:Number(deposit),p_photos:next});
      setPaths(next);setFiles([]);await tools.refresh();onNotice('Room details saved.');
    } catch(error){onNotice(error.message);} finally{setBusy(false);}
  }
  return <div className="rm-panel rm-form"><h3>Room details and photos</h3>
    <label>Availability<select value={status} onChange={e=>setStatus(e.target.value)}><option value="available">Available</option><option value="reserved">Reserved</option><option value="occupied">Occupied</option></select></label>
    <label>Amenities, separated by commas<input value={amenities} onChange={e=>setAmenities(e.target.value)} placeholder="Wi-Fi, furnished, shared kitchen"/></label>
    <label>Deposit (₦)<input type="number" min="0" max="2000000000" value={deposit} onChange={e=>setDeposit(e.target.value)}/></label>
    <div className="rm-photo-strip">{paths.map(p=><div key={p}>{tools.photos[p]&&<img src={tools.photos[p]} alt="Room photo"/>}<button type="button" className="rm-outline" onClick={()=>setPaths(paths.filter(x=>x!==p))}>Remove</button></div>)}</div>
    <label><span><ImagePlus size={16}/> Add up to 4 photos</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>setFiles([...e.target.files])}/></label>
    <button type="button" className="rm-primary" disabled={busy} onClick={save}>Save room details</button>
  </div>;
}
export function RoomViewings({tools,client,run}) {
  return <section className="rm-panel"><h2>Viewing appointments</h2>{!tools.viewings.length?<p>No viewing requests yet.</p>:tools.viewings.map(v=><article className="rm-panel" key={v.id}>
    <b>{new Date(v.proposed_at).toLocaleString()} · {v.status}</b>
    <div className="rm-actions">{(v.is_host&&v.status==='requested'?['confirmed','declined']:[]).concat(['requested','confirmed'].includes(v.status)?['cancelled']:[]).map(status=><button key={status} className="rm-outline" onClick={()=>run(()=>roomRpc(client,'respond_roommate_viewing',{p_id:v.id,p_status:status}),'Viewing updated.')}>{status}</button>)}</div>
  </article>)}</section>;
}
