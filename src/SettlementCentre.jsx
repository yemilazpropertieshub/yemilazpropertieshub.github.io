import React,{useEffect,useState} from 'react';

export function SettlementCentre({client,userId,admin=false}){
 const [accounts,setAccounts]=useState([]),[payments,setPayments]=useState([]),[banks,setBanks]=useState([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const base=import.meta.env.VITE_DOCUMENT_API_URL?.replace(/\/$/,'');
 async function api(path,body){if(!base)throw Error('Service URL is missing.');const {data}=await client.auth.getSession();
 const r=await fetch(base+'/api/settlements/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+data.session?.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('Settlement service request failed. Check configuration and permissions.');return r.json();}
 async function load(){const q=client.from('landlord_settlement_accounts').select('*');const p=client.from('rent_payment_intents').select('reference,amount_kobo,status,paid_at,settlement_code,commission_bps,owner_id').not('settlement_code','is',null).order('paid_at',{ascending:false}).limit(100);
 const [a,b]=await Promise.all([admin?q:q.eq('owner_id',userId),admin?p:p.eq('owner_id',userId)]);
 if(a.error||b.error){setMessage('Settlement records unavailable. Apply the latest migration.');return;}setAccounts(a.data||[]);setPayments(b.data||[]);}
 useEffect(()=>{load();if(!admin)api('banks').then(setBanks).catch(()=>setMessage('Bank list unavailable.'));},[userId,admin]);
 async function receipt(ref){try{const {data}=await client.auth.getSession();const r=await fetch(base+'/api/settlements/receipt/'+encodeURIComponent(ref),{headers:{Authorization:'Bearer '+data.session?.access_token}});if(!r.ok)throw Error();const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download='receipt-'+ref+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setMessage('Receipt could not be downloaded.');}}
 async function register(e){e.preventDefault();const form=e.currentTarget,f=new FormData(form);setBusy(true);setMessage('');
 try{const r=await api('subaccount',{bank_code:f.get('bank'),account_number:f.get('number'),consent:f.get('consent')==='on'});setMessage('Submitted account '+r.account_name+' for admin review.');form.reset();await load();}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 async function review(e,a){e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setMessage('');
 try{await api('review',{owner:a.owner_id,code:a.subaccount_code,approved:f.get('decision')==='approve',bps:Math.round(Number(f.get('percent'))*100)});setMessage('Review saved.');await load();}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <section className="panel upgrade-panel"><span className="eyebrow">PAYMENT OPERATIONS</span><h2>{admin?'Settlement approvals':'Rent settlements'}</h2>
 <p>{admin?'Verify the bank account belongs to the landlord and confirm the agreed commission before approving.':'Register your Nigerian settlement bank account for review. Bank details are sent to Paystack for verification.'}</p>
 {message&&<p role="status">{message}</p>}
 {!admin&&<form onSubmit={register}><label>Bank<select required name="bank"><option value="">Choose bank</option>{banks.map(b=><option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
 <label>Account number<input required name="number" inputMode="numeric" pattern="[0-9]{10}" autoComplete="off"/></label>
 <label className="checkbox-row"><input type="checkbox" required name="consent"/> I own or am authorized to use this account and consent to Paystack verification.</label>
 <button className="primary-button" disabled={busy||!banks.length}>Submit bank account</button></form>}
 {accounts.map(a=><div className="upgrade-record" key={a.owner_id}><b>{admin?a.owner_id:'Settlement account'} · {a.status}</b><p>{a.bank_label||a.subaccount_code}</p>
 {admin&&a.status==='pending'&&<form onSubmit={e=>review(e,a)}><label>Agreed platform commission (%)<input name="percent" type="number" min="0" max="100" step=".01" required defaultValue="0"/></label>
 <label>Decision<select name="decision"><option value="reject">Reject</option><option value="approve">Approve after verification</option></select></label><button className="secondary-button" disabled={busy}>Save review</button></form>}</div>)}
 <h3>Payment records</h3><p>Commission and landlord share are estimates before Paystack fees. Payment confirmation does not confirm bank settlement.</p>
 {payments.map(p=><div className="upgrade-record" key={p.reference}><b>{p.reference}</b><p>{p.status} · Gross ₦{(p.amount_kobo/100).toLocaleString()}</p>
 <p>Platform ₦{(Math.round(p.amount_kobo*(p.commission_bps||0)/10000)/100).toLocaleString()} · Landlord ₦{((p.amount_kobo-Math.round(p.amount_kobo*(p.commission_bps||0)/10000))/100).toLocaleString()}</p>{p.status==='paid'&&<button className="secondary-button" onClick={()=>receipt(p.reference)}>Download receipt PDF</button>}</div>)}
 {!payments.length&&<p>No split payment records yet.</p>}
 </section>;
}
