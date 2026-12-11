// Tests for migrations 13-15: batches & Student IDs, registration
// requests, exams (timer, scoring, answer secrecy), notices, settings.
// Called from test-db.mjs (shares its in-memory database and helpers).

export async function run({ db, as, check, expectError, ADMIN, anon, aId }) {
  const SERVICE = { role: "service_role" };
  const one = async (who, sql, params) => (await as(who, sql, params)).rows[0];
  // Direct SQL as the database owner with NO logged-in user (like the SQL editor / service role).
  const raw = async (sql, params) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims', '', false)");
    return db.query(sql, params);
  };

  console.log("\nbatches & student IDs");
  const batches = (await db.query("select id, slug, id_prefix from public.batches order by slug")).rows;
  check("4 default batches seeded", batches.length === 4);
  const bySlug = Object.fromEntries(batches.map((b) => [b.slug, b]));
  check("admission prefix SE25", bySlug.admission?.id_prefix === "SE25");
  check("hsc-2027 prefix 2627", bySlug["hsc-2027"]?.id_prefix === "2627");
  check("hsc-2028 prefix 2628", bySlug["hsc-2028"]?.id_prefix === "2628");
  check("hsc-final-revision prefix REV26", bySlug["hsc-final-revision"]?.id_prefix === "REV26");
  const adm = bySlug.admission.id;
  const h27 = bySlug["hsc-2027"].id;

  const nextId = async (batch) => (await one(SERVICE, "select public.next_student_id($1) as id", [batch])).id;
  check("first admission ID is SE25001", (await nextId(adm)) === "SE25001");
  check("second admission ID is SE25002", (await nextId(adm)) === "SE25002");
  await expectError("students cannot generate IDs", () => as({ role: "authenticated", id: aId }, "select public.next_student_id($1)", [adm]));
  await expectError("anon cannot generate IDs", () => as(anon, "select public.next_student_id($1)", [adm]));
  await raw("update public.batches set next_serial = 1000 where id = $1", [h27]);
  check("serial past the digit count is not truncated (26271000)", (await nextId(h27)) === "26271000");
  await expectError("overlapping prefix is rejected", () => as(ADMIN, "insert into public.batches (name, slug, id_prefix) values ('X','x','26')"), /overlaps/);
  await expectError("duplicate prefix is rejected", () => as(ADMIN, "insert into public.batches (name, slug, id_prefix) values ('Y','y','SE25')"));

  // Accounts created by the server carry trusted app metadata.
  const mkStudent = async (studentId, batch, mustChange = true) =>
    (await db.query(
      "insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3) returning id",
      [`${studentId.toLowerCase()}@students.test`, JSON.stringify({ full_name: `Student ${studentId}` }),
        JSON.stringify({ student_id: studentId, batch_id: batch, must_change_password: mustChange })]
    )).rows[0].id;
  // ID already taken -> generator skips it.
  const takenId = await mkStudent("SE25003", adm);
  check("generator skips an ID that is already taken", (await nextId(adm)) === "SE25004");
  const p1 = (await db.query("select student_id, batch_id, must_change_password, account_status from public.profiles where id=$1", [takenId])).rows[0];
  check("profile gets Student ID + batch from app metadata", p1.student_id === "SE25003" && p1.batch_id === adm && p1.must_change_password === true);
  const sneaky = (await db.query("insert into auth.users (email, raw_user_meta_data) values ('s@x.com', $1) returning id",
    [JSON.stringify({ full_name: "Sneaky", student_id: "SE25999" })])).rows[0].id;
  check("public sign-up data cannot choose a Student ID", (await db.query("select student_id from public.profiles where id=$1", [sneaky])).rows[0].student_id !== "SE25999");

  const S1 = { role: "authenticated", id: await mkStudent("SE25010", adm) };
  const S2 = { role: "authenticated", id: await mkStudent("SE25011", adm) };
  await expectError("student cannot clear must_change_password", () => as(S1, "update public.profiles set must_change_password=false where id=$1", [S1.id]), /account settings/);
  await expectError("student cannot activate/suspend self", () => as(S1, "update public.profiles set account_status='suspended' where id=$1", [S1.id]), /account settings/);
  await expectError("student cannot change own batch", () => as(S1, "update public.profiles set batch_id=$2 where id=$1", [S1.id, h27]), /account settings/);
  await as(S1, "update public.profiles set full_name='S1 Name' where id=$1", [S1.id]);
  check("student can still edit own name", (await db.query("select full_name from public.profiles where id=$1", [S1.id])).rows[0].full_name === "S1 Name");

  console.log("\nregistration requests");
  const reqSql = "select public.submit_registration($1,$2,$3,$4,$5,$6,$7) as id";
  const req = await one(anon, reqSql, ["Rahim Uddin", "01712345678", "", "Chittagong College", adm, "bkash", "trx123"]);
  check("anon can submit a registration request", !!req.id);
  check("transaction ID stored upper-case", (await db.query("select transaction_id, status from public.registration_requests where id=$1", [req.id])).rows[0].transaction_id === "TRX123");
  check("anon cannot read requests", (await as(anon, "select id from public.registration_requests")).rows.length === 0);
  check("students cannot read requests", (await as(S1, "select id from public.registration_requests")).rows.length === 0);
  check("admin reads requests", (await as(ADMIN, "select id from public.registration_requests")).rows.length === 1);
  await expectError("invalid phone rejected", () => as(anon, reqSql, ["Rahim Uddin", "12345", null, null, adm, null, null]));
  await as(anon, reqSql, ["Rahim Uddin", "01712345678", null, null, adm, null, null]);
  await as(anon, reqSql, ["Rahim Uddin", "01712345678", null, null, adm, null, null]);
  await expectError("4th pending request for the same phone is blocked", () => as(anon, reqSql, ["Rahim Uddin", "01712345678", null, null, adm, null, null]), /already pending/);

  console.log("\nexams");
  const exam = (await one(ADMIN, `insert into public.exams (title, duration_minutes, marks_per_question, negative_marking, pass_mark, status, max_attempts)
    values ('Grammar Test 1', 20, 1, 0.25, 1, 'published', 1) returning id`)).id;
  await as(ADMIN, "insert into public.exam_batches (exam_id, batch_id) values ($1,$2)", [exam, adm]);
  const q = [];
  for (const [i, [text, correct]] of [["বাংলা প্রশ্ন: Choose the correct verb", "A"], ["Synonym of 'big'", "B"], ["Antonym of 'hot'", "C"]].entries()) {
    q.push((await one(ADMIN, `insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, topic, position)
      values ($1,$2,'অপশন ক','opt B','opt C','opt D',$3,'Because rules','grammar',$4) returning id`, [exam, text, correct, i])).id);
  }
  await expectError("student cannot insert questions", () => as(S1, "insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option) values ($1,'x','a','b','c','d','A')", [exam]));
  check("student cannot read questions table (answers stay secret)", (await as(S1, "select correct_option from public.questions")).rows.length === 0);
  check("anon cannot read questions table", (await as(anon, "select id from public.questions")).rows.length === 0);
  check("not-enrolled student cannot see the exam", (await as(S1, "select id from public.exams")).rows.length === 0);
  await expectError("not-enrolled student cannot start", () => as(S1, "select public.start_attempt($1)", [exam]), /not enrolled/);

  await as(ADMIN, "insert into public.batch_enrollments (profile_id, batch_id, status) values ($1,$2,'pending')", [S1.id, adm]);
  await expectError("pending enrollment cannot start", () => as(S1, "select public.start_attempt($1)", [exam]), /not enrolled/);
  await as(ADMIN, "update public.batch_enrollments set status='active' where profile_id=$1", [S1.id]);
  check("enrolled student sees the exam", (await as(S1, "select id from public.exams")).rows.length === 1);
  await as(ADMIN, "update public.batch_enrollments set expires_at=now() - interval '1 day' where profile_id=$1", [S1.id]);
  await expectError("expired enrollment cannot start", () => as(S1, "select public.start_attempt($1)", [exam]), /not enrolled/);
  await as(ADMIN, "update public.batch_enrollments set expires_at=null where profile_id=$1", [S1.id]);
  await raw("update public.profiles set account_status='suspended' where id=$1", [S1.id]);
  await expectError("suspended student cannot start", () => as(S1, "select public.start_attempt($1)", [exam]), /not enrolled/);
  await raw("update public.profiles set account_status='active' where id=$1", [S1.id]);

  const att = (await one(S1, "select public.start_attempt($1) as id", [exam])).id;
  const row = (await db.query("select started_at, expires_at from public.attempts where id=$1", [att])).rows[0];
  check("server sets expires_at = start + 20 min", Math.round((new Date(row.expires_at) - new Date(row.started_at)) / 60000) === 20);
  check("starting again resumes the same attempt", (await one(S1, "select public.start_attempt($1) as id", [exam])).id === att);
  await expectError("another student cannot open this attempt", () => as(S2, "select public.get_attempt_paper($1)", [att]), /not found/);

  const paper = (await one(S1, "select public.get_attempt_paper($1) as p", [att])).p;
  const paperJson = JSON.stringify(paper);
  check("paper has 3 questions", paper.questions.length === 3);
  check("paper never contains correct answers or explanations", !/"(correct|correct_option|explanation|is_correct)"/.test(paperJson) && !paperJson.includes("Because rules"));
  check("Bangla text survives round-trip", paperJson.includes("বাংলা প্রশ্ন") && paperJson.includes("অপশন ক"));

  const save = async (who, a, answers) => (await one(who, "select public.save_answers($1,$2) as r", [a, JSON.stringify(answers)])).r;
  check("saving answers works", (await save(S1, att, [{ q: q[0], o: "A" }, { q: q[1], o: "A", m: true }])).ok === true);
  check("changing an answer works", (await save(S1, att, [{ q: q[1], o: "D", m: true }])).ok === true);
  await expectError("invalid option letter rejected", () => save(S1, att, [{ q: q[2], o: "E" }]));
  const resumed = (await one(S1, "select public.get_attempt_paper($1) as p", [att])).p;
  check("resume shows saved answer + review mark", resumed.questions.find((x) => x.id === q[1])?.selected === "D" && resumed.questions.find((x) => x.id === q[1])?.marked === true);
  check("students cannot read answer rows directly", (await as(S1, "select * from public.attempt_answers")).rows.length === 0);
  await expectError("student cannot write attempts directly", () => as(S1, "update public.attempts set score=100 where id=$1 returning id", [att]).then((r) => { if (!r.rows.length) throw new Error("blocked"); }));

  const result = (await one(S1, "select public.submit_attempt($1) as r", [att])).r;
  check("score with negative marking: 1 - 0.25 = 0.75", Number(result.score) === 0.75);
  check("counts: 1 correct, 1 wrong, 1 skipped", result.correct === 1 && result.wrong === 1 && result.skipped === 1);
  check("review included after submit (policy after_submit)", result.review_available === true && result.review.length === 3 && result.review[0].correct === "A");
  check("rank 1 of 1", result.rank === 1 && result.participants === 1);
  check("answer after submit is rejected", (await save(S1, att, [{ q: q[2], o: "C" }])).ok === false);
  await expectError("no attempts left (max 1)", () => as(S1, "select public.start_attempt($1)", [exam]), /no attempts left/);

  // Timer enforcement: attempt whose time is over.
  const exam2 = (await one(ADMIN, "insert into public.exams (title, duration_minutes, status, max_attempts, review_policy) values ('Timed', 10, 'published', 2, 'never') returning id")).id;
  await as(ADMIN, "insert into public.exam_batches (exam_id, batch_id) values ($1,$2)", [exam2, adm]);
  const q2 = (await one(ADMIN, "insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option) values ($1,'Q','a','b','c','d','B') returning id", [exam2])).id;
  const att2 = (await one(S1, "select public.start_attempt($1) as id", [exam2])).id;
  await save(S1, att2, [{ q: q2, o: "B" }]);
  await raw("update public.attempts set expires_at = now() - interval '1 second' where id=$1", [att2]);
  const late = await save(S1, att2, [{ q: q2, o: "C" }]);
  check("answer after expires_at is rejected", late.ok === false && late.reason === "time_over");
  const st2 = (await db.query("select status, score from public.attempts where id=$1", [att2])).rows[0];
  check("expired attempt is auto-submitted with saved answers counted", st2.status === "auto_submitted" && Number(st2.score) === 1);
  const r2 = (await one(S1, "select public.get_attempt_result($1) as r", [att2])).r;
  check("review hidden when policy is 'never'", r2.review_available === false && r2.review === null);

  const att3 = (await one(S1, "select public.start_attempt($1) as id", [exam2])).id;
  await raw("update public.attempts set expires_at = now() - interval '1 second' where id=$1", [att3]);
  check("finalize_expired_attempts closes stale attempts", (await one(S1, "select public.finalize_expired_attempts() as n")).n === 1);

  const future = (await one(ADMIN, "insert into public.exams (title, status, start_at) values ('Future','published', now() + interval '1 day') returning id")).id;
  await as(ADMIN, "insert into public.exam_batches (exam_id, batch_id) values ($1,$2)", [future, adm]);
  await expectError("exam before its start time cannot start", () => as(S1, "select public.start_attempt($1)", [future]), /not started/);
  const ended = (await one(ADMIN, "insert into public.exams (title, status, start_at, end_at) values ('Ended','published', now() - interval '2 day', now() - interval '1 day') returning id")).id;
  await as(ADMIN, "insert into public.exam_batches (exam_id, batch_id) values ($1,$2)", [ended, adm]);
  await expectError("exam after its end time cannot start", () => as(S1, "select public.start_attempt($1)", [ended]), /ended/);
  const draftExam = (await one(ADMIN, "insert into public.exams (title) values ('Draft') returning id")).id;
  await as(ADMIN, "insert into public.exam_batches (exam_id, batch_id) values ($1,$2)", [draftExam, adm]);
  await expectError("draft exam cannot start", () => as(S1, "select public.start_attempt($1)", [draftExam]), /not available/);

  console.log("\npublic demo exam");
  const demo = (await one(ADMIN, "insert into public.exams (title, status, is_public_demo, negative_marking) values ('Free Demo','published', true, 0.5) returning id")).id;
  for (const c of ["A", "B"]) await as(ADMIN, "insert into public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, explanation) values ($1,'Demo Q','a','b','c','d',$2,'why')", [demo, c]);
  const d = (await one(anon, "select public.get_demo_exam() as d")).d;
  check("anon gets demo questions without answers", d.questions.length === 2 && !/correct|explanation/.test(JSON.stringify(d)));
  const [dq1, dq2] = d.questions.map((x) => x.id);
  const g = (await one(anon, "select public.grade_demo($1) as g", [JSON.stringify({ [dq1]: "A", [dq2]: "A" })])).g;
  check("demo grading: 1 correct, 1 wrong, score 0.5", g.correct === 1 && g.wrong === 1 && Number(g.score) === 0.5);
  check("anon sees only the demo exam", (await as(anon, "select id from public.exams")).rows.length === 1);
  await expectError("only one public demo allowed", () => as(ADMIN, "insert into public.exams (title, is_public_demo) values ('Demo 2', true)"));

  console.log("\nnotices & site settings");
  await as(ADMIN, "insert into public.notices (title, body, is_published, batch_ids) values ('Admission only','x',true,$1)", [[adm]]);
  check("enrolled student sees batch notice", (await as(S1, "select id from public.notices where title='Admission only'")).rows.length === 1);
  check("other student does not see batch notice", (await as(S2, "select id from public.notices where title='Admission only'")).rows.length === 0);
  check("anon does not see batch notice", (await as(anon, "select id from public.notices where title='Admission only'")).rows.length === 0);
  check("anyone can read site settings", (await as(anon, "select data from public.site_settings")).rows.length === 1);
  check("student cannot change site settings", (await as(S1, "update public.site_settings set data='{\"x\":1}' returning id")).rows.length === 0);
  check("admin can change site settings", (await as(ADMIN, "update public.site_settings set data='{\"x\":1}' returning id")).rows.length === 1);

  console.log("\nbuying a course unlocks the batch");
  const admCourse = (await one(ADMIN, "insert into public.courses (slug,title,category,status,price) values ('adm-course','Admission','admission','published',100) returning id")).id;
  check("S2 cannot see the exam before buying", (await as(S2, "select id from public.exams where id=$1", [exam])).rows.length === 0);
  const enr = (await raw("insert into public.enrollments (user_id, course_id, status) values ($1,$2,'pending') returning id", [S2.id, admCourse])).rows[0].id;
  check("pending course payment gives no batch access", (await raw("select 1 from public.batch_enrollments where profile_id=$1 and status='active'", [S2.id])).rows.length === 0);
  await raw("update public.enrollments set status='active' where id=$1", [enr]);
  check("approved course -> active batch enrollment", (await raw("select 1 from public.batch_enrollments where profile_id=$1 and batch_id=$2 and status='active'", [S2.id, adm])).rows.length === 1);
  check("approved course -> student sees the batch exam", (await as(S2, "select id from public.exams where id=$1", [exam])).rows.length === 1);
  await raw("update public.enrollments set status='cancelled' where id=$1", [enr]);
  check("cancelled course -> batch access expires", (await raw("select 1 from public.batch_enrollments where profile_id=$1 and batch_id=$2 and status='active'", [S2.id, adm])).rows.length === 0);
}
