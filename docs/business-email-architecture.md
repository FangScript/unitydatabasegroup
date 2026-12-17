# Business Email Architecture — Unity Database Group, LLC

- **Mailboxes:** `info@unitydatabasegroup.com` (Business Inquiries) and `career@unitydatabasegroup.com` (Careers & Recruitment) hosted on Namecheap Private Email (`mail.privateemail.com`).
- **Sync Engine (`src/server/email/`):** `imapflow` connects via IMAPS (`993`), tracks `(account_id, folder, uidvalidity, provider_uid)` in PostgreSQL (`email_sync_state` + `email_messages`), never marks provider messages read during fetch, and uses PostgreSQL advisory lock `884210` in the `email-worker` container.
- **Outbound SMTP:** `nodemailer` over SMTPS (`465`) with sender-address allowlisting (`info@` / `career@` only), CRLF header-injection rejection, rate limiting, and `Message-ID` / `In-Reply-To` / `References` threading.
- **Gmail Notifications (`unitydatabasegroup@gmail.com`):** Sent automatically for website contact forms, website career applications (without attaching private resumes), and admin thread assignments; Namecheap provider forwarding handles incoming mailbox copies without duplicate alerts.
