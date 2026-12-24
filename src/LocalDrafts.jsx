import {useEffect,useState} from 'react';
// Draft only explicitly opted-in forms. Never persist passwords, payment or bank fields.
export function LocalDrafts({client}){
 const [uid,setUid]=useState(null);
 useEffect(()=>{if(!client)return;client.auth.getSession().then(({data})=>setUid(data.session?.user?.id||null));const {data}=client.auth.onAuthStateChange((_,s)=>setUid(s?.user?.id||null));return()=>data.subscription.unsubscribe();},[client]);
 useEffect(()=>{
  function key(form){return 'yemilaz-draft:'+uid+':'+location.pathname+location.search+':'+form.dataset.draft;}
  function collect(form){return [...form.elements].filter(el=>el.name&&!['password','file','hidden','submit','button'].includes(el.type)&&!/(bank|account.number|secret|token|card|payment)/i.test(el.name)).map(el=>({name:el.name,value:el.value,checked:el.checked,type:el.type}));}
  function input(e){const f=e.target.closest('form[data-draft]');if(uid&&f)try{localStorage.setItem(key(f),JSON.stringify(collect(f)));}catch{}}
  function submit(e){const f=e.target;if(f.matches('form[data-draft]'))localStorage.removeItem(key(f));}
  function restore(e){const f=e.target.closest('form[data-draft]');if(!uid||!f||f.dataset.restored)return;f.dataset.restored='1';
   try{const data=JSON.parse(localStorage.getItem(key(f))||'null');if(!data)return;
    
    for(const item of data){const el=f.elements.namedItem(item.name);if(!el||!('value' in el))continue;
     if(['checkbox','radio'].includes(item.type))el.checked=item.checked;else el.value=item.value;
     el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
    }
   }catch{}
  }
  document.addEventListener('input',input,true);document.addEventListener('change',input,true);document.addEventListener('submit',submit,true);document.addEventListener('focusin',restore);
  return()=>{document.removeEventListener('input',input,true);document.removeEventListener('change',input,true);document.removeEventListener('submit',submit,true);document.removeEventListener('focusin',restore);};
 },[uid]);return null;
}
