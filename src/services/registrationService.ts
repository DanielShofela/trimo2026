import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable, UploadTask } from 'firebase/storage';
import {
  ParentRegistrationPayload,
  PlatformGlobalConfig,
  PlatformNotification,
  RegistrationAttachment,
  RegistrationDecisionEntry,
  RegistrationDocumentRule,
  RegistrationProfileType,
  RegistrationRequest,
  SchoolRegistrationPayload,
  StudentRegistrationPayload,
} from '../../types';
import { generateId } from '../domain/academicEngine';
import {
  DEFAULT_ALLOWED_DOCUMENT_TYPES,
  DEFAULT_MAX_DOCUMENT_SIZE_MB,
  DEFAULT_MAX_DOCUMENTS_PER_REQUEST,
  DEFAULT_MAX_REGISTRATION_UPLOAD_SIZE_MB,
  inferMimeFromExtension,
  validateDocumentBinarySignature,
} from '../domain/securityHelpers';
import { auth, db, storage } from '../firebase/client';
import { handleFirestoreError, OperationType } from '../firebase/errorHandling';

export const ALLOWED_UPLOAD_MIME_TYPES = [...DEFAULT_ALLOWED_DOCUMENT_TYPES];
export const MAX_ATTACHMENT_SIZE_BYTES = DEFAULT_MAX_DOCUMENT_SIZE_MB * 1024 * 1024; // 25 MB default

export interface ResolvedUploadLimits {
  maxDocumentSizeMB: number;
  maxDocumentSizeBytes: number;
  maxTotalSizeMB: number;
  maxTotalSizeBytes: number;
  maxDocumentsPerRequest: number;
  allowedDocumentTypes: string[];
}

export function resolveRegistrationUploadLimits(globalConfig?: PlatformGlobalConfig | null): ResolvedUploadLimits {
  const maxDocumentSizeMB = Math.min(
    Math.max(Number(globalConfig?.maxDocumentSizeMB || DEFAULT_MAX_DOCUMENT_SIZE_MB), 1),
    50
  );
  const maxTotalSizeMB = Math.min(
    Math.max(Number(globalConfig?.maxRegistrationUploadSizeMB || DEFAULT_MAX_REGISTRATION_UPLOAD_SIZE_MB), 5),
    500
  );
  const maxDocumentsPerRequest = Math.min(
    Math.max(Number(globalConfig?.maxDocumentsPerRequest || DEFAULT_MAX_DOCUMENTS_PER_REQUEST), 1),
    50
  );
  const allowedDocumentTypes =
    Array.isArray(globalConfig?.allowedDocumentTypes) && globalConfig!.allowedDocumentTypes!.length > 0
      ? globalConfig!.allowedDocumentTypes!
      : [...DEFAULT_ALLOWED_DOCUMENT_TYPES];

  return {
    maxDocumentSizeMB,
    maxDocumentSizeBytes: maxDocumentSizeMB * 1024 * 1024,
    maxTotalSizeMB,
    maxTotalSizeBytes: maxTotalSizeMB * 1024 * 1024,
    maxDocumentsPerRequest,
    allowedDocumentTypes,
  };
}

export const DEFAULT_REGISTRATION_DOCUMENT_RULES: RegistrationDocumentRule[] = [
  {
    id: 'rule_school_default',
    schoolType: 'all',
    country: 'ALL',
    requiredDocTypes: [
      'official_opening_authorization',
      'director_identity',
      'address_proof',
    ],
    optionalDocTypes: ['legal_existence_proof', 'official_school_code_doc'],
  },
  {
    id: 'rule_school_university_all',
    schoolType: 'university',
    country: 'ALL',
    requiredDocTypes: [
      'official_opening_authorization',
      'director_identity',
      'legal_existence_proof',
      'address_proof',
    ],
    optionalDocTypes: ['official_school_code_doc'],
  },
];

export function resolveSchoolDocumentChecklist(
  schoolType: SchoolRegistrationPayload['schoolType'],
  country: string,
  configuredRules?: RegistrationDocumentRule[]
): { requiredDocTypes: string[]; optionalDocTypes: string[] } {
  const rules =
    configuredRules && configuredRules.length > 0
      ? configuredRules
      : DEFAULT_REGISTRATION_DOCUMENT_RULES;
  const normalizedCountry = country.trim().toUpperCase();

  const exact = rules.find(
    (r) =>
      r.schoolType === schoolType &&
      r.country.trim().toUpperCase() === normalizedCountry
  );
  if (exact) {
    return {
      requiredDocTypes: exact.requiredDocTypes,
      optionalDocTypes: exact.optionalDocTypes,
    };
  }

  const byType = rules.find(
    (r) => r.schoolType === schoolType && r.country.trim().toUpperCase() === 'ALL'
  );
  if (byType) {
    return {
      requiredDocTypes: byType.requiredDocTypes,
      optionalDocTypes: byType.optionalDocTypes,
    };
  }

  const byCountry = rules.find(
    (r) => r.schoolType === 'all' && r.country.trim().toUpperCase() === normalizedCountry
  );
  if (byCountry) {
    return {
      requiredDocTypes: byCountry.requiredDocTypes,
      optionalDocTypes: byCountry.optionalDocTypes,
    };
  }

  const fallback =
    rules.find((r) => r.schoolType === 'all' && r.country.trim().toUpperCase() === 'ALL') ||
    DEFAULT_REGISTRATION_DOCUMENT_RULES[0];

  return {
    requiredDocTypes: fallback.requiredDocTypes,
    optionalDocTypes: fallback.optionalDocTypes,
  };
}

export function generateReferenceCode(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 4; i++) {
    rand += chars[bytes[i] % chars.length];
  }
  return `TRM-${y}${m}${d}-${rand}`;
}

export async function readFileHeaderBytes(file: File, maxBytes = 64): Promise<Uint8Array> {
  const slice = file.slice(0, maxBytes);
  const buf = await slice.arrayBuffer();
  return new Uint8Array(buf);
}

export async function validateRegistrationFileBeforeUpload(
  file: File,
  currentAttachments: RegistrationAttachment[],
  globalConfig?: PlatformGlobalConfig | null,
  projectedExtraBytes = 0
): Promise<{ detectedMime: string; limits: ResolvedUploadLimits }> {
  const limits = resolveRegistrationUploadLimits(globalConfig);

  if (currentAttachments.length >= limits.maxDocumentsPerRequest) {
    throw new Error('MAX_DOCUMENTS_EXCEEDED');
  }
  if (file.size <= 0) {
    throw new Error('EMPTY_FILE');
  }
  if (file.size > limits.maxDocumentSizeBytes) {
    throw new Error('FILE_TOO_LARGE');
  }
  const currentTotalBytes = currentAttachments.reduce((acc, a) => acc + (a.sizeBytes || 0), 0);
  if (currentTotalBytes + projectedExtraBytes + file.size > limits.maxTotalSizeBytes) {
    throw new Error('TOTAL_SIZE_EXCEEDED');
  }

  const headerBytes = await readFileHeaderBytes(file, 256);
  const declared = file.type || inferMimeFromExtension(file.name) || '';
  const check = validateDocumentBinarySignature(
    headerBytes,
    declared,
    file.name,
    limits.allowedDocumentTypes
  );

  if (!check.valid || !check.detectedMime) {
    throw new Error(check.errorCode || 'UNSUPPORTED_FILE_TYPE');
  }

  return { detectedMime: check.detectedMime, limits };
}

export async function compressImageAttachmentIfEnabled(
  file: File,
  detectedMime: string,
  enabled: boolean
): Promise<{ file: File; mimeType: string; isCompressed: boolean; originalSizeBytes: number }> {
  const originalSizeBytes = file.size;
  if (
    !enabled ||
    detectedMime === 'application/pdf' ||
    detectedMime === 'image/heic' ||
    detectedMime === 'image/heif' ||
    file.size < 450 * 1024 ||
    typeof document === 'undefined' ||
    typeof createImageBitmap !== 'function'
  ) {
    return { file, mimeType: detectedMime, isCompressed: false, originalSizeBytes };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 2048;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return { file, mimeType: detectedMime, isCompressed: false, originalSizeBytes };
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
    );
    if (!blob || blob.size >= file.size) {
      return { file, mimeType: detectedMime, isCompressed: false, originalSizeBytes };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      mimeType: 'image/jpeg',
      isCompressed: true,
      originalSizeBytes,
    };
  } catch {
    return { file, mimeType: detectedMime, isCompressed: false, originalSizeBytes };
  }
}

export interface ResumableUploadController {
  attachmentId: string;
  task: UploadTask;
  promise: Promise<RegistrationAttachment>;
  pause: () => boolean;
  resume: () => boolean;
  cancel: () => boolean;
}

export function startResumableRegistrationUpload(params: {
  applicantUid: string;
  requestId: string;
  documentType: string;
  file: File;
  mimeType: string;
  personId?: string | null;
  personLabel?: string | null;
  isCompressed?: boolean;
  originalSizeBytes?: number | null;
  isTemporary?: boolean;
  onProgress?: (percent: number) => void;
}): ResumableUploadController {
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const attachmentId = generateId('att');
  const folder = params.isTemporary ? 'tempRegistrations' : 'registrations';
  const storagePath = `${folder}/${params.applicantUid}/${params.requestId}/${attachmentId}_${safeName}`;
  const storageRef = ref(storage, storagePath);

  const task = uploadBytesResumable(storageRef, params.file, {
    contentType: params.mimeType,
    customMetadata: {
      applicantUid: params.applicantUid,
      requestId: params.requestId,
      documentType: params.documentType,
      personLabel: params.personLabel || '',
      isTemporary: params.isTemporary ? 'true' : 'false',
    },
  });

  const promise = new Promise<RegistrationAttachment>((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(100, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          params.onProgress?.(pct);
        }
      },
      (error) => {
        reject(error);
      },
      () => {
        params.onProgress?.(100);
        resolve({
          id: attachmentId,
          documentType: params.documentType,
          fileName: safeName,
          mimeType: params.mimeType,
          sizeBytes: params.file.size,
          storagePath,
          uploadedAt: new Date().toISOString(),
          uploadedByUid: params.applicantUid,
          personId: params.personId || null,
          personLabel: params.personLabel || null,
          isCompressed: Boolean(params.isCompressed),
          originalSizeBytes: params.originalSizeBytes ?? null,
          isTemporary: Boolean(params.isTemporary),
        });
      }
    );
  });

  return {
    attachmentId,
    task,
    promise,
    pause: () => task.pause(),
    resume: () => task.resume(),
    cancel: () => task.cancel(),
  };
}

export async function uploadRegistrationAttachment(
  applicantUid: string,
  requestId: string,
  documentType: string,
  file: File,
  options?: {
    globalConfig?: PlatformGlobalConfig | null;
    existingAttachments?: RegistrationAttachment[];
    compressImages?: boolean;
    personId?: string | null;
    personLabel?: string | null;
    isTemporary?: boolean;
    onProgress?: (percent: number) => void;
  }
): Promise<RegistrationAttachment> {
  const { detectedMime } = await validateRegistrationFileBeforeUpload(
    file,
    options?.existingAttachments || [],
    options?.globalConfig
  );
  const prepared = await compressImageAttachmentIfEnabled(
    file,
    detectedMime,
    Boolean(options?.compressImages)
  );
  const controller = startResumableRegistrationUpload({
    applicantUid,
    requestId,
    documentType,
    file: prepared.file,
    mimeType: prepared.mimeType,
    personId: options?.personId,
    personLabel: options?.personLabel,
    isCompressed: prepared.isCompressed,
    originalSizeBytes: prepared.originalSizeBytes,
    isTemporary: options?.isTemporary,
    onProgress: options?.onProgress,
  });
  return controller.promise;
}

export async function deleteRegistrationAttachmentFromStorage(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore missing object
  }
}

export async function getRegistrationAttachmentUrl(storagePath: string): Promise<string> {
  const storageRef = ref(storage, storagePath);
  return getDownloadURL(storageRef);
}

export async function submitRegistrationRequest(params: {
  requestId: string;
  applicantUid: string;
  applicantEmail: string;
  profileType: RegistrationProfileType;
  studentPayload?: StudentRegistrationPayload | null;
  parentPayload?: ParentRegistrationPayload | null;
  schoolPayload?: SchoolRegistrationPayload | null;
  attachments: RegistrationAttachment[];
}): Promise<RegistrationRequest> {
  const { requestId, applicantUid, applicantEmail, profileType } = params;
  const nowIso = new Date().toISOString();
  const referenceCode = generateReferenceCode();
  const initialHistory: RegistrationDecisionEntry = {
    id: generateId('dec'),
    action: 'submitted',
    fromStatus: null,
    toStatus: 'PENDING',
    actorUid: applicantUid,
    actorName: applicantEmail,
    comment: null,
    reason: null,
    createdAt: nowIso,
  };

  const docData: Omit<RegistrationRequest, 'id'> = {
    referenceCode,
    applicantUid,
    applicantEmail,
    emailVerified: true,
    profileType,
    status: 'PENDING',
    termsAccepted: true,
    termsAcceptedAt: nowIso,
    studentPayload: params.studentPayload || null,
    parentPayload: params.parentPayload || null,
    schoolPayload: params.schoolPayload || null,
    attachments: params.attachments,
    adminComments: [],
    decisionHistory: [initialHistory],
    additionalInfoPrompt: null,
    rejectionReason: null,
    reviewedByUid: null,
    generatedInviteCode: null,
    activatedResources: null,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const notifId = generateId('notif');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'registrationRequests', requestId), docData);
    batch.update(doc(db, 'accounts', applicantUid), {
      activeRegistrationRequestId: requestId,
      primarySpaceHint:
        profileType === 'parent' ? 'family' : profileType === 'school' ? 'school' : 'student',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      recipientUid: applicantUid,
      recipientEmail: applicantEmail,
      type: 'registration_submitted',
      title: `Demande ${referenceCode} enregistrée`,
      body: `Votre dossier d'inscription (${profileType}) a bien été enregistré et est en attente de validation administrative.`,
      read: false,
      emailDeliveryStatus: 'skipped_unconfigured',
      emailError: null,
      relatedResourceId: requestId,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: requestId,
      ...docData,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `registrationRequests/${requestId}`);
  }
}

export async function resubmitRegistrationAdditionalInfo(params: {
  request: RegistrationRequest;
  applicantUid: string;
  applicantEmail: string;
  studentPayload?: StudentRegistrationPayload | null;
  parentPayload?: ParentRegistrationPayload | null;
  schoolPayload?: SchoolRegistrationPayload | null;
  attachments: RegistrationAttachment[];
}): Promise<void> {
  const { request, applicantUid, applicantEmail } = params;
  const nowIso = new Date().toISOString();
  const nextEntry: RegistrationDecisionEntry = {
    id: generateId('dec'),
    action: 'resubmitted',
    fromStatus: request.status,
    toStatus: 'PENDING',
    actorUid: applicantUid,
    actorName: applicantEmail,
    comment: 'Dossier complété par le demandeur',
    reason: null,
    createdAt: nowIso,
  };

  try {
    await updateDoc(doc(db, 'registrationRequests', request.id), {
      studentPayload:
        params.studentPayload !== undefined ? params.studentPayload : request.studentPayload || null,
      parentPayload:
        params.parentPayload !== undefined ? params.parentPayload : request.parentPayload || null,
      schoolPayload:
        params.schoolPayload !== undefined ? params.schoolPayload : request.schoolPayload || null,
      attachments: params.attachments,
      decisionHistory: [...(request.decisionHistory || []), nextEntry],
      status: 'PENDING',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `registrationRequests/${request.id}`);
  }
}

export function subscribeMyRegistrationRequests(
  uid: string,
  onRequests: (list: RegistrationRequest[]) => void
): Unsubscribe {
  return onSnapshot(
    query(
      collection(db, 'registrationRequests'),
      where('applicantUid', '==', uid),
      limit(10)
    ),
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<RegistrationRequest, 'id'>) }))
        .sort((a, b) => {
          const at = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : Date.parse(String(a.createdAt || '')) || 0;
          const bt = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : Date.parse(String(b.createdAt || '')) || 0;
          return bt - at;
        });
      onRequests(list);
    },
    (error) => handleFirestoreError(auth, error, OperationType.LIST, 'registrationRequests')
  );
}

export async function loadAllRegistrationRequests(): Promise<RegistrationRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'registrationRequests'), orderBy('createdAt', 'desc'), limit(250))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RegistrationRequest, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.LIST, 'registrationRequests');
  }
}

export function subscribeAllRegistrationRequests(
  onList: (list: RegistrationRequest[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'registrationRequests'), orderBy('createdAt', 'desc'), limit(250)),
    (snap) => {
      onList(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RegistrationRequest, 'id'>),
        }))
      );
    },
    () => onList([])
  );
}

export function subscribeMyNotifications(
  uid: string,
  onList: (items: PlatformNotification[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(50)),
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PlatformNotification, 'id'>) }))
        .sort((a, b) => {
          const at = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : Date.parse(String(a.createdAt || '')) || 0;
          const bt = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : Date.parse(String(b.createdAt || '')) || 0;
          return bt - at;
        });
      onList(list);
    },
    () => onList([])
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function logAttachmentInspection(
  actorUid: string,
  actorRole: string,
  requestId: string,
  fileName: string
): Promise<void> {
  const logId = generateId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'auditLogs', logId), {
      actorUid,
      actorRole,
      action: 'inspect_registration_attachment',
      resourceType: 'registrationRequest',
      resourceId: requestId,
      reason: 'Revue administrative du justificatif',
      result: 'success',
      details: `file=${fileName.slice(0, 120)}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch {
    // Do not block viewing if audit fails silently offline
  }
}

async function tryTriggerServerEmailNotification(payload: {
  notificationId: string;
  recipientEmail: string;
  subject: string;
  body: string;
}): Promise<void> {
  try {
    const fns = getFunctions();
    const fn = httpsCallable(fns, 'dispatchRegistrationNotification');
    await fn(payload);
  } catch {
    // Cloud Functions or SMTP not configured / Spark tier: client already persisted skipped_unconfigured honestly
  }
}

export async function markRegistrationUnderReview(
  request: RegistrationRequest,
  actorUid: string,
  actorName: string,
  actorRole: string,
  comment?: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const nextComments = [...(request.adminComments || [])];
  if (comment && comment.trim()) {
    nextComments.push({
      id: generateId('cmt'),
      authorUid: actorUid,
      authorName: actorName,
      message: comment.trim().slice(0, 600),
      createdAt: nowIso,
    });
  }
  const nextHistory: RegistrationDecisionEntry[] = [
    ...(request.decisionHistory || []),
    {
      id: generateId('dec'),
      action: 'under_review',
      fromStatus: request.status,
      toStatus: 'UNDER_REVIEW',
      actorUid,
      actorName,
      comment: comment?.trim() || null,
      reason: null,
      createdAt: nowIso,
    },
  ];
  const notifId = generateId('notif');
  const logId = generateId('aud');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'registrationRequests', request.id), {
      status: 'UNDER_REVIEW',
      reviewedByUid: actorUid,
      adminComments: nextComments,
      decisionHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      recipientUid: request.applicantUid,
      recipientEmail: request.applicantEmail,
      type: 'registration_under_review',
      title: `Dossier ${request.referenceCode} en cours d'examen`,
      body: `L'administration TRIMO examine actuellement votre demande d'inscription.`,
      read: false,
      emailDeliveryStatus: 'skipped_unconfigured',
      emailError: null,
      relatedResourceId: request.id,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', logId), {
      actorUid,
      actorRole,
      action: 'registration_under_review',
      resourceType: 'registrationRequest',
      resourceId: request.id,
      reason: comment?.trim().slice(0, 300) || null,
      result: 'success',
      details: `ref=${request.referenceCode}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `registrationRequests/${request.id}`);
  }
}

export async function requestAdditionalInfoForRegistration(
  request: RegistrationRequest,
  actorUid: string,
  actorName: string,
  actorRole: string,
  prompt: string
): Promise<void> {
  const cleanPrompt = prompt.trim().slice(0, 1000);
  if (cleanPrompt.length < 3) {
    throw new Error('PROMPT_REQUIRED');
  }
  const nowIso = new Date().toISOString();
  const nextComments = [
    ...(request.adminComments || []),
    {
      id: generateId('cmt'),
      authorUid: actorUid,
      authorName: actorName,
      message: cleanPrompt,
      createdAt: nowIso,
    },
  ];
  const nextHistory: RegistrationDecisionEntry[] = [
    ...(request.decisionHistory || []),
    {
      id: generateId('dec'),
      action: 'additional_info_requested',
      fromStatus: request.status,
      toStatus: 'ADDITIONAL_INFO_REQUIRED',
      actorUid,
      actorName,
      comment: cleanPrompt,
      reason: null,
      createdAt: nowIso,
    },
  ];
  const notifId = generateId('notif');
  const logId = generateId('aud');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'registrationRequests', request.id), {
      status: 'ADDITIONAL_INFO_REQUIRED',
      reviewedByUid: actorUid,
      additionalInfoPrompt: cleanPrompt,
      adminComments: nextComments,
      decisionHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      recipientUid: request.applicantUid,
      recipientEmail: request.applicantEmail,
      type: 'additional_info_required',
      title: `Compléments requis pour ${request.referenceCode}`,
      body: cleanPrompt,
      read: false,
      emailDeliveryStatus: 'skipped_unconfigured',
      emailError: null,
      relatedResourceId: request.id,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', logId), {
      actorUid,
      actorRole,
      action: 'registration_request_additional_info',
      resourceType: 'registrationRequest',
      resourceId: request.id,
      reason: cleanPrompt.slice(0, 350),
      result: 'success',
      details: `ref=${request.referenceCode}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    void tryTriggerServerEmailNotification({
      notificationId: notifId,
      recipientEmail: request.applicantEmail,
      subject: `[TRIMO] Documents complémentaires requis (${request.referenceCode})`,
      body: cleanPrompt,
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `registrationRequests/${request.id}`);
  }
}

export async function rejectRegistrationRequest(
  request: RegistrationRequest,
  actorUid: string,
  actorName: string,
  actorRole: string,
  rejectionReason: string
): Promise<void> {
  const cleanReason = rejectionReason.trim().slice(0, 600);
  if (cleanReason.length < 3) {
    throw new Error('REJECTION_REASON_REQUIRED');
  }
  const nowIso = new Date().toISOString();
  const nextHistory: RegistrationDecisionEntry[] = [
    ...(request.decisionHistory || []),
    {
      id: generateId('dec'),
      action: 'rejected',
      fromStatus: request.status,
      toStatus: 'REJECTED',
      actorUid,
      actorName,
      comment: null,
      reason: cleanReason,
      createdAt: nowIso,
    },
  ];
  const notifId = generateId('notif');
  const logId = generateId('aud');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'registrationRequests', request.id), {
      status: 'REJECTED',
      rejectionReason: cleanReason,
      reviewedByUid: actorUid,
      decisionHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'accounts', request.applicantUid), {
      accountStatus: 'rejected',
      suspensionReason: cleanReason.slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      recipientUid: request.applicantUid,
      recipientEmail: request.applicantEmail,
      type: 'registration_rejected',
      title: `Demande ${request.referenceCode} refusée`,
      body: `Motif administratif : ${cleanReason}`,
      read: false,
      emailDeliveryStatus: 'skipped_unconfigured',
      emailError: null,
      relatedResourceId: request.id,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', logId), {
      actorUid,
      actorRole,
      action: 'reject_registration_request',
      resourceType: 'registrationRequest',
      resourceId: request.id,
      reason: cleanReason.slice(0, 350),
      result: 'success',
      details: `ref=${request.referenceCode};profileType=${request.profileType}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    void tryTriggerServerEmailNotification({
      notificationId: notifId,
      recipientEmail: request.applicantEmail,
      subject: `[TRIMO] Décision concernant votre demande ${request.referenceCode}`,
      body: `Votre demande d'inscription a été refusée. Motif : ${cleanReason}`,
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `registrationRequests/${request.id}`);
  }
}

export async function approveAndActivateRegistration(
  request: RegistrationRequest,
  actorUid: string,
  actorName: string,
  actorRole: string
): Promise<{
  schoolId?: string | null;
  familyId?: string | null;
  profileIds: string[];
}> {
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  const profileIds: string[] = [];
  let createdSchoolId: string | null = null;
  let createdFamilyId: string | null = null;

  try {
    if (request.profileType === 'school' && request.schoolPayload) {
      const sp = request.schoolPayload;
      const schoolId = generateId('sch');
      createdSchoolId = schoolId;
      const pedMode = sp.schoolType === 'university' ? 'university_lmd' : 'school_classic';

      batch.set(doc(db, 'schools', schoolId), {
        name: sp.officialName.trim().slice(0, 160),
        academicYear: sp.academicYear || '2025-2026',
        ownerUid: request.applicantUid,
        status: 'active',
        statusReason: null,
        reviewedByUid: actorUid,
        planTier: 'free',
        pedagogicalMode: pedMode,
        schoolType: sp.schoolType,
        country: sp.country.trim().slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'schools', schoolId, 'members', request.applicantUid), {
        uid: request.applicantUid,
        displayName: sp.legalRepresentativeName.trim().slice(0, 120),
        role: 'school_admin',
        assignedClassIds: [],
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'accounts', request.applicantUid, 'schoolLinks', schoolId), {
        schoolId,
        schoolName: sp.officialName.trim().slice(0, 160),
        role: 'school_admin',
        createdAt: serverTimestamp(),
      });
    } else if (request.profileType === 'parent' && request.parentPayload) {
      const pp = request.parentPayload;
      const familyId = generateId('fam');
      createdFamilyId = familyId;
      const familyName = pp.familyName.trim().slice(0, 160) || `Famille ${pp.lastName}`;
      const parentDisplay = `${pp.firstName} ${pp.lastName}`.trim().slice(0, 120);

      batch.set(doc(db, 'families', familyId), {
        name: familyName.slice(0, 120),
        primaryParentUid: request.applicantUid,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'families', familyId, 'members', request.applicantUid), {
        uid: request.applicantUid,
        displayName: parentDisplay,
        role: 'parent_owner',
        status: 'active',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'accounts', request.applicantUid, 'familyLinks', familyId), {
        familyId,
        familyName: familyName.slice(0, 160),
        role: 'parent_owner',
        createdAt: serverTimestamp(),
      });

      const children = pp.children.length > 0 ? pp.children : [];
      for (const child of children) {
        const profileId = generateId('stu');
        profileIds.push(profileId);
        batch.set(doc(db, 'academicProfiles', profileId), {
          firstName: child.firstName.trim().slice(0, 80),
          lastName: child.lastName.trim().slice(0, 80),
          managementOwnerType: 'family',
          managementOwnerId: familyId,
          studentAccountUid: null,
          schoolId: null,
          classId: null,
          className: child.className ? child.className.trim().slice(0, 100) : null,
          pedagogicalMode: 'school_classic',
          status: 'active',
          createdByUid: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'familyStudentLinks', `${request.applicantUid}_${profileId}`), {
          parentUid: request.applicantUid,
          profileId,
          familyId,
          schoolId: null,
          accessMode: 'manage',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else if (request.profileType === 'student' && request.studentPayload) {
      const stp = request.studentPayload;
      const profileId = generateId('stu');
      profileIds.push(profileId);
      const isUniversity = /licence|master|doctorat|l[1-3]|m[1-2]|bts|dut|facult|univ/i.test(
        `${stp.classOrLevel} ${stp.schoolName}`
      );
      batch.set(doc(db, 'academicProfiles', profileId), {
        firstName: stp.firstName.trim().slice(0, 80),
        lastName: stp.lastName.trim().slice(0, 80),
        managementOwnerType: 'student',
        managementOwnerId: request.applicantUid,
        studentAccountUid: request.applicantUid,
        schoolId: null,
        classId: null,
        className: stp.classOrLevel ? stp.classOrLevel.trim().slice(0, 100) : null,
        pedagogicalMode: isUniversity ? 'university_lmd' : 'school_classic',
        status: 'active',
        createdByUid: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const nextHistory: RegistrationDecisionEntry[] = [
      ...(request.decisionHistory || []),
      {
        id: generateId('dec'),
        action: 'approved',
        fromStatus: request.status,
        toStatus: 'APPROVED',
        actorUid,
        actorName,
        comment: 'Dossier approuvé et compte activé.',
        reason: null,
        createdAt: nowIso,
      },
    ];

    batch.update(doc(db, 'accounts', request.applicantUid), {
      accountStatus: 'active',
      suspensionReason: null,
      onboardingComplete: true,
      primarySpaceHint:
        request.profileType === 'parent'
          ? 'family'
          : request.profileType === 'school'
            ? 'school'
            : 'student',
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'registrationRequests', request.id), {
      status: 'APPROVED',
      reviewedByUid: actorUid,
      rejectionReason: null,
      decisionHistory: nextHistory,
      activatedResources: {
        accountUid: request.applicantUid,
        schoolId: createdSchoolId,
        familyId: createdFamilyId,
        profileIds,
      },
      updatedAt: serverTimestamp(),
    });

    const notifId = generateId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      recipientUid: request.applicantUid,
      recipientEmail: request.applicantEmail,
      type: 'registration_approved',
      title: `Compte TRIMO activé (${request.referenceCode})`,
      body: `Votre demande d'inscription a été validée par l'administration TRIMO. Vous pouvez dès maintenant accéder à votre espace.`,
      read: false,
      emailDeliveryStatus: 'skipped_unconfigured',
      emailError: null,
      relatedResourceId: request.id,
      createdAt: serverTimestamp(),
    });

    const logId = generateId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      actorUid,
      actorRole,
      action: 'approve_registration_request',
      resourceType: 'registrationRequest',
      resourceId: request.id,
      reason: 'Validation administrative complète',
      result: 'success',
      details: `ref=${request.referenceCode};type=${request.profileType};profiles=${profileIds.length}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    void tryTriggerServerEmailNotification({
      notificationId: notifId,
      recipientEmail: request.applicantEmail,
      subject: `[TRIMO] Votre compte est activé (${request.referenceCode})`,
      body: `Votre demande d'inscription TRIMO a été approuvée. Connectez-vous pour accéder à votre espace.`,
    });

    return {
      schoolId: createdSchoolId,
      familyId: createdFamilyId,
      profileIds,
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `registrationRequests/${request.id}`);
  }
}
