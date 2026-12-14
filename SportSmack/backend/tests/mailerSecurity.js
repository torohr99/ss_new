const assert = require('node:assert/strict');
const test = require('node:test');

process.env.RESEND_API_KEY = 'test-key';

const { sendMail } = require('../lib/mailer');
const safeErrorMetadata = require('../lib/safeErrorMetadata');

test('sendMail exposes only bounded provider error identifiers, never response data', async t => {
  const originalFetch = global.fetch;

  t.after(() => {
    global.fetch = originalFetch;
  });

  global.fetch = async () => ({
    ok: false,
    status: 422,
    json: async () => ({
      name: 'validation_error',
      message: 'You can only send testing emails to your own email address.',
      to: ['private@example.com'],
      apiKey: 'must-not-be-logged'
    })
  });

  await assert.rejects(
    sendMail({
      to: 'private@example.com',
      subject: 'Test',
      text: 'Test message'
    }),
    error => {
      assert.equal(error.message, 'Resend email request failed.');
      assert.equal(error.status, 422);
      assert.equal(error.code, 'RESEND_REQUEST_FAILED');
      assert.equal(error.providerCode, 'validation_error');
      assert.equal(error.providerReason, 'RECIPIENT_RESTRICTED');
      assert.equal(
        Object.prototype.hasOwnProperty.call(error, 'resendData'),
        false
      );
      assert.deepEqual(safeErrorMetadata(error), {
        name: 'Error',
        code: 'RESEND_REQUEST_FAILED',
        status: 422,
        providerCode: 'validation_error',
        providerReason: 'RECIPIENT_RESTRICTED'
      });
      assert.equal(JSON.stringify(safeErrorMetadata(error)).includes('private@example.com'), false);
      assert.equal(JSON.stringify(safeErrorMetadata(error)).includes('private recipient details'), false);
      return true;
    }
  );
});

test('sendMail exposes only a bounded transport code when fetch fails before an HTTP response', async t => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });

  global.fetch = async () => {
    const cause = new Error('sensitive network detail');
    cause.code = 'ECONNRESET';
    throw new TypeError('fetch failed', { cause });
  };

  await assert.rejects(
    sendMail({ to: 'private@example.com', subject: 'Test', text: 'Test message' }),
    error => {
      assert.equal(error.code, 'RESEND_TRANSPORT_ERROR');
      assert.equal(error.transportStage, 'fetch');
      assert.equal(error.transportCode, 'ECONNRESET');
      assert.deepEqual(safeErrorMetadata(error), {
        name: 'Error',
        code: 'RESEND_TRANSPORT_ERROR',
        transportCode: 'ECONNRESET',
        transportStage: 'fetch'
      });
      assert.equal(JSON.stringify(safeErrorMetadata(error)).includes('sensitive network detail'), false);
      return true;
    }
  );
});

test('sendMail tolerates non-JSON provider failures without exposing response bodies', async t => {
  const originalFetch = global.fetch;

  t.after(() => {
    global.fetch = originalFetch;
  });

  global.fetch = async () => ({
    ok: false,
    status: 503,
    json: async () => { throw new Error('sensitive response'); }
  });

  await assert.rejects(
    sendMail({ to: 'private@example.com', subject: 'Test', text: 'Test message' }),
    error => {
      assert.equal(error.status, 503);
      assert.equal(error.providerCode, undefined);
      assert.deepEqual(safeErrorMetadata(error), {
        name: 'Error',
        code: 'RESEND_REQUEST_FAILED',
        status: 503,
        providerReason: 'PROVIDER_REJECTED'
      });
      return true;
    }
  );
});


test('sendMail prefers configured SMTP and never uses the Resend sender in SMTP mode', async t => {
  const nodemailer = require('nodemailer');
  const originalCreateTransport = nodemailer.createTransport;
  const originalEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    RAILWAY_PROJECT_NAME: process.env.RAILWAY_PROJECT_NAME
  };
  let transportOptions;
  let messageOptions;

  t.after(() => {
    nodemailer.createTransport = originalCreateTransport;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'sender@example.test';
  process.env.SMTP_PASS = 'test-secret';
  process.env.SMTP_FROM = 'SportSmack <sender@example.test>';

  nodemailer.createTransport = options => {
    transportOptions = options;
    return {
      sendMail: async options => {
        messageOptions = options;
        return { messageId: 'smtp-test-message-id' };
      }
    };
  };

  const result = await sendMail({
    from: 'SportSmack <onboarding@resend.dev>',
    to: 'recipient@example.test',
    subject: 'SMTP test',
    text: 'Test message'
  });

  assert.deepEqual(result, { messageId: 'smtp-test-message-id' });
  assert.equal(transportOptions.host, 'smtp.example.test');
  assert.equal(transportOptions.port, 587);
  assert.equal(transportOptions.secure, false);
  assert.deepEqual(transportOptions.auth, {
    user: 'sender@example.test',
    pass: 'test-secret'
  });
  assert.equal(messageOptions.from, 'SportSmack <sender@example.test>');
  assert.equal(messageOptions.to, 'recipient@example.test');
  assert.equal(messageOptions.subject, 'SMTP test');
  assert.equal(messageOptions.text, 'Test message');
  assert.equal(JSON.stringify(messageOptions).includes('onboarding@resend.dev'), false);
});


test('SMTP failures expose only safe transport diagnostics', async t => {
  const nodemailer = require('nodemailer');
  const originalCreateTransport = nodemailer.createTransport;
  const originalEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    RAILWAY_PROJECT_NAME: process.env.RAILWAY_PROJECT_NAME
  };

  t.after(() => {
    nodemailer.createTransport = originalCreateTransport;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'sender@example.test';
  process.env.SMTP_PASS = 'test-secret';

  nodemailer.createTransport = () => ({
    sendMail: async () => {
      const cause = new Error('sensitive server response with account details');
      cause.code = 'EAUTH';
      cause.responseCode = 535;
      cause.command = 'AUTH';
      throw cause;
    }
  });

  await assert.rejects(
    sendMail({ to: 'recipient@example.test', subject: 'Test', text: 'Test message' }),
    error => {
      assert.equal(error.code, 'SMTP_TRANSPORT_ERROR');
      assert.equal(error.transportCode, 'EAUTH');
      assert.equal(error.transportResponseCode, 535);
      assert.equal(error.transportCommand, 'AUTH');
      assert.deepEqual(safeErrorMetadata(error), {
        name: 'Error',
        code: 'SMTP_TRANSPORT_ERROR',
        transportCode: 'EAUTH',
        transportResponseCode: 535,
        transportCommand: 'AUTH',
        transportName: 'Error'
      });
      assert.equal(JSON.stringify(safeErrorMetadata(error)).includes('account details'), false);
      return true;
    }
  );
});


test('Hobby default uses Resend HTTPS even when stale SMTP settings remain', async t => {
  const originalFetch = global.fetch;
  const originalEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    RAILWAY_PROJECT_NAME: process.env.RAILWAY_PROJECT_NAME,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_PORT: process.env.SMTP_PORT
  };
  let requestBody;
  t.after(() => {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  delete process.env.EMAIL_PROVIDER;
  process.env.RAILWAY_PROJECT_NAME = 'SportSmack-Staging';
  process.env.SMTP_HOST = 'smtp.gmail.com';
  process.env.SMTP_USER = 'sender@example.test';
  process.env.SMTP_PASS = 'stale-secret';
  process.env.SMTP_PORT = '587';

  global.fetch = async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    requestBody = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ id: 'resend-test-id' }) };
  };

  const result = await sendMail({
    from: 'Custom unverified sender <unverified@example.test>',
    to: 'account-owner@example.test',
    subject: 'Test',
    text: 'Test'
  });

  assert.equal(result.id, 'resend-test-id');
  assert.equal(requestBody.from, 'SportSmack <onboarding@resend.dev>');
  assert.deepEqual(requestBody.to, ['account-owner@example.test']);
});


test('Mailjet HTTPS provider sends through v3.1 using the verified sender and bounded errors', async t => {
  const originalFetch = global.fetch;
  const originalEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    MAILJET_API_KEY: process.env.MAILJET_API_KEY,
    MAILJET_SECRET_KEY: process.env.MAILJET_SECRET_KEY,
    MAILJET_FROM: process.env.MAILJET_FROM,
    RAILWAY_PROJECT_NAME: process.env.RAILWAY_PROJECT_NAME
  };
  let request;
  t.after(() => {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.EMAIL_PROVIDER = 'mailjet';
  process.env.MAILJET_API_KEY = 'test-public-key';
  process.env.MAILJET_SECRET_KEY = 'test-private-key';
  process.env.MAILJET_FROM = 'SportSmack <verified@example.test>';
  delete process.env.RAILWAY_PROJECT_NAME;
  global.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, status: 200, text: async () => JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 12345, MessageHref: 'https://api.mailjet.com/v3/message/12345', MessageUUID: 'mailjet-test-uuid' }] }] }) };
  };
  const result = await sendMail({ to: 'recipient@example.test', subject: 'Verify', text: 'Code' });
  assert.deepEqual(result, { messageId: '12345', messageUuid: 'mailjet-test-uuid' });
  assert.equal(request.url, 'https://api.mailjet.com/v3.1/send');
  assert.equal(request.options.headers.Authorization, `Basic ${Buffer.from('test-public-key:test-private-key').toString('base64')}`);
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.Messages[0].From, { Email: 'verified@example.test', Name: 'SportSmack' });
  assert.deepEqual(body.Messages[0].To, [{ Email: 'recipient@example.test' }]);
  assert.equal(body.Messages[0].Subject, 'Verify');
  assert.equal(body.Messages[0].TextPart, 'Code');
});

test('Mailjet provider failures expose only bounded status and provider identifiers', async t => {
  const originalFetch = global.fetch;
  const originalEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    MAILJET_API_KEY: process.env.MAILJET_API_KEY,
    MAILJET_SECRET_KEY: process.env.MAILJET_SECRET_KEY,
    MAILJET_FROM: process.env.MAILJET_FROM
  };
  t.after(() => {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.EMAIL_PROVIDER = 'mailjet';
  process.env.MAILJET_API_KEY = 'test-public-key';
  process.env.MAILJET_SECRET_KEY = 'test-private-key';
  process.env.MAILJET_FROM = 'verified@example.test';
  global.fetch = async () => ({
    ok: false, status: 401,
    text: async () => JSON.stringify({ Messages: [{ Status: 'error', Errors: [{ ErrorCode: 'mj-001', ErrorMessage: 'API key authentication failed; private recipient detail' }] }] })
  });
  await assert.rejects(sendMail({ to: 'private@example.test', subject: 'Test', text: 'Test' }), error => {
    assert.equal(error.code, 'MAILJET_REQUEST_FAILED');
    assert.equal(error.status, 401);
    assert.equal(error.providerCode, 'mj-001');
    assert.equal(error.providerReason, 'API_KEY_REJECTED');
    const safe = safeErrorMetadata(error);
    assert.deepEqual(safe, {
      name: 'Error', code: 'MAILJET_REQUEST_FAILED', status: 401,
      providerCode: 'mj-001', providerReason: 'API_KEY_REJECTED'
    });
    assert.equal(JSON.stringify(safe).includes('private recipient detail'), false);
    assert.equal(JSON.stringify(safe).includes('private@example.test'), false);
    return true;
  });
});

test('Mailjet preserves 19-digit message IDs exactly using MessageHref', async t => {
  const originalFetch = global.fetch;
  const originalEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    MAILJET_API_KEY: process.env.MAILJET_API_KEY,
    MAILJET_SECRET_KEY: process.env.MAILJET_SECRET_KEY,
    MAILJET_FROM: process.env.MAILJET_FROM
  };
  t.after(() => {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  process.env.EMAIL_PROVIDER = 'mailjet';
  process.env.MAILJET_API_KEY = 'test-public-key';
  process.env.MAILJET_SECRET_KEY = 'test-private-key';
  process.env.MAILJET_FROM = 'verified@example.test';
  const exactId = '1152921547870410200';
  global.fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => `{"Messages":[{"Status":"success","To":[{"MessageID":${exactId},"MessageUUID":"mailjet-uuid","MessageHref":"https://api.mailjet.com/v3/message/${exactId}"}]}]}`
  });

  const result = await sendMail({
    to: 'recipient@example.test',
    subject: 'Verify',
    text: 'Code'
  });

  assert.equal(result.messageId, exactId);
  assert.equal(result.messageUuid, 'mailjet-uuid');
});
