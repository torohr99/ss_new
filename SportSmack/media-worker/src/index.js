const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp'
]);

const VARIANTS = {
  avatar: 256,
  thumbnail: 640,
  post: 1200
};

function safeErrorMetadata(error) {
  const metadata = {};
  for (const key of ['name', 'code', 'type']) {
    if (typeof error?.[key] === 'string' && error[key].length <= 100) {
      metadata[key] = error[key];
    }
  }
  if (Object.keys(metadata).length === 0) metadata.name = 'Error';
  return metadata;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);

  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400'
  };

  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers
    }
  });
}

async function mediaSecretFingerprint(secret) {
  if (typeof secret !== 'string' || !secret) return null;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(secret)
  );
  return Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map(value => value.toString(16).padStart(2, '0'))
    .join('');
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function verifyUploadToken(token, secret) {
  if (typeof token !== 'string' || token.length > 4096) {
    return { payload: null, reason: 'token_missing_or_invalid' };
  }
  if (!secret) {
    return { payload: null, reason: 'worker_secret_missing' };
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { payload: null, reason: 'token_format_invalid' };
  }

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      decodeBase64Url(parts[1]),
      new TextEncoder().encode(parts[0])
    );

    if (!valid) {
      return { payload: null, reason: 'signature_invalid' };
    }

    const payload = JSON.parse(
      new TextDecoder().decode(decodeBase64Url(parts[0]))
    );

    if (
      !payload ||
      !Number.isSafeInteger(payload.userId) ||
      payload.userId < 1 ||
      !Number.isSafeInteger(payload.expiresAt) ||
      !(
        (['profile', 'post'].includes(payload.purpose) &&
          ALLOWED_TYPES.has(payload.contentType)) ||
        payload.action === 'delete' ||
        (
          payload.action === 'read' &&
          ['profile', 'post'].includes(payload.purpose) &&
          typeof payload.key === 'string' &&
          validObjectKey(payload.key, payload.userId)
        )
      )
    ) {
      return { payload: null, reason: 'claims_invalid' };
    }

    if (payload.expiresAt <= Date.now()) {
      return { payload: null, reason: 'token_expired' };
    }

    return { payload, reason: null };
  } catch {
    return { payload: null, reason: 'token_verification_error' };
  }
}

function matchesImageSignature(bytes, contentType) {
  if (contentType === 'image/jpeg') {
    return bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff;
  }

  if (contentType === 'image/png') {
    return bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
  }

  if (contentType === 'image/webp') {
    return bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  }

  return false;
}

function decodePathKey(pathname, prefixLength) {
  try {
    return decodeURIComponent(pathname.slice(prefixLength));
  } catch {
    return null;
  }
}

function validObjectKey(key, userId) {
  const match = /^([1-9][0-9]*)\/([0-9a-f-]{36})\.(jpg|png|webp)$/.exec(key);
  return Boolean(match && Number(match[1]) === userId);
}

async function handleUpload(request, env, url) {
  const cors = corsHeaders(request, env);
  const key = decodePathKey(url.pathname, '/upload/'.length);
  if (!key) {
    return json({ message: 'Invalid upload object key.' }, 400, cors);
  }

  const token = (request.headers.get('Authorization') || '')
    .replace(/^Bearer\s+/i, '');

  const verification = await verifyUploadToken(token, env.MEDIA_UPLOAD_SECRET);
  const payload = verification.payload;

  if (!payload) {
    const diagnostics = env.MEDIA_SECRET_DIAGNOSTICS === 'true'
      ? {
          mediaSecretFingerprint: await mediaSecretFingerprint(env.MEDIA_UPLOAD_SECRET)
        }
      : {};

    return json({
      message: 'Invalid or expired upload authorization.',
      code: 'UPLOAD_AUTH_' + verification.reason.toUpperCase(),
      ...diagnostics
    }, 401, cors);
  }

  if (payload.key !== key || !validObjectKey(key, payload.userId)) {
    return json({
      message: 'Invalid or expired upload authorization.',
      code: 'UPLOAD_AUTH_OBJECT_MISMATCH'
    }, 401, cors);
  }

  if (request.headers.get('Content-Type') !== payload.contentType) {
    return json({ message: 'Content-Type does not match upload authorization.' }, 415, cors);
  }

  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (declaredLength > MAX_UPLOAD_BYTES) {
    return json({ message: 'Images must be 5 MB or smaller.' }, 413, cors);
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return json({ message: 'Image upload body is missing.' }, 400, cors);
  }

  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > MAX_UPLOAD_BYTES) {
        await reader.cancel();
        return json({ message: 'Images must be 5 MB or smaller.' }, 413, cors);
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (!totalBytes) {
    return json({ message: 'Image upload body is empty.' }, 400, cors);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  if (!matchesImageSignature(bytes, payload.contentType)) {
    return json({ message: 'The uploaded file does not match an allowed image format.' }, 415, cors);
  }

  // R2 evaluates this condition atomically with the write. A separate
  // head() check would allow two concurrent replays to overwrite the object.
  const storedObject = await env.MEDIA_BUCKET.put(key, bytes, {
    onlyIf: {
      etagDoesNotMatch: '*'
    },
    httpMetadata: {
      contentType: payload.contentType,
      cacheControl: 'public, max-age=31536000, immutable'
    },
    customMetadata: {
      ownerId: String(payload.userId),
      purpose: payload.purpose
    }
  });

  if (!storedObject) {
    return json({ message: 'This upload authorization has already been used.' }, 409, cors);
  }

  return json({
    success: true,
    imageUrl: url.origin + '/' + key,
    key
  }, 201, cors);
}

async function handleDelete(request, env, url) {
  const cors = corsHeaders(request, env);
  const key = decodePathKey(url.pathname, '/delete/'.length);
  if (!key) {
    return json({ message: 'Invalid delete object key.' }, 400, cors);
  }

  const token = (request.headers.get('Authorization') || '')
    .replace(/^Bearer\s+/i, '');
  const verification = await verifyUploadToken(token, env.MEDIA_UPLOAD_SECRET);
  const payload = verification.payload;

  if (
    !payload ||
    payload.action !== 'delete' ||
    !validObjectKey(key, payload.userId) ||
    payload.key !== key
  ) {
    return json({ message: 'Invalid delete authorization.' }, 401, cors);
  }

  const cache = caches.default;
  await Promise.all(
    Object.keys(VARIANTS).map(variant =>
      cache.delete(new Request(
        url.origin + '/' + key + '?variant=' + variant,
        { method: 'GET' }
      ))
    )
  );

  await env.MEDIA_BUCKET.delete(key);
  return json({ success: true }, 200, cors);
}

async function handleImage(request, env, url, ctx) {
  const key = decodePathKey(url.pathname, 1);

  if (!key || !/^([1-9][0-9]*)[/][0-9a-f-]{36}[.](jpg|png|webp)$/.test(key)) {
    return new Response('Not found', { status: 404 });
  }

  const variant = url.searchParams.get('variant') || 'post';
  const maxDimension = VARIANTS[variant];
  if (!maxDimension) {
    return new Response('Unsupported image variant', { status: 400 });
  }

  const object = await env.MEDIA_BUCKET.get(key);
  if (!object) return new Response('Not found', { status: 404 });

  const ownerId = key.split('/')[0];
  const metadata = object.customMetadata || {};
  if (metadata.ownerId !== ownerId) {
    return new Response('Not found', { status: 404 });
  }

  const purpose = metadata.purpose;
  if (purpose === 'post') {
    const token = (request.headers.get('Authorization') || '')
      .replace(/^Bearer[ ]+/i, '');
    const verification = await verifyUploadToken(token, env.MEDIA_UPLOAD_SECRET);
    const payload = verification.payload;

    if (
      !payload ||
      payload.action !== 'read' ||
      payload.purpose !== 'post' ||
      payload.key !== key ||
      String(payload.userId) !== ownerId
    ) {
      return new Response('Unauthorized', {
        status: 401,
        headers: { 'Cache-Control': 'no-store' }
      });
    }
  } else if (purpose !== 'profile') {
    return new Response('Not found', { status: 404 });
  }

  const isPublicProfileImage = purpose === 'profile';
  const cacheKey = new Request(
    url.origin + '/' + key + '?variant=' + variant,
    { method: 'GET' }
  );
  const cache = caches.default;

  if (isPublicProfileImage) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const etag = object.httpEtag || object.etag || key;
  const inputBytes = new Uint8Array(await object.arrayBuffer());
  if (!inputBytes.length || inputBytes.length > MAX_UPLOAD_BYTES) {
    return new Response('Invalid stored image', { status: 415 });
  }

  let inputImage;
  let outputImage;

  try {
    const { PhotonImage, SamplingFilter, resize } =
      await import('@cf-wasm/photon/workerd');

    inputImage = PhotonImage.new_from_byteslice(inputBytes);
    const originalWidth = inputImage.get_width();
    const originalHeight = inputImage.get_height();

    if (!originalWidth || !originalHeight) {
      return new Response('Invalid image dimensions', { status: 415 });
    }

    const scale = Math.min(
      1,
      maxDimension / originalWidth,
      maxDimension / originalHeight
    );
    const targetWidth = Math.max(1, Math.round(originalWidth * scale));
    const targetHeight = Math.max(1, Math.round(originalHeight * scale));

    outputImage = resize(
      inputImage,
      targetWidth,
      targetHeight,
      SamplingFilter.Lanczos3
    );

    const outputBytes = outputImage.get_bytes_webp();
    const response = new Response(outputBytes, {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': isPublicProfileImage
          ? 'public, max-age=86400'
          : 'private, no-store',
        'ETag': '"' + etag + '-' + variant + '-webp"',
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': isPublicProfileImage ? '*' : 'null'
      }
    });

    if (isPublicProfileImage) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }
    return response;
  } catch (error) {
    console.error('Image transformation failed:', safeErrorMetadata(error));
    return new Response('Unable to process image', { status: 415 });
  } finally {
    if (outputImage) outputImage.free();
    if (inputImage) inputImage.free();
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return json({ status: 'ok', service: 'sportsmack-media' }, 200, cors);
    }

    if (url.pathname.startsWith('/upload/') && request.method === 'PUT') {
      return handleUpload(request, env, url);
    }

    if (url.pathname.startsWith('/delete/') && request.method === 'DELETE') {
      return handleDelete(request, env, url);
    }

    if (request.method === 'GET') {
      return handleImage(request, env, url, ctx);
    }

    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET, PUT, DELETE, OPTIONS', ...cors }
    });
  }
};
