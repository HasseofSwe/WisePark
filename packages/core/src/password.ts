/**
 * Email + password login: checks done before anything is sent, and which
 * message to show for an error from Supabase Auth.
 */

export const PASSWORD_MIN = 8;

export type PasswordProblem = "short" | "spaces" | null;

/** Why a new password can't be used, or null when it is fine. */
export function passwordProblem(pw: string): PasswordProblem {
  if (pw.length < PASSWORD_MIN) return "short";
  if (/^\s|\s$/.test(pw)) return "spaces";
  return null;
}

export type AuthErrorKind =
  | "wrongLogin" // wrong email or password (or the account has no password yet)
  | "taken" // email already belongs to an account
  | "weak" // Supabase refused the password (too weak / leaked)
  | "samePassword" // new password is the same as the old one
  | "badCode" // wrong or expired code
  | "wait" // rate limited
  | "failed"; // network etc.

export function authErrorKind(e: { code?: string; message?: string } | string | null | undefined): AuthErrorKind {
  const code = typeof e === "object" && e ? e.code ?? "" : "";
  const msg = (typeof e === "string" ? e : e?.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || /invalid login credentials/.test(msg)) return "wrongLogin";
  if (code === "email_exists" || code === "user_already_exists" || /already (been )?registered|already exists/.test(msg)) return "taken";
  if (code === "same_password" || /should be different from the old/.test(msg)) return "samePassword";
  if (code === "weak_password" || /password.*(weak|pwned|leaked|at least|characters)/.test(msg)) return "weak";
  if (code === "otp_expired" || /expired|invalid.*(otp|token)|token.*(invalid|expired)/.test(msg)) return "badCode";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || /rate limit|after \d+ seconds|seconds/.test(msg)) return "wait";
  return "failed";
}
