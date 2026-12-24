import React,{useEffect,useState} from 'react';

const money=n=>'₦'+Number(n||0).toLocaleString('en-NG',{minimumFractionDigits:2});
export function FinancialStatements({payments,client,ownerId,properties=[]}) {
 const [advanced,setAdvanced]=useState(false);
 useEffect(()=>{let active=true;if(client&&ownerId)client.rpc('my_landlord_plan').then(({data})=>{if(active)setAdvanced((data?.entitlements||[]).includes('advanced_reports'));});return()=>{active=false;};},[client,ownerId]);
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const [expenses,setExpenses]=useState([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;if(!client||!ownerId)return;
 client.from('property_expenses').select('*').eq('owner_id',ownerId).order('expense_date',{ascending:false}).then(({data,error})=>{if(!active)return;if(error)setMessage('Expenses could not be loaded. Check the latest database migration.');else setExpenses(data||[]);});
 return()=>{active=false;};},[client,ownerId]);
 const rows=payments.filter(p=>p.status==='paid'&&String(p.paid_at||'').startsWith(month));
 const costs=expenses.filter(p=>String(p.expense_date||'').startsWith(month));
 const total=rows.reduce((n,p)=>n+Number(p.amount||0),0);
 const spent=costs.reduce((n,p)=>n+Number(p.amount||0),0);
 async function add(e){e.preventDefault();const form=e.currentTarget;const f=new FormData(form);setBusy(true);setMessage('');
 const {data,error}=await client.from('property_expenses').insert({owner_id:ownerId,property_id:f.get('property_id')||null,description:f.get('description'),category:f.get('category'),amount:Number(f.get('amount')),expense_date:f.get('expense_date')}).select().single();
 setBusy(false);if(error){setMessage(error.message);return;}setExpenses(old=>[data,...old]);setMonth(data.expense_date.slice(0,7));form.reset();setMessage('Expense recorded.');}
 function download(){
 const quote=v=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
 const csv=[['Type','Description','Category','Date','Amount NGN'],...rows.map(p=>['Receipt',p.description,p.category,p.paid_at,p.amount]),...costs.map(p=>['Expense',p.description,p.category,p.expense_date,p.amount])].map(r=>r.map(quote).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='financial-statement-'+month+'.csv';a.click();URL.revokeObjectURL(url);}
 return <section className="panel upgrade-panel"><span className="eyebrow">FINANCIAL REPORTING</span><h2>Monthly financial statement</h2>
 <label>Reporting month<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
 <div className="upgrade-record"><p>Recorded receipts · {rows.length}</p><strong>{money(total)}</strong></div>
 <div className="upgrade-record"><p>Recorded expenses · {costs.length}</p><strong>{money(spent)}</strong></div>
 <div className="upgrade-record"><p>Net recorded cash flow</p><strong>{money(total-spent)}</strong></div>
 <p>Based on recorded paid charges and expenses. Enter maintenance costs here when paid to include them.</p>
 {advanced?<button className="secondary-button" onClick={download}>Download CSV</button>:<p>CSV export is available on plans with advanced reports.</p>}
 {ownerId&&<form onSubmit={add}><h3>Record an expense</h3>
 <label>Description<input name="description" required minLength={2} maxLength={300}/></label>
 <label>Property<select name="property_id"><option value="">Portfolio-wide</option>{properties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label>Category<select name="category">{['maintenance','utilities','insurance','tax','management','other'].map(c=><option key={c} value={c}>{c[0].toUpperCase()+c.slice(1)}</option>)}</select></label>
 <label>Amount (₦)<input name="amount" type="number" min="0.01" step="0.01" required/></label>
 <label>Expense date<input name="expense_date" type="date" required defaultValue={new Date().toISOString().slice(0,10)}/></label>
 <button className="primary-button" disabled={busy}>Save expense</button></form>}
 {message&&<p role="status">{message}</p>}
 {costs.length>0&&<><h3>Expenses this month</h3>{costs.map(c=><div className="upgrade-record" key={c.id}><b>{c.description}</b><p>{c.expense_date} · {money(c.amount)}</p></div>)}</>}
 </section>;
}

export function InspectionReportPrint({record,property}) {
 function print(){
  const win=window.open('','_blank');if(!win)return;
  const doc=win.document;doc.title='Property inspection report';
  const style=doc.createElement('style');style.textContent='@page{margin:22mm}body{font:14px/1.6 Arial,sans-serif;color:#193247;max-width:760px;margin:30px auto}h1{font-size:28px;border-bottom:3px solid #71519b;padding-bottom:14px}h2{color:#71519b}h3{margin-top:24px;border-bottom:1px solid #ddd}p{white-space:pre-wrap}';doc.head.appendChild(style);
  const add=(tag,text)=>{const el=doc.createElement(tag);el.textContent=text||'—';doc.body.appendChild(el);};
  add('h1','Property inspection report');add('h2',property||'Property');
  add('p',[record.inspection_type,record.inspection_date,record.condition].filter(Boolean).join(' · '));
  add('h3','Checklist');add('p',(record.checklist||[]).join(', '));add('h3','Notes');add('p',record.notes);
  add('p','Inspector signature ____________________    Date __________');
  add('p','Tenant acknowledgement __________________    Date __________');
  win.focus();win.print();
 }
 return <button type="button" className="text-button" onClick={print}>Print / save PDF</button>;
}


export function PaymentExceptionReview({client,ownerId}) {
 const [rows,setRows]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){setBusy(true);setError('');
 const result=await client.rpc('my_rent_payment_exceptions');setBusy(false);
 if(result.error){setError('Payment exceptions could not be loaded. Check the latest database migration.');return;}
 setRows(result.data||[]);}
 useEffect(()=>{if(ownerId)refresh();},[client,ownerId]);
 if(!ownerId)return null;
 return <section className="panel upgrade-panel"><span className="eyebrow">PAYMENT CONTROL</span><h2>Online payment exceptions</h2>
 <p>Review pending checkouts older than one hour and inconsistencies between verified payments and recorded charges. Confirm with your payment provider before correcting records.</p>
 <button className="secondary-button" disabled={busy} onClick={refresh}>{busy?'Checking…':'Refresh exceptions'}</button>
 {error&&<p role="alert">{error}</p>}
 {rows?.length===0&&<p role="status">No exceptions found.</p>}
 {rows?.map(r=><div className="upgrade-record" key={r.reference}><b>{r.reason}</b><p>Reference · {r.reference}</p><small>{new Date(r.created_at).toLocaleString()}</small></div>)}
 </section>;
}
