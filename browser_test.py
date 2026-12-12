import subprocess,time,json,urllib.request,os,sys
from playwright.sync_api import sync_playwright
R=[]
def check(n,c,d=''): R.append(bool(c)); print(('PASS' if c else 'FAIL'),'-',n,('| '+str(d)) if (d and not c) else '')
G=lambda p: json.load(urllib.request.urlopen('http://127.0.0.1:54321'+p))
srv=subprocess.Popen(['node','tests/dev_server.mjs'],env={**os.environ,'TEST_TIMERS':'1','THROTTLE_MS':'8000'},stdout=subprocess.PIPE,cwd='/home/claude/proj'); time.sleep(1.2)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':900}); pg=ctx.new_page()
    ctx.route('**/*',lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort())
    hdr={}
    pg.on('request',lambda q: hdr.update(auth=q.headers.get('authorization')) if 'submit-loan' in q.url else None)
    pg.goto('http://127.0.0.1:54321/'); pg.wait_for_selector('#f')
    msg=lambda: pg.inner_text('#om') if pg.is_visible('#om') else ''
    def rest(): pg.fill('#fn','Asha');pg.fill('#ln','Rao');pg.fill('#p','9876543210');pg.select_option('#w','Salaried');pg.fill('#mi','50000');pg.select_option('#t','Home Loan');pg.select_option('#c','Tenali');pg.fill('#a','500000')
    check('Aadhaar label exact',pg.inner_text('label[for=aa]')=='Aadhaar Last 4 Digits')
    check('Aadhaar/OTP inputs have no name; no access_key in page', pg.get_attribute('#aa','name') is None and pg.get_attribute('#ot','name') is None and not pg.query_selector('input[name=access_key]'))
    rest(); pg.fill('#em','cust@example.com'); pg.fill('#aa','7391'); pg.click('#sb'); time.sleep(.4)
    check('Submit blocked before verification',  'verify your email' in msg().lower() and len(G('/_state')['brevo'])==0, msg())
    pg.fill('#em','bad'); pg.click('#so'); check('Invalid email rejected locally', 'valid email' in msg().lower() and G('/_state')['otpCalls']==0)
    pg.fill('#em','cust@example.com'); pg.click('#so'); pg.wait_for_selector('#ob',state='visible')
    check('OTP sent message + cooldown', 'OTP sent to cust@example.com' in msg() and pg.is_disabled('#so'), msg())
    code=G('/_inbox?email=cust@example.com')['code']; check('6-digit code issued by auth server',len(code or '')==6)
    pg.fill('#ot','000000' if code!='000000' else '111111'); pg.click('#vo'); time.sleep(.4)
    check('Wrong OTP -> incorrect message',  'Incorrect OTP' in msg(), msg())
    time.sleep(3.2); pg.click('#so'); time.sleep(.6)
    check('Early resend -> server 429 handled', 'Please wait' in msg(), msg())
    time.sleep(8.5); pg.click('#so'); time.sleep(.6); new=G('/_inbox?email=cust@example.com')['code']
    check('Resend issues a fresh code', G('/_state')['otpCalls']==3)
    time.sleep(6.6); pg.fill('#ot',new); pg.click('#vo'); time.sleep(.3)
    check('Expired OTP -> expired message, auth server not asked', 'expired' in msg().lower() and G('/_state')['verifyCalls']==1, msg())
    time.sleep(8.2); pg.click('#so'); time.sleep(.6); pg.fill('#ot',G('/_inbox?email=cust@example.com')['code']); pg.click('#vo'); time.sleep(.5)
    check('Correct OTP -> verified (token from auth server)', 'verified successfully' in msg().lower() and 'Verified' in pg.inner_text('#so'), msg())
    pg.fill('#aa',''); pg.type('#aa','12ab34567'); check('Aadhaar: letters stripped, max 4', pg.input_value('#aa')=='1234')
    pg.evaluate("t=>{const a=document.getElementById('aa');a.value='';a.focus();const dt=new DataTransfer();dt.setData('text',t);a.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))}",'123456789012')
    check('Aadhaar: full 12-digit paste rejected', pg.input_value('#aa')=='' and not pg.evaluate("document.getElementById('aa').checkValidity()"))
    pg.fill('#aa','123'); pg.click('#sb'); time.sleep(.3); check('Aadhaar: 3 digits blocks submit', len(G('/_state')['brevo'])==0)
    pg.fill('#aa','0123'); check('Aadhaar: leading zero kept', pg.input_value('#aa')=='0123')
    pg.fill('#em','other@example.com'); time.sleep(.2)
    check('Editing email invalidates verification', pg.inner_text('#so')=='Send OTP' and not pg.is_disabled('#so'))
    pg.fill('#em','cust@example.com'); time.sleep(8.2); pg.click('#so'); time.sleep(.6); pg.fill('#ot',G('/_inbox?email=cust@example.com')['code']); pg.click('#vo'); time.sleep(.5)
    # --- server outage then success
    G('/_brevo?s=400'); pg.fill('#aa','7391'); pg.click('#sb'); time.sleep(1.2)
    check('Brevo clear rejection -> error shown, claim released', pg.is_visible('#er') and G('/_state')['claims']==[])
    G('/_brevo?s=timeout'); pg.click('#sb'); time.sleep(1.2)
    st=G('/_state'); check('Brevo timeout -> "do not resubmit" message, claim KEPT', 'do not submit again' in msg() and st['claims'] and st['claims'][0][1]['state']=='unconfirmed', msg())
    pg.click('#sb'); time.sleep(.8); check('Resubmit after ambiguous timeout is blocked server-side', 'already used' in msg().lower() and len(G('/_state')['brevo'])==2, msg())
    # --- fresh verification, real happy path
    pg.fill('#em','new@example.com'); time.sleep(8.2); pg.click('#so'); time.sleep(.6); pg.fill('#ot',G('/_inbox?email=new@example.com')['code']); pg.click('#vo'); time.sleep(.5)
    G('/_brevo?s=201'); pg.fill('#aa','7391'); pg.click('#sb'); pg.wait_for_selector('#ok',state='visible',timeout=8000); time.sleep(.4)
    st=G('/_state'); m=st['brevo'][-1]['body']
    check('Happy path: success box shown, email to loans@ with PDF', pg.is_visible('#ok') and m['to'][0]['email']=='loans@suryaloanservices.in' and m['attachment'][0]['name']=='loan-request.pdf')
    check('Email body has no Aadhaar; replyTo is verified email', '7391' not in m['htmlContent']+m['textContent']+m['subject'] and m['replyTo']['email']=='new@example.com')
    check('Form + verification reset, session signed out', pg.input_value('#em')=='' and pg.inner_text('#so')=='Send OTP' and st['logout']>=1)
    # --- direct API abuse
    def post(tok,body):
        rq=urllib.request.Request('http://127.0.0.1:54321/.netlify/functions/submit-loan',data=json.dumps(body).encode(),headers={'Content-Type':'application/json',**({'Authorization':tok} if tok else {})})
        try: return urllib.request.urlopen(rq).status
        except urllib.error.HTTPError as e: return e.code
    full=dict(first_name='A',last_name='B',mobile='9876543210',email='x@example.com',loan_type='Home Loan',aadhaar_last4='7391')
    check('Direct POST without token refused (bypass attempt)', post(None,full)==401)
    check('Direct POST with replayed token refused', post(hdr['auth'],{**full,'email':'new@example.com'})==409)
    check('Direct POST with fake token refused', post('Bearer a.b.c',full)==401)
    b.close()
finally: srv.terminate()
print(f"\n{sum(R)}/{len(R)} passed"); sys.exit(0 if all(R) else 1)
