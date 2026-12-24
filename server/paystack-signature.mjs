import {createHmac,timingSafeEqual} from 'node:crypto';

export function verifyPaystackWebhook(rawBody,header,secret,now=Math.floor(Date.now()/1000)) {
 if(!Buffer.isBuffer(rawBody)||typeof header!=='string'||!secret?.startsWith('whsec_'))return false;
 let timestamp=null;const signatures=[];
 for(const part of header.split(',')){
  const i=part.indexOf('=');if(i<0)continue;
  const key=part.slice(0,i).trim(),value=part.slice(i+1).trim();
  if(key==='t'){if(timestamp!==null||!/^[0-9]+$/.test(value))return false;timestamp=Number(value);}
  if(key==='v1'){const match=value.match(/^whk_[a-zA-Z0-9_]+:([0-9a-f]{128})$/);if(match)signatures.push(match[1]);}
 }
 if(!Number.isSafeInteger(timestamp)||Math.abs(now-timestamp)>300)return false;
 const expected=createHmac('sha512',secret).update(timestamp+'.').update(rawBody).digest();
 return signatures.some(hex=>timingSafeEqual(expected,Buffer.from(hex,'hex')));
}
