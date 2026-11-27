function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout(title: string, bodyHtml: string, footerNote = 'AGENT ON DEAL Real Estate Ecosystem'): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#F7F7F8;font-family:Arial,Helvetica,sans-serif;color:#101010;">
  <table role="presentation" width="100%" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E5E5;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="background:#101010;padding:18px 24px;color:#FFFFFF;font-weight:800;font-size:16px;letter-spacing:0.04em;">
        <span style="color:#DC2626;">■</span> AGENT ON DEAL
      </td>
    </tr>
    <tr>
      <td style="padding:24px;font-size:14px;line-height:1.6;">
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;background:#F7F7F8;border-top:1px solid #E5E5E5;font-size:12px;color:#525252;">
        ${escapeHtml(footerNote)}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildVerificationEmail(input: { fullName: string; token: string; webUrl: string }): {
  subject: string;
  html: string;
} {
  const verifyLink = `${input.webUrl.replace(/\/$/, '')}/auth/verify-email?token=${encodeURIComponent(input.token)}`;
  return {
    subject: 'Verify your AGENT ON DEAL email address',
    html: wrapLayout(
      'Verify your email',
      `<h2 style="margin-top:0;">Welcome to AGENT ON DEAL, ${escapeHtml(input.fullName)}</h2>
       <p>Please verify your email address to activate full marketplace, owner listing, and workspace features.</p>
       <p style="margin:20px 0;">
         <a href="${escapeHtml(verifyLink)}" style="background:#DC2626;color:#FFFFFF;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:700;display:inline-block;">
           Verify Email Address
         </a>
       </p>
       <p style="font-size:12px;color:#525252;">Verification token: <code>${escapeHtml(input.token)}</code></p>`,
    ),
  };
}

export function buildPasswordResetEmail(input: { email: string; token: string; webUrl: string }): {
  subject: string;
  html: string;
} {
  const resetLink = `${input.webUrl.replace(/\/$/, '')}/auth/reset-password?token=${encodeURIComponent(input.token)}`;
  return {
    subject: 'AGENT ON DEAL password reset instructions',
    html: wrapLayout(
      'Password Reset',
      `<h2 style="margin-top:0;">Reset your password</h2>
       <p>A password reset was requested for <strong>${escapeHtml(input.email)}</strong>. This token expires in 30 minutes.</p>
       <p style="margin:20px 0;">
         <a href="${escapeHtml(resetLink)}" style="background:#101010;color:#FFFFFF;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:700;display:inline-block;">
           Reset Password
         </a>
       </p>
       <p style="font-size:12px;color:#525252;">Reset token: <code>${escapeHtml(input.token)}</code></p>`,
    ),
  };
}

export function buildEnquiryNotificationEmail(input: {
  subjectTitle: string;
  enquiryType: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  message: string;
  businessUrl: string;
}): { subject: string; html: string } {
  const crmLink = `${input.businessUrl.replace(/\/$/, '')}/crm`;
  return {
    subject: `New ${input.enquiryType} for ${input.subjectTitle}`,
    html: wrapLayout(
      'New Enquiry Received',
      `<h2 style="margin-top:0;">New Property ${escapeHtml(input.enquiryType)}</h2>
       <p><strong>Listing / Project:</strong> ${escapeHtml(input.subjectTitle)}</p>
       <p><strong>Customer:</strong> ${escapeHtml(input.customerName)} (${escapeHtml(input.customerEmail)}, ${escapeHtml(input.customerPhone)})</p>
       <p style="background:#F7F7F8;padding:12px;border-radius:6px;border:1px solid #E5E5E5;">${escapeHtml(input.message)}</p>
       <p><a href="${escapeHtml(crmLink)}" style="color:#991B1B;font-weight:700;">Open CRM Lead Inbox →</a></p>`,
    ),
  };
}

export function buildLeadAssignedEmail(input: {
  customerName: string;
  customerPhone: string;
  reason?: string;
  businessUrl: string;
}): { subject: string; html: string } {
  const crmLink = `${input.businessUrl.replace(/\/$/, '')}/crm`;
  return {
    subject: `Lead Assigned: ${input.customerName}`,
    html: wrapLayout(
      'Lead Assigned',
      `<h2 style="margin-top:0;">A lead has been assigned to you</h2>
       <p><strong>Prospect:</strong> ${escapeHtml(input.customerName)} (${escapeHtml(input.customerPhone)})</p>
       ${input.reason ? `<p><strong>Assignment Note:</strong> ${escapeHtml(input.reason)}</p>` : ''}
       <p><a href="${escapeHtml(crmLink)}" style="color:#991B1B;font-weight:700;">Manage Lead in Business CRM →</a></p>`,
    ),
  };
}

export function buildSiteVisitEmail(input: {
  subjectTitle: string;
  status: string;
  scheduledAt: string;
  notes?: string;
}): { subject: string; html: string } {
  return {
    subject: `Site Visit ${input.status}: ${input.subjectTitle}`,
    html: wrapLayout(
      'Site Visit Update',
      `<h2 style="margin-top:0;">Site Visit ${escapeHtml(input.status)}</h2>
       <p><strong>Property / Project:</strong> ${escapeHtml(input.subjectTitle)}</p>
       <p><strong>Scheduled Time:</strong> ${escapeHtml(input.scheduledAt)}</p>
       ${input.notes ? `<p><strong>Notes:</strong> ${escapeHtml(input.notes)}</p>` : ''}`,
    ),
  };
}

export function buildSubscriptionReceiptEmail(input: {
  planName: string;
  invoiceNumber: string;
  totalAmount: number;
  currency: string;
  isTestMode: boolean;
  businessUrl: string;
}): { subject: string; html: string } {
  const billingUrl = `${input.businessUrl.replace(/\/$/, '')}/billing`;
  return {
    subject: `${input.isTestMode ? '[TEST MODE] ' : ''}Subscription Activated — Invoice ${input.invoiceNumber}`,
    html: wrapLayout(
      'Subscription Activated',
      `<h2 style="margin-top:0;">Subscription Confirmed${input.isTestMode ? ' (Razorpay Test Mode)' : ''}</h2>
       <p><strong>Plan:</strong> ${escapeHtml(input.planName)}</p>
       <p><strong>Invoice Number:</strong> ${escapeHtml(input.invoiceNumber)}</p>
       <p><strong>Total Paid:</strong> ${escapeHtml(input.currency)} ${escapeHtml(String(input.totalAmount))}</p>
       <p><a href="${escapeHtml(billingUrl)}" style="color:#991B1B;font-weight:700;">View Invoices & Entitlements →</a></p>`,
    ),
  };
}

export function buildEmailOtpEmail(input: {
  recipientEmail: string;
  code: string;
  purpose: 'LOGIN' | 'EMAIL_VERIFICATION';
}): { subject: string; html: string } {
  const isLogin = input.purpose === 'LOGIN';
  const heading = isLogin ? 'Sign-In One-Time Password (OTP)' : 'Email Verification OTP';
  const subtitle = isLogin
    ? 'Use this 6-digit code to sign in to your AGENT ON DEAL account.'
    : 'Enter this 6-digit code on AGENT ON DEAL to verify your email address.';

  return {
    subject: `${input.code} is your AGENT ON DEAL ${isLogin ? 'Sign-In' : 'Email Verification'} OTP`,
    html: wrapLayout(
      heading,
      `<h2 style="margin-top:0;">${escapeHtml(heading)}</h2>
       <p>${escapeHtml(subtitle)}</p>
       <div style="margin:20px 0;padding:16px 20px;background:#F7F7F8;border:1px solid #E5E5E5;border-radius:8px;text-align:center;">
         <span style="font-size:28px;font-weight:800;letter-spacing:6px;color:#991B1B;font-family:monospace;">${escapeHtml(input.code)}</span>
       </div>
       <p style="font-size:12px;color:#525252;">Requested for <strong>${escapeHtml(input.recipientEmail)}</strong>. This OTP expires in 5 minutes. Never share this code with anyone.</p>`,
    ),
  };
}
