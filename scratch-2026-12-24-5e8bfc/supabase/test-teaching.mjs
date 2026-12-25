// Adds sample teaching work once, then checks who can see and change attendance, materials, work, marks, results and files.
// Run:  node supabase/test-teaching.mjs   (run test-school.mjs at least once before)
import fs from 'node:fs';
const U='https://ucahgvjnblbnykimaxet.supabase.co',K='sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
const A=JSON.parse(fs.readFileSync(new URL('./test-accounts.json',import.meta.url)));
let bad=0,n=0;const t=(m,ok,x='')=>{n++;if(!ok){bad++;console.log('FAIL',m,JSON.stringify(x).slice(0,400))}};
const req=async(m,path,tok,b,prefer='return=representation')=>{const r=await fetch(U+path,{method:m,headers:{apikey:K,'content-type':'application/json',prefer,...(tok&&{authorization:'Bearer '+tok})},body:b&&JSON.stringify(b)});let j;try{j=await r.json()}catch{}return{s:r.status,b:j}};
const R='/rest/v1/',S='/storage/v1/object/',login=async a=>{const r=await req('POST','/auth/v1/token?grant_type=password',null,{email:a.email,password:a.password});if(!r.b?.access_token)throw Error('login '+a.email);return r.b.access_token};
const up=(tok,path,body='hello',type='text/plain')=>fetch(U+S+path,{method:'POST',headers:{apikey:K,'content-type':type,...(tok&&{authorization:'Bearer '+tok})},body}).then(async r=>({s:r.status,b:await r.json().catch(()=>0)}));
const down=(tok,path)=>fetch(U+S+'authenticated/'+path,{headers:{apikey:K,...(tok&&{authorization:'Bearer '+tok})}}).then(async r=>({s:r.status,b:await r.text()}));
const rm=(tok,bucket,p)=>req('DELETE',S+bucket,tok,{prefixes:[p]});
const [ad,t1,t2,s1,s2]=await Promise.all([A.admin,A.teacher,A.teacher2,A.student,A.child].map(login));
const all=async(q,tk=ad)=>(await req('GET',R+q,tk)).b;
const add=async(tk,tb,rows)=>{const r=await req('POST',R+tb,tk,rows);if(r.s!==201)throw Error(tb+JSON.stringify(r));return r.b};
const msg=(r,re)=>r.s>=400&&re.test(r.b?.message||'');const none=r=>r.s===403||r.s===401||(r.s===200&&Array.isArray(r.b)&&!r.b.length);
const cls=await all('classes?select=id,name'),k1=cls.find(c=>/morning/.test(c.name)).id,k2=cls.find(c=>/Saturday/.test(c.name)).id;
const sid=A.student.id,kid=A.child.id;
if(!(await all('assignments?select=id')).length){
  const past=await add(ad,'class_sessions',[['2026-12-21',k1],['2026-12-23',k1],['2026-12-19',k2]].map(([d,c])=>({class_id:c,starts_at:d+'T10:00:00+01:00',ends_at:d+'T12:00:00+01:00',room:'Training room'})));
  await add(t1,'attendance',[{session_id:past[0].id,student_id:sid,status:'present'},{session_id:past[1].id,student_id:sid,status:'late'}]);
  await add(t2,'attendance',[{session_id:past[2].id,student_id:kid,status:'absent'}]);
  await add(t1,'materials',{class_id:k1,title:'Sample: how web pages work',link:'https://developer.mozilla.org/en-US/docs/Learn_web_development'});
  await add(t2,'materials',{class_id:k2,title:'Sample: Scratch',link:'https://scratch.mit.edu'});
  const a=await add(t1,'assignments',[{class_id:k1,title:'Sample: plan a one-page website',instructions:'Sample task. Draw or write a plan for a one-page website.',due_at:'2027-01-20T18:00:00+01:00',max_score:20,published:true},{class_id:k1,title:'Sample: hidden draft',instructions:'Sample task students cannot see yet.',due_at:'2027-02-03T18:00:00+01:00',max_score:100,published:false},{class_id:k1,title:'Sample: your first page',instructions:'Sample task. Make a page about yourself.',due_at:'2027-01-27T18:00:00+01:00',max_score:20,published:true}]);
  await add(t2,'assignments',{class_id:k2,title:'Sample: move a character',instructions:'Sample task.',due_at:'2027-01-23T18:00:00+01:00',max_score:10,published:true});
  await add(s1,'submissions',{assignment_id:a[0].id,note:'Sample answer: a page for a small bakery.'});
  const q=await add(t1,'assessments',[{class_id:k1,title:'Sample first test',max_score:50,weight:1},{class_id:k1,title:'Sample project',max_score:100,weight:2}]);
  await add(t1,'scores',[{assessment_id:q[0].id,student_id:sid,score:41,comment:'Good start.'},{assessment_id:q[1].id,student_id:sid,score:70}].map(x=>({comment:null,...x})));
  await req('PATCH',R+'assessments?id=eq.'+q[0].id,t1,{published_at:new Date().toISOString()});
  console.log('sample teaching work added');}
const [asg,ses,tests]=await Promise.all([all('assignments?select=*&order=created_at'),all('class_sessions?select=*&order=starts_at'),all('assessments?select=*')]);
const plan=asg.find(a=>/plan a/.test(a.title)),draft=asg.find(a=>/hidden/.test(a.title)),other=asg.find(a=>a.class_id===k2);
const live=tests.find(x=>/first test/.test(x.title)),hidden=tests.find(x=>/project/.test(x.title));
const pastS=ses.find(s=>s.class_id===k1&&s.starts_at<'2026-12-25'),future=ses.findLast(s=>s.class_id===k1),otherS=ses.find(s=>s.class_id===k2);
const sub=(await all('submissions?select=*&assignment_id=eq.'+plan.id))[0];
await req('DELETE',R+'submission_marks?submission_id=eq.'+sub.id,t1);
let r;const tables=['attendance','materials','assignments','submissions','submission_marks','assessments','scores'];
t('visitor sees nothing',(await Promise.all(tables.map(x=>req('GET',R+x+'?select=*')))).every(x=>x.s===401||x.s===403));
// reading
const seen=async tk=>Object.fromEntries(await Promise.all(tables.map(async x=>[x,await all(x+'?select=*',tk)])));
const [vs,vt1,vt2,va]=await Promise.all([s1,t1,t2,ad].map(seen));
t('student: own attendance only',vs.attendance.length>=2&&vs.attendance.every(x=>x.student_id===sid),vs.attendance);
t('student: own class materials',vs.materials.length&&vs.materials.every(x=>x.class_id===k1),vs.materials);
t('student: published own-class work only',vs.assignments.length>=2&&vs.assignments.every(x=>x.published&&x.class_id===k1),vs.assignments);
t('student: own submissions only',vs.submissions.length&&vs.submissions.every(x=>x.student_id===sid));
t('student: published results only',vs.assessments.length&&vs.assessments.every(x=>x.published_at&&x.class_id===k1),vs.assessments);
t('student: own published scores only',vs.scores.some(x=>x.assessment_id===live.id)&&vs.scores.every(x=>x.student_id===sid&&tests.find(y=>y.id===x.assessment_id).published_at),vs.scores);
t('teacher 1 only own class',['materials','assignments','assessments'].every(x=>vt1[x].length&&vt1[x].every(y=>y.class_id===k1))&&vt1.attendance.every(x=>x.student_id!==kid||x.session_id!==otherS.id));
t('teacher 1 sees drafts',vt1.assignments.some(x=>!x.published)&&vt1.scores.some(x=>x.assessment_id===hidden.id));
t('teacher 2 only own class',vt2.assignments.length>0&&['materials','assignments','assessments'].every(x=>vt2[x].every(y=>y.class_id===k2))&&!vt2.submissions.some(x=>x.assignment_id===plan.id)&&!vt2.scores.some(x=>[live.id,hidden.id].includes(x.assessment_id)));
t('office sees both classes',new Set(va.assignments.map(x=>x.class_id)).size===2);
// attendance
const mark=(tk,s,st,who=sid)=>req('POST',R+'attendance?on_conflict=session_id,student_id',tk,{session_id:s,student_id:who,status:st},'return=representation,resolution=merge-duplicates');
r=await mark(s1,pastS.id,'present');t('student cannot mark attendance',r.s===403,r);
r=await mark(t2,pastS.id,'absent');t('other teacher cannot mark',r.s===403,r);
r=await mark(t1,future.id,'present');t('no register before the session',msg(r,/not started/),r);
r=await mark(t1,pastS.id,'present',kid);t('only students in the class',(vt1.attendance,(await all(`enrolments?select=id&class_id=eq.${k1}&student_id=eq.${kid}&status=neq.withdrawn`)).length)?r.s<300:msg(r,/not in the class/),r);
r=await mark(t1,pastS.id,'excused');t('teacher corrects a register',r.s<300&&r.b[0].status==='excused'&&r.b[0].marked_by===A.teacher.id,r);
r=await mark(t1,pastS.id,'present');t('and back',r.s<300,r);
r=await req('PATCH',R+'attendance?student_id=eq.'+sid,s1,{status:'present'});t('student cannot change attendance',none(r),r);
r=await req('DELETE',R+'attendance?student_id=eq.'+sid,t1);t('attendance is never deleted',r.s===403,r);
// materials and assignments
for(const[w,tk]of[['student',s1],['other teacher',t2]]){
  r=await req('POST',R+'materials',tk,{class_id:k1,title:'Hack',link:'https://example.com'});t(w+' cannot add material',r.s===403,r);
  r=await req('DELETE',R+'materials?class_id=eq.'+k1,tk);t(w+' cannot remove material',none(r),r);
  r=await req('POST',R+'assignments',tk,{class_id:k1,title:'Hack',instructions:'x',due_at:'2027-01-01T00:00Z'});t(w+' cannot set work',r.s===403,r);
  r=await req('PATCH',R+'assignments?id=eq.'+plan.id,tk,{title:'Hack'});t(w+' cannot change work',none(r),r);
  r=await req('POST',R+'assessments',tk,{class_id:k1,title:'Hack'});t(w+' cannot add a result',r.s===403,r);
  r=await req('PATCH',R+'assessments?id=eq.'+hidden.id,tk,{published_at:'2026-12-24T00:00Z'});t(w+' cannot publish',none(r),r);
  r=await req('PATCH',R+'scores?student_id=eq.'+sid,tk,{score:50,change_reason:'hack it'});t(w+' cannot change scores',none(r),r);
  r=await req('POST',R+'submission_marks',tk,{submission_id:sub.id,score:20,returned_at:'2026-12-24T00:00Z'});t(w+' cannot mark',r.s===403,r);}
r=await req('POST',R+'materials',t1,{class_id:k1,title:'Bad link',link:'javascript:alert(1)'});t('unsafe links refused',r.s===400,r);
r=await req('PATCH',R+'assignments?id=eq.'+plan.id,t1,{class_id:k2});t('work cannot move class',r.s===403,r);
r=await req('PATCH',R+'assignments?id=eq.'+plan.id,t1,{published:false});t('cannot hide work already handed in',msg(r,/already handed in/),r);
// handing in and marking
r=await req('PATCH',R+'submissions?id=eq.'+sub.id,s1,{note:sub.note,link:null});t('student replaces work',r.s===200&&r.b.length===1,r);
r=await req('PATCH',R+'submissions?id=eq.'+sub.id,s1,{submitted_at:'2020-01-01T00:00Z'});t('student cannot backdate',r.s===403,r);
r=await req('PATCH',R+'submissions?id=eq.'+sub.id,t1,{note:'changed'});t('teacher cannot edit the work',none(r),r);
r=await req('POST',R+'submissions',s1,{assignment_id:draft.id,note:'x'});t('no handing in hidden work',r.s===403,r);
if(!(await all(`enrolments?select=id&class_id=eq.${k2}&student_id=eq.${sid}&status=neq.withdrawn`)).length){r=await req('POST',R+'submissions',s1,{assignment_id:other.id,note:'x'});t('no handing in to another class',r.s===403,r);}
r=await req('POST',R+'submissions',s1,{assignment_id:plan.id,student_id:kid,note:'x'});t('no handing in for someone else',r.s===403,r);
r=await req('POST',R+'submission_marks',t1,{submission_id:sub.id,score:21});t('mark above the highest refused',msg(r,/higher than/),r);
r=await req('POST',R+'submission_marks',t1,{submission_id:sub.id,score:15,feedback:'Clear plan.'});t('teacher marks',r.s===201&&r.b[0].marked_by===A.teacher.id,r);
t('student cannot see the unreturned mark',!(await all('submission_marks?select=*',s1)).some(x=>x.submission_id===sub.id));
r=await req('PATCH',R+'submissions?id=eq.'+sub.id,s1,{note:'late change'});t('no change after marking starts',none(r),r);
r=await req('PATCH',R+'assignments?id=eq.'+plan.id,t1,{max_score:10});t('highest mark fixed after marking',msg(r,/already marked/),r);
await req('PATCH',R+'submission_marks?submission_id=eq.'+sub.id,t1,{returned_at:new Date().toISOString()});
t('student sees the returned mark',(await all('submission_marks?select=score',s1)).some(x=>+x.score===15));
t('other student does not',!(await all('submission_marks?select=submission_id',s2)).some(x=>x.submission_id===sub.id));
r=await req('PATCH',R+'submission_marks?submission_id=eq.'+sub.id,s1,{score:20});t('student cannot change a mark',none(r),r);
const logs=()=>all('activity_log?select=table_name,action,before,after,subject_id&order=id.desc&limit=5');
await req('PATCH',R+'submission_marks?submission_id=eq.'+sub.id,t1,{score:16});r=await logs();t('changing a returned mark is logged',r[0]?.table_name==='submission_marks'&&+r[0].before.score===15&&+r[0].after.score===16,r);
// results
const sc=(tk,score,why)=>req('POST',R+'scores?on_conflict=assessment_id,student_id',tk,{assessment_id:live.id,student_id:sid,score,comment:'Good start.',change_reason:why},'return=representation,resolution=merge-duplicates');
r=await sc(t1,42);t('published score needs a reason',msg(r,/reason/),r);
r=await sc(t1,51,'too high test');t('score above the highest refused',msg(r,/highest mark/),r);
r=await sc(t1,42,'Adding error');t('published score changes with a reason',r.s<300&&+r.b[0].score===42&&r.b[0].change_reason===null,r);
r=await logs();t('and is logged once with the reason',r[0]?.table_name==='scores'&&r[0].after.reason==='Adding error'&&+r[0].before.score===41&&r[1].table_name!=='scores',r);
await sc(t1,41,'Test finished, putting it back');
r=await req('DELETE',R+'scores?assessment_id=eq.'+live.id,t1);t('published score cannot be removed',msg(r,/cannot be removed/),r);
r=await req('PATCH',R+'assessments?id=eq.'+live.id,t1,{published_at:null});t('cannot unpublish',msg(r,/published/),r);
r=await req('DELETE',R+'assessments?id=eq.'+live.id,t1);t('cannot delete published results',none(r),r);
r=(await add(t1,'assessments',{class_id:k1,title:'Temporary check'}))[0];const tmp=r.id;
r=await req('PATCH',R+'assessments?id=eq.'+tmp,t1,{published_at:new Date().toISOString()});t('no publishing without scores',msg(r,/at least one/),r);
r=await req('DELETE',R+'assessments?id=eq.'+tmp,t1);t('draft result can be deleted',r.s===200&&r.b.length===1,r);
// files
const id=()=>crypto.randomUUID(),mp=`${k1}/${id()}.txt`,sp=`${plan.id}/${sid}/${id()}.txt`,first=asg.find(a=>/first page/.test(a.title)),fp=`${first.id}/${sid}/${id()}.txt`,pp=`${sid}/${id()}.png`;
r=await up(t1,'materials/'+mp);t('teacher uploads material',r.s===200,r);
const [m1,m2,m3,m4]=await Promise.all([s1,null,t2,ad].map(k=>down(k,'materials/'+mp)));
t('class student opens it',m1.s===200&&m1.b==='hello',m1);t('visitor cannot',m2.s>=400,m2);t('other teacher cannot',m3.s>=400,m3);t('office can',m4.s===200,m4);
t('student cannot upload material',(await up(s1,`materials/${k1}/${id()}.txt`)).s>=400);t('other teacher cannot upload here',(await up(t2,`materials/${k1}/${id()}.txt`)).s>=400);
// The file server may keep a copy for someone who just opened a file, so ask for a new link, as the pages do.
const link=tok=>req('POST',S+'sign/materials/'+mp,tok,{expiresIn:60});
await rm(s1,'materials',mp);t('student cannot delete it',(await link(t1)).s===200);await rm(t1,'materials',mp);t('teacher can delete it',(await link(t1)).s>=400&&(await link(ad)).s>=400);
t('no upload once marked',(await up(s1,'submissions/'+sp)).s>=400);
const fOpen=!(await all(`submissions?select=id,submission_marks(score)&assignment_id=eq.${first.id}&student_id=eq.${sid}`))[0]?.submission_marks;
if(fOpen){r=await up(s1,'submissions/'+fp);t('student uploads work',r.s===200,r);t('teacher opens it',(await down(t1,'submissions/'+fp)).s===200);t('other teacher cannot',(await down(t2,'submissions/'+fp)).s>=400);t('other student cannot',(await down(s2,'submissions/'+fp)).s>=400);await rm(s1,'submissions',fp);}
t('no upload in another name',(await up(s1,`submissions/${first.id}/${kid}/${id()}.txt`)).s>=400);
r=await up(s1,'photos/'+pp,'png','image/png');t('own photo uploads',r.s===200,r);t('own teacher sees it',(await down(t1,'photos/'+pp)).s===200);t('other people cannot',(await down(null,'photos/'+pp)).s>=400);
t('photos must be pictures',(await up(s1,`photos/${sid}/${id()}.html`,'<b>','text/html')).s>=400);t('no photo for someone else',(await up(s1,`photos/${kid}/${id()}.png`,'png','image/png')).s>=400);await rm(s1,'photos',pp);
r=await req('PATCH',R+'profiles?id=eq.'+sid,s1,{photo_path:kid+'/x.png'});t('photo must be own',r.s===403,r);
r=await req('PATCH',R+'profiles?id=eq.'+sid,s1,{full_name:'Hack'});t('name still locked',none(r),r);
r=await req('PATCH',R+'profiles?id=eq.'+kid,s1,{photo_path:null});t('no changing another profile',none(r),r);
// leave the sample work waiting to be marked
await req('DELETE',R+'submission_marks?submission_id=eq.'+sub.id,t1);
console.log(bad?`${bad} of ${n} FAILED`:`ALL ${n} PASSED`);
