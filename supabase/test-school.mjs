// Adds the sample school once, as the test admin, then checks who can see and change what.
// Run:  node supabase/test-school.mjs
import fs from 'node:fs';
const U='https://ucahgvjnblbnykimaxet.supabase.co',K='sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
const file=new URL('./test-accounts.json',import.meta.url),A=JSON.parse(fs.readFileSync(file));
let bad=0,n=0;const t=(m,ok,x='')=>{n++;if(!ok){bad++;console.log('FAIL',m,JSON.stringify(x))}};
const req=async(m,path,tok,b)=>{const r=await fetch(U+path,{method:m,headers:{apikey:K,'content-type':'application/json',prefer:'return=representation',...(tok&&{authorization:'Bearer '+tok})},body:b&&JSON.stringify(b)});let j;try{j=await r.json()}catch{}return{s:r.status,b:j}};
const R='/rest/v1/',login=async a=>{const r=await req('POST','/auth/v1/token?grant_type=password',null,{email:a.email,password:a.password});if(!r.b?.access_token)throw Error('login '+a.email);return r.b.access_token};
const admin=await login(A.admin);
const add=async(tb,rows)=>{const r=await req('POST',R+tb,admin,rows);if(r.s!==201)throw Error(tb+JSON.stringify(r));return r.b};
const all=async(q,tk=admin)=>(await req('GET',R+q,tk)).b;
if(!A.teacher2){const pw='sample-teacher-two-'+Math.random().toString(36).slice(2,8);
  const r=await req('POST','/functions/v1/people',admin,{action:'create',person:{role:'teacher',full_name:'Sample Teacher Two',email:'teacher2.test@example.com'}});
  if(r.s!==200)throw Error(JSON.stringify(r));A.teacher2={email:'teacher2.test@example.com',password:pw,id:r.b.id};
  const tmp=await login({email:A.teacher2.email,password:r.b.password});
  const c=await req('POST','/functions/v1/change-password',tmp,{current:r.b.password,password:pw});if(c.s!==200)throw Error(JSON.stringify(c));
  fs.writeFileSync(file,JSON.stringify(A,null,1));}
if(!(await all('programmes?select=id')).length){
  const names=JSON.parse(fs.readFileSync(new URL('../src/fees.json',import.meta.url))).map(x=>x.programme);
  const p=await add('programmes',names.map((name,i)=>({name,position:i+1})));
  const S='Sample course. Replace this with your own description.';
  const C=[['Web Design Basics','3 months'],['Graphic Design','3 months'],['Working with AI Tools','6 weeks'],['Social Media Marketing','2 months'],['Coding for Teens','6 weeks']];
  const c=await add('courses',C.map(([title,duration],i)=>({programme_id:p[i].id,title,duration,description:S})));
  await add('calendar_events',[{title:'Sample term',type:'term',starts_on:'2027-01-11',ends_on:'2027-03-26'},{title:'Sample mid-term break',type:'holiday',starts_on:'2027-02-15',ends_on:'2027-02-19'},{title:'Sample open day',type:'event',starts_on:'2027-01-09',ends_on:'2027-01-09'}]);
  const k=await add('classes',[{course_id:c[0].id,name:'Sample morning group',room:'Training room',starts_on:'2027-01-11',ends_on:'2027-03-26',capacity:12},{course_id:c[4].id,name:'Sample Saturday group',room:'Workspace',starts_on:'2027-01-16',ends_on:'2027-02-27',capacity:2}]);
  await add('class_teachers',[{class_id:k[0].id,teacher_id:A.teacher.id},{class_id:k[1].id,teacher_id:A.teacher2.id}]);
  await add('enrolments',[{class_id:k[0].id,student_id:A.student.id},{class_id:k[1].id,student_id:A.child.id}]);
  const ses=[];for(let d=new Date('2027-01-11T12:00Z');d<new Date('2027-03-27');d.setUTCDate(d.getUTCDate()+1)){const x=d.toISOString().slice(0,10),w=d.getUTCDay();if(x>='2027-02-15'&&x<='2027-02-19')continue;
    if(w===1||w===3)ses.push({class_id:k[0].id,starts_at:x+'T10:00:00+01:00',ends_at:x+'T12:00:00+01:00',room:'Training room'});
    if(w===6&&x<='2027-02-27')ses.push({class_id:k[1].id,starts_at:x+'T11:00:00+01:00',ends_at:x+'T13:00:00+01:00',room:'Workspace'});}
  await add('class_sessions',ses);
  await add('announcements',[{title:'Welcome to the portal',body:'This is a sample announcement for everyone.',audience:'everyone'},{title:'Teachers only: staff meeting',body:'Sample message that students cannot see.',audience:'teachers'}]);
  await add('announcements',[{title:'Not yet',body:'Sample message planned for later.',audience:'everyone',publish_at:'2027-01-05T00:00:00+01:00'}]);
  await add('announcements',[{title:'Bring a notebook',body:'Sample message for one class.',audience:'class',class_id:k[0].id}]);
  console.log('sample school added');}
const cls=await all('classes?select=id,name'),k1=cls.find(c=>/morning/.test(c.name)).id,k2=cls.find(c=>/Saturday/.test(c.name)).id;
const [t1,t2,s1]=await Promise.all([login(A.teacher),login(A.teacher2),login(A.student)]);
const courses=await all('courses?select=id'),adminId=(await all('user_roles?role=eq.admin&select=profile_id'))[0].profile_id;
await Promise.all([['teacher',t1,k1],['teacher2',t2,k2],['student',s1,k1]].map(async([w,tk,mine])=>{
  for(const q of['classes?select=class_id:id','class_teachers?select=class_id','enrolments?select=class_id&status=neq.withdrawn','class_sessions?select=class_id']){const r=await all(q,tk);t(w+' only own '+q,r.length>0&&r.every(x=>x.class_id===mine),r)}
  const a=await all('announcements?select=title,class_id,publish_at',tk);
  t(w+' announcements',a.some(x=>/Welcome/.test(x.title))&&!a.some(x=>/Not yet/.test(x.title))&&a.some(x=>/staff/.test(x.title))===(w!=='student')&&a.every(x=>!x.class_id||x.class_id===mine),a);
  t(w+' reads courses and calendar',(await all('courses?select=id',tk)).length>=5&&(await all('calendar_events?select=id',tk)).length>=3);
  for(const[tb,b]of[['programmes',{name:'Hack'}],['courses',{programme_id:courses[0].id,title:'Hack'}],['classes',{course_id:courses[0].id,name:'Hack',starts_on:'2027-01-01',ends_on:'2027-01-02'}],['class_teachers',{class_id:k2,teacher_id:A.teacher.id}],
    ['enrolments',{class_id:mine===k1?k2:k1,student_id:A.student.id}],['class_sessions',{class_id:mine,starts_at:'2027-05-01T10:00Z',ends_at:'2027-05-01T11:00Z'}],['calendar_events',{title:'Hack',type:'event',starts_on:'2027-01-01',ends_on:'2027-01-01'}],
    ['announcements',{title:'Hack',body:'x',audience:'everyone'}],['announcements',{title:'Hack',body:'x',audience:'class',class_id:mine===k1?k2:k1}]]){const r=await req('POST',R+tb,tk,b);t(`${w} cannot add ${tb}`,r.s===403,r)}
  for(const[q,b]of[['programmes?position=gt.0',{active:false}],['courses?active=is.true',{active:false}],['classes?capacity=gt.0',{capacity:99}],['enrolments?status=eq.active',{status:'completed'}],['calendar_events?type=eq.term',{title:'Hack'}],['class_sessions?class_id=eq.'+(mine===k1?k2:k1),{cancelled:true}],['announcements?audience=eq.everyone',{title:'Hack'}]]){const r=await req('PATCH',R+q,tk,b);t(`${w} cannot change ${q}`,r.s===200&&r.b.length===0,r)}
  for(const q of['class_teachers?class_id=eq.'+mine,'class_sessions?class_id=eq.'+mine,'calendar_events?type=eq.term','announcements?audience=eq.everyone']){const r=await req('DELETE',R+q,tk);t(`${w} cannot delete ${q}`,r.s===200&&r.b.length===0,r)}
}));
const ids=async tk=>(await all('profiles?select=id',tk)).map(x=>x.id).sort().join();
const mine1=(await all(`enrolments?select=student_id&status=neq.withdrawn&class_id=eq.${k1}`)).map(x=>x.student_id);
t('teacher sees self and own students',await ids(t1)===[A.teacher.id,...mine1].sort().join(),await ids(t1));
t('teacher2 sees self and own student',await ids(t2)===[A.teacher2.id,A.child.id].sort().join());
t('student sees self and own teacher',await ids(s1)===[A.teacher.id,A.student.id].sort().join());
t('teacher cannot see student contact details',(await all('profile_private?select=profile_id',t1)).every(x=>x.profile_id===A.teacher.id));
t('teacher cannot see guardians',(await all('guardians?select=id',t2)).length===0);
// things a class teacher may do
const ses=(await all('class_sessions?select=*&order=starts_at&limit=1',t1))[0];
let r=await req('PATCH',R+'class_sessions?id=eq.'+ses.id,t1,{room:'Podcast studio'});t('teacher edits own session',r.b?.[0]?.room==='Podcast studio',r);
await req('PATCH',R+'class_sessions?id=eq.'+ses.id,t1,{room:ses.room});
r=await req('PATCH',R+'class_sessions?id=eq.'+ses.id,t1,{class_id:k2});t('teacher cannot move session to another class',r.s===403,r);
r=await req('PATCH',R+'class_sessions?id=eq.'+ses.id,t1,{online_link:'javascript:alert(1)'});t('unsafe link refused',r.s===400,r);
r=await req('POST',R+'announcements',t1,{title:'Teacher note',body:'test',audience:'class',class_id:k1});t('teacher posts to own class',r.s===201,r);
const post=r.b[0].id;t('student sees it',(await all('announcements?id=eq.'+post,s1)).length===1);t('other teacher does not',(await all('announcements?id=eq.'+post,t2)).length===0);
r=await req('POST',R+'announcements',t1,{title:'Fake',body:'x',audience:'class',class_id:k1,author_id:adminId});t('teacher cannot post as someone else',r.s===403,r);
r=await req('PATCH',R+'announcements?id=eq.'+post,s1,{title:'Hack'});t('student cannot edit it',r.b?.length===0,r);
r=await req('DELETE',R+'announcements?id=eq.'+post,t1);t('teacher deletes own post',r.b?.length===1,r);
// office rules
const spare=(await all('students?select=profile_id,student_no')).filter(x=>x.profile_id!==A.child.id);
const fill=await Promise.all(spare.slice(0,2).map(async x=>{const old=(await all(`enrolments?select=id&class_id=eq.${k2}&student_id=eq.${x.profile_id}`))[0];return old?req('PATCH',R+'enrolments?id=eq.'+old.id,admin,{status:'active'}):req('POST',R+'enrolments',admin,{class_id:k2,student_id:x.profile_id})}));
t('two people enrolling at once: one place, one winner',fill.filter(x=>x.s<300).length===1&&fill.some(x=>/full/.test(x.b?.message)),fill);
for(const x of fill)if(x.s<300)await req('PATCH',R+'enrolments?id=eq.'+x.b[0].id,admin,{status:'withdrawn'});
t('withdrawn student loses the class',(await all('classes?select=id',s1)).every(x=>x.id===k1));
r=await req('POST',R+'enrolments',admin,{class_id:k1,student_id:A.student.id});t('no double enrolment',r.s===409,r);
r=await req('POST',R+'class_teachers',admin,{class_id:k1,teacher_id:A.student.id});t('a student cannot be a teacher',/not a teacher/.test(r.b?.message),r);
t('visitor sees nothing',(await Promise.all(['programmes','courses','classes','class_teachers','enrolments','class_sessions','announcements','calendar_events'].map(x=>req('GET',R+x+'?select=*')))).every(x=>x.s===401||x.s===403));
console.log(bad?`${bad} of ${n} FAILED`:`ALL ${n} PASSED`);
