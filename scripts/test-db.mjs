// Database test: runs every migration in an in-memory Postgres (PGlite)
// with a minimal Supabase auth stand-in, then checks the security (RLS)
// rules as a visitor, two students and an admin.
//
// Run with:  npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const migrationsDir = process.argv[2] ?? "supabase/migrations";
const db = new PGlite();

// ---- Minimal Supabase environment ----
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    raw_app_meta_data jsonb default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub', '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  -- Minimal stand-in for Supabase Storage
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant execute on function storage.foldername(text) to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);

for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
  try {
    await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    console.log("migrated", file);
  } catch (e) {
    console.error("MIGRATION FAILED", file, e.message);
    process.exit(1);
  }
}
// Migration 16 publishes the homepage courses; start the tests from an empty catalog.
await db.exec("delete from public.courses");

// ---- Helpers ----
let passed = 0, failed = 0;
async function as(who, sql, params = []) {
  await db.exec("reset role");
  const claims = who.id ? JSON.stringify({ sub: who.id }) : "";
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
  await db.exec(`set role ${who.role}`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
function check(name, cond) {
  if (cond) { passed++; console.log("  ok  ", name); }
  else { failed++; console.log("  FAIL", name); }
}
async function expectError(name, fn, pattern) {
  try { await fn(); check(name + " (expected error, got none)", false); }
  catch (e) { check(name, pattern ? pattern.test(e.message) : true); }
}

// ---- Users (signup trigger should create profiles) ----
const mk = async (email, meta) =>
  (await db.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify(meta)])).rows[0].id;
const aId = await mk("a@test.com", { full_name: "Student A", phone: "017", college: "Chittagong College", role: "admin" });
const bId = await mk("b@test.com", { full_name: "Student B" });
const adminId = await mk("admin@test.com", { full_name: "Admin" });

const p = await db.query("select id, full_name, role, student_id, college, phone from public.profiles order by email");
check("signup trigger created 3 profiles", p.rows.length === 3);
check("metadata 'role: admin' is ignored at signup", p.rows.every((r) => r.role === "student"));
check("every profile gets a Student ID like SE2600001", p.rows.every((r) => /^SE\d{7}$/.test(r.student_id)));
check("Student IDs are unique", new Set(p.rows.map((r) => r.student_id)).size === 3);
check("phone saved from sign-up data", p.rows.find((r) => r.id === aId)?.phone === "017");

// Promote admin from SQL editor (auth.uid() is null) â€” allowed
await db.query("update public.profiles set role = 'admin' where id = $1", [adminId]);

const anon = { role: "anon" };
const A = { role: "authenticated", id: aId };
const B = { role: "authenticated", id: bId };
const ADMIN = { role: "authenticated", id: adminId };

console.log("\nprofiles");
check("student sees only own profile", (await as(A, "select id from public.profiles")).rows.length === 1);
check("anon sees no profiles", (await as(anon, "select id from public.profiles")).rows.length === 0);
check("admin sees all profiles", (await as(ADMIN, "select id from public.profiles")).rows.length === 3);
await as(A, "update public.profiles set full_name = 'A Updated' where id = $1", [aId]);
check("student can update own name", (await db.query("select full_name from public.profiles where id=$1", [aId])).rows[0].full_name === "A Updated");
await expectError("student cannot make self admin", () => as(A, "update public.profiles set role='admin' where id=$1", [aId]), /Only admins/);
const bUpd = await as(A, "update public.profiles set full_name='hacked' where id=$1 returning id", [bId]);
check("student cannot update another profile", bUpd.rows.length === 0);
check("college saved from sign-up data", (await as(A, "select college from public.profiles")).rows[0].college === "Chittagong College");
await expectError("student cannot change Student ID", () => as(A, "update public.profiles set student_id='SE0000001' where id=$1", [aId]), /cannot be changed/);
await expectError("admin cannot change Student ID either", () => as(ADMIN, "update public.profiles set student_id='SE0000001' where id=$1", [aId]), /cannot be changed/);
await expectError("student cannot insert profiles", () => as(A, "insert into public.profiles (id) values (gen_random_uuid())"));

console.log("\ncourses & content");
await expectError("student cannot create course", () => as(A, "insert into public.courses (slug,title,category) values ('x','X','hsc_1st')"));
const course = (await as(ADMIN, "insert into public.courses (slug,title,category,status,price) values ('hsc-revision','HSC Revision','hsc_2nd','published',2500) returning id")).rows[0].id;
const draft = (await as(ADMIN, "insert into public.courses (slug,title,category,status) values ('draft-course','Draft','admission','draft') returning id")).rows[0].id;
const subj = (await as(ADMIN, "insert into public.subjects (course_id,title,position) values ($1,'English 1st Paper',1) returning id", [course])).rows[0].id;
const chap = (await as(ADMIN, "insert into public.chapters (subject_id,title,position) values ($1,'Unit 1',1) returning id", [subj])).rows[0].id;
const freeL = (await as(ADMIN, "insert into public.lessons (chapter_id,title,video_url,position,is_free_preview) values ($1,'Intro','https://v/free',1,true) returning id", [chap])).rows[0].id;
const paidL = (await as(ADMIN, "insert into public.lessons (chapter_id,title,video_url,position) values ($1,'Lesson 2','https://v/paid',2) returning id", [chap])).rows[0].id;
const dsubj = (await as(ADMIN, "insert into public.subjects (course_id,title) values ($1,'Draft subject') returning id", [draft])).rows[0].id;

check("anon sees only published course", (await as(anon, "select id from public.courses")).rows.length === 1);
check("admin sees draft too", (await as(ADMIN, "select id from public.courses")).rows.length === 2);
const anonSubjects = (await as(anon, "select id from public.subjects")).rows;
check("anon sees subjects of published course only", anonSubjects.length === 1 && anonSubjects[0].id !== dsubj);
check("anon sees chapters", (await as(anon, "select id from public.chapters")).rows.length === 1);
const anonLessons = (await as(anon, "select id, video_url from public.lessons")).rows;
check("anon sees only free-preview lesson", anonLessons.length === 1 && anonLessons[0].id === freeL);
const curr = (await as(anon, "select * from public.get_course_curriculum($1)", [course])).rows;
check("curriculum shows full outline to anon (2 lessons)", curr.length === 2);
check("curriculum has no video_url column", !("video_url" in curr[0]));
check("curriculum hides draft course from anon", (await as(anon, "select * from public.get_course_curriculum($1)", [draft])).rows.length === 0);
await expectError("anon cannot update lesson", async () => {
  const r = await as(anon, "update public.lessons set title='x' returning id");
  if (r.rows.length === 0) throw new Error("no rows");
});

console.log("\npayments");
await expectError("student cannot self-approve payment", () => as(A, "insert into public.payments (user_id,course_id,amount,method,status) values ($1,$2,2500,'bkash','completed')", [aId, course]));
await expectError("student cannot pay as someone else", () => as(A, "insert into public.payments (user_id,course_id,amount,method) values ($1,$2,2500,'bkash')", [bId, course]));
const pay = (await as(A, "insert into public.payments (user_id,course_id,amount,method,transaction_id) values ($1,$2,2500,'bkash','TRX1') returning id", [aId, course])).rows[0].id;
check("student can submit pending payment", !!pay);
check("student B cannot see A's payment", (await as(B, "select id from public.payments")).rows.length === 0);
const upd = await as(A, "update public.payments set status='completed' returning id");
check("student cannot update payment status", upd.rows.length === 0);
await as(ADMIN, "update public.payments set status='completed', verified_by=$1, paid_at=now() where id=$2", [adminId, pay]);

console.log("\nenrollments & lesson access");
await expectError("student cannot self-enroll", () => as(A, "insert into public.enrollments (user_id,course_id,status) values ($1,$2,'active')", [aId, course]));
await as(ADMIN, "insert into public.enrollments (user_id,course_id,payment_id,status) values ($1,$2,$3,'active')", [aId, course, pay]);
check("student A sees own enrollment", (await as(A, "select id from public.enrollments")).rows.length === 1);
check("student B sees no enrollments", (await as(B, "select id from public.enrollments")).rows.length === 0);
check("enrolled A sees both lessons", (await as(A, "select id from public.lessons")).rows.length === 2);
check("non-enrolled B sees only free lesson", (await as(B, "select id from public.lessons")).rows.length === 1);
// Expired enrollment loses access
await as(ADMIN, "update public.enrollments set expires_at = now() - interval '1 day' where user_id=$1", [aId]);
check("expired enrollment loses paid lesson access", (await as(A, "select id from public.lessons")).rows.length === 1);
await as(ADMIN, "update public.enrollments set expires_at = null where user_id=$1", [aId]);

console.log("\nlesson progress");
await as(A, "insert into public.lesson_progress (user_id,lesson_id,progress_percent) values ($1,$2,50)", [aId, paidL]);
check("A can record progress on enrolled lesson", (await as(A, "select id from public.lesson_progress")).rows.length === 1);
await expectError("B cannot record progress on paid lesson", () => as(B, "insert into public.lesson_progress (user_id,lesson_id) values ($1,$2)", [bId, paidL]));
await expectError("A cannot record progress for B", () => as(A, "insert into public.lesson_progress (user_id,lesson_id) values ($1,$2)", [bId, freeL]));
check("B cannot see A's progress", (await as(B, "select id from public.lesson_progress")).rows.length === 0);
check("admin can see all progress", (await as(ADMIN, "select id from public.lesson_progress")).rows.length === 1);
await expectError("progress percent > 100 rejected", () => as(A, "update public.lesson_progress set progress_percent = 150 where user_id=$1", [aId]));

console.log("\nbooks & notices");
await as(ADMIN, "insert into public.books (slug,title,price,is_published) values ('grammar','Grammar',450,true),('hidden','Hidden',300,false)");
check("anon sees only published books", (await as(anon, "select id from public.books")).rows.length === 1);
await expectError("student cannot create book", () => as(A, "insert into public.books (slug,title,price) values ('x','X',1)"));
await as(ADMIN, "insert into public.notices (title,body,is_published) values ('General','Hello all',true)");
await as(ADMIN, "insert into public.notices (title,body,is_published,course_id) values ('Course','Class at 8pm',true,$1)", [course]);
await as(ADMIN, "insert into public.notices (title,body,is_published) values ('Draft','not yet',false)");
check("anon sees only general published notice", (await as(anon, "select id from public.notices")).rows.length === 1);
check("enrolled A sees general + course notice", (await as(A, "select id from public.notices")).rows.length === 2);
check("B sees only general notice", (await as(B, "select id from public.notices")).rows.length === 1);
check("admin sees all notices", (await as(ADMIN, "select id from public.notices")).rows.length === 3);

console.log("\nadmin panel");
const pay2 = (await as(B, "insert into public.payments (user_id,course_id,amount,method,transaction_id) values ($1,$2,2500,'nagad','TRX-B') returning id", [bId, course])).rows[0].id;
check("admin sees all payments", (await as(ADMIN, "select id from public.payments")).rows.length === 2);
await as(ADMIN, "update public.payments set status='completed', verified_by=$1, paid_at=now() where id=$2", [adminId, pay2]);
await as(ADMIN, "insert into public.enrollments (user_id,course_id,payment_id,status) values ($1,$2,$3,'active') on conflict (user_id,course_id) do update set status='active', payment_id=excluded.payment_id", [bId, course, pay2]);
check("approve flow: B now has active enrollment", (await as(B, "select status from public.enrollments")).rows[0]?.status === "active");
check("approve flow: B can read paid lessons", (await as(B, "select id from public.lessons")).rows.length === 2);
const bEnroll = await as(B, "update public.enrollments set status='cancelled' returning id");
check("student cannot change own enrollment status", bEnroll.rows.length === 0);
await as(ADMIN, "update public.enrollments set status='cancelled' where user_id=$1", [bId]);
check("admin cancel removes B's paid access", (await as(B, "select id from public.lessons")).rows.length === 1);
const fks = (await db.query("select conname from pg_constraint where conname in ('payments_user_id_fkey','enrollments_user_id_fkey')")).rows;
check("FK names used by admin queries exist", fks.length === 2);

console.log("\nlesson publishing & PDF storage");
await as(ADMIN, "update public.enrollments set status='active' where user_id=$1", [aId]);
const draftL = (await as(ADMIN, "insert into public.lessons (chapter_id,title,position,is_published) values ($1,'Draft lesson',3,false) returning id", [chap])).rows[0].id;
check("enrolled A cannot see draft lesson", !(await as(A, "select id from public.lessons")).rows.some((r) => r.id === draftL));
check("curriculum hides draft lesson from students", !(await as(A, "select lesson_id from public.get_course_curriculum($1)", [course])).rows.some((r) => r.lesson_id === draftL));
check("admin curriculum includes draft lesson", (await as(ADMIN, "select lesson_id from public.get_course_curriculum($1)", [course])).rows.some((r) => r.lesson_id === draftL));
check("lesson-files bucket is private", (await db.query("select public from storage.buckets where id='lesson-files'")).rows[0]?.public === false);
await expectError("student cannot upload a file", () => as(A, "insert into storage.objects (bucket_id,name) values ('lesson-files', $1)", [`${paidL}/hack.pdf`]));
await as(ADMIN, "insert into storage.objects (bucket_id,name) values ('lesson-files',$1),('lesson-files',$2)", [`${paidL}/notes.pdf`, `${draftL}/draft.pdf`]);
check("enrolled A can read PDF of paid lesson", (await as(A, "select name from storage.objects where name like $1", [`${paidL}/%`])).rows.length === 1);
check("enrolled A cannot read PDF of draft lesson", (await as(A, "select name from storage.objects where name like $1", [`${draftL}/%`])).rows.length === 0);
const bUser = await mk("b2@test.com", { full_name: "Student B2" });
check("non-enrolled student cannot read paid PDF", (await as({ role: "authenticated", id: bUser }, "select name from storage.objects")).rows.length === 0);
check("anon cannot read any PDF", (await as(anon, "select name from storage.objects")).rows.length === 0);
const del = await as(A, "delete from storage.objects returning id");
check("student cannot delete files", del.rows.length === 0);

console.log("\ncloudflare stream video id");
await as(ADMIN, "update public.lessons set stream_video_id='f65014bc6ff5419ea86e7972a047ba22' where id=$1", [paidL]);
check("admin can link a stream video id", (await as(ADMIN, "select stream_video_id from public.lessons where id=$1", [paidL])).rows[0].stream_video_id?.length === 32);
await expectError("invalid stream video id rejected", () => as(ADMIN, "update public.lessons set stream_video_id='not-a-video' where id=$1", [paidL]));
const sv = await as(A, "update public.lessons set stream_video_id=null where id=$1 returning id", [paidL]);
check("student cannot change lesson video", sv.rows.length === 0);
check("non-enrolled student cannot read video id", (await as({ role: "authenticated", id: bUser }, "select stream_video_id from public.lessons where id=$1", [paidL])).rows.length === 0);

console.log("\npayments: manual + sslcommerz rules");
const C2 = (await as(ADMIN, "insert into public.courses (slug,title,category,status,price) values ('hsc-2028','HSC 2028','hsc_1st','published',8000) returning id")).rows[0].id;
const S = { role: "authenticated", id: bUser };
await expectError("wrong amount rejected (must equal course price)", () => as(S, "insert into public.payments (user_id,course_id,amount,method,transaction_id) values ($1,$2,10,'bkash','TRX100')", [bUser, C2]));
await expectError("lower-case/unnormalized TrxID rejected", () => as(S, "insert into public.payments (user_id,course_id,amount,method,transaction_id) values ($1,$2,8000,'bkash',' trx100 ')", [bUser, C2]));
await expectError("screenshot in someone else's folder rejected", () => as(S, "insert into public.payments (user_id,course_id,amount,method,transaction_id,screenshot_path) values ($1,$2,8000,'bkash','TRX100',$3)", [bUser, C2, `${aId}/x.jpg`]));
await expectError("student cannot set gateway fields", () => as(S, "insert into public.payments (user_id,course_id,amount,method,transaction_id,val_id) values ($1,$2,8000,'bkash','TRX100','VAL1')", [bUser, C2]));
await as(S, "insert into public.payments (user_id,course_id,amount,method,transaction_id,sender_number,screenshot_path) values ($1,$2,8000,'bkash','TRX100','01712345678',$3)", [bUser, C2, `${bUser}/proof.jpg`]);
check("valid manual payment accepted", (await as(S, "select id from public.payments where transaction_id='TRX100'")).rows.length === 1);
await expectError("same TrxID cannot be used twice", () => as(A, "insert into public.payments (user_id,course_id,amount,method,transaction_id) values ($1,$2,8000,'nagad','TRX100')", [aId, C2]));
await expectError("only one open manual payment per course", () => as(S, "insert into public.payments (user_id,course_id,amount,method,transaction_id) values ($1,$2,8000,'nagad','TRX200')", [bUser, C2]));
await as(S, "insert into public.payments (user_id,course_id,amount,method,transaction_id) values ($1,$2,8000,'sslcommerz','SEONLINE1')", [bUser, C2]);
check("online (sslcommerz) attempt allowed alongside", (await as(S, "select id from public.payments where method='sslcommerz'")).rows.length === 1);
check("payment-proofs bucket is private", (await db.query("select public from storage.buckets where id='payment-proofs'")).rows[0]?.public === false);
await as(S, "insert into storage.objects (bucket_id,name) values ('payment-proofs',$1)", [`${bUser}/proof.jpg`]);
await expectError("student cannot upload into another student's folder", () => as(S, "insert into storage.objects (bucket_id,name) values ('payment-proofs',$1)", [`${aId}/fake.jpg`]));
check("student can read own proof", (await as(S, "select name from storage.objects where bucket_id='payment-proofs'")).rows.length === 1);
check("other student cannot read the proof", (await as(A, "select name from storage.objects where bucket_id='payment-proofs'")).rows.length === 0);
check("admin can read all proofs", (await as(ADMIN, "select name from storage.objects where bucket_id='payment-proofs'")).rows.length === 1);

console.log("\nbook store");
const paidBook = (await as(ADMIN, "insert into public.books (slug,title,price,stock,is_published) values ('secret-weapon','Secret Weapon',500,2,true) returning id")).rows[0].id;
const freeBook = (await as(ADMIN, "insert into public.books (slug,title,price,stock,is_published) values ('smart-qb','Smart QB',0,5,true) returning id")).rows[0].id;
const hiddenBook = (await db.query("select id from public.books where slug='hidden'")).rows[0].id;
const place = (who, book, qty, method = null, sender = null, trx = null, shot = null) =>
  as(who, "select public.place_book_order($1,$2,'Student Name','01712345678','Lokman Tower, Chawkbazar, Chittagong',null,$3,$4,$5,$6) as no", [book, qty, method, sender, trx, shot]).then((r) => r.rows[0].no);
const stockOf = async (id) => (await db.query("select stock from public.books where id=$1", [id])).rows[0].stock;

await expectError("visitor cannot place an order", () => place(anon, paidBook, 1));
await expectError("student cannot insert an order directly", () => as(S, "insert into public.book_orders (user_id,book_id,book_title,unit_price,total,recipient_name,phone,address) values ($1,$2,'x',0,0,'Name','01712345678','Some long address')", [bUser, paidBook]));
await expectError("student cannot insert a book payment directly", () => as(S, "insert into public.payments (user_id,book_id,amount,method,transaction_id) values ($1,$2,1,'bkash','BOOKTRX09')", [bUser, paidBook]));
await expectError("paid book needs payment details", () => place(S, paidBook, 1), /payment method/);
await expectError("book screenshot must be in own folder", () => place(S, paidBook, 1, "bkash", "01712345678", "BOOKTRX01", `${aId}/x.jpg`), /screenshot/);
const orderNo = await place(S, paidBook, 1, "bkash", "01712345678", "BOOKTRX01", `${bUser}/book.jpg`);
check("order gets an order number", /^BK-[0-9A-F]{8}$/.test(orderNo));
const ord = (await db.query("select o.total, o.unit_price, o.status, p.amount, p.book_id, p.status as pay_status from public.book_orders o join public.payments p on p.id=o.payment_id where o.order_no=$1", [orderNo])).rows[0];
check("price and payment come from the database", Number(ord?.total) === 500 && Number(ord?.amount) === 500 && ord?.book_id === paidBook && ord?.pay_status === "pending");
check("ordering reserves stock", (await stockOf(paidBook)) === 1);
await expectError("one open order per book", () => place(S, paidBook, 1, "bkash", "01712345678", "BOOKTRX02", `${bUser}/b2.jpg`));
await expectError("TrxID can't be reused for a book", () => place(A, paidBook, 1, "nagad", "01812345678", "BOOKTRX01", `${aId}/a.jpg`));
check("failed order does not take stock", (await stockOf(paidBook)) === 1);
await expectError("cannot order more than in stock", () => place(A, paidBook, 2, "bkash", "01812345678", "BOOKTRX03", `${aId}/a.jpg`), /stock/);
await expectError("hidden book cannot be ordered", () => place(A, hiddenBook, 1), /not available/);
await expectError("free book needs an active enrollment", () => place(S, freeBook, 1), /enrolled/);
const freeNo = await place(A, freeBook, 1);
check("enrolled student gets free book without payment", (await db.query("select payment_id, total from public.book_orders where order_no=$1", [freeNo])).rows[0]?.payment_id === null);
check("student sees only own orders", (await as(S, "select order_no from public.book_orders")).rows.length === 1);
check("student cannot change order status", (await as(S, "update public.book_orders set status='delivered' returning id")).rows.length === 0);
check("admin sees all orders", (await as(ADMIN, "select id from public.book_orders")).rows.length === 2);
await as(ADMIN, "update public.book_orders set status='cancelled' where order_no=$1", [orderNo]);
check("cancelling returns stock", (await stockOf(paidBook)) === 2);
await expectError("cancelled order cannot be reopened", () => as(ADMIN, "update public.book_orders set status='confirmed' where order_no=$1", [orderNo]), /reopened/);
check("book-assets bucket is public", (await db.query("select public from storage.buckets where id='book-assets'")).rows[0]?.public === true);
await expectError("student cannot upload book covers", () => as(S, "insert into storage.objects (bucket_id,name) values ('book-assets',$1)", [`covers/${paidBook}/x.jpg`]));
await as(ADMIN, "insert into storage.objects (bucket_id,name) values ('book-assets',$1)", [`covers/${paidBook}/cover.jpg`]);
check("admin can upload book covers", (await as(ADMIN, "select name from storage.objects where bucket_id='book-assets'")).rows.length === 1);

// Batches, Student-ID accounts, exams (migrations 13-15)
await (await import("./test-exams.mjs")).run({ db, as, check, expectError, ADMIN, anon, aId });

console.log("\nstudent fee billing & invoices");
const feeAcc = (
  await as(
    ADMIN,
    "insert into public.student_fee_accounts (user_id, course_title, standard_fee, agreed_fee, due_date, created_by) values ($1, 'HSC 2028 Regular Batch', 8000, 7000, '2026-12-31', $2) returning id, paid_amount, due_amount",
    [aId, adminId]
  )
).rows[0];
check("fee account starts with 0 paid and 7000 due", Number(feeAcc?.paid_amount) === 0 && Number(feeAcc?.due_amount) === 7000);

const r1 = (
  await as(
    ADMIN,
    "insert into public.fee_receipts (fee_account_id, user_id, amount, method, received_by) values ($1, $2, 3500, 'cash', $3) returning id, receipt_no",
    [feeAcc.id, aId, adminId]
  )
).rows[0];
check("first receipt auto-generates INV-YY-00001", /^INV-\d{2}-\d{5}$/.test(r1?.receipt_no ?? ""));
const accAfter1 = (await as(ADMIN, "select paid_amount, due_amount from public.student_fee_accounts where id=$1", [feeAcc.id])).rows[0];
check("first payment updates paid=3500, due=3500", Number(accAfter1?.paid_amount) === 3500 && Number(accAfter1?.due_amount) === 3500);

await as(
  ADMIN,
  "insert into public.fee_receipts (fee_account_id, user_id, amount, method, transaction_id, received_by) values ($1, $2, 3500, 'bkash', 'TRX998877', $3)",
  [feeAcc.id, aId, adminId]
);
const accAfter2 = (await as(ADMIN, "select paid_amount, due_amount from public.student_fee_accounts where id=$1", [feeAcc.id])).rows[0];
check("second payment clears due (paid=7000, due=0)", Number(accAfter2?.paid_amount) === 7000 && Number(accAfter2?.due_amount) === 0);

check("student A sees own fee account", (await as(A, "select id from public.student_fee_accounts")).rows.length === 1);
check("student A sees own fee receipts", (await as(A, "select id from public.fee_receipts")).rows.length === 2);
check("student B cannot see student A fee accounts", (await as(S, "select id from public.student_fee_accounts")).rows.length === 0);
check("student B cannot see student A fee receipts", (await as(S, "select id from public.fee_receipts")).rows.length === 0);
await expectError("student cannot create a fee account", () => as(A, "insert into public.student_fee_accounts (user_id, course_title, standard_fee, agreed_fee) values ($1, 'Hack', 100, 0)", [aId]));
await expectError("student cannot insert a fake receipt", () => as(A, "insert into public.fee_receipts (fee_account_id, user_id, amount, method) values ($1, $2, 1000, 'cash')", [feeAcc.id, aId]));
check("student cannot modify own fee account", (await as(A, "update public.student_fee_accounts set agreed_fee=0 returning id")).rows.length === 0);
check("student cannot delete own receipt", (await as(A, "delete from public.fee_receipts returning id")).rows.length === 0);

console.log("\nshared batch exam login & simultaneous guest attempts");
const SERVICE = { role: "service_role" };
const sharedBatch = (await db.query("select id from public.batches order by slug limit 1")).rows[0].id;
const sharedExam = (
  await as(
    ADMIN,
    "insert into public.exams (title, duration_minutes, marks_per_question, negative_marking, pass_mark, status, max_attempts) values ('Shared Batch Quiz', 15, 2, 0.5, 2, 'published', 3) returning id"
  )
).rows[0].id;
const sq1 = (await as(ADMIN, "insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, position) values ($1,'Q1','A1','B1','C1','D1','A',0) returning id", [sharedExam])).rows[0].id;
const sq2 = (await as(ADMIN, "insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, position) values ($1,'Q2','A2','B2','C2','D2','B',1) returning id", [sharedExam])).rows[0].id;

const sharedAccess = (
  await as(
    ADMIN,
    "insert into public.shared_exam_access (label, username, password_hash, is_enabled, batch_id, attempt_limit, created_by) values ('Friday Model Test', 'batch26', 'scrypt$salt$hash', true, $1, 1, $2) returning id",
    [sharedBatch, adminId]
  )
).rows[0].id;
await as(ADMIN, "insert into public.shared_exam_access_exams (access_id, exam_id) values ($1, $2)", [sharedAccess, sharedExam]);

// Strict RLS: anon & student A cannot read/write shared tables or invoke guest_* RPCs
check("anon cannot read shared_exam_access", (await as(anon, "select id from public.shared_exam_access")).rows.length === 0);
check("student cannot read shared_exam_access", (await as(A, "select id from public.shared_exam_access")).rows.length === 0);
await expectError("student cannot insert shared_exam_access", () => as(A, "insert into public.shared_exam_access (label, username, password_hash) values ('X','hack','h')"));
check("student cannot read guest_exam_sessions", (await as(A, "select id from public.guest_exam_sessions")).rows.length === 0);
await expectError("anon cannot call guest_start_attempt", () => as(anon, "select public.guest_start_attempt($1, $2)", [sharedAccess, sharedExam]));
await expectError("student cannot call guest_start_attempt", () => as(A, "select public.guest_start_attempt($1, $2)", [sharedAccess, sharedExam]));

// Create two simultaneous guest sessions sharing the same sharedAccess
const g1 = (
  await as(
    SERVICE,
    "insert into public.guest_exam_sessions (access_id, token_hash, student_name, student_roll, batch_id, expires_at) values ($1, 'tokhash1', 'Nusrat Jahan', '101', $2, now() + interval '4 hours') returning id",
    [sharedAccess, sharedBatch]
  )
).rows[0].id;
const g2 = (
  await as(
    SERVICE,
    "insert into public.guest_exam_sessions (access_id, token_hash, student_name, student_roll, batch_id, expires_at) values ($1, 'tokhash2', 'Tanvir Ahmed', '102', $2, now() + interval '4 hours') returning id",
    [sharedAccess, sharedBatch]
  )
).rows[0].id;

const g1Attempt = (await as(SERVICE, "select public.guest_start_attempt($1, $2) as id", [g1, sharedExam])).rows[0].id;
const g2Attempt = (await as(SERVICE, "select public.guest_start_attempt($1, $2) as id", [g2, sharedExam])).rows[0].id;
check("two simultaneous guests get separate attempt IDs", Boolean(g1Attempt && g2Attempt && g1Attempt !== g2Attempt));

// Cross-session isolation check
await expectError("guest 1 cannot read guest 2 paper", () => as(SERVICE, "select public.guest_get_attempt_paper($1, $2)", [g1, g2Attempt]));
await expectError("guest 1 cannot save to guest 2 attempt", () => as(SERVICE, "select public.guest_save_answers($1, $2, $3::jsonb)", [g1, g2Attempt, JSON.stringify([{ q: sq1, o: "A", m: false }])]));
await expectError("guest 1 cannot submit guest 2 attempt", () => as(SERVICE, "select public.guest_submit_attempt($1, $2)", [g1, g2Attempt]));

// Guest 1 answers both right (4 marks), Guest 2 answers 1 right 1 wrong (1.5 marks)
await as(SERVICE, "select public.guest_save_answers($1, $2, $3::jsonb)", [g1, g1Attempt, JSON.stringify([{ q: sq1, o: "A", m: false }, { q: sq2, o: "B", m: false }])]);
await as(SERVICE, "select public.guest_save_answers($1, $2, $3::jsonb)", [g2, g2Attempt, JSON.stringify([{ q: sq1, o: "A", m: false }, { q: sq2, o: "D", m: false }])]);
const g1Res = (await as(SERVICE, "select public.guest_submit_attempt($1, $2) as r", [g1, g1Attempt])).rows[0].r;
const g2Res = (await as(SERVICE, "select public.guest_submit_attempt($1, $2) as r", [g2, g2Attempt])).rows[0].r;
check("guest results stay completely independent (scores 4 vs 1.5, ranks 1 & 2)", Number(g1Res.score) === 4 && Number(g2Res.score) === 1.5 && Number(g1Res.rank) === 1 && Number(g2Res.rank) === 2);

// Attempt limit enforced (access.attempt_limit = 1 even though exam.max_attempts = 3)
await expectError("guest attempt_limit=1 blocks 2nd attempt", () => as(SERVICE, "select public.guest_start_attempt($1, $2)", [g1, sharedExam]), /no attempts left/);

// Admin can view both guest results via get_attempt_result
const admView1 = (await as(ADMIN, "select public.get_attempt_result($1) as r", [g1Attempt])).rows[0].r;
check("admin reads guest attempt via get_attempt_result", Number(admView1.score) === 4);

// Disabling access blocks new guest attempts
await as(ADMIN, "update public.shared_exam_access set is_enabled=false where id=$1", [sharedAccess]);
await expectError("disabled access blocks starting exam", () => as(SERVICE, "select public.guest_start_attempt($1, $2)", [g2, sharedExam]), /disabled/);

console.log("\nanti-cheating: tab switching (1st warning, 2nd auto-submit)");
const acExam = (
  await as(
    ADMIN,
    "insert into public.exams (title, duration_minutes, marks_per_question, negative_marking, pass_mark, status, max_attempts) values ('Anti-Cheat Exam', 20, 2, 0.5, 2, 'published', 1) returning id"
  )
).rows[0].id;
await as(ADMIN, "insert into public.exam_batches (exam_id, batch_id) values ($1, $2)", [acExam, sharedBatch]);
const acQ1 = (await as(ADMIN, "insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, position) values ($1,'AC Q1','A1','B1','C1','D1','A',0) returning id", [acExam])).rows[0].id;
const acQ2 = (await as(ADMIN, "insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, position) values ($1,'AC Q2','A2','B2','C2','D2','C',1) returning id", [acExam])).rows[0].id;

// Enroll Student A cleanly in sharedBatch as active student
await as(ADMIN, "update public.profiles set batch_id=$1, account_status='active' where id=$2", [sharedBatch, aId]);
await as(ADMIN, "insert into public.batch_enrollments (profile_id, batch_id, status) values ($1,$2,'active') on conflict (profile_id, batch_id) do update set status='active', expires_at=null", [aId, sharedBatch]);

const acAttempt = (await as(A, "select public.start_attempt($1) as id", [acExam])).rows[0].id;

// 1st tab switch -> warning only, count = 1, still in_progress, answers saved
const v1 = (
  await as(A, "select public.record_tab_violation($1, $2, 'visibility_hidden', $3::jsonb) as r", [
    acAttempt,
    "ev-student-first-01",
    JSON.stringify([{ q: acQ1, o: "A", m: false }]),
  ])
).rows[0].r;
check("1st tab switch issues warning (1/2) & keeps exam in progress", v1.violation_count === 1 && v1.action === "warning" && v1.status === "in_progress" && v1.auto_submitted === false);

// Duplicate event_id does NOT increase violation count
const v1Dup = (
  await as(A, "select public.record_tab_violation($1, $2, 'visibility_hidden', $3::jsonb) as r", [
    acAttempt,
    "ev-student-first-01",
    JSON.stringify([{ q: acQ1, o: "A", m: false }]),
  ])
).rows[0].r;
check("duplicate event_id is idempotent (count remains 1)", v1Dup.duplicate === true && v1Dup.violation_count === 1);

// Refresh persists warning count 1/2
const refreshedPaper = (await as(A, "select public.get_attempt_paper($1) as p", [acAttempt])).rows[0].p;
check("refresh preserves server tab_switch_count = 1", Number(refreshedPaper.tab_switch_count) === 1 && refreshedPaper.questions[0].selected === "A");

// Security checks: student cannot tamper with violations or another student's attempt
await expectError("student cannot insert into exam_violations directly", () =>
  as(A, "insert into public.exam_violations (attempt_id, exam_id, profile_id, event_id, violation_number, action_taken) values ($1,$2,$3,'hack-event-01',1,'warning')", [acAttempt, acExam, aId])
);
check("student cannot update attempts.tab_switch_count directly", (await as(A, "update public.attempts set tab_switch_count=0 where id=$1 returning id", [acAttempt])).rows.length === 0);
await expectError("another student cannot record violation on A's attempt", () =>
  as(S, "select public.record_tab_violation($1, 'ev-other-student-1', 'visibility_hidden', '[]'::jsonb)", [acAttempt]), /Attempt not found/
);
check("another student cannot read A's exam_violations", (await as(S, "select id from public.exam_violations where attempt_id=$1", [acAttempt])).rows.length === 0);

// 2nd tab switch -> saves latest answer for acQ2 (changing / adding), sets count=2 & auto_submitted
const v2 = (
  await as(A, "select public.record_tab_violation($1, $2, 'window_blur', $3::jsonb) as r", [
    acAttempt,
    "ev-student-second-02",
    JSON.stringify([{ q: acQ1, o: "A", m: false }, { q: acQ2, o: "C", m: false }]),
  ])
).rows[0].r;
check("2nd tab switch atomically auto-submits with tab_switch_limit", v2.violation_count === 2 && v2.action === "auto_submitted" && v2.status === "auto_submitted" && v2.auto_submitted === true && v2.auto_submitted_reason === "tab_switch_limit" && Boolean(v2.submitted_at));

// Duplicate 2nd violation request stays idempotent
const v2Dup = (
  await as(A, "select public.record_tab_violation($1, $2, 'window_blur', '[]'::jsonb) as r", [acAttempt, "ev-student-second-02"])
).rows[0].r;
check("duplicate 2nd violation event remains idempotent at count=2", v2Dup.duplicate === true && v2Dup.violation_count === 2);

// Answers saved accurately & cannot edit or restart after auto-submit
const acResult = (await as(A, "select public.get_attempt_result($1) as r", [acAttempt])).rows[0].r;
check("latest answers graded accurately on auto-submit (4/4 marks)", Number(acResult.score) === 4 && acResult.auto_submitted_reason === "tab_switch_limit" && Number(acResult.tab_switch_count) === 2);
const saveAfter = (await as(A, "select public.save_answers($1, $2::jsonb) as r", [acAttempt, JSON.stringify([{ q: acQ1, o: "B", m: false }])])).rows[0].r;
check("answers cannot be modified after violation auto-submit", saveAfter.ok === false && saveAfter.reason === "submitted");
await expectError("auto-submitted exam cannot be restarted (max_attempts=1)", () => as(A, "select public.start_attempt($1)", [acExam]), /no attempts left/);

// Admin can view violation history
const admViolations = (await as(ADMIN, "select violation_number, event_type, action_taken from public.exam_violations where attempt_id=$1 order by violation_number", [acAttempt])).rows;
check("admin reads complete violation history (2 events)", admViolations.length === 2 && admViolations[0].action_taken === "warning" && admViolations[1].action_taken === "auto_submitted");

// Guest batch exam anti-cheat test (re-enable sharedAccess and test g1/g2 or new guest session g3)
await as(ADMIN, "update public.shared_exam_access set is_enabled=true where id=$1", [sharedAccess]);
const g3 = (
  await as(
    SERVICE,
    "insert into public.guest_exam_sessions (access_id, token_hash, student_name, student_roll, batch_id, expires_at) values ($1, 'tokhash3', 'Kamrul Hasan', '103', $2, now() + interval '4 hours') returning id",
    [sharedAccess, sharedBatch]
  )
).rows[0].id;
const g3Attempt = (await as(SERVICE, "select public.guest_start_attempt($1, $2) as id", [g3, sharedExam])).rows[0].id;
const gv1 = (await as(SERVICE, "select public.guest_record_tab_violation($1, $2, 'ev-guest-first-001', 'visibility_hidden', $3::jsonb) as r", [g3, g3Attempt, JSON.stringify([{ q: sq1, o: "A", m: false }])])).rows[0].r;
const gv2 = (await as(SERVICE, "select public.guest_record_tab_violation($1, $2, 'ev-guest-second-02', 'visibility_hidden', $3::jsonb) as r", [g3, g3Attempt, JSON.stringify([{ q: sq1, o: "A", m: false }, { q: sq2, o: "B", m: false }])])).rows[0].r;
const g3Result = (await as(SERVICE, "select public.guest_get_attempt_result($1, $2) as r", [g3, g3Attempt])).rows[0].r;
check("guest batch exam 1st warning -> 2nd auto-submit saves latest answers (4 marks)", gv1.violation_count === 1 && gv1.status === "in_progress" && gv2.violation_count === 2 && gv2.auto_submitted_reason === "tab_switch_limit" && Number(g3Result.score) === 4);

console.log("\nstudent ID & batch sync on account creation");
const fallbackUid = (
  await db.query(
    "insert into auth.users (email, raw_user_meta_data) values ('2627099@students.shamims-english.vercel.app', $1) returning id",
    [JSON.stringify({ full_name: "Sync Student", phone: "01852294059" })]
  )
).rows[0].id;
const beforeSync = (await db.query("select student_id, batch_id from public.profiles where id=$1", [fallbackUid])).rows[0];
check("trigger fallback starts with SE prefix and null batch", /^SE/.test(beforeSync.student_id) && beforeSync.batch_id === null);
await expectError("student cannot call finalize_created_student_profile", () =>
  as(A, "select public.finalize_created_student_profile($1, '2627099', $2)", [fallbackUid, sharedBatch])
);
await expectError("admin cannot call finalize_created_student_profile directly", () =>
  as(ADMIN, "select public.finalize_created_student_profile($1, '2627099', $2)", [fallbackUid, sharedBatch])
);
const syncedId = (
  await as(SERVICE, "select public.finalize_created_student_profile($1, '2627099', $2, 'sync@test.com', true) as id", [
    fallbackUid,
    sharedBatch,
  ])
).rows[0].id;
const afterSync = (await db.query("select student_id, batch_id, contact_email, must_change_password from public.profiles where id=$1", [fallbackUid])).rows[0];
check("service_role finalize syncs batch student_id & batch_id", syncedId === "2627099" && afterSync.student_id === "2627099" && afterSync.batch_id === sharedBatch && afterSync.contact_email === "sync@test.com" && afterSync.must_change_password === true);
await expectError("student_id still locked for admin after finalize", () =>
  as(ADMIN, "update public.profiles set student_id='2627999' where id=$1", [fallbackUid]), /Student ID cannot be changed/
);

console.log("\nmisc");
const before = (await db.query("select updated_at from public.courses where id=$1", [course])).rows[0].updated_at;
await new Promise((r) => setTimeout(r, 20));
await as(ADMIN, "update public.courses set title='HSC Revision 2' where id=$1", [course]);
const after = (await db.query("select updated_at from public.courses where id=$1", [course])).rows[0].updated_at;
check("updated_at trigger works", after > before);
await db.query("delete from auth.users where id=$1", [bId]);
check("deleting auth user cascades to profile", (await db.query("select 1 from public.profiles where id=$1", [bId])).rows.length === 0);
const noRls = await db.query("select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity");
check("RLS enabled on every public table", noRls.rows.length === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
