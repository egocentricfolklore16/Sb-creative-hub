# Going live

Nothing is online yet. Follow these steps in order. Each one says who does it.

**You** means you, because it needs your account, your money or your decision. **Me** means ask me in this chat and I will do it.

---

## 1. Decide and collect (you)

- [ ] **Web address.** You chose `sbcreativehub.com`, and it is already in the site files. Buy it from a domain seller in the company's name. If it is already taken, tell me the new one and I will change it.
- [ ] **Two admins.** Full names and email addresses of the two people who will run the portal. Two, so you are never locked out.
- [ ] **Real courses.** Name, length and usual fee of each one, and whether you charge for registration.
- [ ] **Fees for the website.** Most course lengths and fees are in [src/courses.json](src/courses.json). Still needed: the lengths of Web Development and AI Graphic Design & Branding, lengths and fees for the Media & Broadcast and Kids & Teens courses, and the next start dates. Anything you leave out keeps saying "Ask us".
- [ ] **Service prices.** Prices, opening hours and the shortest booking for the studio and workspace. Prices go in [src/services.json](src/services.json). Until then the site says that you confirm the price.
- [ ] **WhatsApp number.** Website enquiries go to 0814 582 4216. Confirm it is on WhatsApp.
- [ ] **Photos.** Confirm that the people in the website photos agreed to appear. For children, a parent or guardian must agree.
- [ ] **Privacy notice.** Give the page [src/pages/privacy.html](src/pages/privacy.html) to a lawyer. Ask them to check the new part about bookings, how long you keep records, storing data in Ireland, children's consent, and whether you must register with the Nigeria Data Protection Commission.

## 2. Set up your accounts (you)

### Test passwords (do this first)

- [ ] The passwords of the test accounts, including a test admin, were saved in this project's public GitHub history. Change them or suspend those accounts in Supabase now, and make the GitHub repository private.

### Supabase (the portal's database)

- [ ] **Turn off public sign-up.** Authentication, then Sign In / Providers: turn off **Allow new users to sign up**.
- [ ] **Move to the Pro plan** before real students join. It was from $25 a month when I checked on 25 December 2026. The Free plan pauses after a week without use and has no automatic backups.
- [ ] **On Pro, turn on leaked password protection.** Authentication, then the password settings.

### Switch on saved bookings

- [ ] In Supabase, open the portal's project, then **SQL Editor**. Paste everything in [stage8_bookings.sql](supabase/migrations/stage8_bookings.sql) and press **Run**, once. It adds one new table and changes no existing records. Until this is done, bookings reach you on WhatsApp only.
- [ ] Send a test booking from the website, then find it in the portal under **Bookings**.

### Switch on the staff portal

Do this after the bookings step above. Until it is done, the new pages say "not switched on yet" and everything else works as before.

- [ ] In **SQL Editor**, paste everything in [stage9_staff.sql](supabase/migrations/stage9_staff.sql) and press **Run**, once. It adds new tables and changes no existing records. If it reports an error, nothing was changed: send me the message.
- [ ] In **Edge Functions**, open **people**, replace its code with [index.ts](supabase/functions/people/index.ts) and deploy it. Without this, the portal refuses to create staff accounts.
- [ ] In the portal, open **Staff**, then **Register someone**, and create a test staff account. Sign in as that person and look round.

### Switch on online payments

Do this after the staff portal step above. Use Paystack's **test** key first, so no real money moves.

- [ ] In Supabase, open project `ucahgvjnblbnykimaxet`, then **SQL Editor**. Paste everything in [run-stage10.sql](supabase/run-stage10.sql) and press **Run**, once. It adds the payment tables and the course fees. If it reports an error, nothing was changed: send me the message.
- [ ] In **Edge Functions**, **Secrets**: check that your Paystack **secret** key (it starts with `sk_test_` or `sk_live_`) is saved in this same project, with the name `PAYSTACK_SECRET_KEY`. Never put it in the website or in this chat.
- [ ] In **Edge Functions**, create a function named exactly `paystack`, paste in [index.ts](supabase/functions/paystack/index.ts), turn **Verify JWT off**, and deploy it.
- [ ] In Paystack, **Settings**, **API Keys & Webhooks**: set the webhook address to `https://ucahgvjnblbnykimaxet.supabase.co/functions/v1/paystack`. Paystack keeps one address for test and one for live. **If another app already uses this Paystack account, do not replace its address: tell me first.**
- [ ] Try it: pay a course fee with a Paystack test card, then look in the portal under **Fees**. Then send a booking, accept it at a price under **Bookings**, and pay it with its reference.
- [ ] When the website is online and the test works, replace the test key with the live key, set the live webhook, and make one small real payment.

When a course fee changes: change it in `src/courses.json`, run `node release.js`, paste [course-prices.sql](supabase/course-prices.sql) in the SQL Editor and run it, then upload the website.

### Email sending

Supabase's own email only reaches your own team, two messages an hour. To let people reset their password by email you need a sending service, such as Resend, Brevo or Amazon SES. This can wait: until then the office gives new passwords.

- [ ] Open an account and prove you own the web address (the service shows you how).
- [ ] In Supabase, Authentication, Emails, SMTP settings: type in the details the service gives you. Keep these private. Do not paste them in this chat.
- [ ] In Supabase, Authentication, Emails, **Reset password** template: replace the link with this:

```html
<a href="https://sbcreativehub.com/portal/reset.html?token_hash={{ .TokenHash }}">Choose a new password</a>
```

- [ ] In Supabase, Authentication, URL Configuration: set the Site URL to `https://sbcreativehub.com`.

### Hosting

I suggest Cloudflare Pages: it has a free plan, takes a folder dragged from your computer, and understands the security settings I prepared.

- [ ] Open a Cloudflare account in the company's name.

## 3. Fill in the last details (me)

Send me the answers from step 1. I will:

- [x] Database corrections ([stage7_fixes.sql](supabase/migrations/stage7_fixes.sql)) and the new `change-password` function: put on Supabase on 25 December 2026
- [ ] Put in the fees and any changes from the lawyer
- [ ] Turn on password reset by email, if step 2 is done, and test it with a real message
- [ ] Rebuild the `ready-to-upload` folder and check it. It must say **Ready to upload**

## 4. Create the real admins (you, with me)

- [ ] Sign in as the test admin, open **People**, then **Register someone**, and create both admins
- [ ] Do this on the developer's computer, because the portal is not online until step 6
- [ ] Each admin signs in, chooses their own password, then opens **My account** and sets up the **second sign-in code** on their phone

## 5. Clear the test data (me, after your clear yes)

This removes all test people, sample courses, test payments and practice questions. It restarts student and receipt numbers at 1, and makes the second code compulsory for admins. **It cannot be undone.**

- [ ] You: in Supabase, open Storage and delete everything inside the `materials`, `submissions` and `photos` folders. Keep the folders themselves
- [ ] You: look through **People**, then **Admins**, and tell me the email address of each real admin. Tell me about any account you do not recognise
- [ ] Me: run [supabase/go-live/clear-test-data.sql](supabase/go-live/clear-test-data.sql) with those addresses. It refuses to run if a real student or teacher is already there, or if the two admins are not ready
- [ ] Me: check that the portal is empty, and that both admins can still get in

## 6. Put it online (you, or me with your yes)

- [ ] In Cloudflare, open **Workers & Pages**, create a **Pages** project, choose to upload files, and drag in the `ready-to-upload` folder
- [ ] Look at the temporary address it gives you, on a phone and a computer
- [ ] Add your web address under the project's custom domains
- [ ] Me: check the live site: every page, the security settings, signing in, and that visitors cannot see any records

## 7. The first week (you)

- [ ] Add your real courses and one class
- [ ] Start with one teacher and a few students, then add the rest
- [ ] Every Friday: **Activity**, then **Download all records**. Keep the file somewhere only the office can open

---

## Good to know

- **Who gets a staff account.** Front desk people. They see names, phone numbers, guardians' phone numbers, bookings, classes and help desk questions. They cannot see fees, results, addresses or dates of birth. Give an admin account only to people who handle money.
- **Second code for staff.** When the test data is cleared, the second sign-in code becomes compulsory for staff as well as admins.
- **Backups.** Pro keeps daily copies of the records for 7 days. Files that students and teachers upload are **not** in any backup, so teachers should keep their own copies of class materials.
- **The records download** is a safety copy for you to keep. Putting it back into the portal would need a developer.
- **An admin loses their phone.** The other admin opens that person's page and presses **Remove their second code**.
- **Changing the website later.** Edit the files, run `node release.js`, and upload the folder again. Or ask me.
- **If something goes wrong after going online,** Cloudflare keeps earlier uploads and can switch back to one.
