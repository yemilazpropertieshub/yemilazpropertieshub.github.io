import {randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {brandedEmail} from './email-template.mjs';

export function installWorkspaceServices(app,{authenticate,billingServiceRequest,isAllowedOrigin,paystackSecretKey,resendApiKey,sender,billingFrontendUrl,supabaseUrl,supabaseAnonKey}) {
 const testReady=()=>paystackSecretKey?.startsWith('sk_test_');
 app.post('/api/rent/initialize',async(req,res)=>{
  if(!testReady())return res.status(503).json({error:'Rent checkout requires Paystack test configuration.'});
  if(!req.get('origin')||!await isAllowedOrigin(req.get('origin')))return res.sendStatus(403);
  try{
   const token=req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
   const user=token&&await authenticate(token);
   if(!user?.id||!user.email)return res.sendStatus(401);
   const charge=String(req.body?.charge_id||'');
   if(!/^[0-9a-f-]{36}$/i.test(charge))return res.sendStatus(400);
   const reference='YMZ_RENT_'+randomUUID().replaceAll('-','');
   const intent=await billingServiceRequest('rpc/create_rent_payment_intent',{method:'POST',body:JSON.stringify({p_charge:charge,p_reference:reference,p_user:user.id})});
   const row=Array.isArray(intent)?intent[0]:intent;
   if(!row||!Number.isSafeInteger(Number(row.amount_kobo)))throw Error('Invalid payment intent');
   const response=await fetch('https://api.paystack.co/transaction/initialize',{method:'POST',headers:{Authorization:'Bearer '+paystackSecretKey,'Content-Type':'application/json'},body:JSON.stringify({email:user.email,amount:Number(row.amount_kobo),currency:'NGN',reference,callback_url:billingFrontendUrl+'/?portal=account',metadata:{rent_reference:reference}})});
   const data=await response.json();
   if(!response.ok||!data.status||!data.data?.authorization_url)throw Error('Checkout unavailable');
   res.json({authorization_url:data.data.authorization_url});
  }catch{res.status(409).json({error:'Checkout could not be started. An existing pending payment may need administrator reconciliation.'});}
 });
 app.post('/api/rent/webhook',async(req,res)=>{
  if(!testReady())return res.sendStatus(503);
  const expected=Buffer.from(createHmac('sha512',paystackSecretKey).update(req.rawBody||Buffer.alloc(0)).digest('hex'));
  const given=Buffer.from(req.get('x-paystack-signature')||'');
  if(expected.length!==given.length||!timingSafeEqual(expected,given))return res.sendStatus(401);
  if(req.body?.event!=='charge.success')return res.sendStatus(200);
  const ref=String(req.body?.data?.reference||'');
  if(!/^YMZ_RENT_[a-f0-9]{32}$/.test(ref))return res.sendStatus(400);
  try{
   const response=await fetch('https://api.paystack.co/transaction/verify/'+encodeURIComponent(ref),{headers:{Authorization:'Bearer '+paystackSecretKey}});
   const payload=await response.json(), t=payload.data;
   if(!response.ok||!payload.status||t?.status!=='success'||t.currency!=='NGN'||t.domain!=='test'||t.reference!==ref)return res.sendStatus(400);
   await billingServiceRequest('rpc/settle_rent_payment',{method:'POST',body:JSON.stringify({p_reference:ref,p_amount:t.amount})});
   res.sendStatus(200);
  }catch{res.sendStatus(500);}
 });
 app.post('/api/jobs/reminders',async(req,res)=>{
  const secret=process.env.REMINDER_CRON_SECRET;
  const supplied=Buffer.from(req.get('authorization')||''), expected=Buffer.from('Bearer '+(secret||''));
  if(!secret||secret.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);
  if(!resendApiKey||!sender)return res.status(503).json({error:'Email service is not configured.'});
  let stage='enqueue';
  try{
   await billingServiceRequest('rpc/enqueue_workspace_reminders',{method:'POST',body:'{}'});
   stage='claim';
   const jobs=await billingServiceRequest('rpc/claim_workspace_reminders',{method:'POST',body:'{}'});
   let sent=0,failed=0;
   for(const job of jobs||[]){
    stage='eligibility';
    const eligible=await billingServiceRequest('rpc/reminder_still_eligible',{method:'POST',body:JSON.stringify({p_job:job.id})});
    if(!eligible){
     await billingServiceRequest('scheduled_reminder_jobs?id=eq.'+job.id,{method:'PATCH',body:JSON.stringify({status:'failed',attempts:3,updated_at:new Date().toISOString()})});
     continue;
    }
    stage='profile lookup';
    const profiles=await billingServiceRequest('landlord_profiles?user_id=eq.'+job.owner_id+'&select=business_name,brand_primary,brand_accent,brand_image_url');
    const appearance=profiles?.[0]||{};
    let ok=false;
    try{
     const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+resendApiKey,'Content-Type':'application/json','Idempotency-Key':'reminder-'+job.id},body:JSON.stringify({from:sender,to:[job.recipient],subject:job.subject,html:brandedEmail({title:job.subject,category:'Property reminder',brand:appearance.business_name||'Property management',appearance,paragraphs:[job.body]}),text:job.body})});
     ok=response.ok;
    }catch{}
    stage='update delivery';
    await billingServiceRequest('scheduled_reminder_jobs?id=eq.'+job.id,{method:'PATCH',body:JSON.stringify({status:ok?'sent':'failed',updated_at:new Date().toISOString()})});
    if(ok)sent++;else failed++;
   }
   res.json({sent,failed});
  }catch(error){
   const detail=/^Billing database request failed \([0-9]{3}\)$/.test(error?.message||'')?error.message:'Unexpected processing error';
   console.error('Reminder worker failed:',stage,detail);
   res.status(500).json({error:'Reminder processing failed.',stage});
  }
 });
 app.get('/api/operations/health',async(req,res)=>{
  const token=req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  try{
   const user=token&&await authenticate(token);
   if(!user)return res.sendStatus(401);
   const response=await fetch(supabaseUrl+'/rest/v1/rpc/is_platform_admin',{method:'POST',headers:{apikey:supabaseAnonKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
   if(!response.ok||await response.json()!==true)return res.sendStatus(403);
   const access=await billingServiceRequest('account_access_events?created_at=gte.'+encodeURIComponent(new Date(Date.now()-86400000).toISOString())+'&select=user_id');
   const failed=await billingServiceRequest('scheduled_reminder_jobs?status=eq.failed&select=id');
   res.json({backend:'online',database:'reachable',emailConfigured:!!(resendApiKey&&sender),paystackMode:testReady()?'test':'disabled',verifiedSessionsLast24h:access?.length||0,failedReminderJobs:failed?.length||0,checkedAt:new Date().toISOString()});
  }catch{res.status(503).json({error:'Health check unavailable.'});}
 });
}
