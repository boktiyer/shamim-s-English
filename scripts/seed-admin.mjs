// Creates (or promotes) the first admin account.
//
//   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-password' npm run seed:admin
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (in .env.local or the shell).
// Safe to run again: an existing user is just promoted to admin.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;

if (!url || !secret) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");
if (!email || !password || password.length < 10) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters)");

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

let userId;
const { data: created, error } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: { full_name: "Admin" },
});
if (created?.user) {
  userId = created.user.id;
  console.log("Created admin user", email);
} else if (/already|registered|exists/i.test(error?.message ?? "")) {
  const { data: found } = await supabase.from("profiles").select("id").eq("email", email).single();
  if (!found) throw new Error(`User ${email} exists but has no profile`);
  userId = found.id;
  console.log("User already exists; promoting to admin (password unchanged)", email);
} else {
  throw error;
}

const { error: roleError } = await supabase.from("profiles").update({ role: "admin" }).eq("id", userId);
if (roleError) throw roleError;
console.log("Done:", email, "is an admin. Log in at /login with this email.");
