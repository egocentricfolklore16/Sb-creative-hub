// Adds sample questions and two sample tests once, then checks who can see, sit and change CBT tests.
// Run:  node supabase/test-cbt.mjs   (takes about 90 seconds, because it lets a one-minute test run out)
// It leaves closed tests named "Automatic test". They can only be removed in the database.
import fs from 'node:fs';
const U='https://ucahgvjnblbnykimaxet.supabase.co',K='sb_publishable_DCRv8FWTjp4QdxQTs7tD6w_o4LZpzxp';
const A=JSON.parse(fs.readFileSync(new URL('./test-accounts.json',import.meta.url)));
let bad=0,n=0;const t=(m,ok,x='')=>{n++;if(!ok){bad++;console.log('FAIL',m,JSON.stringify(x)?.slice(0,400))}};
const req=async(m,path,tok,b)=>{const r=await fetch(U+path,{method:m,headers:{apikey:K,'content-type':'application/json',prefer:'return=representation',...(tok&&{authorization:'Bearer '+tok})},body:b&&JSON.stringify(b)});let j;try{j=await r.json()}catch{}return{s:r.status,b:j}};
const R='/rest/v1/',login=async a=>{const r=await req('POST','/auth/v1/token?grant_type=password',null,{email:a.email,password:a.password});if(!r.b?.access_token)throw Error('login '+a.email);return r.b.access_token};
const [ad,t1,t2,s1,s2]=await Promise.all([A.admin,A.teacher,A.teacher2,A.student,A.child].map(login));
const all=async(q,tk=ad)=>(await req('GET',R+q,tk)).b,post=(tk,tb,b)=>req('POST',R+tb,tk,b),patch=(tk,q,b)=>req('PATCH',R+q,tk,b),del=(tk,q)=>req('DELETE',R+q,tk),rpc=(tk,f,b={})=>post(tk,'rpc/'+f,b);
const msg=(r,re)=>r.s>=400&&re.test(r.b?.message||''),none=r=>r.s===403||r.s===401||(r.s===200&&Array.isArray(r.b)&&!r.b.length);
const must=async p=>{const r=await p;if(r.s>=300)throw Error(JSON.stringify(r));return r.b};
const cls=await all('classes?select=id,name'),k1=cls.find(c=>/morning/.test(c.name)).id,k2=cls.find(c=>/Saturday/.test(c.name)).id,ct=await all('class_teachers?select=*');
if(!ct.some(x=>x.class_id===k1&&x.teacher_id===A.teacher.id)||ct.some(x=>x.class_id===k1&&x.teacher_id===A.teacher2.id))throw Error('expected the test teacher, and not teacher 2, in the morning class');
const Q=(subject,question,options,correct_option,explanation)=>({subject,question,options,correct_option,explanation});
if(!(await all('cbt_questions?select=id&limit=1')).length){
  const W='Web design (sample)',C='Computer basics (sample)';
  const w=await must(post(t1,'cbt_questions',[
    Q(W,'Which language gives a web page its structure?',['CSS','HTML','SQL','Photoshop'],2,'HTML marks up the headings, paragraphs, links and images. CSS then styles them.'),
    Q(W,'Which CSS property changes the colour of text?',['font-style','background','color','text-align'],3,'The property is spelled the American way: color.'),
    Q(W,'What does the <a> element create?',['A link','An image','A table','A list'],1,'Its href attribute holds the address the link opens.'),
    Q(W,'Why should an image have alt text?',['It makes the file smaller','It is read out to people who cannot see the image','It adds a border','It changes the image format'],2,'Screen readers speak the alt text. It also shows when the image fails to load.'),
    Q(W,'A box is 200px wide, with 20px padding on each side and box-sizing: border-box. How wide is it on the page?',['160px','200px','220px','240px'],2,'With border-box, padding is counted inside the width you set.')]));
  const c=await must(post(ad,'cbt_questions',[
    Q(C,'Which of these is an input device?',['Monitor','Keyboard','Printer','Speaker'],2,'You use a keyboard to put information into the computer.'),
    Q(C,'How many bits make one byte?',['2','4','8','16'],3,null),
    Q(C,'Which keys undo your last change in most Windows programs?',['Ctrl + Z','Ctrl + P','Ctrl + S','Ctrl + A'],1,'Ctrl + P prints, Ctrl + S saves and Ctrl + A selects everything.'),
    Q(C,'Which is the safest password habit?',['One strong password for every site','A different long password for each site','Your date of birth','Sharing it only with friends'],2,'If one site leaks your password, the others stay safe.')]));
  const mk=async(tk,b,qs)=>{const x=(await must(post(tk,'cbt_tests',b)))[0];await must(post(tk,'cbt_test_questions',qs.map((q,i)=>({test_id:x.id,question_id:q.id,position:i+1}))));await must(patch(tk,'cbt_tests?id=eq.'+x.id,{published:true}))};
  await mk(t1,{class_id:k1,title:'Sample test: web design',minutes:10,attempts_allowed:20},w);await mk(ad,{class_id:null,title:'Sample test: computer basics',minutes:5,attempts_allowed:20},c);console.log('sample tests added');}
let r;
// building
const S='Automatic test',mkq=(tk,x)=>post(tk,'cbt_questions',x),q=(i,c=1)=>Q(S,`Automatic question ${i}`,['one','two','three'],c,'Because.');
const qs=await must(mkq(t1,[q(1,1),q(2,2),q(3,3),q(4,1)])),[a,b,c,spare]=qs.map(x=>x.id);
for(const[m,x]of[['one answer only',{...q(9),options:['x']}],['correct answer out of range',{...q(9),correct_option:4}],['empty answer',{...q(9),options:['x','']}]]){r=await mkq(t1,x);t('refused question: '+m,r.s>=400,r)}
for(const[w,k]of[['student',s1],['visitor',null]]){r=await mkq(k,q(9));t(w+' cannot write a question',r.s===401||r.s===403,r)}
t('another teacher can read the bank',(await all('cbt_questions?select=id&id=eq.'+a,t2)).length===1);
r=await patch(t2,'cbt_questions?id=eq.'+a,{correct_option:3});t("another teacher cannot change my question",none(r),r);
r=await patch(t1,'cbt_questions?id=eq.'+a,{created_by:A.teacher2.id});t('author cannot be changed',r.s===403,r);
const T={class_id:k1,title:S+' '+Date.now(),minutes:1,attempts_allowed:3,shuffle:true};
r=await post(t2,'cbt_tests',T);t('teacher cannot make a test for another class',r.s===403,r);
r=await post(t1,'cbt_tests',{...T,class_id:null});t('only the office makes a test for everyone',r.s===403,r);
r=await post(s1,'cbt_tests',T);t('student cannot make a test',r.s===403,r);
const id=(await must(post(t1,'cbt_tests',T)))[0].id,one='cbt_tests?id=eq.'+id;
r=await patch(t1,one,{published:true});t('cannot open an empty test',msg(r,/at least one question/),r);
r=await post(t2,'cbt_test_questions',{test_id:id,question_id:a,position:1});t('other teacher cannot add questions to it',r.s===403,r);
await must(post(t1,'cbt_test_questions',[a,b,c].map((x,i)=>({test_id:id,question_id:x,position:i+1}))));
t('questions are counted',(await all(one+'&select=question_count'))[0].question_count===3);
r=await patch(t1,one,{question_count:99});t('the count cannot be typed',r.s===403,r);
// before opening
t('student cannot see a closed test',!(await all(one,s1)).length);
r=await rpc(s1,'start_cbt_attempt',{p_test:id});t('student cannot start a closed test',msg(r,/not open/),r);
await must(patch(t1,one,{published:true}));
t('class student sees it, other student does not',(await all(one,s1)).length===1&&!(await all(one,s2)).length);
t('other teacher does not see it',!(await all(one,t2)).length);
r=await rpc(s2,'start_cbt_attempt',{p_test:id});t('other student cannot start it',msg(r,/not open/),r);
r=await rpc(t1,'start_cbt_attempt',{p_test:id});t('teacher cannot sit it',msg(r,/Only current students/),r);
r=await rpc(null,'start_cbt_attempt',{p_test:id});t('visitor cannot start it',r.s===401||r.s===403||r.s===404,r);
// sitting: two starts at the same moment give one attempt
const [x1,x2]=await Promise.all([1,2].map(()=>rpc(s1,'start_cbt_attempt',{p_test:id}))),at=x1.b.attempt;
t('starting twice is one try',at&&at===x2.b.attempt,[x1,x2]);
t('the paper has no answers in it',x1.b.questions.length===3&&x1.b.questions.every(z=>Object.keys(z).sort().join()==='chosen,id,options,question')&&!/correct|explanation|Because/.test(JSON.stringify(x1.b)),x1.b);
t('the order stays the same on reopening',x1.b.questions.map(z=>z.id).join()===x2.b.questions.map(z=>z.id).join());
for(const x of['cbt_questions','cbt_test_questions'])t('student cannot read '+x,none(await req('GET',R+x+'?select=*',s1)));
t('no answers through a joined read',!/correct_option/.test(JSON.stringify(await all('cbt_tests?select=*,cbt_test_questions(*,cbt_questions(*))',s1))));
const save=(tk,qq,o,aa=at)=>rpc(tk,'save_cbt_answer',{p_attempt:aa,p_question:qq,p_option:o});
r=await save(s1,a,2);t('an answer saves',r.s<300,r);r=await save(s1,a,1);t('an answer can change',r.s<300,r);await save(s1,b,1);
r=await save(s1,a,9);t('refused: no such option',msg(r,/not part/),r);r=await save(s1,spare,1);t('refused: question from elsewhere',msg(r,/not part/),r);
r=await save(s2,a,1);t("cannot answer in someone else's test",r.s===403,r);
t('saved answers come back',(await rpc(s1,'start_cbt_attempt',{p_test:id})).b.questions.find(z=>z.id===a).chosen===1);
t('nothing is marked or shown early',!(await all('cbt_answers?select=*&attempt_id=eq.'+at,s1)).length&&(await rpc(s1,'review_cbt_attempt',{p_attempt:at})).b==null);
t('teacher sees no correctness early',(await all('cbt_answers?select=is_correct&attempt_id=eq.'+at,t1)).every(z=>z.is_correct===null));
for(const[m,p]of[['set a score',patch(s1,'cbt_attempts?id=eq.'+at,{score:3})],['add time',patch(s1,'cbt_attempts?id=eq.'+at,{expires_at:'2099-01-01'})],['add an attempt',post(s1,'cbt_attempts',{test_id:id,student_id:A.student.id,expires_at:'2099-01-01',total:3})],['write an answer directly',post(s1,'cbt_answers',{attempt_id:at,question_id:a,chosen_option:1,is_correct:true})],['delete an attempt',del(s1,'cbt_attempts?id=eq.'+at)]]){r=await p;t('student cannot '+m,r.s===403,r)}
r=await patch(ad,'cbt_attempts?id=eq.'+at,{score:3});t('even the office cannot set a score',r.s===403,r);
// once started, the paper is fixed
r=await patch(t1,'cbt_questions?id=eq.'+a,{correct_option:2});t('a used question cannot change',msg(r,/already seen/),r);
r=await post(t1,'cbt_test_questions',{test_id:id,question_id:spare,position:9});t('no question can be added',msg(r,/already started/),r);
r=await del(t1,`cbt_test_questions?test_id=eq.${id}&question_id=eq.${b}`);t('no question can be removed',msg(r,/already started/),r);
r=await patch(t1,one,{minutes:5});t('the time cannot change',msg(r,/already started/),r);
r=await del(t1,one);t('the test cannot be deleted',r.s>=400,r);
// handing in: a right, b fixed by the final send, c left empty
r=await rpc(s2,'submit_cbt_attempt',{p_attempt:at});t("cannot hand in someone else's test",r.s===403,r);
r=await rpc(s1,'submit_cbt_attempt',{p_attempt:at,p_answers:{[a]:1,[b]:2}});t('hands in',r.s===200&&r.b===at,r);
r=await rpc(s1,'submit_cbt_attempt',{p_attempt:at,p_answers:{[c]:3}});const row=(await all('cbt_attempts?select=*&id=eq.'+at,s1))[0];t('marked 2 of 3, and handing in again changes nothing',row.score===2&&row.total===3&&row.submitted_at,row);
r=await save(s1,c,3);t('no answers after handing in',msg(r,/already handed in/),r);
r=await rpc(s1,'review_cbt_attempt',{p_attempt:at});t('student now sees answers and reasons',r.b?.score===2&&r.b.questions.length===3&&r.b.questions.every(z=>z.correct&&z.explanation),r);
t('teacher and office can review it',(await Promise.all([t1,ad].map(k=>rpc(k,'review_cbt_attempt',{p_attempt:at})))).every(z=>z.b?.score===2));
t('others cannot',(await Promise.all([s2,t2].map(k=>rpc(k,'review_cbt_attempt',{p_attempt:at})))).every(z=>z.b==null));
t('others cannot list it',(await Promise.all([s2,t2].map(k=>all('cbt_attempts?select=id&id=eq.'+at,k)))).every(z=>!z.length));
// running out of time, on try 2; the test is closed while the student is writing
const y=(await rpc(s1,'start_cbt_attempt',{p_test:id})).b;t('a second try is a new one',y.attempt!==at&&y.questions.every(z=>z.chosen===null),y);
await save(s1,a,1,y.attempt);await must(patch(t1,one,{published:false}));
r=await save(s1,b,2,y.attempt);t('closing the test lets a student finish',r.s<300,r);
r=await rpc(s1,'start_cbt_attempt',{p_test:id});t('and reopen it',r.b?.attempt===y.attempt,r);
console.log('waiting for the clock...');await new Promise(z=>setTimeout(z,(y.seconds_left+17)*1000));
r=await save(s1,c,3,y.attempt);t('no answers after time',msg(r,/time is up/),r);
await rpc(t1,'close_cbt_attempts');const late=(await all('cbt_attempts?select=*&id=eq.'+y.attempt,t1))[0];t('time out marks what was saved',late.score===2&&late.submitted_at===late.expires_at,late);
r=await rpc(s1,'submit_cbt_attempt',{p_attempt:y.attempt,p_answers:{[c]:3}});t('a late send cannot add marks',(await all('cbt_attempts?select=score&id=eq.'+y.attempt))[0].score===2,r);
r=await rpc(s1,'start_cbt_attempt',{p_test:id});t('no new try once closed',msg(r,/not open/),r);
await must(patch(t1,one,{published:true}));
const z3=(await rpc(s1,'start_cbt_attempt',{p_test:id})).b;await rpc(s1,'submit_cbt_attempt',{p_attempt:z3.attempt});
t('an empty paper scores 0',(await all('cbt_attempts?select=score&id=eq.'+z3.attempt))[0].score===0);
r=await rpc(s1,'start_cbt_attempt',{p_test:id});t('tries run out',msg(r,/all your tries/),r);
// tidy and log
await must(patch(t1,one,{published:false}));await must(patch(t1,'cbt_questions?subject=eq.'+encodeURIComponent(S),{retired:true}));
r=await post(t1,'cbt_tests',{...T,title:S+' b'});const id2=r.b[0].id;r=await post(t1,'cbt_test_questions',{test_id:id2,question_id:spare,position:1});t('a retired question cannot be added',msg(r,/retired/),r);
await must(del(t1,'cbt_tests?id=eq.'+id2));await must(del(t1,'cbt_questions?id=eq.'+spare));t('an unused test and question can be deleted',!(await all('cbt_tests?select=id&id=eq.'+id2)).length);
const log=await all('activity_log?select=table_name,action&table_name=in.(cbt_tests,cbt_questions)&order=id.desc&limit=5');t('changes are logged',log.length===5&&log[0].action==='delete',log);
console.log(bad?`${bad} of ${n} FAILED`:`ALL ${n} PASSED`);
