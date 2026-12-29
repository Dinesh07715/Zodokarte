# Security

How the brief's requirements are met, what the Phase 8 review changed, and what is left.

| Requirement | How |
|---|---|
| Customer sign-in | Six-digit code by WhatsApp or SMS, valid for 5 minutes, 5 tries, one use. One code a minute and 5 an hour per number, 20 an hour per address, 300 an hour in total |
| Customer sign-in with Google | OpenID Connect with an authorization code, PKCE, state and nonce. The API checks the ID token's signature, issuer, audience, age, nonce and verified address. The secret stays on the API |
| Joining accounts | Google's account id decides, never an equal email address: customers type their contact address themselves. They connect Google, or add their number with a code, while signed in, which proves both |
| Staff sign-in | Password of at least 12 characters, stored with Argon2id. Locked for 15 minutes after 5 wrong tries. Never with Google: the database refuses a Google account on staff |
| Guessing | At most 10 tries a minute per address on every route that takes a password or code |
| Sessions | Random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; only its hash is stored. Signing out, suspension, a new role or a new password ends sessions at once |
| Permissions | Decided by the API on every request. A route that does not say who may use it refuses everyone. A test asks every route as a visitor and every admin route as a customer |
| Other people's data | Bookings, orders, payments and addresses are always looked up together with their owner; someone else's answers 404 |
| Input | Every body and query is checked; unknown fields are refused |
| SQL injection | Prisma, and parameterised queries where SQL is written by hand |
| XSS | React escapes output; structured data is escaped; Content-Security-Policy limits where scripts, frames and connections may go |
| CSRF | `SameSite` cookies, and changes are refused unless they come from our own website |
| Payments | The server computes every price. A payment counts after a valid signature and after asking Razorpay. Card details never reach us |
| Webhooks | Signature checked over the exact bytes; repeats do nothing |
| Secrets | Only in environment variables. The API refuses to start in production with mock payments or logged codes |
| Staff role | Looks at orders and changes nothing: the guard refuses every change unless a route says otherwise, so a new route is closed by default |
| Customer photos | Uploaded straight to Cloudinary with a signature for one place, derived from the customer with a secret. No other address can be saved |
| Audit | Every change by staff is written to `audit_logs` in the same transaction |
| Logs | Method, path and status only: no query strings, headers, bodies or codes |
| Old data | Codes, ended sessions, visitors' carts and the addresses of callback requests are deleted by themselves (`health/housekeeping.service.ts`) |

## Changed by the review

- There was no Content-Security-Policy.
- Passwords could be tried across many accounts at 120 a minute; now 10.
- Someone using many addresses could have run up the SMS bill; now there is a total limit (`OTP_MAX_PER_HOUR`), and reaching it is logged as an error.
- Expired codes and sessions were kept for ever.
- A lone owner who lost the password had no way back in; `staff:create -- --reset` gives one.
- Anyone could have had their own Cloudinary photographs resized by our website; naming the account in `CLOUDINARY_CLOUD_NAME` stops it.

## Known and accepted

- **Inline scripts are allowed** by the policy, because pages are built ahead of time. Escaping is what protects against injected scripts; the policy limits what one could load or send.
- **Calling the API directly.** Its public address can be found, and a caller who skips the website can pretend to have another IP address if `TRUST_PROXY_HOPS` counts the website's proxy too. Limits per phone number, per account and in total still hold.
- **Locking accounts.** Someone who knows a staff member's email can keep it locked by guessing. Staff who are signed in are not affected. Do not publish these addresses.
- **No second step for staff sign-in.** Worth adding if more people get admin access.
- **Limits per minute are kept in each API instance.** With several instances they multiply.

## If something leaks

1. Replace the key at its provider, then in the hosting variables, and redeploy.
2. To sign everybody out: `UPDATE sessions SET revoked_at = now() WHERE revoked_at IS NULL;`
3. Look through `audit_logs` and `sessions` for the time in question.
4. If customers' personal data was seen, Indian law may require telling them and the authority. Ask a lawyer at once.

Nobody outside this project has tested its security. Consider a professional test before large volumes of payments.
