# Student accounts and transactional email

The app sends real mail through your alternate Gmail account in development. In production it uses Brevo’s HTTPS API and a sender on your own domain. Automated tests use an isolated in-memory mailbox. No provider credentials belong in the React app.

## First run or upgrade

Run the commands below from `backend` with the virtual environment activated. Keep the database, backups, billing documents and environment files outside any web server’s public directory.

For an existing installation, stop the previous server and any workers. Run the backup command first and wait for the verified filename. Skip the backup on a fresh database.

```powershell
python manage.py backup_workspace
python manage.py migrate --plan
python manage.py migrate
python manage.py migrate --check
python manage.py check
```

The backup command uses SQLite’s online backup API and verifies the copy with `PRAGMA quick_check`. A backup under `backend/backups/` contains private account data. Restrict filesystem access to the operator, protect copies at rest and remove obsolete copies under your retention policy.

Deploy the web client and API together. Account migration 0007 removes legacy bearer tokens and expires outstanding email challenges. Students must sign in once more and request fresh codes. Accounts, passwords, notes, history and study progress remain in place. The new client also removes the old authentication entry from local storage.

If rollout fails, stop writes and keep a separate copy of the current database. Restore the matching application version and verified snapshot in a private recovery environment. Reconcile any newer writes and revoke old tokens and pending codes before reopening access. Restoring a snapshot can bring back old credentials and forget new deliveries.

## Local Gmail setup

1. Enable 2-Step Verification on your alternate Google account and [create a Google App Password](https://support.google.com/accounts/answer/185833?hl=en) for UPSC Prep. Keep your regular Google password private.
2. Fill the existing `UPSC_MAIL_GMAIL_ADDRESS` and `UPSC_MAIL_GMAIL_APP_PASSWORD` lines in `backend/.env`. Spaces in the 16-character App Password are removed. Keep `DEBUG=true` for local development. Leave production disabled.
3. Gmail sends real messages to eligible student addresses without prior approval. Use inboxes you control when testing. Gmail dots and plus tags map to the same account. Use a genuinely separate inbox to test a second student.
4. Run the following checks and restart Django after any change to environment variables.

```powershell
python manage.py check_email
python manage.py runserver
```

The check logs in with STARTTLS on `smtp.gmail.com:587` and disconnects without sending. The Gmail-only diagnostic `check_gmail` is also available. The development server starts a queue worker automatically when configured. There is no separate SMTP server to run. The old `EMAIL_*` environment variables and console delivery are ignored.

To send one real test welcome message to the sender inbox, run `python manage.py send_test_email`. This explicit command bypasses the queue. It never takes a recipient argument. Development subjects have a `[DEV]` prefix. For an end-to-end check, open the app at `http://localhost:5173`, sign up with an address you control, enter the latest code and check for the welcome email. Try **Forgot password?** and **Profile → Account Security**. Use a private browser window to test a new sign-in alert.

| Optional variable | Default or purpose |
| --- | --- |
| `UPSC_MAIL_SENDER_NAME` | UPSC Prep |
| `UPSC_MAIL_SUPPORT_ADDRESS` | Reply address or sender, visible in the email footer |
| `UPSC_MAIL_DEV_APP_URL` | `http://localhost:5173`, origin only |
| `UPSC_MAIL_TIMEOUT_SECONDS` | 10, allowed range 1–30 |
| `UPSC_MAIL_MAX_ATTEMPTS` | 5 including the initial send, allowed range 1–5 |
| `UPSC_MAIL_LOG_RETENTION_DAYS` | 30, positive integer |

Keep local development bound to loopback. Remove obsolete credentials yourself from private configuration and revoke any exposed App Password. Recheck the connection after changing the Google account password.

## Production rollout with Brevo

Production redirects HTTP to HTTPS and starts with a five-minute HSTS policy on the app host only. Verify TLS on the deployed host before increasing `DJANGO_HSTS_SECONDS`. If a reverse proxy terminates TLS, ensure Django receives the original secure scheme. Set `DJANGO_TRUST_PROXY_HTTPS=true` **only** when the backend is reachable exclusively through a controlled proxy that strips incoming `X-Forwarded-Proto` values and sets the header itself for HTTPS. See [Django’s proxy requirements](https://docs.djangoproject.com/en/5.2/ref/settings/#secure-proxy-ssl-header). Test for redirect loops before enabling traffic.

The initial policy deliberately leaves subdomain coverage and preloading off. Expect Django deployment warnings `security.W005` and `security.W021` until the domain owner has assessed HTTPS across all affected hosts. Avoid enabling either option purely to silence a warning.

1. Use a private production database and secret store. Set `DEBUG=false`, a unique random `DJANGO_SECRET_KEY` of at least 50 characters, and the deployment’s explicit `ALLOWED_HOSTS`. Serve the app and `/api/` at the same HTTPS origin. Terminate HTTPS at a trusted server, preserve the host, ensure Django recognizes secure requests and set the true client address in `REMOTE_ADDR` at the trusted boundary. Never trust arbitrary forwarded headers. Avoid recording credentials, request bodies, cookies, authorization headers or OTPs in logs.
2. [Authenticate your sending domain](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication) and activate an exact sender on it. Provide `UPSC_MAIL_BREVO_FROM_ADDRESS`, `UPSC_MAIL_BREVO_API_KEY` and `UPSC_MAIL_PRODUCTION_APP_URL` such as `https://prep.example.org`. Use a key authorized to inspect senders and domains and send transactional mail. Set `UPSC_MAIL_BREVO_REPLY_TO` to the monitored inbox, which may be your alternate Gmail address. It defaults to the sender.
3. Use a fresh private random value with at least 32 characters for `UPSC_MAIL_BREVO_WEBHOOK_TOKEN`. Configure a [secured transactional webhook](https://developers.brevo.com/docs/secured-webhooks) with Bearer authentication using that same secret. The full HTTPS endpoint ends in `/api/notifications/webhooks/brevo` without a trailing slash. Send individual JSON POSTs for delivered, hard bounce, soft bounce, deferred, spam, blocked and invalid address events. Preserve the Authorization header at the proxy and restrict incoming bodies to 64 KiB.
4. [Disable storage of transactional email previews and limit provider log retention](https://help.brevo.com/hc/en-us/articles/4415743225746-Configure-a-custom-retention-period-for-your-transactional-logs-and-email-previews). Disable click and open tracking for account messages wherever available. Restrict dashboard access to operators who handle student mail.
5. Set `UPSC_MAIL_PRODUCTION_ENABLED=true` in the production environment only after configuration. Before routing traffic run `python manage.py check --deploy`, review deployment warnings and run `python manage.py check_email`. The latter checks the [verified and authenticated domain](https://developers.brevo.com/reference/get-domain-configuration) and active sender. The worker caches a successful sender check for five minutes. There is no automatic fallback to Gmail.
6. Run `python manage.py process_email_queue` as a separate supervised service with the same configuration, database and read access to private billing files. Keep one active worker per provider. Check `python manage.py email_status` and verify an inbox you control through the app before opening registration. A successful provider response means accepted for processing. Only a matching delivery event confirms delivery.

Before key rotation, drain pending work and plan the migration of keyed identifiers. The Django secret also keys recipient hashes, browser recognition, throttling and deduplication. Replacing it without migrating these records can lose suppression matches and payment deduplication. Rotate provider credentials independently and restart the web service and worker together.

## Account behavior

| Event | Result |
| --- | --- |
| Signup | Code to an eligible new address, then a single welcome message after registration |
| Login | Password sign-in. A new browser receives a security alert with approximate browser, system and time in India |
| Forgot password | Code to an active student, then a reset confirmation |
| Change password | Current password followed by a code bound to the requesting session, then a change confirmation |
| Password replacement or sign out everywhere | Invalidates student sessions, browser recognition and active codes across devices |

New passwords must have 15–128 characters and pass Django’s common, numeric and similarity checks. Existing shorter passwords continue to work. Staff and superusers cannot use student authentication. Public code requests return a generic result even for ineligible addresses. A missing mail configuration returns a service error.

Codes have six digits and expire ten minutes after the request. A resend replaces the earlier code for that purpose. Each code permits five tries and one successful use. The worker generates the raw code at send time. The application stores only its password hash and excludes the code from subjects, job payloads and application logs.

| Action | Database rate limit |
| --- | --- |
| Request code | Every 60 seconds per address and purpose, six per address and 30 per IP per hour |
| Verify code | 60 per IP per ten minutes, also subject to the five-try limit |
| Login or check current password | Ten attempts per account and 60 per IP per five minutes. A successful password check clears the account counter |

A same-origin `GET /api/auth/session` obtains the current student and CSRF token. Browser writes send `X-CSRFToken`. Sign-in rotates the session and CSRF token. HttpOnly session cookies expire after seven idle days or 30 days in total. Production cookies require HTTPS. The 90-day browser recognition cookie cannot sign a student in. Account Security shows current and previous sign-in times.

## Monitoring, retries and previews

Run `python manage.py preview_emails` to build `backend/email-previews/index.html` with all eleven HTML and plain-text samples and three fictional PDFs. It uses example addresses and never sends. Content lives in `apps/notifications/catalog.py` and the shared Django templates in `apps/notifications/templates/notifications/`.

Use **Django admin → Notifications → Email deliveries** or `python manage.py email_status`. Monitor heartbeat, age of the oldest pending job, failed sends and jobs awaiting review. Check alerts when the heartbeat is more than 30 seconds old or a code has waited a minute. The admin displays masked recipients and fixed error categories. Limit retry permission to trusted operators.

- The outbox is written in the same database transaction as the triggering action. Codes take priority, followed by security events, billing and welcome mail. `process_email_queue --once` processes ready work when another worker does not hold the lease.
- Temporary failures retry after approximately 15 seconds, one minute, five minutes and 15 minutes with jitter and provider backoff. Expired or replaced codes are cancelled. A worker that loses a job before sending can recover it after its three-minute lease.
- If a send might have succeeded, the job goes to **review**. Reconcile with the provider before taking any action. Staff may requeue confirmed failures only. For a failed verification message, request a new code through the app.
- Gmail rejection 535 usually means the App Password needs attention. Check the sender and run `check_email`. For a cancelled development message check account eligibility, address changes and code expiry. A missing worker or an incorrect sender configuration can cause a growing queue.
- Authenticated Brevo callbacks match both recipient and provider message ID. Repeated events are deduplicated. Hard bounces, invalid addresses and spam complaints suppress future sends. Review sender reputation and the underlying problem before considering any change to suppression records.
- The worker cleans up hourly. `python manage.py cleanup_email_data` runs the same task on demand. It removes expired sessions, challenges, browser records and counters, security history over 90 days old and completed delivery history past the configured retention. Suppressions and billing deduplication records persist. Private billing files have a separate lifecycle.

## Billing integration

The four event types are `invoice.issued`, `payment.succeeded`, `payment.failed` and `refund.completed`. A trusted server-side handler must first verify payment authenticity and determine the student, amounts and reference from its own records. The mail service handles notifications only. Checkout, tax calculation, accounting and issuance of the source PDF belong to the billing service.

Call the integration inside the transaction recording the verified event. Supply stable event IDs, integer minor units, the currency and its decimal precision. The total already includes applicable adjustments. This example assumes an existing verified invoice and student.

```python
from django.db import transaction
from apps.notifications.billing import BillingEvent, notify_billing

with transaction.atomic():
    notify_billing(BillingEvent(
        event_id=invoice.provider_event_id,
        kind="invoice.issued",
        user_id=invoice.student_id,
        reference=invoice.number,
        description=invoice.plan_name,
        currency="INR",
        amount_minor=invoice.total_paise,
        tax_minor=invoice.tax_paise,
        date=invoice.issued_on.isoformat(),
        document=invoice.pdf_filename,
    ))
```

Place the readable, unencrypted PDF in `backend/private-billing/<student-id>/`. Provide just the filename, for example `INV-2026-001.pdf`. The maximum size is 5 MiB. The worker verifies the file against the original checksum. Invoices require a PDF. Receipts and refunds may include one. Keep the folder writable only by the trusted billing system. The service resolves the recipient from the student account and deduplicates by event kind and event ID, including after delivery logs expire.
