import {randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {brandedEmail} from './email-template.mjs';

export function installWorkspaceServices(app,{authenticate,billingServiceRequest,isAllowedOrigin,paystackSecretKey,paystackMode,paystackConfigured,verifyPaystackRequest,resendApiKey,sender,billingFrontendUrl,supabaseUrl,supabaseAnonKey,createPaymentReceiptPdf}) {
 const testReady=paystackConfigured;

 const provider=async(path,options={})=>{
  const r=await fetch('https://api.paystack.co/'+path,{...options,headers:{Authorization:'Bearer '+paystackSecretKey,'Content-Type':'application/json'}});
  const body=await r.json().catch(()=>({}));if(!r.ok||!body.status){const error=Error('Paystack request failed');error.providerStatus=r.status;
   const reason=String(body.message||'').toLowerCase();
   error.category=/permission|unauthori|forbidden|access denied/.test(reason)||[401,403].includes(r.status)?'access':
    /bank|account number|resolve/.test(reason)?'bank':
    /business|integration|compliance|verified/.test(reason)?'eligibility':
    r.status===429?'rate-limit':'unknown';
   throw error;}return body.data;
 };
 const signedUser=async req=>{const token=req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];return token&&await authenticate(token);};
 app.get('/api/settlements/banks',async(req,res)=>{
  if(!paystackConfigured())return res.sendStatus(503);
  try{const user=await signedUser(req);if(!user?.id)return res.sendStatus(401);
   const banks=await provider('bank?country=nigeria&perPage=200');res.json(banks.filter(b=>b.active).map(b=>({name:b.name,code:b.code})));
  }catch{res.status(502).json({error:'Could not load banks. Check Paystack permissions.'});}
 });
 app.post('/api/settlements/subaccount',async(req,res)=>{
  if(!paystackConfigured()||!req.get('origin')||!await isAllowedOrigin(req.get('origin')))return res.sendStatus(403);
  let stage='authorization';
  try{
   const user=await signedUser(req);if(!user?.id)return res.sendStatus(401);
   const profiles=await billingServiceRequest('landlord_profiles?select=user_id,full_name&user_id=eq.'+encodeURIComponent(user.id));
   if(!profiles?.[0])return res.sendStatus(403);
   const {bank_code,account_number,consent}=req.body||{};
   if(consent!==true||!/^\d{10}$/.test(String(account_number))||!/^\d{3,6}$/.test(String(bank_code)))return res.status(400).json({error:'Enter valid Nigerian bank details and confirm consent.'});
   stage='bank verification';
   const resolved=await provider('bank/resolve?account_number='+encodeURIComponent(account_number)+'&bank_code='+encodeURIComponent(bank_code));
   if(!resolved?.account_name)throw Error('Missing resolved account name');
   stage='subaccount creation';
   const sub=await provider('subaccount',{method:'POST',body:JSON.stringify({business_name:profiles[0].full_name||'Landlord',settlement_bank:bank_code,account_number,percentage_charge:0})});
   if(!sub.subaccount_code)throw Error('Missing subaccount');
   stage='saving settlement request';
   await billingServiceRequest('rpc/request_settlement_from_server',{method:'POST',body:JSON.stringify({p_owner:user.id,p_code:sub.subaccount_code,p_label:resolved.account_name})});
   res.json({ok:true,account_name:resolved.account_name});
  }catch(error){
   console.error('Settlement failure:',stage,'provider status:',error.providerStatus||'unavailable','category:',error.category||'unknown');
   if(stage==='subaccount creation'&&error.category){
    const reasons={access:'Paystack denied subaccount access. Check the server key permissions and integration mode.',
     bank:'Paystack rejected the settlement bank details. Verify the bank supports subaccounts and check the account details.',
     eligibility:'Paystack rejected the business or integration details. Check your Paystack business eligibility.',
     'rate-limit':'Paystack is temporarily rate limiting requests. Try again later.'};
    if(reasons[error.category])return res.status(502).json({error:reasons[error.category]});
   }
   const message=stage==='bank verification'?'Bank verification failed. Check the bank and account number. If correct, ask the administrator to check Paystack verification access.':
    stage==='subaccount creation'?'Paystack could not create the subaccount. Ask the administrator to check subaccount permissions and account eligibility.':
    stage==='saving settlement request'?'Paystack created a subaccount, but saving failed. Contact the administrator before retrying to avoid duplicates.':
    'Settlement authorization failed. Contact the administrator.';
   res.status(502).json({error:message});
  }
 });
 app.post('/api/settlements/review',async(req,res)=>{
  if(!paystackConfigured()||!req.get('origin')||!await isAllowedOrigin(req.get('origin')))return res.sendStatus(403);
  try{
   const user=await signedUser(req);if(!user?.id)return res.sendStatus(401);
   const admins=await billingServiceRequest('platform_admins?select=user_id&user_id=eq.'+encodeURIComponent(user.id));
   if(!admins?.length)return res.sendStatus(403);
   const {owner,code,approved,bps}=req.body||{};
   if(!/^[0-9a-f-]{36}$/i.test(owner||'')||!/^ACCT_[a-zA-Z0-9]+$/.test(code||'')||typeof approved!=='boolean'||!Number.isInteger(bps)||bps<0||bps>10000)return res.sendStatus(400);
   let label='';
   if(approved){const sub=await provider('subaccount/'+encodeURIComponent(code));if(sub.subaccount_code!==code||sub.domain!==paystackMode||sub.is_active===false)throw Error('Invalid subaccount');label=String(sub.account_name||sub.business_name||'Verified subaccount');}
   await billingServiceRequest('rpc/approve_settlement_from_server',{method:'POST',body:JSON.stringify({p_actor:user.id,p_owner:owner,p_code:code,p_approved:approved,p_bps:bps,p_bank_label:label,p_mode:paystackMode})});
   res.json({ok:true,bank_label:label});
  }catch{res.status(409).json({error:'Review failed. Check the subaccount and refresh the request.'});}
 });

 app.get('/api/settlements/receipt/:reference',async(req,res)=>{
  try{
   const user=await signedUser(req);if(!user?.id)return res.sendStatus(401);
   const ref=req.params.reference;if(!/^YMZ_RENT_[a-f0-9]{32}$/.test(ref))return res.sendStatus(400);
   const rows=await billingServiceRequest('rent_payment_intents?select=*&reference=eq.'+encodeURIComponent(ref)+'&status=eq.paid');
   const i=rows?.[0];if(!i||(i.owner_id!==user.id&&i.tenant_user_id!==user.id))return res.sendStatus(404);
   const charges=await billingServiceRequest('service_charges?select=*&id=eq.'+i.charge_id+'&owner_id=eq.'+i.owner_id);
   const c=charges?.[0];if(!c)return res.sendStatus(404);
   const [tenants,landlords,properties]=await Promise.all([
    billingServiceRequest('tenants?select=*&id=eq.'+c.tenant_id+'&owner_id=eq.'+i.owner_id),
    billingServiceRequest('landlord_profiles?select=*&user_id=eq.'+i.owner_id),
    c.property_id?billingServiceRequest('properties?select=*&id=eq.'+c.property_id+'&owner_id=eq.'+i.owner_id):Promise.resolve([])
   ]);
   if(!tenants?.[0]||!landlords?.[0])return res.sendStatus(404);
   const pdf=createPaymentReceiptPdf({charge:c,tenant:tenants[0],landlord:landlords[0],property:properties?.[0]});
   res.set({'Content-Type':'application/pdf','Cache-Control':'no-store','Content-Disposition':'attachment; filename="receipt-'+ref+'.pdf"'});res.send(pdf);
  }catch{res.sendStatus(500);}
 });
 app.post('/api/rent/initialize',async(req,res)=>{
  if(!testReady())return res.status(503).json({error:'Rent checkout is not configured for the selected Paystack mode.'});
  if(!req.get('origin')||!await isAllowedOrigin(req.get('origin')))return res.sendStatus(403);
  try{
   const token=req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
   const user=token&&await authenticate(token);
   if(!user?.id||!user.email)return res.sendStatus(401);
   const charge=String(req.body?.charge_id||'');
   if(!/^[0-9a-f-]{36}$/i.test(charge))return res.sendStatus(400);
   const reference='YMZ_RENT_'+randomUUID().replaceAll('-','');
   const intent=await billingServiceRequest('rpc/create_split_rent_intent',{method:'POST',body:JSON.stringify({p_charge:charge,p_reference:reference,p_user:user.id,p_mode:paystackMode})});
   const row=Array.isArray(intent)?intent[0]:intent;
   if(!row?.settlement_code||!Number.isInteger(row.commission_bps)||!Number.isSafeInteger(Number(row.amount_kobo)))throw Error('Invalid payment intent');
   const response=await fetch('https://api.paystack.co/transaction/initialize',{method:'POST',headers:{Authorization:'Bearer '+paystackSecretKey,'Content-Type':'application/json'},body:JSON.stringify({email:user.email,amount:Number(row.amount_kobo),currency:'NGN',reference,subaccount:row.settlement_code,transaction_charge:Math.round(Number(row.amount_kobo)*row.commission_bps/10000),bearer:'account',callback_url:billingFrontendUrl+'/?portal=account',metadata:{rent_reference:reference}})});
   const data=await response.json();
   if(!response.ok||!data.status||!data.data?.authorization_url)throw Error('Checkout unavailable');
   res.json({authorization_url:data.data.authorization_url});
  }catch{res.status(409).json({error:'Checkout could not be started. An existing pending payment may need administrator reconciliation.'});}
 });
 app.post('/api/rent/webhook',async(req,res)=>{
  if(!testReady())return res.sendStatus(503);
  if(!verifyPaystackRequest(req))return res.sendStatus(401);
  if(req.body?.event!=='charge.success')return res.sendStatus(200);
  const ref=String(req.body?.data?.reference||'');
  if(!/^YMZ_RENT_[a-f0-9]{32}$/.test(ref))return res.sendStatus(400);
  try{
   const response=await fetch('https://api.paystack.co/transaction/verify/'+encodeURIComponent(ref),{headers:{Authorization:'Bearer '+paystackSecretKey}});
   const payload=await response.json(), t=payload.data;
   if(!response.ok||!payload.status||t?.status!=='success'||t.currency!=='NGN'||t.domain!==paystackMode||t.reference!==ref)return res.sendStatus(400);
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
   res.json({backend:'online',database:'reachable',emailConfigured:!!(resendApiKey&&sender),paystackMode:testReady()?paystackMode:'disabled',verifiedSessionsLast24h:access?.length||0,failedReminderJobs:failed?.length||0,checkedAt:new Date().toISOString()});
  }catch{res.status(503).json({error:'Health check unavailable.'});}
 });
}
