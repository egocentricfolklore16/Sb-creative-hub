// Signs in as each role and tries to do things it should not. Uses made-up people only.
// Run:  node supabase/test-access.mjs
import fs from 'node:fs';
const U='https://ucahgvjnblbnykimaxet.supabase.co',K='sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
const file=new URL('./test-accounts.json',import.meta.url),A=JSON.parse(fs.readFileSync(file));
let bad=0;const t=(n,ok,x='')=>{console.log(ok?'pass':'FAIL',n,ok?'':JSON.stringify(x));if(!ok)bad++};
const req=async(path,tok,o={})=>{const r=await fetch(U+path,{...o,headers:{apikey:K,'content-type':'application/json',...(tok&&{authorization:'Bearer '+tok}),...o.headers}});let b;try{b=await r.json()}catch{}return{s:r.status,b}};
const login=async(email,password)=>req('/auth/v1/token?grant_type=password',null,{method:'POST',body:JSON.stringify({email,password})});
const tok=async a=>{const r=await login(a.email,a.password);if(!r.b?.access_token)throw Error('login '+a.email+JSON.stringify(r));return r.b.access_token};
const fn=(n,tk,b)=>req('/functions/v1/'+n,tk,{method:'POST',body:JSON.stringify(b)});
const get=(tk,q)=>req('/rest/v1/'+q,tk);
const T=['profiles','profile_private','user_roles','students','guardians','activity_log'];

const admin=await tok(A.admin);
t('admin signs in',!!admin);
const list=(await get(admin,'profiles?select=id,full_name,user_roles(role),students(student_no),profile_private(email)')).b;
t('admin reads people',Array.isArray(list)&&list.length>0,list);

// create the test people once, through the real function
const base={phone:'0800 000 0002',address:'1 Test Street'};
const make=async(key,person,own)=>{ if(A[key]?.id)return;
  const r=await fn('people',admin,{action:'create',person:{...base,...person}});
  t('create '+key,r.s===200,r); if(r.s!==200)return;
  A[key]={...A[key],id:r.b.id,sign_in:r.b.sign_in,email:person.email||r.b.student_no.toLowerCase()+'@students.portal.invalid'};
  if(own){const tmp=(await login(A[key].email,r.b.password)).b.access_token;
    const before=(await get(tmp,'profile_private?select=*')).b; t(key+' sees no details until password is changed',before.length===0,before);
    const c=await fn('change-password',tmp,{current:r.b.password,password:A[key].password}); t(key+' first password change',c.s===200,c);
    t(key+' temporary password stops working',(await login(A[key].email,r.b.password)).s===400);}
  else A[key].password=r.b.password;
  fs.writeFileSync(file,JSON.stringify(A,null,1)); };
const g={name:'Test Guardian',relationship:'Mother',phone:'0800 000 0009',consent:true};
await make('teacher',{role:'teacher',full_name:'Test Teacher',email:A.teacher.email},true);
await make('student',{role:'student',full_name:'Test Student',email:A.student.email,date_of_birth:'2003-05-10'},true);
await make('child',{role:'student',full_name:'Test Child',date_of_birth:'2014-03-02',guardian:g},false);

// bad registrations are refused and leave nothing behind
const count=async()=>(await get(admin,'profiles?select=id')).b.length,n0=await count();
for(const[n,p]of[['under 18 without guardian',{role:'student',full_name:'No Guardian',date_of_birth:'2014-01-01'}],
  ['under 18 without consent',{role:'student',full_name:'No Consent',date_of_birth:'2014-01-01',guardian:{...g,consent:false}}],
  ['teacher without email',{role:'teacher',full_name:'No Email'}],['duplicate email',{role:'teacher',full_name:'Copy Cat',email:A.teacher.email}],
  ['unknown role',{role:'owner',full_name:'Bad Role',email:'x.test@example.com'}],['bad phone',{role:'teacher',full_name:'Bad Phone',email:'y.test@example.com',phone:'abc'}]]){
  const r=await fn('people',admin,{action:'create',person:p});t('refuses '+n+': '+r.b?.error,r.s===400,r);}
t('nothing left behind',await count()===n0);

for(const who of['teacher','student']){
  const tk=await tok(A[who]),id=A[who].id;
  for(const x of T.filter(x=>x!=='profiles'&&x!=='students')){/* those two are checked in test-school.mjs */const r=await get(tk,x+'?select=*');const mine=Array.isArray(r.b)&&r.b.every(y=>(y.profile_id||y.id)===id);
    t(`${who} ${x}: only own`,r.s===200&&mine&&(!['guardians','activity_log'].includes(x)||r.b.length===0),r);}
  for(const[m,q,b]of[['POST','user_roles',{profile_id:id,role:'admin'}],['PATCH','user_roles?profile_id=eq.'+id,{role:'admin'}],['PATCH','profiles?id=eq.'+id,{full_name:'Hacked'}],
    ['PATCH','profile_private?profile_id=eq.'+id,{email:'z@example.com'}],['DELETE','profiles?id=eq.'+id],['PATCH','students?profile_id=eq.'+id,{status:'graduated'}],['POST','activity_log',{action:'fake'}]])
    {const r=await req('/rest/v1/'+q,tk,{method:m,body:b&&JSON.stringify(b)});t(`${who} cannot ${m} ${q.split('?')[0]}`,r.s===403,r);}
  const other=await req('/rest/v1/profile_private?profile_id=eq.'+list.find(p=>p.user_roles.some(r=>r.role==='admin')).id,tk,{method:'PATCH',headers:{prefer:'return=representation'},body:'{"phone":"0800 111 1111"}'});
  t(who+' cannot change another phone',other.s===200&&other.b.length===0,other);
  const own=await req('/rest/v1/profile_private?profile_id=eq.'+id,tk,{method:'PATCH',headers:{prefer:'return=representation'},body:'{"phone":"0800 000 0003"}'});
  t(who+' can change own phone',own.b?.length===1,own);
  for(const a of['create','update','reset','status'])t(`${who} cannot people/${a}`,(await fn('people',tk,{action:a,id,status:'active',person:{}})).s===403);
  t(who+' cannot call people_create directly',[401,403,404].includes((await req('/rest/v1/rpc/people_create',tk,{method:'POST',body:JSON.stringify({p_actor:id,p_uid:id,p_student_no:'x',p:{}})})).s));
}
for(const x of T){const r=await get(null,x+'?select=*');t('visitor cannot read '+x,r.s===401||r.s===403,r);}
t('visitor cannot use people',(await fn('people',null,{action:'create'})).s===401);

// suspend: an open session is locked out at once
const st=await tok(A.student);
t('suspend',(await fn('people',admin,{action:'status',id:A.student.id,status:'suspended'})).s===200);
t('suspended session reads nothing private',(await get(st,'profile_private?select=*')).b.length===0);
t('suspended cannot sign in',(await login(A.student.email,A.student.password)).b?.error_code==='user_banned');
t('restore',(await fn('people',admin,{action:'status',id:A.student.id,status:'active'})).s===200);
t('restored can sign in',!!(await tok(A.student)));
const me=list.find(p=>p.user_roles.some(r=>r.role==='admin')).id;
t('admin cannot suspend self',(await fn('people',admin,{action:'status',id:me,status:'suspended'})).s===400);
const st2=await req('/auth/v1/settings',null);console.log('public sign-up is',st2.b?.disable_signup?'off':'ON (turn it off in Supabase)');
console.log(bad?bad+' FAILED':'ALL PASSED');
