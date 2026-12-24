import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Building2, CalendarDays, FileText, Route, Wrench, ArrowUpRight } from 'lucide-react';
import './portfolio-command.css';

const money = n => '₦'+Number(n||0).toLocaleString('en-NG',{maximumFractionDigits:0});
const actions = [
  ['Property journeys',Route,'Track enquiries and handovers'],
  ['Renewal timeline',CalendarDays,'Review upcoming lease ends'],
  ['Maintenance',Wrench,'Manage repairs and assignments'],
  ['Documents & signatures',FileText,'Review agreements and signatures']
];

export default function PortfolioCommand({properties,tenants,payments,onNavigate,client,userId}) {
  const [period,setPeriod] = useState(6);
  const [operations,setOperations]=useState(null);
  useEffect(()=>{
    if(!client || !userId) return;
    let active=true;
    Promise.all([
      client.from('maintenance_requests').select('status,priority,actual_cost').eq('owner_id',userId),
      client.rpc('my_property_journeys')
    ]).then(([maintenance,journeys])=>{
      if(active) setOperations({maintenance:maintenance.error?null:maintenance.data||[],journeys:journeys.error?null:journeys.data||[]});
    }).catch(()=>{if(active)setOperations(null);});
    return ()=>{active=false;};
  },[client,userId]);
  const months = useMemo(()=>{
    const now = new Date();
    return Array.from({length:period},(_,i)=>{
      const date = new Date(now.getFullYear(),now.getMonth()-period+1+i,1);
      const key = date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
      const records = payments.filter(p=>p.status==='paid' && String(p.paid_at||p.created_at||'').slice(0,7)===key);
      return {key,label:date.toLocaleDateString('en-NG',{month:'short',year:'2-digit'}),amount:records.reduce((sum,p)=>sum+Number(p.amount||0),0)};
    });
  },[payments,period]);
  const max = Math.max(1,...months.map(m=>m.amount));
  const occupied = properties.filter(p=>p.status==='occupied').length;
  const total = months.reduce((sum,m)=>sum+m.amount,0);
  const today=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
  const horizon=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10);
  const openMaintenance=operations?.maintenance?.filter(r=>!['completed','cancelled'].includes(r.status));
  const dueJourneys=operations?.journeys?.filter(r=>r.due_date && r.due_date<=today && !['complete','closed'].includes(r.stage));
  const expiring=tenants.filter(t=>t.status==='active' && t.lease_end>=today && t.lease_end<=horizon);
  const outstanding=payments.filter(p=>p.status==='unpaid').reduce((sum,p)=>sum+Number(p.amount||0),0);
  return <section className="portfolio-command" aria-label="Portfolio overview">
    <div className="portfolio-chart panel">
      <div className="portfolio-chart-head"><div><span className="eyebrow">FINANCIAL OVERVIEW</span><h2><BarChart3 size={20}/> Recorded receipts</h2><strong>{money(total)}</strong><small>Paid charges in the selected period</small></div>
        <label>Period<select value={period} onChange={e=>setPeriod(Number(e.target.value))}><option value={6}>6 months</option><option value={12}>12 months</option></select></label></div>
      <div className="portfolio-bars" aria-label="Monthly recorded receipts">{months.map(m=><div className="portfolio-bar-column" key={m.key} title={m.key+' · '+money(m.amount)}><span>{money(m.amount)}</span><div className="portfolio-bar-track"><i style={{height:Math.max(2,m.amount/max*100)+'%'}}/></div><small>{m.label}</small></div>)}</div>
    </div>
    <div className="portfolio-shortcuts panel"><span className="eyebrow">WORKSPACE SHORTCUTS</span><h2>Manage your portfolio</h2>
      <p><Building2 size={16}/> {occupied} of {properties.length} properties occupied · {tenants.filter(t=>t.status==='active').length} active tenant records</p>
      {actions.map(([target,Icon,description])=><button key={target} onClick={()=>onNavigate(target)}><span className="portfolio-shortcut-icon"><Icon size={18}/></span><span><b>{target}</b><small>{description}</small></span><ArrowUpRight size={16}/></button>)}
    </div>
    <div className="portfolio-priorities panel"><span className="eyebrow">OPERATIONAL PRIORITIES</span><h2>Upcoming work</h2>
      <div className="portfolio-priority-grid">
        {[['Recorded maintenance costs',operations?.maintenance ? money(operations.maintenance.reduce((sum,r)=>sum+Number(r.actual_cost||0),0)) : 'Unavailable','Maintenance'],['Outstanding charges',money(outstanding),'Payments & charges'],['Leases ending in 30 days',expiring.length,'Renewal timeline'],['Open maintenance',openMaintenance?.length ?? 'Unavailable','Maintenance'],['Journey follow-ups due',dueJourneys?.length ?? 'Unavailable','Property journeys']].map(([label,value,target])=><button key={target} onClick={()=>onNavigate(target)}><span>{label}</span><b>{value}</b><ArrowUpRight size={15}/></button>)}
      </div>
    </div>
  </section>;
}
