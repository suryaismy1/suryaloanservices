src=open('/home/claude/proj/public/index.html.base',encoding='utf-8').read(); out=src
def rep(old,new):
    global out
    assert out.count(old)==1,(out.count(old),old[:70]); out=out.replace(old,new)
css=(".eo{display:flex;gap:8px;align-items:stretch}.eo input{flex:1;min-width:0}"
".eo .btn{padding:10px 16px;white-space:nowrap;font-size:14px}.eo .btn:disabled{opacity:.6;cursor:not-allowed}"
"#ob{margin-top:12px}.em-msg{margin-top:8px;border-radius:10px;padding:10px 12px;font-size:14px}"
".em-msg[hidden]{display:none}.em-msg.good{background:#e7f7ee;border:1px solid #9bd8b4}"
".em-msg.bad{background:#fdeaea;border:1px solid #e3a3a3}.aa-note{margin-top:6px}\n")
i=out.index('</style>'); out=out[:i]+css+out[i:]
old_email='<div><label for="em">Email ID</label><input id="em" name="email" type="email" autocomplete="email" placeholder="example@email.com"></div>'
new_email=('<div><label for="em">Email ID</label>'
 '<div class="eo"><input id="em" name="email" type="email" autocomplete="email" placeholder="example@email.com" required>'
 '<button class="btn" id="so" type="button">Send OTP</button></div>'
 '<div id="ob" hidden><label for="ot">Enter 6-digit OTP</label>'
 '<div class="eo"><input id="ot" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit OTP">'
 '<button class="btn" id="vo" type="button">Verify OTP</button></div></div>'
 '<p class="em-msg" id="om" role="status" aria-live="polite" hidden></p></div>\n'
 '<div><label for="aa">Aadhaar Last 4 Digits</label>'
 '<input id="aa" type="text" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" minlength="4" required autocomplete="off" '
 'autocapitalize="off" spellcheck="false" placeholder="Last 4 digits only" title="Enter exactly 4 digits" aria-describedby="aan">'
 '<p class="note aa-note" id="aan">Used only to verify your identity for this loan request and visible only to authorised staff. '
 'Please do not enter your full Aadhaar number.</p></div>')
rep(old_email,new_email)
# remove ONLY the hidden Web3Forms access key input (the key must not stay in the page)
import re
m=re.findall(r'<input[^>]*type="hidden"[^>]*name="access_key"[^>]*>|<input[^>]*name="access_key"[^>]*type="hidden"[^>]*>',out); assert len(m)==1,m
out=out.replace(m[0],'')
# send(): gate, then post to the Netlify Function with the verified session
rep("if(f.elements['bot-field'].value){g('ok').style.display='block';return false}b.disabled=true;",
    "if(f.elements['bot-field'].value){g('ok').style.display='block';return false}if(!window.sOtp||!sOtp.gate())return false;b.disabled=true;")
rep("fetch('https://api.web3forms.com/submit',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(f)))}).then(function(r){return r.json().then(function(d){if(!r.ok||!d.success)throw 0})}).then(function(){f.reset();sync();sw();g('ok').style.display='block'})",
    "fetch('/.netlify/functions/submit-loan',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:sOtp.auth()},body:JSON.stringify(Object.assign(Object.fromEntries(new FormData(f)),{aadhaar_last4:sOtp.aadhaar()}))}).then(function(r){return r.json().then(function(d){if(!r.ok||!d.success){if(d&&d.message)sOtp.note(d.message);throw 0}})}).then(function(){f.reset();sync();sw();sOtp.reset();g('ok').style.display='block'})")
js=open('/home/claude/proj/tests/otp_aadhaar.js',encoding='utf-8').read()
j=out.rindex('</script>')+len('</script>')
out=out[:j]+'\n<script src="config.js"></script>\n<script>\n'+js+'\n</script>'+out[j:]
open('/home/claude/proj/public/index.html','w',encoding='utf-8').write(out)
print('built', len(src),'->',len(out))
