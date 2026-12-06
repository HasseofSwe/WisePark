# WisePark auth emails (Swedish + English)

Paste into Supabase → Authentication → Emails → Templates (needs custom SMTP, e.g. Resend).

| Supabase template      | Subject file                 | Body file             |
|------------------------|------------------------------|-----------------------|
| Confirm signup         | confirm-signup.subject.txt   | confirm-signup.html   |
| Magic link             | magic-link.subject.txt       | magic-link.html       |
| Change email address   | change-email.subject.txt     | change-email.html     |
| Reset password         | reset-password.subject.txt   | reset-password.html   |

Language comes from `user_metadata.lang` ("en" → English, anything else → Swedish),
which the app sets in `sendEmailCode` (updateUser / signInWithOtp `data: { lang }`).
`printf "%v"` keeps the template safe when lang is missing.
The 6-digit `{{ .Token }}` is typed in the app (Konto); the button link is a fallback on the phone.
