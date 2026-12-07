/**
 * Sends the login links. SMTP_URL is a normal SMTP address, for example
 * smtps://user:password@smtp.example.com:465. SMTP_URL=log prints the link
 * in the server log instead, for trying things out.
 */

import nodemailer from 'nodemailer';
import { authConfig, type Editor } from './auth.ts';
import { t } from './i18n.ts';

export async function sendLoginLink(editor: Editor, link: string) {
  const { smtp, mailFrom, adminUrl } = authConfig();
  if (smtp === 'log') {
    console.log(`lichtval-admin: login link for ${editor.email}: ${link}`);
    return;
  }
  const from = mailFrom || `Lichtval <no-reply@${new URL(adminUrl).hostname}>`;
  const transport = nodemailer.createTransport(smtp);
  await transport.sendMail({
    from,
    to: editor.name ? `"${editor.name.replace(/"/g, '')}" <${editor.email}>` : editor.email,
    subject: t('mail.subject'),
    text: t('mail.text', { name: editor.name, link }),
  });
}
