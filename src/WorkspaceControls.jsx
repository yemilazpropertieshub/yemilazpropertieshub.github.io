import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import './workspace-controls.css';

export function NavigationSearch({value,onChange}) {
  return <div className="navigation-search"><Search size={16}/><input aria-label="Search navigation" placeholder="Search sections…" value={value} onChange={e=>onChange(e.target.value)}/>{value&&<button type="button" aria-label="Clear navigation search" onClick={()=>onChange('')}><X size={15}/></button>}</div>;
}

export function RecordSearch({value,onChange,label,placeholder}) {
  return <div className="record-search"><label><Search size={17}/><input aria-label={label} value={value} placeholder={placeholder||label} onChange={e=>onChange(e.target.value)}/></label>{value&&<button type="button" aria-label="Clear search" onClick={()=>onChange('')}><X size={16}/></button>}</div>;
}

// Enhance single-choice native selects while retaining their form values and validation.
export function SelectPicker() {
  const [target,setTarget]=useState(null);
  const [query,setQuery]=useState('');
  const dialog=useRef(null);
  const search=useRef(null);
  useEffect(()=>{
    function open(event) {
      const select=event.target.closest?.('select');
      if(!select || select.disabled || select.multiple || select.size>1 || event.button!==0 || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      setQuery('');setTarget(select);
    }
    function key(event) {
      if(event.target.tagName==='SELECT' && ['Enter',' ','ArrowDown','ArrowUp'].includes(event.key) && !event.target.disabled && !event.target.multiple) {
        event.preventDefault();setQuery('');setTarget(event.target);
      }
    }
    function click(event) {
      const select=event.target.closest?.('select');
      if(select && !select.disabled && !select.multiple && select.size<=1) {
        event.preventDefault();
        if(!target){setQuery('');setTarget(select);}
      }
    }
    document.addEventListener('pointerdown',open,true);
    document.addEventListener('click',click,true);
    document.addEventListener('keydown',key,true);
    return ()=>{document.removeEventListener('pointerdown',open,true);document.removeEventListener('click',click,true);document.removeEventListener('keydown',key,true);};
  },[]);
  useEffect(()=>{
    if(!target)return;
    if (target.options.length > 6 && !window.matchMedia('(pointer: coarse)').matches) search.current?.focus();
    else dialog.current?.focus();
    function key(event) {
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setTarget(null);target.focus();}
      if(event.key==='Tab' && dialog.current) {
        const items=[...dialog.current.querySelectorAll('button:not(:disabled),input')];
        if(event.shiftKey && document.activeElement===items[0]){event.preventDefault();items.at(-1)?.focus();}
        else if(!event.shiftKey && document.activeElement===items.at(-1)){event.preventDefault();items[0]?.focus();}
      }
    }
    document.addEventListener('keydown',key);
    return ()=>document.removeEventListener('keydown',key);
  },[target]);
  function close(){setTarget(null);target?.focus();}
  function choose(option) {
    const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;
    setter.call(target,option.value);
    target.dispatchEvent(new Event('input',{bubbles:true}));
    target.dispatchEvent(new Event('change',{bubbles:true}));
    close();
  }
  if(!target)return null;
  const searchable=target.options.length>6;
  const options=[...target.options].filter(o=>o.textContent.toLowerCase().includes(query.toLowerCase().trim()));
  const label=target.labels?.[0]?.cloneNode(true);
  label?.querySelectorAll('select,input,textarea,button,svg').forEach(node=>node.remove());
  const title=target.getAttribute('aria-label') || label?.textContent?.replace(/\s+/g,' ').trim() || 'Select an option';
  return createPortal(<div className="select-picker-overlay" onPointerDown={e=>{if(e.target===e.currentTarget){e.preventDefault();close();}}}>
    <section ref={dialog} tabIndex={-1} className="select-picker" role="dialog" aria-modal="true" aria-label={title}>
      <header><div><small>SELECTION</small><h2>{title.slice(0,90)}</h2></div><button type="button" aria-label="Close selection" onClick={close}><X size={19}/></button></header>
      {searchable&&<label className="select-picker-search"><Search size={17}/><input ref={search} aria-label="Search options" placeholder="Search options…" value={query} onChange={e=>setQuery(e.target.value)}/></label>}
      <div className="select-picker-options">{options.map((option,i)=><button type="button" key={i} disabled={option.disabled || option.parentElement?.disabled} aria-pressed={option.selected} onClick={()=>choose(option)}><span>{option.textContent}</span>{option.selected&&<Check size={17}/>}</button>)}{!options.length&&<p>No matching options.</p>}</div>
    </section>
  </div>,document.body);
}
