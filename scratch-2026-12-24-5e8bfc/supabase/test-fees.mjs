// Adds sample fees once, then checks who can see and change money records.
// Run:  node supabase/test-fees.mjs   (run test-school.mjs at least once before)
import fs from 'node:fs';
const U='https://ucahgvjnblbnykimaxet.supabase.co',K='sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
const A=JSON.parse(fs.readFileSync(new URL('./test-accounts.json',import.meta.url)));
let bad=0,n=0;const t=(m,ok,x='')=>{n++;if(!ok){bad++;console.log('FAIL',m,JSON.stringify(x).slice(0,400))}};
const req=async(m,path,tok,b)=>{const r=await fetch(U+path,{method:m,headers:{apikey:K,'content-type':'application/json',prefer:'return=representation',...(tok&&{authorization:'Bearer '+tok})},body:b&&JSON.stringify(b)});let j;try{j=await r.json()}catch{}return{s:r.status,b:j}};
const R='/rest/v1/',login=async a=>{const r=await req('POST','/auth/v1/token?grant_type=password',null,{email:a.email,password:a.password});if(!r.b?.access_token)throw Error('login '+a.email);return r.b.access_token};
const [ad,t1,s1,s2]=await Promise.all([A.admin,A.teacher,A.student,A.child].map(login));
const all=async(q,tk=ad)=>(await req('GET',R+q,tk)).b,post=(tk,tb,b)=>req('POST',R+tb,tk,b),patch=(tk,q,b)=>req('PATCH',R+q,tk,b);
const msg=(r,re)=>r.s>=400&&re.test(r.b?.message||''),none=r=>r.s===403||r.s===401||(r.s===200&&Array.isArray(r.b)&&!r.b.length);
const sid=A.student.id,kid=A.child.id,cls=await all('classes?select=id,name,course_id'),k1=cls.find(c=>/morning/.test(c.name)),k2=cls.find(c=>/Saturday/.test(c.name));
const must=async p=>{const r=await p;if(r.s>=300)throw Error(JSON.stringify(r));return r.b};
if(!(await all('charges?select=id')).length){
  await must(patch(ad,'courses?id=eq.'+k1.course_id,{standard_fee:12000000}));await must(patch(ad,'courses?id=eq.'+k2.course_id,{standard_fee:4500000}));
  const en=async(k,s)=>(await all(`enrolments?select=id&class_id=eq.${k.id}&student_id=eq.${s}`))[0].id;
  await must(post(ad,'charges',[{student_id:sid,enrolment_id:await en(k1,sid),description:'Sample fee: Web Design Basics',amount:12000000,due_on:'2027-01-11'},{student_id:kid,enrolment_id:await en(k2,kid),description:'Sample fee: Coding for Teens',amount:4500000,due_on:'2026-12-20'}]));
  await must(post(ad,'charges',{student_id:sid,description:'Sample registration fee',amount:500000,due_on:'2026-12-20'}));
  await must(post(ad,'payments',{student_id:sid,amount:5000000,method:'transfer',reference:'SAMPLE-001',paid_on:'2026-12-21'}));
  await must(post(ad,'payments',{student_id:kid,amount:2000000,method:'cash',paid_on:'2026-12-22'}));console.log('sample fees added');}
const bal=async(s,tk=ad)=>(await all('student_balances?select=*&student_id=eq.'+s,tk))[0];
const start=await bal(sid);
// reading
t('visitor sees nothing',(await Promise.all(['charges','payments','student_balances'].map(x=>req('GET',R+x+'?select=*')))).every(x=>x.s===401||x.s===403));
for(const x of ['charges','payments','student_balances']){
  const [a,b,c,d]=await Promise.all([s1,s2,t1,ad].map(k=>all(x+'?select=*',k)));
  t('student 1 only own '+x,a.length&&a.every(y=>y.student_id===sid),a);t('student 2 only own '+x,b.length&&b.every(y=>y.student_id===kid),b);
  t('teacher sees no '+x,Array.isArray(c)&&!c.length,c);t('office sees all '+x,new Set(d.map(y=>y.student_id)).size>=2);}
t('student and office agree on the balance',(await bal(sid,s1)).balance===start.balance&&start.balance===start.charged-start.paid,start);
// nobody but the office writes
const ch=(await all('charges?select=id&cancelled_at=is.null&student_id=eq.'+sid))[0].id,py=(await all('payments?select=id&cancelled_at=is.null&student_id=eq.'+sid))[0].id;
for(const[w,k]of[['student',s1],['teacher',t1]]){
  let r=await post(k,'payments',{student_id:sid,amount:100,method:'cash'});t(w+' cannot add a payment',r.s===403,r);
  r=await post(k,'charges',{student_id:sid,description:'Hack',amount:100});t(w+' cannot add a fee',r.s===403,r);
  r=await patch(k,'charges?id=eq.'+ch,{cancel_reason:'free please'});t(w+' cannot cancel a fee',none(r),r);
  r=await patch(k,'payments?id=eq.'+py,{cancel_reason:'hack it'});t(w+' cannot cancel a payment',none(r),r);
  r=await patch(k,'courses?id=eq.'+k1.course_id,{standard_fee:100});t(w+' cannot change a course fee',none(r),r);
  r=await post(k,'rpc/enrol_student',{p_class:k2.id,p_student:sid,p_fee:100});t(w+' cannot enrol',r.s===403,r);}
// the office cannot rewrite history
let r;
for(const[q,b]of[['payments?id=eq.'+py,{amount:1}],['payments?id=eq.'+py,{receipt_no:'X'}],['charges?id=eq.'+ch,{amount:1}],['payments?id=eq.'+py,{cancelled_at:null}]]){r=await patch(ad,q,b);t('office cannot edit '+Object.keys(b),r.s===403,r)}
for(const x of['payments','charges']){r=await req('DELETE',R+x+'?student_id=eq.'+sid,ad);t('office cannot delete '+x,r.s===403,r)}
r=await post(ad,'payments',{student_id:sid,amount:100,method:'cash',receipt_no:'FAKE-1'});t('receipt number cannot be chosen',r.s===403,r);
r=await patch(ad,'payments?id=eq.'+py,{cancel_reason:' '});t('cancelling needs a reason',msg(r,/reason/),r);
for(const[m,b,re]of[['zero',{amount:0,method:'cash'},/./],['negative',{amount:-5,method:'cash'},/./],['unknown method',{amount:5,method:'card'},/./],['transfer without reference',{amount:5,method:'transfer'},/reference/],['future date',{amount:5,method:'cash',paid_on:'2099-01-01'},/future/]]){r=await post(ad,'payments',{student_id:sid,...b});t('refused: '+m,msg(r,re),r)}
r=await post(ad,'charges',{student_id:kid,enrolment_id:(await all('enrolments?select=id&student_id=eq.'+sid))[0].id,description:'Wrong student',amount:5});t('fee must match the student',msg(r,/another student/),r);
t('nothing changed so far',(await bal(sid)).balance===start.balance);
// sending twice, and two at once
const id=crypto.randomUUID(),p={id,student_id:sid,amount:1050,method:'cash'};
const twice=await Promise.all([post(ad,'payments',p),post(ad,'payments',p)]);r=await post(ad,'payments',p);
t('same payment sent three times is saved once',twice.filter(x=>x.s===201).length===1&&twice.some(x=>x.b?.code==='23505')&&r.b?.code==='23505'&&(await all('payments?select=id&id=eq.'+id)).length===1,[twice,r]);
const five=await Promise.all([1,2,3,4,5].map(i=>post(ad,'payments',{student_id:i%2?sid:kid,amount:100,method:'cash'}))),nos=five.map(x=>+x.b[0].receipt_no.split('-')[2]).sort((a,b)=>a-b),one=twice.find(x=>x.s===201).b[0];
t('receipt numbers are unique with no gaps',nos.every((x,i)=>x===+one.receipt_no.split('-')[2]+1+i)&&/^RCP-20\d\d-\d{4,}$/.test(one.receipt_no),[one.receipt_no,nos]);
t('receipt says who received it',one.received_by_name==='Test Admin',one);
t('balance went down',(await bal(sid)).balance===start.balance-1050-300);
for(const x of[one,...five.map(x=>x.b[0])])await must(patch(ad,'payments?id=eq.'+x.id,{cancel_reason:'Automatic test, not a real payment'}));
t('cancelled payments no longer count',(await bal(sid)).balance===start.balance,await bal(sid));
r=await patch(ad,'payments?id=eq.'+id,{cancel_reason:'again please'});t('cannot cancel twice',msg(r,/already cancelled/),r);
// overdue
const old=(await must(post(ad,'charges',{student_id:sid,description:'Automatic test',amount:start.paid+700,due_on:'2020-01-01'})))[0];const ov=await bal(sid);
t('overdue counts only what is past its date',ov.overdue>=700&&ov.overdue<=ov.balance,ov);await must(patch(ad,'charges?id=eq.'+old.id,{cancel_reason:'Automatic test'}));
t('and goes away when cancelled',(await bal(sid)).overdue===start.overdue);
const log=await all('activity_log?select=action,table_name,after,subject_id&order=id.desc&limit=1');t('cancelling is logged with the amount and reason',log[0].table_name==='charges'&&log[0].after.amount===start.paid+700&&log[0].after.cancel_reason==='Automatic test'&&log[0].subject_id===sid,log);
// enrol with a fee
const enr=async()=>(await all(`enrolments?select=*&class_id=eq.${k2.id}&student_id=eq.${sid}`))[0];
if((await enr())?.status==='active')throw Error('test student is already in the Saturday class');
const go=fee=>post(ad,'rpc/enrol_student',{p_class:k2.id,p_student:sid,p_fee:fee,p_due:'2027-01-16'});
r=await go(-5);t('a bad fee stops the enrolment too',r.s>=400&&(await enr())?.status!=='active',r);
r=await go(4000000);const e=await enr(),fee=await all(`charges?select=*&cancelled_at=is.null&enrolment_id=eq.${e.id}`);t('enrolling adds the fee',r.s===200&&e.status==='active'&&fee.length===1&&fee[0].amount===4000000&&/Coding for Teens/.test(fee[0].description),[r,fee]);
r=await go(4000000);t('cannot enrol twice',msg(r,/already in the class/),r);
await must(patch(ad,'enrolments?id=eq.'+e.id,{status:'withdrawn'}));await must(go(4000000));
t('coming back does not charge again',(await all(`charges?select=id&cancelled_at=is.null&enrolment_id=eq.${e.id}`)).length===1);
await must(patch(ad,'enrolments?id=eq.'+e.id,{status:'withdrawn'}));await must(patch(ad,'charges?id=eq.'+fee[0].id,{cancel_reason:'Automatic test'}));
t('everything is back where it started',JSON.stringify(await bal(sid))===JSON.stringify(start),await bal(sid));
console.log(bad?`${bad} of ${n} FAILED`:`ALL ${n} PASSED`);
