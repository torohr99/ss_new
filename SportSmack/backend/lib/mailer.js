const nodemailer = require('nodemailer');

const RESEND_FROM = process.env.RESEND_FROM || 'SportSmack <onboarding@resend.dev>';

function getSmtpConfig() {
  const host = process.env.SMTP_HOST;
  if (!host) return null;

  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) {
    const error = new Error('SMTP credentials are not configured.');
    error.code = 'SMTP_CONFIGURATION_ERROR';
    throw error;
  }

  const port = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    const error = new Error('SMTP port is invalid.');
    error.code = 'SMTP_CONFIGURATION_ERROR';
    throw error;
  }

  const secureValue = String(process.env.SMTP_SECURE || '').toLowerCase();
  const secure = secureValue
    ? ['true', '1', 'yes'].includes(secureValue)
    : port === 465;

  return { host, port, secure, user, pass };
}

function safeTransportCode(error) {
  const code = typeof error?.code === 'string' ? error.code : null;
  return code && /^[a-zA-Z0-9_.-]{1,80}$/.test(code) ? code : null;
}

async function sendWithSmtp(config, { to, subject, text, html }) {
  console.info('EMAIL_PROVIDER_REQUEST_STARTED', { provider: 'smtp' });
  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      tls: { minVersion: 'TLSv1.2' }
    });

    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM || config.user,
      to,
      subject,
      text,
      html
    });

    console.info('EMAIL_PROVIDER_ACCEPTED', { provider: 'smtp' });
    return { messageId: info.messageId };
  } catch (cause) {
    const error = new Error('SMTP email delivery failed.');
    error.code = 'SMTP_TRANSPORT_ERROR';
    const transportCode = safeTransportCode(cause);
    if (transportCode) error.transportCode = transportCode;

    if (
      Number.isInteger(cause?.responseCode) &&
      cause.responseCode >= 400 &&
      cause.responseCode <= 599
    ) {
      error.transportResponseCode = cause.responseCode;
    }

    const safeCommands = new Set([
      'CONN', 'AUTH', 'MAIL FROM', 'RCPT TO', 'DATA',
      'STARTTLS', 'EHLO', 'HELO', 'QUIT'
    ]);
    if (safeCommands.has(cause?.command)) {
      error.transportCommand = cause.command;
    }

    const transportName = safeTransportCode({ code: cause?.name });
    if (transportName) error.transportName = transportName;
    throw error;
  }
}

function classifyResendFailure(data) {
  const message = typeof data?.message === 'string' ? data.message.toLowerCase() : '';
  if (/domain.*(not verified|unverified)|verify.*sending domain/.test(message)) {
    return 'SENDER_DOMAIN_NOT_VERIFIED';
  }
  if (/only.*(send|deliver).*own email|only.*account owner|testing.*recipient|recipient.*not.*verified/.test(message)) {
    return 'RECIPIENT_RESTRICTED';
  }
  if (/sender.*(invalid|not verified)|from.*(invalid|not verified)/.test(message)) {
    return 'SENDER_NOT_VERIFIED';
  }
  if (/recipient.*invalid|invalid.*recipient|to.*invalid/.test(message)) {
    return 'INVALID_RECIPIENT';
  }
  if (/api key|unauthorized|authentication/.test(message)) {
    return 'API_KEY_REJECTED';
  }
  if (/rate limit|too many requests/.test(message)) {
    return 'RATE_LIMITED';
  }
  return 'PROVIDER_REJECTED';
}

async function sendWithResend({ from, to, subject, text, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    const error = new Error('No email provider is configured.');
    error.code = 'EMAIL_PROVIDER_NOT_CONFIGURED';
    throw error;
  }

  console.info('RESEND_EMAIL_REQUEST_STARTED');
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: from || RESEND_FROM,
        to: [to],
        subject,
        text,
        html
      })
    });
  } catch (cause) {
    const error = new Error('Resend email transport failed.');
    error.code = 'RESEND_TRANSPORT_ERROR';
    error.transportStage = 'fetch';
    const transportCode = safeTransportCode(cause?.cause || cause);
    if (transportCode) error.transportCode = transportCode;
    throw error;
  }

  console.info('RESEND_EMAIL_HTTP_RESPONSE', { status: response.status });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error('Resend email request failed.');
    error.status = response.status;
    error.code = 'RESEND_REQUEST_FAILED';
    const providerCode =
      typeof data?.name === 'string'
        ? data.name
        : typeof data?.code === 'string'
          ? data.code
          : null;
    if (providerCode && /^[a-zA-Z0-9_.-]{1,80}$/.test(providerCode)) {
      error.providerCode = providerCode;
    }
    error.providerReason = classifyResendFailure(data);
    throw error;
  }

  console.info('RESEND_EMAIL_ACCEPTED');
  return { messageId: data?.id, ...data };
}

const sendMail = async ({ from, to, subject, text, html }) => {
  if (!to) throw new Error('Email recipient is required');

  // Railway Free/Trial/Hobby blocks outbound SMTP. HTTPS API delivery is
  // therefore the safe default even if old SMTP variables remain configured.
  // SMTP is an explicit opt-in for environments whose network policy allows it.
  const provider = String(process.env.EMAIL_PROVIDER || 'resend').toLowerCase();

  if (provider === 'smtp') {
    const smtp = getSmtpConfig();
    if (!smtp) {
      const error = new Error('SMTP provider selected but SMTP_HOST is not configured.');
      error.code = 'SMTP_CONFIGURATION_ERROR';
      throw error;
    }
    return sendWithSmtp(smtp, { to, subject, text, html });
  }

  if (provider !== 'resend') {
    const error = new Error('Unsupported email provider selection.');
    error.code = 'EMAIL_PROVIDER_CONFIGURATION_ERROR';
    throw error;
  }

  const isStaging = process.env.RAILWAY_PROJECT_NAME === 'SportSmack-Staging';
  const resendFrom = isStaging
    ? 'SportSmack <onboarding@resend.dev>'
    : (from || RESEND_FROM);

  return sendWithResend({ from: resendFrom, to, subject, text, html });
};

module.exports = { sendMail };
