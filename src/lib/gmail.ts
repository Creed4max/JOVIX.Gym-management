import {
  connectGmailForSending,
  getGmailAccountEmail,
  getGmailAccessToken,
  setGmailAccessToken,
} from './firebase';

export class GmailAuthRequiredError extends Error {
  constructor(message = 'Please connect your Google account to send reminder emails via Gmail.') {
    super(message);
    this.name = 'GmailAuthRequiredError';
  }
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeSubject(subject: string): string {
  // RFC 2047 UTF-8 encoded-word so symbols like ₹ or em-dash render cleanly in every mail client.
  const hasNonAscii = /[^\x20-\x7E]/.test(subject);
  if (!hasNonAscii) return subject;
  const bytes = new TextEncoder().encode(subject);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export interface SendReminderEmailParams {
  toEmail: string;
  toName: string;
  subject: string;
  bodyText: string;
  memberCode?: string;
  dueDate?: string;
  gymName: string;
  gymAddress?: string;
  gymPhone?: string;
}

export async function sendMemberReminderEmail(
  params: SendReminderEmailParams
): Promise<{ messageId: string; senderEmail: string | null }> {
  const token = getGmailAccessToken();
  if (!token) {
    throw new GmailAuthRequiredError();
  }

  const safeToEmail = sanitizeHeaderValue(params.toEmail);
  if (!safeToEmail || !safeToEmail.includes('@')) {
    throw new Error('This member does not have a valid email address on file.');
  }

  const safeToName = sanitizeHeaderValue(params.toName).replace(/"/g, '');
  const safeSubject = sanitizeHeaderValue(params.subject);

  const lines = [
    `Hi ${params.toName},`,
    '',
    params.bodyText.trim(),
    '',
    ...(params.memberCode || params.dueDate
      ? [
          'Membership Details:',
          ...(params.memberCode ? [`- Member ID: ${params.memberCode}`] : []),
          ...(params.dueDate ? [`- Renewal / Due Date: ${params.dueDate}`] : []),
          '',
        ]
      : []),
    `Please visit the front desk or reply to this email to renew your membership and keep your gym access active.`,
    '',
    'Best regards,',
    params.gymName,
    ...(params.gymPhone ? [`Phone: ${params.gymPhone}`] : []),
    ...(params.gymAddress ? [`Address: ${params.gymAddress}`] : []),
  ];

  const rfc2822Message = [
    `To: "${safeToName}" <${safeToEmail}>`,
    `Subject: ${encodeMimeSubject(safeSubject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    lines.join('\r\n'),
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(rfc2822Message);

  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (response.status === 401 || response.status === 403) {
    setGmailAccessToken(null);
    throw new GmailAuthRequiredError(
      'Your Gmail session expired or lacks send permission. Please reconnect with Google to send this email.'
    );
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const detail =
      (errBody as { error?: { message?: string } })?.error?.message ||
      `Gmail API returned HTTP ${response.status}.`;
    throw new Error(`Could not send email via Gmail: ${detail}`);
  }

  const data = (await response.json()) as { id?: string };
  return {
    messageId: data.id || 'sent',
    senderEmail: getGmailAccountEmail(),
  };
}

export { connectGmailForSending, getGmailAccountEmail, getGmailAccessToken };
