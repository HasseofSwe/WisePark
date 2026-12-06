/**
 * Byt e-postadress for a signed-in user. Supabase mails a 6-digit code (template
 * "Change Email Address"). With "Secure email change" on, both the old and the
 * new address get a code and both must be entered.
 */
import { BACKEND, supabase } from "./api";

const AUTH_REDIRECT = "wisepark://auth";

export async function requestEmailChange(newEmail: string, lang: "sv" | "en"): Promise<void> {
  if (!BACKEND) throw new Error("no-server");
  const { error } = await supabase!.auth.updateUser({ email: newEmail, data: { lang } }, { emailRedirectTo: AUTH_REDIRECT });
  if (error) throw error;
}

/** Checks one code. "done" = the account now has the new address; "other" = the code for the other address is still needed. */
export async function confirmEmailChange(email: string, code: string, newEmail: string): Promise<"done" | "other"> {
  if (!BACKEND) throw new Error("no-server");
  const { error } = await supabase!.auth.verifyOtp({ email, token: code, type: "email_change" });
  if (error) throw error;
  await supabase!.auth.refreshSession().catch(() => null);
  const { data } = await supabase!.auth.getUser();
  return data.user?.email?.toLowerCase() === newEmail.toLowerCase() ? "done" : "other";
}
