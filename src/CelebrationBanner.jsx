import React, {useEffect,useState} from 'react';
import {Sparkles, Moon, TreePine, Flower2, Flag, Star} from 'lucide-react';
import './celebrations.css';

export const themes = {
  christmas:['Christmas','Merry Christmas','#114b3b','#92293c',TreePine],
  newyear:['New Year','Happy New Year','#132c48','#583c85',Sparkles],
  eid:['Eid','Eid Mubarak','#104952','#146454',Moon],
  ramadan:['Ramadan','Ramadan Kareem','#202850','#464075',Moon],
  easter:['Easter','Happy Easter','#563a78','#8a4265',Flower2],
  independence:['Independence Day','Happy Independence Day, Nigeria','#005336','#008052',Flag],
  custom:['Custom occasion','Season’s greetings','#152f45','#624484',Star]
};

export function Ribbon({theme,greeting}) {
  const [,,from,to,Icon] = themes[theme] || themes.custom;
  return <div className="holiday-ribbon" style={{'--from':from,'--to':to}}>
    <Icon size={19} aria-hidden="true"/><span>{greeting}</span><Icon size={19} aria-hidden="true"/>
  </div>;
}

export function CelebrationBanner({client}) {
  const [live,setLive]=useState(null);
  useEffect(()=>{
    if(!client) return;
    let timer, expiry, version=0;
    async function refresh(){
      const request=++version;
      clearTimeout(timer);
      if(document.hidden) return;
      const {data}=await Promise.resolve(client.rpc('current_site_celebration')).catch(()=>({}));
      if(request!==version) return;
      let delay=300000;
      if(data){
        clearTimeout(expiry);
        setLive(data.live);
        const boundary=data.live?.ends_at || data.next;
        const remaining=Date.parse(boundary)-Date.parse(data.clock);
        if(data.live) expiry=setTimeout(()=>setLive(null), Math.min(remaining,2147483647));
        if(boundary) delay=Math.min(delay,Math.max(500,remaining+100));
      }
      timer=setTimeout(refresh,delay);
    }
    refresh();
    document.addEventListener('visibilitychange',refresh);
    return ()=>{version++;clearTimeout(timer);clearTimeout(expiry);document.removeEventListener('visibilitychange',refresh);};
  },[client]);
  return live ? <Ribbon {...live}/> : null;
}

