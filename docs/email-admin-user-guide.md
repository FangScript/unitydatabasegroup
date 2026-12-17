# Email Management Admin User Guide

- **Unified Inbox (`/admin/email`):** Switch between `All Inboxes`, `Business Inquiries`, `Career Emails`, `Unread`, `Starred`, `Sent`, and `Archived`.
- **Composing & Replying:** Click **Compose**, **Reply**, **Reply All**, or **Forward**, select `info@unitydatabasegroup.com` or `career@unitydatabasegroup.com` as the sender, format with the rich-text editor, and attach files up to 15 MB.
- **CRM & Careers Integration:**
  - **Convert to Lead:** Links or creates a deduplicated Lead in `/admin/leads` (matched strictly by email address).
  - **Create Candidate:** Associates a `career@` email with an open job and creates a candidate record in `/admin/applications`.
- **Email Settings:** Test IMAP/SMTP connections, trigger manual sync, toggle Gmail notification preferences, and inspect sync checkpoints.
- **Credential Rotation & Worker Restart:** Update `INFO_EMAIL_PASSWORD` / `CAREER_EMAIL_PASSWORD` in `.env.production` and run `docker compose -f deploy/compose/compose.production.yml up -d web email-worker`.
