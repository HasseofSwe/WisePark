/**
 * Email + password login (Supabase Auth). Works next to the code login in account.ts.
 *
 * - Skapa konto: this phone's anonymous user gets the email (6-digit code from
 *   "Change Email Address"), then the password. Cars, places and history stay.
 * - Logga in: signs in to the existing account; the caller merges its data.
 * - Glömt lösenord: code from "Reset Password", then a new password.
 */
import { BACKEND, supabase } from "./api";
import { AUTH_REDIRECT, ensureUser, resetSyncMark } from "./account";

function sb() {
  if (!BACKEND) throw new Error("no-server");
  return supabase!;
}

/** Step 1 of Skapa konto: mails a code to confirm the address. Throws "email_exists" errors if the email has an account. */
export async function startSignUp(email: string, lang: "sv" | "en"): Promise<void> {
  const auth = sb().auth;
  await ensureUser();
  const { data } = await auth.getUser();
  if (data.user && !data.user.is_anonymous) {
    // Should not happen (the form is only shown when logged out): start from a fresh phone user.
    await auth.signOut().catch(() => {});
    await ensureUser();
  }
  const { error } = await auth.updateUser({ email, data: { lang } }, { emailRedirectTo: AUTH_REDIRECT });
  if (error) throw error;
}

/** Step 2 of Skapa konto: the code from the mail, then the password is set on the same user. */
export async function finishSignUp(email: string, code: string, password: string): Promise<string> {
  const auth = sb().auth;
  const { error } = await auth.verifyOtp({ email, token: code, type: "email_change" });
  if (error) throw error;
  await auth.refreshSession().catch(() => null);
  const { data, error: e2 } = await auth.updateUser({ password });
  if (e2) throw e2;
  resetSyncMark();
  return data.user?.email ?? email;
}

/** Logga in with email + password. */
export async function signInWithPassword(email: string, password: string): Promise<string> {
  const { data, error } = await sb().auth.signInWithPassword({ email, password });
  if (error) throw error;
  resetSyncMark();
  return data.user?.email ?? email;
}

/** Glömt lösenord: mails a code (and a link) to reset the password. */
export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await sb().auth.resetPasswordForEmail(email, { redirectTo: `${AUTH_REDIRECT}?reset=1` });
  if (error) throw error;
}

/** The reset code signs the user in; then the new password is saved. */
export async function finishPasswordReset(email: string, code: string, password: string): Promise<string> {
  const auth = sb().auth;
  const { error } = await auth.verifyOtp({ email, token: code, type: "recovery" });
  if (error) throw error;
  const { data, error: e2 } = await auth.updateUser({ password });
  if (e2) throw e2;
  resetSyncMark();
  return data.user?.email ?? email;
}

/** Byt / Skapa lösenord for the signed-in user. */
export async function setPassword(password: string): Promise<void> {
  const { error } = await sb().auth.updateUser({ password });
  if (error) throw error;
}
