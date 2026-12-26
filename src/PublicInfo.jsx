import React from 'react';
import {ArrowLeft,ArrowRight,Building2,Users,KeyRound,ShieldCheck,Wallet,MessageCircle} from 'lucide-react';


const support='hello@yemilazproperties.com';
export default function PublicInfo({contact,onBack,onSignIn,onComplaint,onFeature,onPolicy,onContact}) {
  const email = subject => 'mailto:'+support+'?subject='+encodeURIComponent(subject);
  const cards = contact ? [
    [Building2,'Listings and viewings','For prices, fees, availability or a viewing, contact the advertiser on the listing. Use Report listing if the advert looks misleading.','Browse properties','/#homes'],
    [MessageCircle,'Tenancy concerns','Send routine repairs through Maintenance in your tenant portal. For a dispute, include the property, relevant dates and the outcome you need.','Open complaint room',onComplaint],
    [KeyRound,'Account access','Use Forgot password on the sign-in screen. If a role or tenancy is missing, tell us which portal you expected to see.','Email account support',email('Account access')],
    [Wallet,'Payments and plans','Include the payment reference, date, amount and whether it was rent or a subscription. Leave out card details and banking codes.','Email billing support',email('Payment enquiry')],
    [ShieldCheck,'Privacy and corrections','Tell us which record you want to access, correct or remove. We may need to confirm your identity before acting.','Email a privacy request',email('Privacy request')],
    [Users,'General enquiries','For partnerships, feedback or a technical problem, describe what you were trying to do and the page you were on.','Email our team',email('General enquiry')]
  ] : [
    [Building2,'Find a place','Compare properties for rent or sale in Nigeria, ask the advertiser about fees and arrange a viewing. For shorter visits, send a stay request to the host.','Explore the marketplace',()=>onFeature('property-marketplace')],
    [KeyRound,'Manage a tenancy','Landlords and developers can keep property records, assign team members and follow rent, lease dates and maintenance requests.','Explore tenancy tools',()=>onFeature('tenant-management')],
    [Users,'Work with your team','Tenants, agents, caretakers and lawyers use separate pages for their work. What each person sees depends on their role and the records linked to them.','See how access works',()=>onFeature('team-roles')],
    [ShieldCheck,'Make an informed decision','Advertisers provide listing details. Check the property, confirm who can act for the owner and review written charges before you pay.','Read the safety guide',()=>onPolicy('tenancy-safety')]
  ];
  return <section className="yp-info">
    <button className="policy-back-link" onClick={onBack}><ArrowLeft size={16}/> Back to home</button>
    <header>
      <span>YEMILAZ PROPERTIES</span>
      <h1>{contact?'Contact us':'About us'}</h1>
      <p>{contact?'Choose the team or property contact that can help with your request. You can also email us directly.':'Yemilaz Properties is a Nigerian property platform for finding a home, managing a tenancy and keeping the people responsible for a property connected.'}</p>
      {contact ? <a href={'mailto:'+support}>{support}</a> : <a href="/#features">Explore platform features <ArrowRight size={16}/></a>}
    </header>
    <div className="yp-cards">{cards.map(([Icon,title,body,label,action])=>
      <article key={title}><Icon size={22} aria-hidden="true"/><h2>{title}</h2><p>{body}</p>
        {typeof action==='string'?<a href={action}>{label} <ArrowRight size={15}/></a>:<button onClick={action}>{label} <ArrowRight size={15}/></button>}
      </article>)}</div>
    <aside>{contact ? <><h2>Before you send</h2><p>Never share passwords, one-time codes or card PINs. Hide personal details in screenshots. For immediate danger, contact local emergency services.</p><button onClick={()=>onPolicy('privacy')}>Read the privacy notice</button></> :
      <><h2>Already a member?</h2><p>Sign in with your existing email to manage your account or request another role.</p><button onClick={onSignIn}>Sign in</button> <button onClick={onContact}>Contact us</button></>}</aside>
  </section>;
}
