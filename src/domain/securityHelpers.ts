import type { AccountStatus, Invitation, RegistrationStatus } from '../../types';

export const DEFAULT_ALLOWED_DOCUMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

export const DEFAULT_MAX_DOCUMENT_SIZE_MB = 25;
export const DEFAULT_MAX_REGISTRATION_UPLOAD_SIZE_MB = 100;
export const DEFAULT_MAX_DOCUMENTS_PER_REQUEST = 20;
export const DEFAULT_INVITATION_VALIDITY_HOURS = 168; // 7 days
export const DEFAULT_TEMP_DOCUMENT_RETENTION_HOURS = 48;

export const DANGEROUS_FILE_EXTENSIONS = [
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dll',
  '.js',
  '.mjs',
  '.cjs',
  '.vbs',
  '.scr',
  '.com',
  '.jar',
  '.php',
  '.py',
  '.rb',
  '.pl',
  '.html',
  '.htm',
  '.svg',
];

export function generateInviteToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashInviteSecret(raw: string, mode: 'code' | 'token' = 'code'): Promise<string> {
  const normalized = mode === 'code' ? raw.trim().toUpperCase() : raw.trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 3 && clean.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export async function hashEmailForDirectory(email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildInviteAcceptanceUrl(token: string, origin?: string): string {
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://trimo.app');
  const cleanToken = encodeURIComponent(token.trim());
  return `${base}/invite/accept?token=${cleanToken}`;
}

export function extractInviteTokenFromUrl(urlParts: {
  pathname?: string;
  search?: string;
  hash?: string;
}): string | null {
  const trySearch = (qs?: string): string | null => {
    if (!qs) return null;
    try {
      const params = new URLSearchParams(qs.startsWith('?') ? qs : `?${qs}`);
      const tok = params.get('token') || params.get('inviteToken');
      return tok && tok.trim().length >= 16 ? tok.trim() : null;
    } catch {
      return null;
    }
  };

  const fromSearch = trySearch(urlParts.search);
  if (fromSearch) return fromSearch;

  if (urlParts.hash && urlParts.hash.includes('?')) {
    const hashQuery = urlParts.hash.slice(urlParts.hash.indexOf('?'));
    const fromHash = trySearch(hashQuery);
    if (fromHash) return fromHash;
  }

  return null;
}

export function getEffectiveInvitationStatus(
  inv: Pick<Invitation, 'status' | 'expiresAt'>,
  nowMs = Date.now()
): 'pending' | 'claimed' | 'revoked' | 'expired' {
  if (inv.status === 'claimed' || inv.status === 'revoked') {
    return inv.status;
  }
  const expMs =
    typeof inv.expiresAt?.toMillis === 'function'
      ? inv.expiresAt.toMillis()
      : typeof inv.expiresAt?.seconds === 'number'
        ? inv.expiresAt.seconds * 1000
        : Date.parse(String(inv.expiresAt || ''));

  if (!isNaN(expMs) && expMs > 0 && expMs <= nowMs) {
    return 'expired';
  }
  return 'pending';
}

export function canAccountClaimInvitation(params: {
  accountStatus?: AccountStatus;
  activeRegistrationRequestId?: string | null;
  latestRegistrationStatus?: RegistrationStatus | null;
}): { allowed: boolean; reasonCode?: 'ACCOUNT_BLOCKED' } {
  const status = params.accountStatus || 'active';
  if (status === 'rejected' || status === 'suspended') {
    return { allowed: false, reasonCode: 'ACCOUNT_BLOCKED' };
  }
  return { allowed: true };
}

export interface BinaryValidationResult {
  valid: boolean;
  detectedMime?: string;
  errorCode?: 'DANGEROUS_FILE_TYPE' | 'UNSUPPORTED_FILE_TYPE' | 'MAGIC_BYTE_MISMATCH' | 'EMPTY_FILE';
}

function bytesMatchPrefix(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  if (bytes.length < start + length) return '';
  let out = '';
  for (let i = start; i < start + length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export function inferMimeFromExtension(fileName: string): string | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  return null;
}

export function validateDocumentBinarySignature(
  bytes: Uint8Array,
  declaredMimeType: string,
  fileName: string,
  allowedTypes: readonly string[] = DEFAULT_ALLOWED_DOCUMENT_TYPES
): BinaryValidationResult {
  if (!bytes || bytes.length === 0) {
    return { valid: false, errorCode: 'EMPTY_FILE' };
  }

  const lowerName = fileName.trim().toLowerCase();
  if (DANGEROUS_FILE_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    return { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' };
  }

  // Block binary executable signatures & script/HTML/SVG payloads immediately
  if (
    bytesMatchPrefix(bytes, [0x4d, 0x5a]) || // PE / .exe / .dll (MZ)
    bytesMatchPrefix(bytes, [0x7f, 0x45, 0x4c, 0x46]) || // ELF binary
    bytesMatchPrefix(bytes, [0x23, 0x21]) // Shebang script (#!)
  ) {
    return { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' };
  }

  const headText = readAscii(bytes, 0, Math.min(bytes.length, 256)).trim().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    (headText.startsWith('<?xml') && headText.includes('<svg'))
  ) {
    return { valid: false, errorCode: 'DANGEROUS_FILE_TYPE' };
  }

  if (bytesMatchPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    // ZIP / JAR / Office container — blocked when only PDF and images are accepted
    return { valid: false, errorCode: 'UNSUPPORTED_FILE_TYPE' };
  }

  // Detect real signature from magic bytes
  let detectedMime: string | null = null;
  if (bytesMatchPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    detectedMime = 'application/pdf';
  } else if (bytesMatchPrefix(bytes, [0xff, 0xd8, 0xff])) {
    detectedMime = 'image/jpeg';
  } else if (bytesMatchPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    detectedMime = 'image/png';
  } else if (readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WEBP') {
    detectedMime = 'image/webp';
  } else if (readAscii(bytes, 4, 4) === 'ftyp') {
    const brand = readAscii(bytes, 8, 4).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(brand)) {
      detectedMime = 'image/heic';
    } else if (['mif1', 'msf1', 'heif'].includes(brand)) {
      detectedMime = 'image/heif';
    }
  }

  if (!detectedMime) {
    return { valid: false, errorCode: 'MAGIC_BYTE_MISMATCH' };
  }

  const normalizedDeclared = (declaredMimeType || inferMimeFromExtension(fileName) || '')
    .trim()
    .toLowerCase();

  const effectiveMime = normalizedDeclared === 'image/jpg' ? 'image/jpeg' : normalizedDeclared;
  const effectiveDetected = detectedMime;

  const allowedSet = new Set(
    allowedTypes.map((m) => (m.trim().toLowerCase() === 'image/jpg' ? 'image/jpeg' : m.trim().toLowerCase()))
  );

  // HEIC & HEIF are family-interchangeable containers
  const isHeifFamily =
    (effectiveDetected === 'image/heic' || effectiveDetected === 'image/heif') &&
    (!effectiveMime || effectiveMime === 'image/heic' || effectiveMime === 'image/heif');

  if (!allowedSet.has(effectiveDetected)) {
    return { valid: false, errorCode: 'UNSUPPORTED_FILE_TYPE' };
  }

  if (effectiveMime && effectiveMime !== effectiveDetected && !isHeifFamily) {
    return { valid: false, errorCode: 'MAGIC_BYTE_MISMATCH' };
  }

  return { valid: true, detectedMime: effectiveDetected };
}
