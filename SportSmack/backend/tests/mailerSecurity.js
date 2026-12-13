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
      message: 'private recipient details',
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
      assert.equal(
        Object.prototype.hasOwnProperty.call(error, 'resendData'),
        false
      );
      assert.deepEqual(safeErrorMetadata(error), {
        name: 'Error',
        code: 'RESEND_REQUEST_FAILED',
        status: 422,
        providerCode: 'validation_error'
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
        status: 503
      });
      return true;
    }
  );
});
