import React, { useEffect, useState } from 'react';

const units = { 'Square metres': 1, 'Hectares': 10000, 'Acres': 4046.8564224 };
const money = value => '₦' + value.toLocaleString('en-NG', { maximumFractionDigits: 2 });

export function StayAvailability({propertyId,client}) {
  const [dates,setDates] = useState(null);
  useEffect(()=>{
    let active = true;
    if(client) client.rpc('short_stay_unavailable_dates',{p_property:propertyId}).then(({data,error})=>{
      if(active) setDates(error ? null : data || []);
    });
    return ()=>{active=false;};
  },[propertyId,client]);
  return <details><summary>Confirmed stay dates</summary>
    {dates === null ? <p>Availability could not be loaded. Confirm dates with the host.</p> :
      dates.length ? <ul>{dates.map(d=><li key={d.check_in+d.check_out}>{d.check_in} to {d.check_out}</li>)}</ul> :
      <p>No upcoming confirmed stays are recorded in the calendar.</p>}
    <small>Dates are subject to host confirmation.</small>
  </details>;
}

export default function PropertyDecisionTools({property}) {
  const [costs,setCosts] = useState({agency:'',deposit:'',service:'',other:''});
  const [size,setSize] = useState('');
  const [unit,setUnit] = useState('Square metres');
  const [conversion,setConversion] = useState('Hectares');
  const [checked,setChecked] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('property-checklist-' + property.id) || '{}'); }
    catch { return {}; }
  });
  function toggleTask(task, value) {
    const next = {...checked, [task]:value};
    setChecked(next);
    try { sessionStorage.setItem('property-checklist-' + property.id, JSON.stringify(next)); } catch {}
  }
  const rent = property.listing_type === 'rent';
  const land = /land|farm|plot/i.test(property.property_type || '');
  const commercial = /commercial|shop|office|warehouse|industrial|store|mixed-use/i.test(property.property_type || '');
  const total = Number(property.price || 0) + Object.values(costs).reduce((sum,n)=>sum+Number(n||0),0);
  return <div className="decision-tools">
    <details><summary>{rent ? 'Estimate initial rental cost' : 'Estimate purchase cost'}</summary>
      <p>Enter the amounts quoted to you. The estimate includes the advertised price once and any extra costs you enter.</p>
      <div className="form-row">{Object.entries({agency:'Agency fee',...(rent ? {deposit:'Refundable deposit'} : {}),service:commercial?'Service charges':'Service charges',other:'Other costs'}).map(([key,label])=>
        <label key={key}>{label} (₦)<input type="number" min="0" step="any" placeholder="0" value={costs[key]} onChange={e=>setCosts(c=>({...c,[key]:e.target.value}))}/></label>)}</div>
      <p role="status"><b>Estimated total {money(total)}</b></p>
      <small>Confirm payment periods, charges and refund terms with the listing manager.</small>
    </details>
    {land && <details><summary>Land size converter</summary><div className="form-row">
      <label>Area<input type="number" min="0" step="any" value={size} onChange={e=>setSize(e.target.value)}/></label>
      <label>From<select value={unit} onChange={e=>setUnit(e.target.value)}>{Object.keys(units).map(u=><option key={u}>{u}</option>)}</select></label>
      <label>To<select value={conversion} onChange={e=>setConversion(e.target.value)}>{Object.keys(units).map(u=><option key={u}>{u}</option>)}</select></label>
    </div><p role="status">{size !== '' ? (Number(size)*units[unit]/units[conversion]).toLocaleString('en-NG',{maximumFractionDigits:4})+' '+conversion.toLowerCase() : 'Enter an area to convert.'}</p>
    <small>Plot sizes vary. Use the measured area on the survey plan.</small></details>}
    <details><summary>{rent ? 'Lease and handover checklist' : 'Purchase review checklist'}</summary>
      <p>Use these personal reminders when discussing the property.</p>
      {(rent ? ['Confirm lease dates and renewal terms','Review fees and deposit return terms','Inspect condition and record meter readings','Confirm keys and signed handover'] :
      ['Inspect the property','Confirm seller authority with a qualified professional','Review title and survey documents with an adviser','Confirm written offer and payment terms','Record completion and handover']).map(task=><label className="journey-check" key={task}><input type="checkbox" checked={!!checked[task]} onChange={e=>toggleTask(task,e.target.checked)}/>{task}</label>)}
    </details>
  </div>;
}

export function IntendedUseFilter({value,onChange}) {
  return <label>Intended use<input value={value} maxLength={160} list="intended-use-options" placeholder="Any use" onChange={e=>onChange(e.target.value)}/></label>;
}
