/* Email OTP (Supabase Auth, delivered by your Brevo SMTP) + Aadhaar last-4 for the Loan Request Form.
   Settings come from /config.js (public Supabase URL + anon key only). The server (Netlify Function) re-checks everything. */
(function(){
var C=window.SURYA_CONFIG||{},SB_URL=C.SUPABASE_URL||'https://YOUR-PROJECT-REF.supabase.co',SB_KEY=C.SUPABASE_ANON_KEY||'YOUR-SUPABASE-ANON-KEY';
var OTP_TTL=600,COOLDOWN=60,MAX_TRIES=5; /* OTP_TTL must not exceed "Email OTP Expiration" in Supabase Auth settings */
function $(i){return document.getElementById(i)}
var em=$('em'),so=$('so'),ob=$('ob'),ot=$('ot'),vo=$('vo'),om=$('om'),aa=$('aa');
if(!em||!so||!ob||!ot||!vo||!om||!aa)return;
var tok=null,tokExp=0,vEmail='',sentTo='',sentAt=0,tries=0,cd=0,timer=null,busy=false;
function cfg(){return SB_URL.indexOf('YOUR-')<0&&SB_KEY.indexOf('YOUR-')<0}
function norm(){return em.value.trim().toLowerCase()}
function msg(t,ok){om.hidden=!t;om.textContent=t||'';om.className='em-msg '+(ok?'good':'bad')}
function api(path,body){return fetch(SB_URL+path,{method:'POST',headers:{'Content-Type':'application/json',apikey:SB_KEY},body:JSON.stringify(body)}).then(function(r){return r.text().then(function(t){var j={};try{j=t?JSON.parse(t):{}}catch(x){}return{ok:r.ok,status:r.status,j:j}})})}
function startCd(s){cd=s;clearInterval(timer);tick();timer=setInterval(tick,1000);
function tick(){if(cd<=0){clearInterval(timer);so.disabled=false;so.textContent='Resend OTP';return}so.disabled=true;so.textContent='Resend OTP in '+cd+'s';cd--}}
function reset(){if(tok){fetch(SB_URL+'/auth/v1/logout',{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+tok}}).catch(function(){})}
tok=null;tokExp=0;vEmail='';sentTo='';sentAt=0;tries=0;cd=0;clearInterval(timer);so.disabled=false;so.textContent='Send OTP';ob.hidden=true;ot.value='';msg('')}
function sendOtp(){if(busy||cd>0||vEmail)return;var e=norm();
if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)){msg('Please enter a valid email address.');em.focus();return}
if(!cfg()){msg('Email verification is not available right now. Please email loans@suryaloanservices.in.');return}
busy=true;so.disabled=true;msg('Sending OTP...',true);
api('/auth/v1/otp',{email:e,create_user:true}).then(function(r){
if(r.ok){sentTo=e;sentAt=Date.now();tries=0;ot.value='';ob.hidden=false;msg('OTP sent to '+e+'. Please check your inbox (and spam folder). It is valid for '+Math.round(OTP_TTL/60)+' minutes.',true);startCd(COOLDOWN);ot.focus()}
else if(r.status===429){var m=/(\d+)\s*seconds?/.exec(r.j.msg||r.j.message||'');if(m){msg('Please wait '+m[1]+' seconds before requesting another OTP.');startCd(+m[1])}else{msg('Too many OTP requests. Please try again after some time.');so.disabled=false}}
else if(r.status===400||r.status===422){msg('We could not send an OTP to this email address. Please check it and try again.');so.disabled=false}
else{msg('We could not send the OTP right now. Please try again in a moment.');so.disabled=false}
}).catch(function(){msg('Network problem. Please check your internet connection and try again.');so.disabled=false}).finally(function(){busy=false;if(cd>0)so.disabled=true})}
function verify(){if(busy||vEmail)return;var c=ot.value.replace(/\D/g,'');
if(!sentAt){msg('Please request an OTP first.');return}
if(c.length!==6){msg('Please enter the 6-digit OTP.');ot.focus();return}
if(Date.now()-sentAt>OTP_TTL*1000){msg('This OTP has expired. Please request a new OTP.');ot.value='';return}
if(tries>=MAX_TRIES){msg('Too many incorrect attempts. Please request a new OTP.');return}
busy=true;vo.disabled=true;
api('/auth/v1/verify',{type:'email',email:sentTo,token:c}).then(function(r){
if(r.ok&&r.j.access_token){tok=r.j.access_token;tokExp=Date.now()+(r.j.expires_in||3600)*1000;vEmail=sentTo;clearInterval(timer);cd=0;ob.hidden=true;ot.value='';so.disabled=true;so.textContent='Verified \u2713';msg('Email verified successfully.',true)}
else if(r.status===429){msg('Too many attempts. Please wait a few minutes and try again.')}
else if(r.status>=500){msg('Verification is unavailable right now. Please try again in a moment.')}
else{tries++;ot.value='';if(Date.now()-sentAt>OTP_TTL*1000)msg('This OTP has expired. Please request a new OTP.');else if(tries>=MAX_TRIES)msg('Too many incorrect attempts. Please request a new OTP.');else msg('Incorrect OTP. Please check the code and try again ('+(MAX_TRIES-tries)+' attempt'+(MAX_TRIES-tries==1?'':'s')+' left).');ot.focus()}
}).catch(function(){msg('Network problem. Please check your internet connection and try again.')}).finally(function(){busy=false;vo.disabled=false})}
so.onclick=sendOtp;vo.onclick=verify;
ot.addEventListener('input',function(){ot.value=ot.value.replace(/\D/g,'').slice(0,6)});
ot.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();verify()}});
em.addEventListener('keydown',function(e){if(e.key==='Enter'&&!vEmail){e.preventDefault();sendOtp()}});
em.addEventListener('input',function(){if(sentAt||tok){if(norm()!==vEmail){reset()}}});
aa.addEventListener('input',function(){aa.setCustomValidity('');var v=aa.value.replace(/\D/g,'').slice(0,4);if(v!==aa.value)aa.value=v});
aa.addEventListener('paste',function(e){var d=((e.clipboardData||window.clipboardData).getData('text')||'').replace(/\D/g,'');e.preventDefault();
if(d.length>4){aa.value='';aa.setCustomValidity('Please enter only the last 4 digits of your Aadhaar.');aa.reportValidity();return}aa.setCustomValidity('');aa.value=d});
window.sOtp={
gate:function(){var e=norm();
if(tok&&Date.now()>tokExp-30000){reset();msg('Your email verification has expired. Please verify your email again.');em.focus();return false}
if(!tok||vEmail!==e){msg('Please verify your email with the OTP before submitting your request.');em.focus();return false}
if(!/^[0-9]{4}$/.test(aa.value)){aa.focus();return false}
return true},
auth:function(){return 'Bearer '+tok},
aadhaar:function(){return aa.value},
note:function(t){msg(t)},
reset:reset};
})();
