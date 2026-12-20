# Namecheap Private Email Setup Guide

1. **Create Mailboxes in Namecheap:**
   - `info@unitydatabasegroup.com` (Business Inquiries)
   - `career@unitydatabasegroup.com` (Careers & Recruitment)
2. **IMAP & SMTP Settings:**
   - IMAP Host: `mail.privateemail.com`, Port `993`, SSL/TLS (`EMAIL_IMAP_SECURE=true`)
   - SMTP Host: `mail.privateemail.com`, Port `465`, SSL/TLS (`EMAIL_SMTP_SECURE=true`)
3. **DNS Records (Managed Manually in Namecheap — Do Not Automate):**
   - Preserve Namecheap Private Email `MX` records.
   - Ensure `SPF` (`v=spf1 include:spf.privateemail.com ~all`), `DKIM`, and `DMARC` records are configured in Namecheap DNS.
4. **Gmail Forwarding:**
   - In Namecheap Private Email webmail settings, configure forwarding from both `info@` and `career@` to `unitydatabasegroup@gmail.com`.
   - Leave `notifyImapBusiness` and `notifyImapCareer` disabled in Unity Admin Email Settings so Gmail does not receive duplicate copies.
5. **Server Environment Variables (`.env.production`):**
   - Set `INFO_EMAIL_PASSWORD`, `CAREER_EMAIL_PASSWORD`, `ADMIN_NOTIFICATION_EMAIL=unitydatabasegroup@gmail.com`, and `EMAIL_SYNC_ENABLED=true`.
   - Verify connectivity in **Admin -> Email Management -> Email Settings -> Test IMAP & SMTP**.
