import React, {useEffect,useState} from 'react';
import { Globe, ShieldCheck, Palette } from 'lucide-react';
import './brand-centre.css';

export function BrandAppearance({name,primary,accent,image,onChange}) {
  const [preview,setPreview]=useState('Portal');
  return <div className="brand-appearance">
    <div className="form-row"><label>Primary colour<input type="color" name="brand_primary" value={primary} onChange={e=>onChange('primary',e.target.value)}/></label>
      <label>Accent colour<input type="color" name="brand_accent" value={accent} onChange={e=>onChange('accent',e.target.value)}/></label></div>
    <label>Logo image URL<input type="url" name="brand_image_url" value={image} onChange={e=>onChange('image',e.target.value)} placeholder="https://example.com/logo.png"/></label>
    <div className="brand-live-preview" style={{'--preview-primary':primary,'--preview-accent':accent}}>
      <small><Palette size={14}/> Live brand preview</small>
      <div className="preview-tabs" role="group" aria-label="Preview format">{['Portal','Email','PDF'].map(item=><button key={item} type="button" aria-pressed={preview===item} onClick={()=>setPreview(item)}>{item}</button>)}</div>
      <div className={`preview-identity preview-${preview.toLowerCase()}`}>{image.startsWith('https://') && <img src={image} alt="Business logo preview"/>}<strong>{name || 'Your property business'}</strong></div>
      <p>{preview==='Portal'?'Property management portal':preview==='Email'?'Subject · Your tenancy documents':'Tenancy agreement · Document preview'}</p><small><img src="/yemilaz-mark.svg" alt=""/> Powered by Yemilaz Properties</small>
    </div>
  </div>;
}

export function DomainCentre({client,apiUrl}) {
  const [host,setHost]=useState('');
  const [record,setRecord]=useState(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function load(){
    const {data,error}=await client.from('landlord_domains').select('*').maybeSingle();
    if(error){setMessage(error.message);return;}
    setRecord(data);setHost(data?.hostname||'');
  }
  useEffect(()=>{if(client)load();},[client]);
  async function save(event){
    event.preventDefault();setBusy(true);setMessage('');
    const {error}=await client.rpc('set_landlord_domain',{p_hostname:host.trim().toLowerCase()});
    if(error)setMessage(error.message);else {await load();setMessage('Domain settings saved. Add the DNS records at your domain provider.');}
    setBusy(false);
  }
  async function verify(){
    if(!apiUrl){setMessage('Document service URL is not configured.');return;}
    setBusy(true);setMessage('');
    try {
      const {data}=await client.auth.getSession();
      const response=await fetch(apiUrl.replace(/\/$/,'')+'/api/verify-landlord-domain',{method:'POST',headers:{Authorization:'Bearer '+data.session?.access_token}});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      await load();setMessage('Domain ownership verified. Complete hosting and authentication configuration before use.');
    } catch(error){setMessage(error.message||'Verification failed.');}
    finally{setBusy(false);}
  }
  return <section className="panel domain-centre"><span className="eyebrow">OPTIONAL DOMAIN</span><h2><Globe size={20}/> Custom domain</h2>
    <p>Your Yemilaz login remains available whether or not you connect a domain.</p>
    <form onSubmit={save}><label>Hostname<input value={host} onChange={e=>setHost(e.target.value)} placeholder="portal.example.com"/></label><button className="primary-button" disabled={busy}>Save domain</button></form>
    {record && <div className="domain-instructions"><b><ShieldCheck size={16}/> {record.verified_at?'Ownership verified':'Verify ownership'}</b>
      <p>Add a DNS TXT record named <code>_yemilaz-verification.{record.hostname}</code> with value <code>{record.verification_token}</code>.</p>
      <button className="secondary-button" disabled={busy} onClick={verify}>Check DNS</button>
      <button className="secondary-button" disabled={busy} onClick={()=>setHost('')}>Clear hostname</button>
      <p>Point the hostname to your configured hosting service and add it to authentication redirect settings. Contact the platform administrator for hosting setup.</p>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
