import React,{useState} from 'react';

export function FinancialStatements({payments}) {
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const rows=payments.filter(p=>p.status==='paid'&&String(p.paid_at||'').startsWith(month));
 const total=rows.reduce((n,p)=>n+Number(p.amount||0),0);
 function download(){
  const quote=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const csv=[['Description','Category','Paid date','Amount NGN'],...rows.map(p=>[p.description,p.category,p.paid_at,p.amount])].map(r=>r.map(quote).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='receipts-'+month+'.csv';a.click();URL.revokeObjectURL(url);
 }
 return <section className="panel upgrade-panel"><span className="eyebrow">FINANCIAL REPORTING</span><h2>Monthly receipts statement</h2>
 <label>Reporting month<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
 <strong>₦{total.toLocaleString('en-NG',{minimumFractionDigits:2})}</strong><p>{rows.length} recorded paid charges in this month.</p>
 <button className="secondary-button" onClick={download}>Download CSV</button>
 </section>;
}

export function InspectionReportPrint({record,property}) {
 function print(){
  const win=window.open('','_blank');if(!win)return;
  const doc=win.document;doc.title='Property inspection report';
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
