// Checks the second sign-in code, the records download permission and the password reset rules.
// Run:  node supabase/test-golive.mjs   (made-up people only; not at the same time as test-access.mjs)
import fs from 'node:fs';import {createHmac} from 'node:crypto';
const U='https://ucahgvjnblbnykimaxet.supabase.co',K='sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
const file=new URL('./test-accounts.json',import.meta.url),A=JSON.parse(fs.readFileSync(file));
let bad=0,n=0;const t=(m,ok,x='')=>{n++;if(!ok){bad++;console.log('FAIL',m,JSON.stringify(x)?.slice(0,400))}};
const req=async(m,path,tok,b)=>{const r=await fetch(U+path,{method:m,headers:{apikey:K,'content-type':'application/json',...(tok&&{authorization:'Bearer '+tok})},body:b&&JSON.stringify(b)});let j;try{j=await r.json()}catch{}return{s:r.status,b:j}};
const login=async(e,p)=>{const r=await req('POST','/auth/v1/token?grant_type=password',null,{email:e,password:p});if(!r.b?.access_token)throw Error('login '+e+JSON.stringify(r.b));return r.b.access_token};
const fn=(name,tk,b)=>req('POST','/functions/v1/'+name,tk,b),get=(tk,q)=>req('GET','/rest/v1/'+q,tk),rpc=(tk,f)=>req('POST','/rest/v1/rpc/'+f,tk,{});
const skew=new Date((await fetch(U+'/auth/v1/health',{headers:{apikey:K}})).headers.get('date'))-Date.now(); // this computer's clock may be wrong
const totp=(secret,step=0)=>{const a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';for(const c of secret)bits+=a.indexOf(c).toString(2).padStart(5,'0');const key=Buffer.from(bits.match(/.{8}/g).map(x=>parseInt(x,2))),c=Buffer.alloc(8);c.writeBigUInt64BE(BigInt(Math.floor((Date.now()+skew)/30000)+step));const h=createHmac('sha1',key).update(c).digest(),o=h[19]&15;return String((h.readUInt32BE(o)&0x7fffffff)%1e6).padStart(6,'0')};
const ad=await login(A.admin.email,A.admin.password);
if(!A.admin2){const r=await fn('people',ad,{action:'create',person:{role:'admin',full_name:'Test Admin Two',email:'admin2.test@example.com'}});if(r.s!==200)throw Error(JSON.stringify(r));
  const password=crypto.randomUUID().slice(0,18),tmp=await login('admin2.test@example.com',r.b.password);await fn('change-password',tmp,{current:r.b.password,password});A.admin2={email:'admin2.test@example.com',password,id:r.b.id};fs.writeFileSync(file,JSON.stringify(A,null,1));}
const B=A.admin2,one=await login(B.email,B.password),st=await login(A.student.email,A.student.password),te=await login(A.teacher.email,A.teacher.password);
let r;const office=async tk=>[(await get(tk,'guardians?select=id')).b?.length>0,(await get(tk,'activity_log?select=id&limit=1')).b?.length>0,(await get(tk,'profiles?select=id')).b?.length>2,(await get(tk,'payments?select=id&limit=1')).b?.length>0];
t('without a second code the office works as before',(await office(one)).every(Boolean));t('state is ok',(await rpc(one,'my_code_state')).b==='ok');
// set one up
const f=(await req('POST','/auth/v1/factors',one,{factor_type:'totp',friendly_name:'test '+Date.now()})).b;
t('an unfinished set-up locks nobody out',(await office(one)).every(Boolean));
const verify=async(tk,code)=>{const c=(await req('POST',`/auth/v1/factors/${f.id}/challenge`,tk,{})).b;return req('POST',`/auth/v1/factors/${f.id}/verify`,tk,{challenge_id:c.id,code})};
r=await verify(one,'000000');t('a wrong code is refused',r.s>=400,r);
r=await verify(one,totp(f.totp.secret));const two=r.b.access_token;t('the right code is accepted',!!two,r);
t('with the code, the office opens',(await office(two)).every(Boolean)&&(await rpc(two,'my_code_state')).b==='ok');
// someone who only has the password
const thief=await login(B.email,B.password);
t('password alone: no office records',(await office(thief)).every(x=>!x),await office(thief));t('password alone: state says code',(await rpc(thief,'my_code_state')).b==='code');
for(const b of[{action:'create',person:{role:'admin',full_name:'Bad Person',email:'bad@example.com'}},{action:'reset',id:A.student.id},{action:'remove_code',id:A.admin2.id}]){r=await fn('people',thief,b);t('password alone cannot '+b.action,r.s===403&&/second code/.test(r.b.error),r)}
r=await req('DELETE','/auth/v1/factors/'+f.id,thief);t('password alone cannot switch the code off',r.s>=400,r);
r=await rpc(thief,'record_backup');t('password alone cannot take a backup',r.s===403,r);
r=await req('POST','/storage/v1/object/sign/submissions/x',thief,{expiresIn:60});t('password alone cannot open files',r.s>=400,r);
r=await req('POST','/rest/v1/programmes',thief,{name:'Bad',position:99});t('password alone cannot add',r.s>=400,r);
// others
for(const[w,k]of[['student',st],['teacher',te]]){r=await rpc(k,'record_backup');t(w+' cannot take a backup',r.s===403,r);r=await fn('people',k,{action:'remove_code',id:B.id});t(w+' cannot remove a code',r.s===403,r);
  r=await rpc(k,'password_from_email');t(w+' cannot fake an email reset',r.s===403,r);}
for(const x of['my_code_state','record_backup','password_from_email']){r=await rpc(null,x);t('visitor cannot call '+x,r.s===401||r.s===403||r.s===404,r)}
for(const x of['admin_state','people_code_removed']){r=await req('POST','/rest/v1/rpc/'+x,two,{p_uid:B.id,p_aal:'aal2',p_actor:B.id});t('pages cannot call '+x,r.s>=400,r)}
// a lost phone
r=await fn('people',two,{action:'remove_code',id:B.id});t('cannot remove your own this way',r.s===400,r);
r=await fn('people',ad,{action:'remove_code',id:B.id});t('another admin can remove it',r.s===200,r);
t('they can get in again',(await office(await login(B.email,B.password))).every(Boolean));
r=await fn('people',ad,{action:'remove_code',id:B.id});t('nothing left to remove',r.s===400&&/not set up/.test(r.b.error),r);
r=(await get(ad,'activity_log?select=action,subject_id&order=id.desc&limit=1')).b;t('removal is logged',r[0].action==='code_removed'&&r[0].subject_id===B.id,r);
console.log(bad?`${bad} of ${n} FAILED`:`ALL ${n} PASSED`);
