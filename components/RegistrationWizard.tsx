import React, { useMemo, useRef, useState } from 'react';
import { User, signOut } from 'firebase/auth';
import {
  Building2,
  CheckCircle2,
  Eye,
  FileUp,
  GraduationCap,
  LogOut,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  Language,
  ParentRegistrationPayload,
  PlatformGlobalConfig,
  RegistrationAttachment,
  RegistrationChildInput,
  RegistrationProfileType,
  RegistrationRequest,
  SchoolRegistrationPayload,
  StudentRegistrationPayload,
  Theme,
} from '../types';
import { auth } from '../src/firebase/client';
import { generateId } from '../src/domain/academicEngine';
import {
  compressImageAttachmentIfEnabled,
  deleteRegistrationAttachmentFromStorage,
  getRegistrationAttachmentUrl,
  resubmitRegistrationAdditionalInfo,
  resolveRegistrationUploadLimits,
  resolveSchoolDocumentChecklist,
  ResumableUploadController,
  startResumableRegistrationUpload,
  submitRegistrationRequest,
  validateRegistrationFileBeforeUpload,
} from '../src/services/registrationService';
import Logo from './Logo';
import PWAInstallButton from './PWAInstallButton';

interface RegistrationWizardProps {
  user: User;
  language: Language;
  theme: Theme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  globalConfig: PlatformGlobalConfig;
  existingRequestToComplete?: RegistrationRequest | null;
  onSubmitted: (req: RegistrationRequest) => void;
  onCancelComplete?: () => void;
}

const DOC_TYPE_LABELS: Record<string, { fr: string; en: string }> = {
  student_card: {
    fr: 'Carte scolaire de l’année en cours',
    en: 'Current Academic Year Student ID Card',
  },
  enrollment_certificate: {
    fr: 'Certificat de scolarité',
    en: 'Certificate of Enrollment',
  },
  official_id: {
    fr: 'Pièce d’identité officielle',
    en: 'Official Identity Document',
  },
  guardianship_proof: {
    fr: 'Justificatif de filiation ou de tutelle',
    en: 'Proof of Filiation or Legal Guardianship',
  },
  legal_guardian_id: {
    fr: 'Pièce d’identité du responsable légal',
    en: 'Legal Guardian Identity Document',
  },
  official_opening_authorization: {
    fr: 'Autorisation officielle d’ouverture ou agrément',
    en: 'Official Opening Authorization / Accreditation',
  },
  director_identity: {
    fr: 'Identité du responsable légal de l’établissement',
    en: 'School Legal Representative ID',
  },
  legal_existence_proof: {
    fr: 'Justificatif d’existence juridique (statuts, récépissé)',
    en: 'Legal Existence Proof / Registration',
  },
  official_school_code_doc: {
    fr: 'Document mentionnant le code officiel de l’établissement',
    en: 'Official Institution Code Document',
  },
  address_proof: {
    fr: 'Justificatif d’adresse de l’établissement',
    en: 'School Proof of Address',
  },
};

function computeIsMinor(birthDateStr: string): boolean {
  if (!birthDateStr) return false;
  const dob = new Date(birthDateStr);
  if (isNaN(dob.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age < 18;
}

const RegistrationWizard: React.FC<RegistrationWizardProps> = ({
  user,
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  globalConfig,
  existingRequestToComplete,
  onSubmitted,
  onCancelComplete,
}) => {
  const isFr = language === 'fr';
  const isCompletionMode = Boolean(existingRequestToComplete);

  const [requestId] = useState<string>(
    () => existingRequestToComplete?.id || generateId('reg')
  );
  const [step, setStep] = useState<1 | 2 | 3>(
    existingRequestToComplete ? 2 : 1
  );
  const [profileType, setProfileType] = useState<RegistrationProfileType>(
    existingRequestToComplete?.profileType || 'student'
  );

  // Student payload state
  const [studentForm, setStudentForm] = useState<StudentRegistrationPayload>(
    () =>
      existingRequestToComplete?.studentPayload || {
        firstName: '',
        lastName: '',
        birthDate: '',
        isMinor: false,
        email: user.email || '',
        phone: '',
        schoolName: '',
        classOrLevel: '',
        academicYear: '2025-2026',
        affiliationMode: 'autonomous',
        inviteCodeHint: '',
        legalGuardianName: '',
        legalGuardianEmail: '',
        legalGuardianPhone: '',
      }
  );

  // Parent payload state (simplified: no parent birthDate required)
  const [parentForm, setParentForm] = useState<ParentRegistrationPayload>(
    () =>
      existingRequestToComplete?.parentPayload || {
        firstName: '',
        lastName: '',
        email: user.email || '',
        phone: '',
        address: '',
        familyName: '',
        children: [
          {
            id: generateId('chd'),
            firstName: '',
            lastName: '',
            birthDate: '',
            schoolName: '',
            className: '',
            academicYear: '2025-2026',
            relationshipType: 'parent',
          },
        ],
      }
  );

  // School payload state
  const [schoolForm, setSchoolForm] = useState<SchoolRegistrationPayload>(
    () =>
      existingRequestToComplete?.schoolPayload || {
        officialName: '',
        schoolType: 'high_school',
        educationLevel: '',
        address: '',
        city: '',
        country: 'FR',
        phone: '',
        professionalEmail: user.email || '',
        legalRepresentativeName: '',
        legalRepresentativeRole: isFr ? 'Directeur / Proviseur' : 'Principal / Director',
        estimatedStudentCount: 150,
        officialSchoolCode: '',
        academicYear: '2025-2026',
      }
  );

  const [attachments, setAttachments] = useState<RegistrationAttachment[]>(
    () => existingRequestToComplete?.attachments || []
  );
  const [compressImages, setCompressImages] = useState(true);
  const [selectedPersonByDocType, setSelectedPersonByDocType] = useState<Record<string, string>>({});
  const [uploadQueue, setUploadQueue] = useState<
    Array<{
      localId: string;
      docType: string;
      fileName: string;
      progress: number;
      status: 'uploading' | 'paused' | 'error';
      errorMsg?: string;
      controller?: ResumableUploadController;
      file: File;
      personId?: string | null;
      personLabel?: string | null;
    }>
  >([]);
  const localPreviewUrlsRef = useRef<Map<string, string>>(new Map());
  const [previewModal, setPreviewModal] = useState<{
    att: RegistrationAttachment;
    url: string;
  } | null>(null);
  const [termsAccepted, setTermsAccepted] = useState<boolean>(
    Boolean(existingRequestToComplete?.termsAccepted)
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const uploadLimits = useMemo(
    () => resolveRegistrationUploadLimits(globalConfig),
    [globalConfig]
  );
  const totalUploadedBytes = useMemo(
    () => attachments.reduce((sum, a) => sum + (a.sizeBytes || 0), 0),
    [attachments]
  );
  const hasActiveUploads = uploadQueue.some((q) => q.status === 'uploading' || q.status === 'paused');

  const studentIsMinor = useMemo(
    () => computeIsMinor(studentForm.birthDate),
    [studentForm.birthDate]
  );

  const docRequirements = useMemo(() => {
    if (profileType === 'student') {
      return {
        requiredDocTypes: studentIsMinor
          ? ['student_card', 'legal_guardian_id']
          : ['student_card'],
        optionalDocTypes: ['enrollment_certificate', 'official_id'],
      };
    }
    if (profileType === 'parent') {
      return {
        requiredDocTypes: ['official_id', 'student_card'],
        optionalDocTypes: ['enrollment_certificate', 'guardianship_proof'],
      };
    }
    return resolveSchoolDocumentChecklist(
      schoolForm.schoolType,
      schoolForm.country,
      globalConfig.registrationDocumentRules
    );
  }, [profileType, studentIsMinor, schoolForm.schoolType, schoolForm.country, globalConfig.registrationDocumentRules]);

  const personOptions = useMemo(() => {
    if (profileType !== 'parent') return [];
    const parentLabel = `${parentForm.firstName || 'Parent'} ${parentForm.lastName || ''}`.trim();
    const opts: Array<{ id: string; label: string }> = [
      { id: 'parent', label: isFr ? `Parent — ${parentLabel}` : `Parent — ${parentLabel}` },
    ];
    parentForm.children.forEach((c, idx) => {
      const cName = `${c.firstName} ${c.lastName}`.trim() || (isFr ? `Enfant #${idx + 1}` : `Child #${idx + 1}`);
      opts.push({ id: c.id, label: isFr ? `Enfant #${idx + 1} — ${cName}` : `Child #${idx + 1} — ${cName}` });
    });
    return opts;
  }, [profileType, parentForm.firstName, parentForm.lastName, parentForm.children, isFr]);

  const translateUploadError = (code?: string): string => {
    switch (code) {
      case 'FILE_TOO_LARGE':
        return isFr
          ? `Fichier trop volumineux (max ${uploadLimits.maxDocumentSizeMB} Mo par document).`
          : `File too large (max ${uploadLimits.maxDocumentSizeMB} MB per file).`;
      case 'TOTAL_SIZE_EXCEEDED':
        return isFr
          ? `Taille cumulée dépassée (max ${uploadLimits.maxTotalSizeMB} Mo pour le dossier).`
          : `Total dossier size limit exceeded (max ${uploadLimits.maxTotalSizeMB} MB).`;
      case 'MAX_DOCUMENTS_EXCEEDED':
        return isFr
          ? `Nombre maximal de documents atteint (${uploadLimits.maxDocumentsPerRequest} fichiers).`
          : `Maximum number of files reached (${uploadLimits.maxDocumentsPerRequest}).`;
      case 'DANGEROUS_FILE_TYPE':
        return isFr
          ? 'Fichier refusé : signature exécutable, script ou HTML/SVG interdit.'
          : 'File rejected: executable, script, or HTML/SVG payloads are blocked.';
      case 'MAGIC_BYTE_MISMATCH':
        return isFr
          ? 'Le contenu binaire réel du fichier ne correspond pas à son extension (PDF, JPG, PNG, WEBP, HEIC/HEIF uniquement).'
          : 'Binary file signature does not match extension (PDF, JPG, PNG, WEBP, HEIC/HEIF only).';
      case 'UNSUPPORTED_FILE_TYPE':
        return isFr
          ? 'Format non autorisé. Formats acceptés : PDF, JPG, PNG, WEBP, HEIC, HEIF.'
          : 'Unsupported file format. Accepted: PDF, JPG, PNG, WEBP, HEIC, HEIF.';
      case 'EMPTY_FILE':
        return isFr ? 'Le fichier sélectionné est vide.' : 'Selected file is empty.';
      default:
        return code || (isFr ? 'Erreur lors du téléversement.' : 'Upload failed.');
    }
  };

  const resolvePersonForDoc = (docType: string): { personId: string | null; personLabel: string | null } => {
    if (profileType !== 'parent') return { personId: null, personLabel: null };
    const defaultId =
      docType === 'student_card' || docType === 'enrollment_certificate'
        ? parentForm.children[0]?.id || 'parent'
        : 'parent';
    const chosenId = selectedPersonByDocType[docType] || defaultId;
    const opt = personOptions.find((o) => o.id === chosenId) || personOptions[0];
    return opt ? { personId: opt.id, personLabel: opt.label } : { personId: null, personLabel: null };
  };

  const launchSingleFileUpload = async (params: {
    localId: string;
    docType: string;
    file: File;
    detectedMime: string;
    personId: string | null;
    personLabel: string | null;
    replaceAttachmentId?: string;
  }) => {
    const prepared = await compressImageAttachmentIfEnabled(
      params.file,
      params.detectedMime,
      compressImages
    );
    const controller = startResumableRegistrationUpload({
      applicantUid: user.uid,
      requestId,
      documentType: params.docType,
      file: prepared.file,
      mimeType: prepared.mimeType,
      personId: params.personId,
      personLabel: params.personLabel,
      isCompressed: prepared.isCompressed,
      originalSizeBytes: prepared.originalSizeBytes,
      isTemporary: false,
      onProgress: (pct) => {
        setUploadQueue((prev) =>
          prev.map((q) => (q.localId === params.localId ? { ...q, progress: pct } : q))
        );
      },
    });

    setUploadQueue((prev) =>
      prev.map((q) => (q.localId === params.localId ? { ...q, controller } : q))
    );

    try {
      const uploaded = await controller.promise;
      if (prepared.mimeType.startsWith('image/') || prepared.mimeType === 'application/pdf') {
        try {
          const objUrl = URL.createObjectURL(prepared.file);
          localPreviewUrlsRef.current.set(uploaded.id, objUrl);
        } catch {
          // ignore
        }
      }
      if (params.replaceAttachmentId) {
        const oldAtt = attachments.find((a) => a.id === params.replaceAttachmentId);
        if (oldAtt) void deleteRegistrationAttachmentFromStorage(oldAtt.storagePath);
        setAttachments((prev) => [
          ...prev.filter((a) => a.id !== params.replaceAttachmentId),
          uploaded,
        ]);
      } else {
        setAttachments((prev) => [...prev, uploaded]);
      }
      setUploadQueue((prev) => prev.filter((q) => q.localId !== params.localId));
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (err?.code === 'storage/canceled' || msg.includes('canceled')) {
        setUploadQueue((prev) => prev.filter((q) => q.localId !== params.localId));
        return;
      }
      setUploadQueue((prev) =>
        prev.map((q) =>
          q.localId === params.localId
            ? { ...q, status: 'error', errorMsg: translateUploadError(msg) }
            : q
        )
      );
    }
  };

  const handleMultiFileUpload = async (
    docType: string,
    fileList: FileList | null,
    replaceAttachmentId?: string
  ) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    const files = replaceAttachmentId ? [fileList[0]] : Array.from(fileList);
    const { personId, personLabel } = resolvePersonForDoc(docType);

    let projectedExtraBytes = 0;
    let projectedCount = attachments.length + uploadQueue.length - (replaceAttachmentId ? 1 : 0);

    for (const file of files) {
      if (projectedCount >= uploadLimits.maxDocumentsPerRequest) {
        setErrorMsg(translateUploadError('MAX_DOCUMENTS_EXCEEDED'));
        break;
      }

      try {
        const checkPool = attachments.filter((a) => a.id !== replaceAttachmentId);
        const { detectedMime } = await validateRegistrationFileBeforeUpload(
          file,
          checkPool,
          globalConfig,
          projectedExtraBytes
        );
        projectedExtraBytes += file.size;
        projectedCount += 1;

        const localId = generateId('upl');
        setUploadQueue((prev) => [
          ...prev,
          {
            localId,
            docType,
            fileName: file.name,
            progress: 0,
            status: 'uploading',
            file,
            personId,
            personLabel,
          },
        ]);

        void launchSingleFileUpload({
          localId,
          docType,
          file,
          detectedMime,
          personId,
          personLabel,
          replaceAttachmentId,
        });
      } catch (err: any) {
        setErrorMsg(translateUploadError(err?.message));
      }
    }
  };

  const handleRemoveAttachment = async (att: RegistrationAttachment) => {
    setAttachments((prev) => prev.filter((x) => x.id !== att.id));
    await deleteRegistrationAttachmentFromStorage(att.storagePath);
  };

  const handleOpenPreview = async (att: RegistrationAttachment) => {
    const cachedUrl = localPreviewUrlsRef.current.get(att.id);
    if (cachedUrl) {
      setPreviewModal({ att, url: cachedUrl });
      return;
    }
    try {
      const url = await getRegistrationAttachmentUrl(att.storagePath);
      setPreviewModal({ att, url });
    } catch {
      setErrorMsg(
        isFr ? 'Impossible de charger l’aperçu de ce fichier.' : 'Unable to preview this file.'
      );
    }
  };

  const addChildRow = () => {
    setParentForm((prev) => ({
      ...prev,
      children: [
        ...prev.children,
        {
          id: generateId('chd'),
          firstName: '',
          lastName: '',
          birthDate: '',
          schoolName: '',
          className: '',
          academicYear: '2025-2026',
          relationshipType: 'parent',
        },
      ],
    }));
  };

  const updateChildRow = (
    idx: number,
    patch: Partial<RegistrationChildInput>
  ) => {
    setParentForm((prev) => ({
      ...prev,
      children: prev.children.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
  };

  const removeChildRow = (idx: number) => {
    setParentForm((prev) => ({
      ...prev,
      children:
        prev.children.length > 1
          ? prev.children.filter((_, i) => i !== idx)
          : prev.children,
    }));
  };

  const validateStep2 = (): boolean => {
    setErrorMsg(null);
    if (profileType === 'student') {
      if (
        !studentForm.firstName.trim() ||
        !studentForm.lastName.trim() ||
        !studentForm.birthDate ||
        !studentForm.phone.trim() ||
        !studentForm.schoolName.trim() ||
        !studentForm.classOrLevel.trim()
      ) {
        setErrorMsg(
          isFr
            ? 'Veuillez remplir tous les champs obligatoires de l’élève.'
            : 'Please complete all required student fields.'
        );
        return false;
      }
      if (
        studentIsMinor &&
        (!studentForm.legalGuardianName?.trim() ||
          !studentForm.legalGuardianEmail?.trim() ||
          !studentForm.legalGuardianPhone?.trim())
      ) {
        setErrorMsg(
          isFr
            ? 'Pour un élève mineur, les coordonnées complètes du responsable légal sont obligatoires.'
            : 'For a minor student, full legal guardian contact details are required.'
        );
        return false;
      }
    } else if (profileType === 'parent') {
      if (
        !parentForm.firstName.trim() ||
        !parentForm.lastName.trim() ||
        !parentForm.phone.trim() ||
        !parentForm.address.trim()
      ) {
        setErrorMsg(
          isFr
            ? 'Veuillez remplir vos informations personnelles de responsable légal.'
            : 'Please complete your personal parent/guardian information.'
        );
        return false;
      }
      const invalidChild = parentForm.children.some(
        (c) =>
          !c.firstName.trim() ||
          !c.lastName.trim() ||
          !c.birthDate ||
          !c.schoolName.trim() ||
          !c.className.trim()
      );
      if (invalidChild || parentForm.children.length === 0) {
        setErrorMsg(
          isFr
            ? 'Chaque enfant ajouté doit inclure identité, date de naissance, établissement et classe.'
            : 'Every listed child must include identity, birth date, school, and class.'
        );
        return false;
      }
    } else {
      if (
        !schoolForm.officialName.trim() ||
        !schoolForm.educationLevel.trim() ||
        !schoolForm.address.trim() ||
        !schoolForm.city.trim() ||
        !schoolForm.country.trim() ||
        !schoolForm.phone.trim() ||
        !schoolForm.professionalEmail.trim() ||
        !schoolForm.legalRepresentativeName.trim()
      ) {
        setErrorMsg(
          isFr
            ? 'Veuillez compléter toutes les informations institutionnelles de l’établissement.'
            : 'Please complete all institutional details for the school.'
        );
        return false;
      }
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!user.emailVerified) {
      setErrorMsg(
        isFr
          ? 'Votre adresse e-mail doit être vérifiée avant de soumettre.'
          : 'Your email address must be verified before submission.'
      );
      return;
    }

    const missingRequired = docRequirements.requiredDocTypes.filter(
      (docType) => !attachments.some((a) => a.documentType === docType)
    );
    if (missingRequired.length > 0) {
      setErrorMsg(
        isFr
          ? `Pièce(s) obligatoire(s) manquante(s) : ${missingRequired
              .map((d) => DOC_TYPE_LABELS[d]?.fr || d)
              .join(', ')}`
          : `Missing required document(s): ${missingRequired
              .map((d) => DOC_TYPE_LABELS[d]?.en || d)
              .join(', ')}`
      );
      return;
    }

    if (!termsAccepted) {
      setErrorMsg(
        isFr
          ? 'Veuillez accepter les conditions d’utilisation TRIMO pour soumettre la demande.'
          : 'Please accept TRIMO Terms of Service to submit your application.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const normalizedStudentPayload =
        profileType === 'student'
          ? { ...studentForm, isMinor: studentIsMinor }
          : null;
      const normalizedParentPayload =
        profileType === 'parent'
          ? {
              ...parentForm,
              familyName:
                parentForm.familyName.trim() || `Famille ${parentForm.lastName.trim()}`,
            }
          : null;
      const normalizedSchoolPayload =
        profileType === 'school' ? schoolForm : null;

      if (existingRequestToComplete) {
        await resubmitRegistrationAdditionalInfo({
          request: existingRequestToComplete,
          applicantUid: user.uid,
          applicantEmail: user.email || '',
          studentPayload: normalizedStudentPayload,
          parentPayload: normalizedParentPayload,
          schoolPayload: normalizedSchoolPayload,
          attachments,
        });
        onSubmitted({
          ...existingRequestToComplete,
          status: 'PENDING',
          studentPayload: normalizedStudentPayload,
          parentPayload: normalizedParentPayload,
          schoolPayload: normalizedSchoolPayload,
          attachments,
        });
      } else {
        const created = await submitRegistrationRequest({
          requestId,
          applicantUid: user.uid,
          applicantEmail: user.email || '',
          profileType,
          studentPayload: normalizedStudentPayload,
          parentPayload: normalizedParentPayload,
          schoolPayload: normalizedSchoolPayload,
          attachments,
        });
        onSubmitted(created);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isFr
            ? 'Erreur lors de la soumission du dossier.'
            : 'Failed to submit registration request.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-5 sm:py-6 px-3.5 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-5 sm:space-y-6">
        {/* Top bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Logo size="sm" className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400 truncate">
                {isCompletionMode
                  ? isFr
                    ? 'Complément de dossier'
                    : 'Application Completion'
                  : isFr
                    ? 'Préinscription sécurisée'
                    : 'Secure Pre-Registration'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user.email} ·{' '}
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                  {isFr ? 'E-mail vérifié' : 'Verified email'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <PWAInstallButton language={language} compactOnMobile />
            {onCancelComplete && (
              <button
                type="button"
                onClick={onCancelComplete}
                className="px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {isFr ? 'Retour au suivi' : 'Back to status'}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleLanguage}
              className="px-2.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {language.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="px-2.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {theme === 'dark' ? 'Clair' : 'Sombre'}
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LogOut className="w-3.5 h-3.5" />
              {isFr ? 'Déconnexion' : 'Sign out'}
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          {[
            { num: 1, label: isFr ? '1. Profil' : '1. Profile' },
            { num: 2, label: isFr ? '2. Informations' : '2. Details' },
            { num: 3, label: isFr ? '3. Justificatifs & Envoi' : '3. Documents & Submit' },
          ].map((s) => (
            <div
              key={s.num}
              className={`rounded-lg border px-2 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold text-center sm:text-left leading-tight transition-colors ${
                step === s.num
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : step > s.num
                    ? 'border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-400'
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        {existingRequestToComplete?.additionalInfoPrompt && (
          <div className="rounded-xl border border-amber-400/50 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm">
            <div className="font-semibold text-amber-800 dark:text-amber-300">
              {isFr
                ? 'Demande de complément de l’administration :'
                : 'Administrative request for additional details:'}
            </div>
            <p className="text-amber-900 dark:text-amber-200 mt-1">
              {existingRequestToComplete.additionalInfoPrompt}
            </p>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-400/50 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-8 space-y-5 sm:space-y-6"
        >
          {/* STEP 1: PROFILE CHOICE */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-bold">
                  {isFr
                    ? 'Quel espace souhaitez-vous rejoindre ?'
                    : 'Which TRIMO space are you applying for?'}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {isFr
                    ? 'Tous les nouveaux comptes et établissements font l’objet d’une vérification administrative avant activation.'
                    : 'Every new account or institution undergoes administrative verification before activation.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(
                  [
                    {
                      type: 'student' as const,
                      title: 'TRIMO ÉLÈVE',
                      desc: isFr
                        ? 'Élève autonome ou rattaché à une famille / un établissement.'
                        : 'Autonomous student or affiliated with a parent or school.',
                      icon: GraduationCap,
                    },
                    {
                      type: 'parent' as const,
                      title: 'TRIMO PARENT',
                      desc: isFr
                        ? 'Parent ou tuteur légal inscrivant un ou plusieurs enfants.'
                        : 'Parent or legal guardian registering one or more children.',
                      icon: Users,
                    },
                    {
                      type: 'school' as const,
                      title: 'TRIMO ÉCOLE',
                      desc: isFr
                        ? 'Établissement scolaire, lycée, université ou centre de formation.'
                        : 'Primary/secondary school, university, or training institute.',
                      icon: Building2,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = profileType === item.type;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      disabled={isCompletionMode}
                      onClick={() => setProfileType(item.type)}
                      className={`text-left p-5 rounded-xl border transition-colors flex flex-col gap-3 ${
                        active
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-bold text-sm">{item.title}</div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                >
                  {isFr ? 'Continuer' : 'Continue'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: PROFILE INFORMATION FORM */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">
                  {profileType === 'student'
                    ? isFr
                      ? 'Dossier d’inscription Élève'
                      : 'Student Registration Details'
                    : profileType === 'parent'
                      ? isFr
                        ? 'Dossier d’inscription Parent & Enfants'
                        : 'Parent & Children Details'
                      : isFr
                        ? 'Dossier d’inscription Établissement'
                        : 'Institution Registration Details'}
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  {requestId}
                </span>
              </div>

              {profileType === 'student' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Prénom(s) *' : 'First name(s) *'}
                      </label>
                      <input
                        required
                        value={studentForm.firstName}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, firstName: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Nom de famille *' : 'Last name *'}
                      </label>
                      <input
                        required
                        value={studentForm.lastName}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, lastName: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Date de naissance *' : 'Date of birth *'}
                      </label>
                      <input
                        type="date"
                        required
                        value={studentForm.birthDate}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, birthDate: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Téléphone *' : 'Phone number *'}
                      </label>
                      <input
                        required
                        value={studentForm.phone}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, phone: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Établissement *' : 'School / University *'}
                      </label>
                      <input
                        required
                        value={studentForm.schoolName}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, schoolName: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Classe ou niveau *' : 'Class / Level *'}
                      </label>
                      <input
                        required
                        placeholder={isFr ? 'Ex: Terminale S, Licence 2 Info...' : 'e.g. Grade 12, BSc Year 2...'}
                        value={studentForm.classOrLevel}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, classOrLevel: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Année scolaire *' : 'Academic year *'}
                      </label>
                      <input
                        required
                        value={studentForm.academicYear}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, academicYear: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Statut d’affiliation *' : 'Affiliation mode *'}
                      </label>
                      <select
                        value={studentForm.affiliationMode}
                        onChange={(e) =>
                          setStudentForm({
                            ...studentForm,
                            affiliationMode: e.target.value as StudentRegistrationPayload['affiliationMode'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        <option value="autonomous">
                          {isFr ? 'Élève autonome' : 'Autonomous student'}
                        </option>
                        <option value="attach_parent">
                          {isFr ? 'Rattaché à un parent existant' : 'Attached to an existing parent'}
                        </option>
                        <option value="attach_school">
                          {isFr ? 'Rattaché à un établissement existant' : 'Attached to an existing school'}
                        </option>
                      </select>
                    </div>
                  </div>

                  {studentForm.affiliationMode !== 'autonomous' && (
                    <div className="text-sm">
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr
                          ? 'Code d’invitation ou référence parent/école (optionnel)'
                          : 'Invitation code or parent/school reference (optional)'}
                      </label>
                      <input
                        value={studentForm.inviteCodeHint || ''}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, inviteCodeHint: e.target.value })
                        }
                        placeholder="TRIMO-XXXX-XXXX"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                      />
                    </div>
                  )}

                  {studentIsMinor && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
                      <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        {isFr
                          ? 'Élève mineur détecté — Parcours responsable légal obligatoire'
                          : 'Minor student detected — Legal guardian information required'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                        <input
                          required
                          placeholder={isFr ? 'Nom du responsable légal *' : 'Guardian full name *'}
                          value={studentForm.legalGuardianName || ''}
                          onChange={(e) =>
                            setStudentForm({ ...studentForm, legalGuardianName: e.target.value })
                          }
                          className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900"
                        />
                        <input
                          required
                          type="email"
                          placeholder={isFr ? 'E-mail du responsable *' : 'Guardian email *'}
                          value={studentForm.legalGuardianEmail || ''}
                          onChange={(e) =>
                            setStudentForm({ ...studentForm, legalGuardianEmail: e.target.value })
                          }
                          className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900"
                        />
                        <input
                          required
                          placeholder={isFr ? 'Téléphone du responsable *' : 'Guardian phone *'}
                          value={studentForm.legalGuardianPhone || ''}
                          onChange={(e) =>
                            setStudentForm({ ...studentForm, legalGuardianPhone: e.target.value })
                          }
                          className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {profileType === 'parent' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Prénom(s) du parent *' : 'Parent first name(s) *'}
                      </label>
                      <input
                        required
                        value={parentForm.firstName}
                        onChange={(e) =>
                          setParentForm({ ...parentForm, firstName: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Nom de famille *' : 'Last name *'}
                      </label>
                      <input
                        required
                        value={parentForm.lastName}
                        onChange={(e) =>
                          setParentForm({ ...parentForm, lastName: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Téléphone *' : 'Phone *'}
                      </label>
                      <input
                        required
                        value={parentForm.phone}
                        onChange={(e) =>
                          setParentForm({ ...parentForm, phone: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {isFr ? 'Adresse postale complète *' : 'Full home address *'}
                      </label>
                      <input
                        required
                        value={parentForm.address}
                        onChange={(e) =>
                          setParentForm({ ...parentForm, address: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold">
                        {isFr
                          ? `Enfants concernés (${parentForm.children.length})`
                          : `Children (${parentForm.children.length})`}
                      </h3>
                      <button
                        type="button"
                        onClick={addChildRow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {isFr ? 'Ajouter un enfant' : 'Add child'}
                      </button>
                    </div>

                    {parentForm.children.map((child, idx) => (
                      <div
                        key={child.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/70 dark:bg-slate-950/40"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-500">
                            {isFr ? `Enfant #${idx + 1}` : `Child #${idx + 1}`}
                          </span>
                          {parentForm.children.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeChildRow(idx)}
                              className="text-rose-600 hover:text-rose-700 text-xs inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {isFr ? 'Retirer' : 'Remove'}
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                          <input
                            required
                            placeholder={isFr ? 'Prénom *' : 'First name *'}
                            value={child.firstName}
                            onChange={(e) =>
                              updateChildRow(idx, { firstName: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <input
                            required
                            placeholder={isFr ? 'Nom *' : 'Last name *'}
                            value={child.lastName}
                            onChange={(e) =>
                              updateChildRow(idx, { lastName: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <input
                            required
                            type="date"
                            value={child.birthDate}
                            onChange={(e) =>
                              updateChildRow(idx, { birthDate: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <input
                            required
                            placeholder={isFr ? 'Établissement scolaire *' : 'School name *'}
                            value={child.schoolName}
                            onChange={(e) =>
                              updateChildRow(idx, { schoolName: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <input
                            required
                            placeholder={isFr ? 'Classe *' : 'Class / Grade *'}
                            value={child.className}
                            onChange={(e) =>
                              updateChildRow(idx, { className: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <select
                            value={child.relationshipType}
                            onChange={(e) =>
                              updateChildRow(idx, {
                                relationshipType: e.target.value as RegistrationChildInput['relationshipType'],
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            <option value="parent">{isFr ? 'Parent' : 'Parent'}</option>
                            <option value="legal_guardian">
                              {isFr ? 'Tuteur légal' : 'Legal guardian'}
                            </option>
                            <option value="other">{isFr ? 'Autre' : 'Other'}</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {profileType === 'school' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Nom officiel de l’établissement *' : 'Official institution name *'}
                    </label>
                    <input
                      required
                      value={schoolForm.officialName}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, officialName: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Type d’établissement *' : 'Institution type *'}
                    </label>
                    <select
                      value={schoolForm.schoolType}
                      onChange={(e) =>
                        setSchoolForm({
                          ...schoolForm,
                          schoolType: e.target.value as SchoolRegistrationPayload['schoolType'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="primary">{isFr ? 'École primaire' : 'Primary school'}</option>
                      <option value="middle_school">{isFr ? 'Collège' : 'Middle school'}</option>
                      <option value="high_school">{isFr ? 'Lycée' : 'High school'}</option>
                      <option value="university">{isFr ? 'Université / Grande École' : 'University / College'}</option>
                      <option value="training_institute">{isFr ? 'Institut de formation' : 'Training institute'}</option>
                      <option value="other">{isFr ? 'Autre' : 'Other'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Niveau d’enseignement *' : 'Education level *'}
                    </label>
                    <input
                      required
                      placeholder={isFr ? 'Ex: Secondaire, Licence-Master...' : 'e.g. Secondary, Bachelor-Master'}
                      value={schoolForm.educationLevel}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, educationLevel: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Adresse *' : 'Street address *'}
                    </label>
                    <input
                      required
                      value={schoolForm.address}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, address: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Ville *' : 'City *'}
                    </label>
                    <input
                      required
                      value={schoolForm.city}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, city: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Pays (code ISO ou nom) *' : 'Country (ISO code or name) *'}
                    </label>
                    <input
                      required
                      value={schoolForm.country}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, country: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Téléphone officiel *' : 'Official phone *'}
                    </label>
                    <input
                      required
                      value={schoolForm.phone}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, phone: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'E-mail professionnel *' : 'Professional email *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={schoolForm.professionalEmail}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, professionalEmail: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Responsable légal *' : 'Legal representative *'}
                    </label>
                    <input
                      required
                      value={schoolForm.legalRepresentativeName}
                      onChange={(e) =>
                        setSchoolForm({
                          ...schoolForm,
                          legalRepresentativeName: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Nombre approximatif d’élèves *' : 'Approx. student count *'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={schoolForm.estimatedStudentCount}
                      onChange={(e) =>
                        setSchoolForm({
                          ...schoolForm,
                          estimatedStudentCount: Number(e.target.value) || 1,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Code officiel (optionnel)' : 'Official school code (optional)'}
                    </label>
                    <input
                      value={schoolForm.officialSchoolCode || ''}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, officialSchoolCode: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Année scolaire en cours *' : 'Current academic year *'}
                    </label>
                    <input
                      required
                      value={schoolForm.academicYear}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, academicYear: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-3">
                {!isCompletionMode ? (
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
                  >
                    {isFr ? 'Précédent' : 'Previous'}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (validateStep2()) setStep(3);
                  }}
                  className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                >
                  {isFr ? 'Étape suivante : Justificatifs' : 'Next: Supporting Documents'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: MULTI-DOCUMENT RESUMABLE UPLOADER & TERMS */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold">
                    {isFr ? 'Pièces justificatives obligatoires et complémentaires' : 'Required & Supporting Documents'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isFr
                      ? `Formats acceptés : PDF, JPG, PNG, WEBP, HEIC/HEIF · Max ${uploadLimits.maxDocumentSizeMB} Mo/fichier · ${uploadLimits.maxTotalSizeMB} Mo total · ${uploadLimits.maxDocumentsPerRequest} documents max.`
                      : `Accepted formats: PDF, JPG, PNG, WEBP, HEIC/HEIF · Max ${uploadLimits.maxDocumentSizeMB} MB/file · ${uploadLimits.maxTotalSizeMB} MB total · ${uploadLimits.maxDocumentsPerRequest} files max.`}
                  </p>
                </div>

                {/* Cumulative Dossier Usage */}
                <div className="sm:w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-3 space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span>{isFr ? 'Volume du dossier' : 'Dossier usage'}</span>
                    <span className="tabular-nums">
                      {(totalUploadedBytes / (1024 * 1024)).toFixed(1)} / {uploadLimits.maxTotalSizeMB} Mo ·{' '}
                      {attachments.length}/{uploadLimits.maxDocumentsPerRequest}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((totalUploadedBytes / uploadLimits.maxTotalSizeBytes) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Client-side image compression option */}
              <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/30 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compressImages}
                  onChange={(e) => setCompressImages(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>
                  {isFr
                    ? 'Optimiser automatiquement les photos volumineuses avant l’envoi (PDF et HEIC conservés intacts)'
                    : 'Automatically optimize large photos before upload (PDF & HEIC remain untouched)'}
                </span>
              </label>

              {/* Active upload queue with progress + Pause / Resume / Cancel / Retry */}
              {uploadQueue.length > 0 && (
                <div className="space-y-2">
                  {uploadQueue.map((item) => (
                    <div
                      key={item.localId}
                      className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold truncate block">{item.fileName}</span>
                          {item.personLabel && (
                            <span className="text-[11px] text-slate-500">{item.personLabel}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono font-bold tabular-nums">{item.progress}%</span>
                          {item.status === 'uploading' && item.controller && (
                            <button
                              type="button"
                              onClick={() => {
                                item.controller?.pause();
                                setUploadQueue((prev) =>
                                  prev.map((q) =>
                                    q.localId === item.localId ? { ...q, status: 'paused' } : q
                                  )
                                );
                              }}
                              className="p-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800"
                              title={isFr ? 'Pause' : 'Pause'}
                            >
                              <Pause className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {item.status === 'paused' && item.controller && (
                            <button
                              type="button"
                              onClick={() => {
                                item.controller?.resume();
                                setUploadQueue((prev) =>
                                  prev.map((q) =>
                                    q.localId === item.localId ? { ...q, status: 'uploading' } : q
                                  )
                                );
                              }}
                              className="p-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800"
                              title={isFr ? 'Reprendre' : 'Resume'}
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {item.status === 'error' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const { detectedMime } = await validateRegistrationFileBeforeUpload(
                                    item.file,
                                    attachments,
                                    globalConfig
                                  );
                                  setUploadQueue((prev) =>
                                    prev.map((q) =>
                                      q.localId === item.localId
                                        ? { ...q, status: 'uploading', errorMsg: undefined, progress: 0 }
                                        : q
                                    )
                                  );
                                  void launchSingleFileUpload({
                                    localId: item.localId,
                                    docType: item.docType,
                                    file: item.file,
                                    detectedMime,
                                    personId: item.personId || null,
                                    personLabel: item.personLabel || null,
                                  });
                                } catch (e: any) {
                                  setErrorMsg(translateUploadError(e?.message));
                                }
                              }}
                              className="p-1 rounded border border-amber-300 text-amber-700 hover:bg-amber-100"
                              title={isFr ? 'Réessayer' : 'Retry'}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              item.controller?.cancel();
                              setUploadQueue((prev) => prev.filter((q) => q.localId !== item.localId));
                            }}
                            className="p-1 rounded border border-rose-300 text-rose-600 hover:bg-rose-100"
                            title={isFr ? 'Annuler' : 'Cancel'}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-blue-200 dark:bg-blue-900 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            item.status === 'error'
                              ? 'bg-rose-600'
                              : item.status === 'paused'
                                ? 'bg-amber-500'
                                : 'bg-blue-600'
                          }`}
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                      {item.errorMsg && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">{item.errorMsg}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-3">
                {[
                  ...docRequirements.requiredDocTypes.map((d) => ({ docType: d, required: true })),
                  ...docRequirements.optionalDocTypes.map((d) => ({ docType: d, required: false })),
                ].map(({ docType, required }) => {
                  const uploadedForType = attachments.filter((a) => a.documentType === docType);
                  const label = DOC_TYPE_LABELS[docType]?.[language] || docType;
                  const queueForType = uploadQueue.some((q) => q.docType === docType && q.status === 'uploading');
                  const defaultPersonId =
                    docType === 'student_card' || docType === 'enrollment_certificate'
                      ? parentForm.children[0]?.id || 'parent'
                      : 'parent';

                  return (
                    <div
                      key={docType}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            <span>{label}</span>
                            {required && (
                              <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                * {isFr ? 'Obligatoire' : 'Required'}
                              </span>
                            )}
                          </div>
                          {uploadedForType.length === 0 && (
                            <p className="text-xs text-slate-400 mt-0.5">
                              {isFr ? 'Aucun fichier joint pour le moment.' : 'No file attached yet.'}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          {profileType === 'parent' && personOptions.length > 0 && (
                            <select
                              value={selectedPersonByDocType[docType] || defaultPersonId}
                              onChange={(e) =>
                                setSelectedPersonByDocType((prev) => ({
                                  ...prev,
                                  [docType]: e.target.value,
                                }))
                              }
                              className="max-w-full min-w-0 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                              aria-label={isFr ? 'Personne concernée' : 'Target person'}
                            >
                              {personOptions.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}

                          <label className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer">
                            {queueForType ? (
                              <Upload className="w-4 h-4 animate-bounce text-blue-600 shrink-0" />
                            ) : (
                              <FileUp className="w-4 h-4 text-blue-600 shrink-0" />
                            )}
                            <span>
                              {isFr ? 'Ajouter un ou plusieurs fichiers' : 'Add file(s)'}
                            </span>
                            <input
                              type="file"
                              multiple
                              accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
                              onChange={(e) => {
                                void handleMultiFileUpload(docType, e.target.files);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>

                      {uploadedForType.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                          {uploadedForType.map((att) => (
                            <div
                              key={att.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-950/40 px-3 py-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span className="font-medium truncate max-w-[160px] sm:max-w-[240px]">{att.fileName}</span>
                                <span className="text-slate-400 tabular-nums">
                                  ({att.sizeBytes >= 1024 * 1024
                                    ? `${(att.sizeBytes / (1024 * 1024)).toFixed(2)} Mo`
                                    : `${Math.round(att.sizeBytes / 1024)} Ko`})
                                </span>
                                {att.personLabel && (
                                  <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-medium">
                                    {att.personLabel}
                                  </span>
                                )}
                                {att.isCompressed && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                                    {isFr ? 'Optimisé' : 'Compressed'}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenPreview(att)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 font-semibold"
                                >
                                  <Eye className="w-3 h-3" />
                                  {isFr ? 'Aperçu' : 'Preview'}
                                </button>
                                <label className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 font-semibold cursor-pointer">
                                  <RefreshCw className="w-3 h-3" />
                                  <span>{isFr ? 'Remplacer' : 'Replace'}</span>
                                  <input
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
                                    onChange={(e) => {
                                      void handleMultiFileUpload(docType, e.target.files, att.id);
                                      e.target.value = '';
                                    }}
                                    className="hidden"
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveAttachment(att)}
                                  className="text-rose-600 hover:underline font-semibold"
                                >
                                  {isFr ? 'Supprimer' : 'Delete'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-blue-600"
                />
                <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isFr
                    ? 'Je certifie l’exactitude des informations transmises et j’accepte les Conditions Générales d’Utilisation ainsi que la vérification administrative de mon dossier par l’équipe TRIMO.'
                    : 'I certify the accuracy of the submitted details and accept TRIMO Terms of Service and administrative verification of my application.'}
                </span>
              </label>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
                >
                  {isFr ? 'Précédent' : 'Previous'}
                </button>
                <button
                  type="submit"
                  disabled={submitting || hasActiveUploads}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submitting
                    ? isFr
                      ? 'Envoi sécurisé...'
                      : 'Submitting...'
                    : isCompletionMode
                      ? isFr
                        ? 'Renvoyer le dossier complété'
                        : 'Resubmit Updated Application'
                      : isFr
                        ? 'Soumettre ma demande'
                        : 'Submit Registration Request'}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* In-Page Attachment Preview Modal (zero window.open) */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="text-sm font-bold truncate">{previewModal.att.fileName}</div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={isFr ? 'Fermer' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
              {previewModal.att.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewModal.att.fileName}
                  src={previewModal.url}
                  className="w-full h-[70vh] rounded border border-slate-300 dark:border-slate-700 bg-white"
                />
              ) : previewModal.att.mimeType === 'image/heic' || previewModal.att.mimeType === 'image/heif' ? (
                <div className="text-center space-y-3 p-6 text-xs text-slate-600 dark:text-slate-300">
                  <p>
                    {isFr
                      ? 'Aperçu direct HEIC/HEIF non supporté par certains navigateurs. Le fichier a bien été vérifié et téléversé.'
                      : 'Direct HEIC/HEIF browser preview may be unsupported. The file is verified and uploaded.'}
                  </p>
                  <a
                    href={previewModal.url}
                    download={previewModal.att.fileName}
                    className="inline-block px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                  >
                    {isFr ? 'Télécharger le fichier' : 'Download file'}
                  </a>
                </div>
              ) : (
                <img
                  src={previewModal.url}
                  alt={previewModal.att.fileName}
                  className="max-w-full max-h-[70vh] object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RegistrationWizard;
