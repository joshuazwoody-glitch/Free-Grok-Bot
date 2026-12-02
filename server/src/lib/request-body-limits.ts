import { bodyLimit } from 'hono/body-limit';

// JSON and ordinary API requests should remain small. Dictation is the only endpoint
// that accepts a larger payload, and it has its own file-size validation as well.
export const STANDARD_API_BODY_LIMIT = 1024 * 1024;
export const VOICE_UPLOAD_BODY_LIMIT = 26 * 1024 * 1024;

export const standardApiBodyLimit = bodyLimit({
  maxSize: STANDARD_API_BODY_LIMIT,
  onError: (c) => c.json({ error: 'request body too large' }, 413),
});

export const voiceUploadBodyLimit = bodyLimit({
  maxSize: VOICE_UPLOAD_BODY_LIMIT,
  onError: (c) => c.json({ error: 'recording too large' }, 413),
});
