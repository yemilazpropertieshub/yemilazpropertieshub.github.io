import React,{useEffect,useRef,useState} from 'react';
import {AlertTriangle,ShieldCheck,LogOut} from 'lucide-react';

export function askConfirmation(options){
 return new Promise(resolve=>window.dispatchEvent(new CustomEvent('workspace-confirm',{detail:{...options,resolve}})));
}
export async function askForText(message){
 const result=await askConfirmation({title:'Confirm action',message,textInput:true});
 return result===false?null:result;
}
export function WorkspaceSafety({client}){
 const [request,setRequest]=useState(null),[session,setSession]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const dirty=useRef(new Set()),focus=useRef(null),dialog=useRef(null),pending=useRef(null);
 function close(value){const r=pending.current;pending.current=null;setRequest(null);r?.resolve(value);focus.current?.focus?.();}
 useEffect(()=>{
  function receive(e){if(pending.current){e.detail.resolve(false);return;}focus.current=document.activeElement;pending.current=e.detail;setError('');setRequest(e.detail);}
  function input(e){const f=e.target.closest('form');if(f&&!f.matches('[role=search],.navigation-search'))dirty.current.add(f);}
  function submit(e){dirty.current.delete(e.target);}
  function before(e){if([...dirty.current].some(f=>f.isConnected)){e.preventDefault();e.returnValue='';}}
  function click(e){
   const a=e.target.closest('a[href]');if(!a||a.target==='_blank'||e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey)return;
   const url=new URL(a.href,location.href);
   if(url.origin!==location.origin||url.pathname!==location.pathname||url.search!==location.search){
    if([...dirty.current].some(f=>f.isConnected)){e.preventDefault();askConfirmation({title:'Leave with unsaved changes?',message:'Your form changes may be lost.',confirmLabel:'Leave page'}).then(ok=>{if(ok){dirty.current.clear();location.assign(url.href);}});}
   }
  }
  function beforeNavigate(e){
   if(![...dirty.current].some(f=>f.isConnected))return;
   e.preventDefault();
   askConfirmation({title:'Leave this page?',message:'Your unsaved form changes will be lost.',confirmLabel:'Leave page'}).then(ok=>{
    if(ok){dirty.current.clear();window.dispatchEvent(new CustomEvent('workspace-navigate-approved',{detail:e.detail}));}
   });
  }
  function status(e){setNotice(e.detail||'');}
  window.addEventListener('workspace-before-navigate',beforeNavigate);window.addEventListener('workspace-confirm',receive);window.addEventListener('beforeunload',before);
  window.addEventListener('workspace-notice',status);
  document.addEventListener('input',input,true);document.addEventListener('change',input,true);document.addEventListener('submit',submit,true);document.addEventListener('click',click,true);
  return()=>{window.removeEventListener('workspace-before-navigate',beforeNavigate);window.removeEventListener('workspace-confirm',receive);window.removeEventListener('beforeunload',before);window.removeEventListener('workspace-notice',status);document.removeEventListener('input',input,true);document.removeEventListener('change',input,true);document.removeEventListener('submit',submit,true);document.removeEventListener('click',click,true);};
 },[]);
 useEffect(()=>{
  if(!client)return;
  let live=true;
  client.auth.getSession().then(({data})=>{if(live)setSession(data.session);});
  const {data}=client.auth.onAuthStateChange((_,s)=>{if(live)setSession(s);});
  return()=>{live=false;data.subscription.unsubscribe();};
 },[client]);
 useEffect(()=>{
  if(!session?.expires_at)return;
  const timer=setInterval(()=>{
   const remaining=session.expires_at*1000-Date.now();
   if(remaining>0&&remaining<120000&&!pending.current){
    askConfirmation({title:'Your session is expiring',message:'Refresh your sign-in session to continue working.',confirmLabel:'Stay signed in',cancelLabel:'Dismiss'}).then(async ok=>{
     if(ok){const {error}=await client.auth.refreshSession();setNotice(error?'Session could not be refreshed. Please sign in again.':'Session refreshed.');}
    });clearInterval(timer);
   }
  },15000);
  return()=>clearInterval(timer);
 },[session?.expires_at,client]);
 useEffect(()=>{
  if(!request)return;
  const old=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden';
  dialog.current?.querySelector('textarea,button')?.focus();
  function key(e){
   if(e.key==='Escape'){e.preventDefault();close(false);}
   if(e.key==='Tab'){
    const buttons=[...dialog.current.querySelectorAll('textarea,button')];
    if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons.at(-1).focus();}
    else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0].focus();}
   }
  }
  document.addEventListener('keydown',key);
  return()=>{document.documentElement.style.overflow=old;document.removeEventListener('keydown',key);};
 },[request]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(t);},[notice]);
 return <>{notice&&<div className="workspace-notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss notification">×</button></div>}
 {request&&<div className="signout-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close(false);}}><section ref={dialog} className="signout-dialog" role="dialog" aria-modal="true" aria-labelledby="shared-confirm-title">
 <div className="signout-icon"><AlertTriangle size={22}/></div><span className="eyebrow">PLEASE CONFIRM</span>
 <h2 id="shared-confirm-title">{request.title}</h2><p>{request.message}</p>
 {request.textInput&&<textarea rows={3} aria-label={request.message}/>}
 <div className="signout-actions"><button onClick={()=>close(false)}>{request.cancelLabel||'Cancel'}</button><button onClick={()=>close(request.textInput?dialog.current.querySelector("textarea").value:true)}>{request.confirmLabel||'Confirm'}</button></div>
 </section></div>}</>;
}

export function WorkspaceLoading(){
 return <div className="workspace-loading" role="status" aria-label="Loading your account"><div/><div/><div/><span>Loading your account…</span></div>;
}

export function SecurityCentre({client}){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function reset(){
  setBusy(true);setMessage('');
  try {
   const {data,error}=await client.auth.getUser();
   if(error||!data.user?.email)throw Error();
   const result=await client.auth.resetPasswordForEmail(data.user.email,{redirectTo:location.origin+location.pathname+'?auth=reset'});
   if(result.error)throw result.error;
   setMessage('Password reset link sent to your account email. Check your inbox and spam folder.');
  } catch {setMessage('Could not send a password reset link. Please try again.');}
  finally {setBusy(false);}
 }
 async function revoke(){
  if(!await askConfirmation({title:'Sign out other sessions?',message:'Other devices will need to sign in again when their access tokens expire. This device stays signed in.',confirmLabel:'Sign out other sessions'}))return;
  setBusy(true);const {error}=await client.auth.signOut({scope:'others'});setBusy(false);
  setMessage(error?'Could not revoke other sessions.':'Other sessions have been revoked.');
 }
 return <section className="panel security-centre"><div className="signout-icon"><ShieldCheck size={22}/></div><h2>Account security</h2><p>Manage your password and signed-in devices.</p><button className="primary-button" disabled={busy||!client} onClick={reset}>Email password reset link</button> <button className="secondary-button" disabled={busy} onClick={revoke}><LogOut size={16}/> Sign out other sessions</button>{message&&<p role="status">{message}</p>}</section>;
}
