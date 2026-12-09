import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInviteAcceptanceUrl,
  canAccountClaimInvitation,
  DEFAULT_ALLOWED_DOCUMENT_TYPES,
  extractInviteTokenFromUrl,
  getEffectiveInvitationStatus,
  hashInviteSecret,
  validateDocumentBinarySignature,
} from '../src/domain/securityHelpers.ts';

function asciiBytes(text) {
  return new Uint8Array(Array.from(text, (ch) => ch.charCodeAt(0)));
}

test('1. hashInviteSecret normalizes codes case-insensitively and preserves case for tokens', async () => {
  const codeHashA = await hashInviteSecret('  ab12cd34 ', 'code');
  const codeHashB = await hashInviteSecret('AB12CD34', 'code');
  assert.equal(codeHashA, codeHashB);
  assert.equal(codeHashA.length, 64);

  const tokenHashA = await hashInviteSecret('TokenSecret_0123456789', 'token');
  const tokenHashB = await hashInviteSecret('tokensecret_0123456789', 'token');
  assert.notEqual(tokenHashA, tokenHashB);
});

test('2. extractInviteTokenFromUrl supports /invite/accept?token=..., hash routes, and rejects short noise', () => {
  const tok = 'a'.repeat(32);
  const fullUrl = buildInviteAcceptanceUrl(tok, 'https://trimo.app');
  assert.equal(fullUrl, `https://trimo.app/invite/accept?token=${tok}`);

  assert.equal(
    extractInviteTokenFromUrl({ pathname: '/invite/accept', search: `?token=${tok}` }),
    tok
  );
  assert.equal(
    extractInviteTokenFromUrl({ pathname: '/', hash: `#/invite/accept?token=${tok}` }),
    tok
  );
  assert.equal(
    extractInviteTokenFromUrl({ pathname: '/invite/accept', search: '?token=short' }),
    null
  );
});

test('3. getEffectiveInvitationStatus resolves pending, claimed, revoked, and expired accurately', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    getEffectiveInvitationStatus({ status: 'pending', expiresAt: { toMillis: () => now + 60_000 } }, now),
    'pending'
  );
  assert.equal(
    getEffectiveInvitationStatus({ status: 'pending', expiresAt: { toMillis: () => now - 1000 } }, now),
    'expired'
  );
  assert.equal(
    getEffectiveInvitationStatus({ status: 'claimed', expiresAt: { toMillis: () => now - 1000 } }, now),
    'claimed'
  );
  assert.equal(
    getEffectiveInvitationStatus({ status: 'revoked', expiresAt: { toMillis: () => now + 60_000 } }, now),
    'revoked'
  );
});

test('4. canAccountClaimInvitation blocks rejected/suspended and unapproved dossiers while allowing unblocked pending accounts', () => {
  assert.deepEqual(
    canAccountClaimInvitation({ accountStatus: 'suspended' }),
    { allowed: false, reasonCode: 'ACCOUNT_BLOCKED' }
  );
  assert.deepEqual(
    canAccountClaimInvitation({
      accountStatus: 'pending_validation',
      activeRegistrationRequestId: 'req_1',
      latestRegistrationStatus: 'PENDING',
    }),
    { allowed: false, reasonCode: 'REGISTRATION_APPROVAL_REQUIRED' }
  );
  assert.deepEqual(
    canAccountClaimInvitation({
      accountStatus: 'pending_validation',
      activeRegistrationRequestId: null,
      latestRegistrationStatus: null,
    }),
    { allowed: true }
  );
  assert.deepEqual(
    canAccountClaimInvitation({ accountStatus: 'active' }),
    { allowed: true }
  );
});

test('5. validateDocumentBinarySignature rejects executables, scripts, HTML, SVG, ZIP disguises, and empty files', () => {
  assert.deepEqual(
    validateDocumentBinarySignature(new Uint8Array(0), 'application/pdf', 'empty.pdf'),
    { valid: false, errorCode: 'EMPTY_FILE' }
  );

  // MZ executable disguised as PDF
  const mzExe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);
  assert.deepEqual(
    validateDocumentBinarySignature(mzExe, 'application/pdf', 'payload.pdf'),
    { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' }
  );

  // ELF binary
  const elf = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02]);
  assert.deepEqual(
    validateDocumentBinarySignature(elf, 'image/png', 'binary.png'),
    { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' }
  );

  // Shebang script
  assert.deepEqual(
    validateDocumentBinarySignature(asciiBytes('#!/bin/sh\necho hi'), 'application/pdf', 'run.sh'),
    { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' }
  );

  // SVG payload even with image/png mime
  assert.deepEqual(
    validateDocumentBinarySignature(asciiBytes('<svg onload="alert(1)"></svg>'), 'image/png', 'icon.png'),
    { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' }
  );

  // HTML disguised as PDF
  assert.deepEqual(
    validateDocumentBinarySignature(asciiBytes('<!DOCTYPE html><html></html>'), 'application/pdf', 'doc.pdf'),
    { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' }
  );

  // ZIP/PK archive disguised as PDF
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  assert.deepEqual(
    validateDocumentBinarySignature(zip, 'application/pdf', 'archive.pdf'),
    { valid: false, errorCode: 'UNSUPPORTED_FILE_TYPE' }
  );
});

test('6. validateDocumentBinarySignature accepts authentic PDF, JPEG, PNG, WEBP, HEIC, and HEIF headers and blocks MIME spoofing', () => {
  // Valid PDF (%PDF-)
  assert.deepEqual(
    validateDocumentBinarySignature(asciiBytes('%PDF-1.7\n1 0 obj'), 'application/pdf', 'attestation.pdf'),
    { valid: true, detectedMime: 'application/pdf' }
  );

  // Valid JPEG (FF D8 FF)
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  assert.deepEqual(
    validateDocumentBinarySignature(jpeg, 'image/jpeg', 'photo.jpg'),
    { valid: true, detectedMime: 'image/jpeg' }
  );

  // Valid PNG (89 50 4E 47 0D 0A 1A 0A)
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  assert.deepEqual(
    validateDocumentBinarySignature(png, 'image/png', 'scan.png'),
    { valid: true, detectedMime: 'image/png' }
  );

  // PNG bytes falsely labeled as application/pdf -> mismatch
  assert.deepEqual(
    validateDocumentBinarySignature(png, 'application/pdf', 'fake.pdf'),
    { valid: false, errorCode: 'MAGIC_BYTE_MISMATCH' }
  );

  // Valid WEBP (RIFF....WEBP)
  const webp = asciiBytes('RIFF1234WEBPVP8 ');
  assert.deepEqual(
    validateDocumentBinarySignature(webp, 'image/webp', 'id.webp'),
    { valid: true, detectedMime: 'image/webp' }
  );

  // Valid HEIC & HEIF (....ftypheic / ....ftypmif1)
  const heic = new Uint8Array([0x00, 0x00, 0x00, 0x18, ...asciiBytes('ftypheic')]);
  assert.deepEqual(
    validateDocumentBinarySignature(heic, 'image/heic', 'iphone.heic', DEFAULT_ALLOWED_DOCUMENT_TYPES),
    { valid: true, detectedMime: 'image/heic' }
  );

  const heif = new Uint8Array([0x00, 0x00, 0x00, 0x18, ...asciiBytes('ftypmif1')]);
  assert.deepEqual(
    validateDocumentBinarySignature(heif, 'image/heif', 'iphone.heif', DEFAULT_ALLOWED_DOCUMENT_TYPES),
    { valid: true, detectedMime: 'image/heif' }
  );
});
