import {askConfirmation} from './WorkspaceSafety';
import React,{useEffect,useState} from 'react';

export function SettlementCentre({client,userId,admin=false}){
 const [accounts,setAccounts]=useState([]),[payments,setPayments]=useState([]),[banks,setBanks]=useState([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const base=import.meta.env.VITE_DOCUMENT_API_URL?.replace(/\/$/,'');
 async function api(path,body){if(!base)throw Error('Service URL is missing.');const {data}=await client.auth.getSession();
 const r=await fetch(base+'/api/settlements/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+data.session?.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const result=await r.json().catch(()=>({}));if(!r.ok)throw Error(result.error||'Settlement service is unavailable. Please try again later.');return result;}
 async function load(){const q=client.from('landlord_settlement_accounts').select('*');const p=client.from('rent_payment_intents').select('reference,amount_kobo,status,paid_at,settlement_code,commission_bps,owner_id').not('settlement_code','is',null).order('paid_at',{ascending:false}).limit(100);
 const [a,b]=await Promise.all([admin?q:q.eq('owner_id',userId),admin?p:p.eq('owner_id',userId)]);
 if(a.error||b.error){setMessage('Settlement records unavailable. Apply the latest migration.');return;}setAccounts(a.data||[]);setPayments(b.data||[]);}
 useEffect(()=>{load();if(!admin)api('banks').then(setBanks).catch(e=>setMessage(e.message));},[userId,admin]);
 async function receipt(ref){try{const {data}=await client.auth.getSession();const r=await fetch(base+'/api/settlements/receipt/'+encodeURIComponent(ref),{headers:{Authorization:'Bearer '+data.session?.access_token}});if(!r.ok)throw Error();const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download='receipt-'+ref+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setMessage('Receipt could not be downloaded.');}}
 async function toggle(enabled){setBusy(true);setMessage('');const {error}=await client.rpc('set_online_rent_preference',{p_enabled:enabled});setBusy(false);if(error){setMessage(error.message);return;}setMessage('Payment preference saved.');await load();}
 async function register(e){e.preventDefault();const form=e.currentTarget,f=new FormData(form);if(!await askConfirmation({title:'Submit settlement bank details?',message:'These details will be sent to Paystack for verification and administrator review. Check the account number and bank carefully.',confirmLabel:'Submit details'}))return;setBusy(true);setMessage('');
 try{const r=await api('subaccount',{bank_code:f.get('bank'),account_number:f.get('number'),consent:f.get('consent')==='on'});setMessage('Submitted account '+r.account_name+' for admin review.');form.reset();await load();}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 async function review(e,a){e.preventDefault();const f=new FormData(e.currentTarget);if(!await askConfirmation({title:'Confirm settlement review?',message:'Check the bank ownership and agreed commission before saving this decision.',confirmLabel:'Save review'}))return;setBusy(true);setMessage('');
 try{await api('review',{owner:a.owner_id,code:a.subaccount_code,approved:f.get('decision')==='approve',bps:Math.round(Number(f.get('percent'))*100)});setMessage('Review saved.');await load();}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <section className="panel upgrade-panel settlement-centre"><span className="eyebrow">PAYMENT OPERATIONS</span><h2>{admin?'Settlement approvals':'Rent settlements'}</h2>
 <p>{admin?'Verify the bank account belongs to the landlord and confirm the agreed commission before approving.':'Register your Nigerian settlement bank account for review. Bank details are sent to Paystack for verification.'}</p>
 {message&&<p role="status">{message}</p>}
 {!admin&&<form onSubmit={register}><label>Bank<select required name="bank"><option value="">Choose bank</option>{banks.map(b=><option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
 <label>Account number<input required name="number" inputMode="numeric" pattern="[0-9]{10}" autoComplete="off"/></label>
 <label className="checkbox-row"><input type="checkbox" required name="consent"/> I own or am authorized to use this account and consent to Paystack verification.</label>
 <button className="primary-button" disabled={busy||!banks.length}>Submit bank account</button></form>}
 {!admin&&<div className="upgrade-record"><h3>Rent payment methods</h3><p>Offline payment is always available by agreement. Enable online rent only after your settlement account is approved.</p>
 <label className="checkbox-row"><input type="checkbox" checked={!!accounts[0]?.online_rent_enabled} disabled={busy||accounts[0]?.status!=='approved'} onChange={e=>toggle(e.target.checked)}/> Offer Paystack for rent</label>
 {accounts[0]?.status!=='approved'&&<small>Settlement approval is required for online rent.</small>}
 {accounts[0]?.status==='approved'&&<p>Approved platform commission: {(accounts[0].commission_bps/100).toFixed(2)}% of online rent.</p>}</div>}
 {accounts.map(a=><div className="upgrade-record" key={a.owner_id}><b>{admin?a.owner_id:'Settlement account'} · {a.status}</b><p>{a.bank_label||a.subaccount_code}</p>
 {admin&&a.status==='pending'&&<form onSubmit={e=>review(e,a)}><label>Agreed platform commission (%)<input name="percent" type="number" min="0" max="100" step=".01" required defaultValue="0"/></label>
 <label>Decision<select name="decision"><option value="reject">Reject</option><option value="approve">Approve after verification</option></select></label><button className="secondary-button" disabled={busy}>Save review</button></form>}</div>)}
 <h3>Payment records</h3><p>Commission and landlord share are estimates before Paystack fees. Payment confirmation does not confirm bank settlement.</p>
 {payments.map(p=><div className="upgrade-record" key={p.reference}><b>{p.reference}</b><p>{p.status} · Gross ₦{(p.amount_kobo/100).toLocaleString()}</p>
 <p>Platform ₦{(Math.round(p.amount_kobo*(p.commission_bps||0)/10000)/100).toLocaleString()} · Landlord ₦{((p.amount_kobo-Math.round(p.amount_kobo*(p.commission_bps||0)/10000))/100).toLocaleString()}</p>{p.status==='paid'&&<button className="secondary-button" onClick={()=>receipt(p.reference)}>Download receipt PDF</button>}</div>)}
 {!payments.length&&<p>No split payment records yet.</p>}
 </section>;
}


export function OfflinePaymentReview({client,ownerId}){
 const [rows,setRows]=useState([]),[message,setMessage]=useState('');
 async function load(){const {data,error}=await client.from('offline_payment_reports').select('*').eq('owner_id',ownerId).eq('status','pending').order('created_at',{ascending:false});if(error)setMessage(error.message);else setRows(data||[]);}
 useEffect(()=>{if(ownerId)load();},[client,ownerId]);
 async function review(id,confirm){if(confirm&&!await askConfirmation({title:'Confirm payment received?',message:'Verify the agreed payment in your own records first.',confirmLabel:'Confirm received'}))return;
 const {error}=await client.rpc('review_offline_payment',{p_report:id,p_confirm:confirm});setMessage(error?error.message:'Payment review saved. Refresh the ledger to see changes.');if(!error)await load();}
 return <section className="panel upgrade-panel"><h2>Offline payment confirmations</h2><p>Confirm receipt only after checking your own payment records.</p>
 {message&&<p role="status">{message}</p>}{!rows.length&&<p>No pending reports.</p>}
 {rows.map(r=><div className="upgrade-record" key={r.id}><b>Charge {r.charge_id}</b><p>{r.note}</p><button className="secondary-button" onClick={()=>review(r.id,true)}>Confirm received</button> <button className="secondary-button" onClick={()=>review(r.id,false)}>Reject report</button></div>)}</section>;
}
