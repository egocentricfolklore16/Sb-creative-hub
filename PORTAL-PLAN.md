# SB Creative Hub portal: plan and backend map

**Status:** stages 1 to 5 built, and stage 6 prepared, by 25 December 2026, with test people, sample courses and sample questions only. Nothing is online. The steps for going live are in [GO-LIVE.md](GO-LIVE.md). Stage 7 not started.

**How to read it:** Parts 1 to 4 say what the portal does, in plain language. Parts 5 to 9 are the technical map. Part 10 is the building order. Part 11 lists the decisions I need from you.

---

## 1. The short version

One sign-in page. After signing in, each person sees only the portal for their role.

| Portal | Who uses it | What it is for |
|---|---|---|
| **Student** | Registered students | Their classes, timetable, materials, assignments, results, attendance, fees and CBT practice |
| **Teacher** | Your tutors | Their own classes: attendance, materials, assignments, marking, results, CBT questions |
| **Staff** | Front desk and other staff | Help desk, bookings, today's classes, phone numbers, tasks, working hours, leave |
| **Admin** | You and whoever handles money | Everything: people, programmes, classes, fees, announcements, certificates |

You asked for student and teacher portals. I added **admin** because someone has to register students, assign teachers and record fees. Without it, you would have to do that inside Supabase by hand.

**Four rules the whole system follows**

1. Nobody can create their own account. The office creates it.
2. Students see only their own records. Teachers see only the classes they teach.
3. These rules are enforced in the database, not just hidden on the screen.
4. Money records and published results are never silently changed. Corrections leave a trace.

---

## 2. What each portal does

**[1]** = first version. **[2]** = second version, once the first is in daily use.

### 2.1 Everyone

- [1] Sign in with email, or with a student ID if they have no email
- [1] Reset a forgotten password (by email, or through the office for student ID accounts)
- [1] Must change the temporary password at first sign-in
- [1] See and update their own photo and phone number
- [1] School-wide announcements and calendar
- [1] Works on a phone first, then on a laptop
- [2] Email notifications for new announcements, assignments and results

### 2.2 Student portal

- [1] **Home:** next class, work due soon, latest announcement, fee balance
- [1] **My classes:** programme, teacher, timetable, start and end dates
- [1] **Materials:** notes, slides and links for their classes
- [1] **Assignments:** read the task, upload work or a link, see the mark and feedback
- [1] **Results:** marks per class, only after they are published
- [1] **Attendance:** present, late and absent, with a percentage
- [1] **Fees:** amount charged, payments received, balance, receipts
- [1] **CBT practice:** timed tests, automatic marking, past attempts
- [2] **Certificates:** download when a course is completed
- [2] **Upload proof of payment** for the office to confirm

### 2.3 Teacher portal

- [1] **Home:** today's classes, work waiting to be marked
- [1] **My classes:** student list for each class
- [1] **Attendance:** mark a whole class in one screen, designed for a phone
- [1] **Materials:** upload files or add links
- [1] **Assignments:** create, set a due date, mark, give feedback
- [1] **Results:** enter scores, save as draft, then publish
- [1] **CBT:** write questions, build a test, see how the class did
- [1] **Class announcements:** message one class only
- [2] **Progress notes** on a student, visible to teachers of that class and admin

Teachers do **not** see fees, home addresses, dates of birth or guardian details. If a teacher needs to reach a guardian, the office does it.

### 2.4 Admin portal

- [1] **Home:** active students, classes running, unpaid balances, new enquiries
- [1] **Students:** register, edit, suspend, mark as graduated, reset password
- [1] **Guardians:** contact and consent record for every student under 18
- [1] **Teachers:** add, assign to classes, remove access
- [1] **Programmes and courses:** the five programmes and the courses inside them
- [1] **Classes:** a course with a teacher, dates, room, timetable and maximum size
- [1] **Enrolment:** put a student in a class, move them, withdraw them
- [1] **Fees:** set charges, record cash or transfer payments, print receipts, see who owes
- [1] **Announcements:** everyone, students only, teachers only, or one class
- [1] **Calendar:** term dates, holidays, events
- [1] **Activity log:** who changed fees, results, roles or accounts, and when
- [2] **Enquiries:** website enquiries saved here as well as sent to WhatsApp
- [2] **Certificates:** issue with a code that employers can check on your website
- [2] **Reports:** download students, attendance and payments as a spreadsheet

### 2.5 Left out on purpose

| Not included | Why |
|---|---|
| Paying online by card | Built as stage 10, through Paystack, for course fees and booked services on the website. Paying a student balance inside the portal is not built. |
| Private chat between teachers and students | You have students under 18. Private messages need supervision rules first. Class announcements cover the need for now. |
| A separate parent login | Version one stores guardian contacts only. A login can be added later. |
| Live video lessons | Use Google Meet or Zoom and put the link in the timetable. |

---

## 3. How the main jobs work

**Registering a student**
1. Admin fills in the student's details. If under 18, guardian details and consent are required.
2. The system creates the account, a student ID such as `SBC-2026-0001`, and a temporary password.
3. Admin enrols the student in a class. The class fee is added to their account.
4. The student signs in and must choose a new password.

**Assignment**
Teacher creates it → students in that class see it → student uploads work → teacher marks it → student sees the mark and feedback.

**Results**
Teacher enters scores (draft, hidden from students) → teacher publishes → students see them. Changing a published score needs a reason, and the old score stays in the activity log.

**Payment**
Student pays by cash or transfer → admin records it → a receipt number is created → balance updates. A wrong entry is cancelled with a reason and entered again, never deleted.

**CBT test**
Student starts → server records the start time and sends the questions **without** the answers → student submits → server marks it and checks the time limit. Correct answers never reach the browser before submission.

---

## 4. Pages to build

```
/portal/                    Sign in
/portal/reset               Reset password
/portal/account             My details and password

/portal/student/            Home
   classes  class  assignments  results  attendance  fees  cbt  sit  cbt-result

/portal/teacher/            Home
   classes  class  attendance  marking  results  tests  test  questions

/portal/admin/              Home
   students  student  teachers  programmes  classes  class
   fees  announcements  calendar  activity
```

- Same logo, colours and fonts as the website, but calmer: more white space, fewer moving parts, because people use it every day.
- The website header gets one "Portal" link when the portal is ready.
- Portal pages are kept out of Google search.

---

## 5. System map

```
   Student phone      Teacher phone/laptop      Admin laptop
         \                    |                    /
          \                   |                   /
           +------- Portal pages (HTML, CSS, JS) -+
                              |
                              |  signed-in requests, public key only
                              v
   +------------------------ SUPABASE -------------------------+
   |                                                           |
   |  Auth            sign in, passwords, sessions             |
   |                                                           |
   |  Database        tables + access rules on every table     |
   |    functions     start test, submit test, publish results,|
   |                  record payment, enrol student            |
   |                                                           |
   |  Storage         private files: materials, submissions,   |
   |                  profile photos, payment proofs           |
   |                                                           |
   |  Edge Functions  jobs that need the secret key:           |
   |                  create account, reset password, suspend  |
   +-----------------------------------------------------------+
                              |
                              v
                Email sending service (password resets)
```

**Why this setup:** the website is already plain HTML, CSS and JavaScript, so the portal can be built and hosted the same way. There is no separate server to pay for or maintain.

**The secret key** can bypass every access rule. It lives only inside Edge Functions, never in the web pages.

---

## 6. Database map

### 6.1 How the tables connect

```
programmes --< courses --< classes --< class_teachers >-- profiles (teacher)
                              |
                              +--< enrolments >-- students -- profiles (student)
                              |        |              |
                              |        |              +--< guardians
                              |        |              +--< charges --< payments
                              |        +--< certificates
                              |
                              +--< class_sessions --< attendance
                              +--< materials
                              +--< assignments --< submissions -- submission_marks
                              +--< assessments --< scores
                              +--< cbt_tests --< cbt_test_questions >-- cbt_questions
                                       |
                                       +--< cbt_attempts --< cbt_answers

profiles -- profile_private
profiles --< user_roles

announcements      calendar_events      enquiries      activity_log
```

`A --< B` means one A has many B.

### 6.2 Tables

**People**

| Table | Main fields | Notes |
|---|---|---|
| `profiles` | id (same as Auth user), full_name, photo_path, status | Status: active, suspended, left |
| `profile_private` | profile_id, phone, email, address, date_of_birth | Separate table so teachers cannot read it |
| `user_roles` | profile_id, role | student, teacher or admin. Separate so nobody can promote themselves |
| `students` | profile_id, student_no, joined_on, status | Status: active, graduated, withdrawn |
| `guardians` | student_id, name, relationship, phone, consent_given_at, consent_by | Required for under 18s |

**Teaching**

| Table | Main fields | Notes |
|---|---|---|
| `programmes` | name, slug, active | Your five programmes |
| `courses` | programme_id, title, description, duration, standard_fee | |
| `classes` | course_id, name, room, starts_on, ends_on, capacity, status | One group taking a course |
| `class_teachers` | class_id, teacher_id | A class can have more than one teacher |
| `enrolments` | class_id, student_id, status, enrolled_on | One per student per class |
| `class_sessions` | class_id, starts_at, ends_at, room, online_link, cancelled | This is the timetable |
| `attendance` | session_id, student_id, status, marked_by | present, late, absent, excused |
| `materials` | class_id, title, file_path or link, uploaded_by | |

**Work and results**

| Table | Main fields | Notes |
|---|---|---|
| `assignments` | class_id, title, instructions, due_at, max_score, published | |
| `submissions` | assignment_id, student_id, file_path or link, submitted_at | |
| `submission_marks` | submission_id, score, feedback, marked_by, returned_at | Separate so a student cannot edit their own mark |
| `assessments` | class_id, title, max_score, weight, published_at | Tests, projects, exams |
| `scores` | assessment_id, student_id, score, comment | Hidden until published_at is set |
| `certificates` | enrolment_id, verify_code, issued_on, revoked_at | [2] |

**CBT**

| Table | Main fields | Notes |
|---|---|---|
| `cbt_questions` | subject, question, options, correct_option, explanation, retired, created_by | Students can never read this table directly |
| `cbt_tests` | title, class_id (empty = all students), minutes, attempts_allowed, shuffle, published, question_count | |
| `cbt_test_questions` | test_id, question_id, position | |
| `cbt_attempts` | test_id, student_id, started_at, expires_at, submitted_at, score, total | Written only by the server |
| `cbt_answers` | attempt_id, question_id, chosen_option, is_correct | |

**Money**

| Table | Main fields | Notes |
|---|---|---|
| `charges` | student_id, enrolment_id, description, amount, due_on, cancelled_at | What the student owes |
| `payments` | student_id, amount, method, reference, receipt_no, received_by, cancelled_at, cancel_reason | Never deleted |

Amounts are stored in kobo as whole numbers, so there are no rounding errors. The balance is always calculated as charges minus payments, never typed in.

**School-wide**

| Table | Main fields | Notes |
|---|---|---|
| `announcements` | title, body, audience, class_id, publish_at, expires_at, author_id | Audience: everyone, students, teachers, class |
| `calendar_events` | title, starts_on, ends_on, type | Term dates, holidays, events |
| `enquiries` | name, phone, programme, message, status | [2] |
| `activity_log` | actor_id, action, table_name, record_id, before, after, at | Written automatically. Nobody can edit it through the portal |

---

## 7. Who can do what

Enforced with Supabase Row Level Security on every table. **Own** = their own records. **Class** = classes they are in or teach. **-** = no access.

| Table | Student | Teacher | Admin |
|---|---|---|---|
| `profiles` | Read own and their teachers | Read own and class students | Full |
| `profile_private` | Read own, edit own phone | Read own, edit own phone | Full |
| `user_roles` | Read own | Read own | Full |
| `students` | Read own | Read class | Full |
| `guardians` | - | - | Full |
| `programmes`, `courses` | Read | Read | Full |
| `classes` | Read class | Read class | Full |
| `class_teachers` | Read class | Read class | Full |
| `enrolments` | Read own | Read class | Full |
| `class_sessions` | Read class | Read class, edit class | Full |
| `attendance` | Read own | Read and mark class | Full |
| `materials` | Read class | Full for class | Full |
| `assignments` | Read class, published only | Full for class | Full |
| `submissions` | Read own, add own | Read class | Read |
| `submission_marks` | Read own, once returned | Full for class | Full |
| `assessments` | Read class, published only | Full for class | Full |
| `scores` | Read own, published only | Edit class drafts; published only with a reason | Same, any class |
| `certificates` | Read own | - | Full |
| `cbt_questions` | - | Read all, edit own | Full |
| `cbt_tests` | Read published | Full for class | Full |
| `cbt_test_questions` | - | Full for class | Full |
| `cbt_attempts`, `cbt_answers` | Read own, after submitting | Read class | Read |
| `charges` | Read own | - | Add, cancel |
| `payments` | Read own | - | Add, cancel |
| `announcements` | Read if addressed to them | Read, write for class | Full |
| `calendar_events` | Read | Read | Full |
| `enquiries` | - | - | Full |
| `activity_log` | - | - | Read |

A suspended account loses access straight away, because the rules check the person's current status on every request.

---

## 8. Server functions and files

### 8.1 Database functions

| Function | Who | What it does |
|---|---|---|
| `enrol_student` | Admin | Checks class size, enrols, adds the fee, all together or not at all |
| `record_payment` | Admin | Saves the payment and creates the next receipt number |
| `cancel_payment` | Admin | Cancels with a required reason |
| `publish_results` | Teacher, admin | Makes a set of scores visible |
| `change_published_score` | Teacher, admin | Requires a reason and logs the old score |
| `start_cbt_attempt` | Student | Checks attempts left, starts the clock, returns questions without answers |
| `save_cbt_answer` | Student | Saves one answer while the time is running |
| `submit_cbt_attempt` | Student | Checks the time and marks the test |
| `review_cbt_attempt` | Student (own), class teacher, admin | After handing in: score, correct answers and explanations |
| `close_cbt_attempts` | Signed in | Marks tests whose time ran out |
| `student_balance` | Student (own), admin | Charges minus payments |
| `my_code_state` | Admin | Says whether the second code is done, still needed, or must be set up |
| `password_from_email` | Someone who opened an emailed reset link | Clears the temporary password rule and logs the change |
| `record_backup` | Admin | Logs that a copy of all records was downloaded |
| `verify_certificate` | Public | Given a code, returns only name, course and date [2] |

### 8.2 Edge Functions

| Function | Who | What it does |
|---|---|---|
| `people` | Admin | Creates accounts, edits people, sets temporary passwords, suspends and restores, removes a lost second code |
| `change-password` | Anyone signed in | Changes their own password, after checking the current one |
| `submit-enquiry` | Public | Saves a website enquiry, with spam protection [2] |

Each one checks that the caller is an active admin before doing anything, except the public enquiry form.

### 8.3 File storage

All private. Files open through links that expire.

| Folder | Who adds | Who reads | Limit per file |
|---|---|---|---|
| `materials` | Teacher of the class, admin | That class | 20 MB |
| `submissions` | The student | The student, class teacher, admin | 20 MB |
| `photos` | The person, admin | Same people who can see the profile | 2 MB |
| `payment-proofs` [2] | The student | The student, admin | 5 MB |

Videos should be YouTube (unlisted) or Google Drive links. Uploading them would fill the storage quickly.

---

## 9. Safety, running costs and backups

### 9.1 Safety

- Public sign-up switched off
- Admin accounts must use a second code from an authenticator app
- At least two admins, so you are never locked out
- Every table has access rules before any real data goes in
- Automatic tests sign in as each role and try to read things they should not
- Only test names are used until you approve going live

**Children's data.** You teach kids and teens, so the portal will hold information about minors. Nigeria's Data Protection Act 2023 applies. In practice: record guardian consent, collect only what you need, and publish a privacy notice on the website. I can draft the notice, but have a lawyer check it.

### 9.2 Your Supabase account

Checked again on 24 December 2026, after you connected a different account. I only looked. Nothing was changed.

- Organisation: **Ego's Org**, on the **Free** plan
- One project, created today, running, with no tables in it. Region: Ireland (`eu-west-1`)

**Nothing blocks the start now.** The portal can use this empty project.

| | Free plan | Pro plan |
|---|---|---|
| Pauses when quiet | Yes, after about 7 days of low activity, for example over a holiday | No |
| Scheduled backups | No, we would have to make our own | Yes |
| File storage included | 1 GB | 100 GB |
| Database included | 500 MB | 8 GB |

Pro is a monthly fee. Check [supabase.com/pricing](https://supabase.com/pricing) for the current price before deciding.

**My recommendation:** build and test on Free, then move to Pro before real students use it. Pausing and missing backups are fine for testing but not for a school's records.

### 9.3 Other things needed before going live

- **An email sending service.** Supabase's built-in email is for testing only and has a very low hourly limit.
- **A domain name and web hosting** for the website and portal.

### 9.4 Location

Ireland (`eu-west-1`), where the new project already is. Data is stored in Europe, so the privacy notice should say so.

---

## 10. Building order

Each stage ends with something you can open and try. The next starts after you are happy.

| Stage | What gets built | You can test |
|---|---|---|
| **1. Foundation** | Project, people tables, roles, access rules, sign-in, account creation, activity log | Sign in as admin, teacher and student |
| **2. School setup** | Programmes, courses, classes, enrolment, timetable, announcements, calendar | Set up a real class from start to finish |
| **3. Teaching** | Attendance, materials, assignments, marking, results | Run one class for a week with test names |
| **4. Fees** | Charges, payments, receipts, balances | Record a payment and print the receipt |
| **5. CBT** | Question bank, timed tests, marking | Sit a test as a student |
| **6. Go live** | Security tests, email, backups, privacy notice, domain | Real students |
| **7. Version two** | Everything marked [2] | |

### Moved out of stage 1

- Password reset by email: stage 6, because it needs the email sending service. Until then the office gives a new password.
- Second code for admins: stage 6, and required before any real student is added.
- Clearing all test people, sample courses and test payments, and restarting receipt numbers at 1: stage 6.

### Prepared in stage 6

- **Second code.** Admins set it up on My account. Once set up, the password alone opens no office records, pages or files. It becomes compulsory for every admin when the test data is cleared.
- **Lost phone.** Another admin removes the old code on that person's page. Nobody can remove their own that way.
- **Password reset by email.** The page is built and works with a test link, but the option stays hidden until an email service is connected (`emailReset` in `src/site.json`).
- **Records download.** Admins can download every record from the Activity page. It does not include uploaded files, and it is not a one-click restore.
- **Clearing the test data.** The script is `supabase/go-live/clear-test-data.sql`. It is locked, and has only been rehearsed and cancelled. It keeps the programme names.
- **Website files.** `node release.js` builds and checks the `ready-to-upload` folder.

### Built in stage 9

The database part is `supabase/migrations/stage9_staff.sql`, checked by `supabase/test-staff.mjs`. It must be run in Supabase before these work.

- **Staff portal.** A fourth role for the front desk. Staff cannot read fees, results, addresses, dates of birth or the activity log.
- **Help desk.** Students and teachers ask the office; staff and admins answer. The whole office can read every message, so there is still no private chat with a student.
- **Tasks, working hours and leave** for staff and teachers. Admins give tasks, decide leave and correct hours on the Staff page. Nobody can approve their own leave.
- **Payment notices.** A student reports a transfer, with proof if they like. An admin confirms it, which makes the receipt. The same bank reference cannot be confirmed twice.
- **Certificates.** Admins give one to a student marked as completed. Anyone with the code can check it on `verify.html`.
- **Progress notes** for the teachers of a class and admins, and **reports** with spreadsheets for admins.
- Still not built from version two: email notifications.

### Changed while building stage 5

- Each answer is saved as the student picks it, so a lost connection or flat battery does not lose the test. If time runs out, the saved answers are marked the next time the student, their teacher or the office opens the CBT pages.
- Only the office can make a test for all students. Teachers make tests for their own classes.
- Once a student starts a test, its class, time and questions are fixed. A question students have seen cannot be changed, only retired.
- Nobody can type or change a CBT score, not even the office.
- CBT is practice: scores stay on the CBT pages and are not added to published results.
- A deleted file can stay open for up to a minute for someone who had just opened it, because the file server keeps a short copy. Photos can linger for up to an hour.

### Changed while building stage 4

- A payment goes to the student's whole account, not to one fee (no `charge_id`). It covers the oldest due fee first. This keeps part payments simple.
- `enrol_student` is a database function as planned. Recording and cancelling payments are done by access rules and triggers instead of `record_payment` and `cancel_payment`. The balance is a view called `student_balances`.

---

## 11. Decisions I need from you

**Needed before stage 1**

1. **Supabase project.** Can I build the portal in the new empty project in Ego's Org?
2. **Admin accounts.** Who will be the two admins?
3. **Student sign-in.** Do most students have an email address? *My suggestion: email if they have one, student ID if not.*

**Needed before later stages**

4. **Courses.** The real list inside each of the five programmes (stage 2).
5. **Results.** Scores out of 100, letter grades, or pass and fail? (stage 3)
6. **Who publishes results.** Teachers directly, or only after admin approves? *My suggestion: teachers directly while the school is small.* (stage 3)
7. **Fees.** Full payment only, or instalments? Is there a registration fee? (stage 4)
8. **CBT.** Which exams and subjects, such as JAMB? Who writes the questions? *Past questions may be copyrighted, so check before copying them.* (stage 5)
