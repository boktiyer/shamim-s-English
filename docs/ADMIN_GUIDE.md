# Admin guide / অ্যাডমিন গাইড

Log in at `/login` with your admin **email**, then open **Admin Panel**. On a phone, tap ☰ (top left) for the menu.

---

## 1. Students / শিক্ষার্থী

**English**

- **Approve website registrations:** go to *Registrations*. Check the bKash/Nagad Transaction ID in your SMS, then tap **Approve**. A Student ID (e.g. `2627001`) and a temporary password appear **once**. Tap **Share via WhatsApp** or copy them. If the student gave an email and email is set up, they are emailed too.
- **Add a student yourself:** *Students → Add a student*, choose the batch, then **Create student**. Then share the ID and password the same way.
- **Import many students:** *Students → Import CSV*. Download the sample file, fill it in, and save it from Excel as **CSV UTF-8**. After the import, use **Download all as CSV** to keep the passwords.
- **Forgot password:** find the student, tap **Reset password**, and share the new temporary password. They must change it after logging in.
- **Suspend** blocks login and exams. **Log out** ends the student's sessions on all devices.

**বাংলা**

- **ওয়েবসাইট থেকে আসা আবেদন:** *Registrations* এ যাও। SMS এ bKash/Nagad এর TrxID মিলিয়ে **Approve** চাপো। Student ID আর অস্থায়ী পাসওয়ার্ড **একবারই** দেখাবে। **Share via WhatsApp** চেপে পাঠিয়ে দাও।
- **নিজে শিক্ষার্থী যোগ:** *Students → Add a student*
- **অনেকজন একসাথে:** *Import CSV* (Excel থেকে "CSV UTF-8" হিসেবে সেভ করো)।
- **পাসওয়ার্ড ভুলে গেলে:** **Reset password** চেপে নতুন পাসওয়ার্ড পাঠাও।

## 2. Batches / ব্যাচ

*Batches* sets each batch's Student ID format (prefix + digits + next number), its status and its dates. Prefixes must not overlap (`26` and `2627` are not allowed together). Archive old batches instead of deleting them.

প্রতিটি ব্যাচের আইডি ফরম্যাট এখানে বদলানো যায়। পুরনো ব্যাচ মুছে না ফেলে *Archived* করে রাখো।

## 3. Exams / পরীক্ষা

1. **Create the exam:** *Exams → New exam*. Fill in the title, batches, duration, marks, negative marking (0 = off), start and end time (Bangladesh time), attempts allowed and shuffle options. Choose when answers are shown (after submit, after the end time, or never). **Save as Draft.**
2. **Add questions** in any of three ways:
   - **Form:** one question at a time.
   - **Upload CSV / Excel:** columns `question, option_a, option_b, option_c, option_d, answer, explanation, topic`. The answer is A/B/C/D. Use **Download sample file** to start.
   - **Paste text:** one question per block with a blank line between questions, options as `A)` or `ক)`, then `Answer: B`.

   The preview shows errors per row (missing option, wrong answer letter, duplicates). Only valid rows are imported.
3. **Review the questions.** Edit, delete or reorder them (↑ ↓).
4. **Publish.** Set Status to **Published**. Only students with an **active** enrollment in the chosen batches can see the exam, and only between the start and end time.
5. **Duplicate** an old exam to reuse it with a new date.
6. **Public demo:** tick *Public demo exam* on one exam (about 10 questions). It appears on the homepage as "Try a free sample exam", and anyone can take it without logging in.

**পরীক্ষা:** *New exam* এ গিয়ে ব্যাচ, সময়, নম্বর আর নেগেটিভ মার্কিং দাও। প্রশ্ন যোগ করো ফর্মে, ফাইল আপলোড করে বা টেক্সট পেস্ট করে। শেষে Status **Published** করো। সময় শেষ হলে পরীক্ষা নিজে থেকেই জমা হয়ে যায়।

## 4. Results / ফলাফল

*Results → choose an exam* shows:

- rank, score, correct/wrong/skipped and time taken
- a batch filter and **Export CSV**
- a click on any student to see their full answer review
- analytics: average score, pass rate, hardest questions and topic-wise accuracy

## 5. Notices & Site Settings

- **Notices:** tick batches to target them. With none ticked, everyone sees the notice.
- **Site Settings:** phone, WhatsApp, Messenger, address and map, bKash/Nagad/Rocket numbers, social links, homepage numbers, and the YouTube sample class. Changes show on the website right away. Only enter real numbers; the rating stays hidden unless you add its source.
