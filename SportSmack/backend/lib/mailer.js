const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_FROM = process.env.RESEND_FROM || 'SportSmack <onboarding@resend.dev>';

if (!RESEND_API_KEY) {
  throw new Error('RESEND_API_KEY is not configured');
}

const sendMail = async ({ from, to, subject, text, html }) => {
  if (!to) throw new Error('Email recipient is required');

  console.info('RESEND_EMAIL_REQUEST_STARTED');
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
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
    const transportCode =
      typeof cause?.cause?.code === 'string'
        ? cause.cause.code
        : typeof cause?.code === 'string'
          ? cause.code
          : null;
    if (transportCode && /^[a-zA-Z0-9_.-]{1,80}$/.test(transportCode)) {
      error.transportCode = transportCode;
    }
    throw error;
  }

  // An HTTP response proves an outbound peer answered; it does not alone
  // establish that the peer was Resend.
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
    throw error;
  }

  console.info('RESEND_EMAIL_ACCEPTED');
  return { messageId: data?.id, ...data };
};

module.exports = { sendMail };
