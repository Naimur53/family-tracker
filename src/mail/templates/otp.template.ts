import { OtpType } from '@prisma/client';

interface OtpTemplateInput {
  name: string;
  code: string;
  type: OtpType;
  expiresInMinutes: number;
}

interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const COPY: Record<
  OtpType,
  { subject: string; heading: string; lead: string }
> = {
  signup: {
    subject: 'Verify your email address',
    heading: 'Welcome to Family Tracker',
    lead: 'Use the code below to verify your email address.',
  },
  forgot_password: {
    subject: 'Reset your password',
    heading: 'Password reset requested',
    lead: 'Use the code below to set a new password.',
  },
};

export const otpEmailTemplate = ({
  name,
  code,
  type,
  expiresInMinutes,
}: OtpTemplateInput): RenderedEmail => {
  const copy = COPY[type];

  const html = `
  <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#1f2937">
    <h1 style="font-size:20px;margin:0 0 16px">${copy.heading}</h1>
    <p style="margin:0 0 8px">Hi ${name},</p>
    <p style="margin:0 0 24px">${copy.lead}</p>
    <div style="font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;padding:20px;background:#f3f4f6;border-radius:8px">${code}</div>
    <p style="margin:24px 0 0;font-size:14px;color:#6b7280">
      This code expires in ${expiresInMinutes} minutes. If you did not request it, you can safely ignore this email.
    </p>
  </div>`.trim();

  const text = `${copy.heading}

Hi ${name},

${copy.lead}

Code: ${code}

This code expires in ${expiresInMinutes} minutes. If you did not request it, you can safely ignore this email.`;

  return { subject: copy.subject, html, text };
};
