export type EvaluationType =
  | 'Control'
  | 'Homework'
  | 'Quiz'
  | 'Project'
  | 'Oral'
  | 'Presentation'
  | 'ContinuousControl'
  | 'Lab'
  | 'Midterm'
  | 'Final'
  | 'Practical'
  | 'Retake'
  | 'Custom';

export type Language = 'en' | 'fr';
export type Theme = 'light' | 'dark';
export type ThemePreference = 'light' | 'dark' | 'system';
export type ConsentStatus = 'pending' | 'granted' | 'denied';

export type WorkspaceSpace = 'student' | 'family' | 'school';
export type ManagementOwnerType = 'student' | 'family' | 'school';
export type SchoolRole = 'school_admin' | 'staff' | 'teacher';
export type FamilyRole = 'parent_owner' | 'co_parent' | 'parent_reader';
export type AccessMode = 'manage' | 'read_only';
export type InvitationTargetType =
  | 'school_parent'
  | 'school_student'
  | 'family_student'
  | 'school_staff'
  | 'family_parent'
  | 'student_parent';
export type InvitationRole =
  | 'school_admin'
  | 'staff'
  | 'teacher'
  | 'parent_affiliated'
  | 'student_affiliated'
  | 'parent_owner'
  | 'co_parent'
  | 'parent_reader';

export type PlatformRole = 'root_owner' | 'platform_admin' | 'platform_support';
export type PlatformPermission =
  | 'view_schools'
  | 'manage_schools'
  | 'view_users'
  | 'manage_users'
  | 'view_statistics'
  | 'manage_support'
  | 'manage_announcements'
  | 'manage_global_settings';

export type AccountStatus = 'active' | 'suspended' | 'pending_validation' | 'rejected';
export type SchoolStatus = 'pending_approval' | 'active' | 'suspended' | 'rejected' | 'archived';

// =============================================================================
// PARTIE 1 — PRÉINSCRIPTIONS & VALIDATION ADMINISTRATIVE
// =============================================================================
export type RegistrationProfileType = 'student' | 'parent' | 'school';
export type RegistrationStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFO_REQUIRED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

export interface RegistrationAttachment {
  id: string;
  documentType: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  uploadedAt: string;
  uploadedByUid: string;
  personId?: string | null;
  personLabel?: string | null;
  isCompressed?: boolean;
  originalSizeBytes?: number | null;
  isTemporary?: boolean;
}

export interface RegistrationDecisionEntry {
  id: string;
  action: 'submitted' | 'under_review' | 'additional_info_requested' | 'resubmitted' | 'approved' | 'rejected' | 'expired';
  fromStatus: RegistrationStatus | null;
  toStatus: RegistrationStatus;
  actorUid: string;
  actorName: string;
  comment?: string | null;
  reason?: string | null;
  createdAt: string;
}

export interface RegistrationChildInput {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  schoolName: string;
  className: string;
  academicYear: string;
  relationshipType: 'parent' | 'legal_guardian' | 'other';
}

export interface StudentRegistrationPayload {
  firstName: string;
  lastName: string;
  birthDate: string;
  isMinor: boolean;
  email: string;
  phone: string;
  schoolName: string;
  classOrLevel: string;
  academicYear: string;
  affiliationMode: 'autonomous' | 'attach_parent' | 'attach_school';
  targetSchoolId?: string | null;
  inviteCodeHint?: string | null;
  legalGuardianName?: string | null;
  legalGuardianEmail?: string | null;
  legalGuardianPhone?: string | null;
}

export interface ParentRegistrationPayload {
  firstName: string;
  lastName: string;
  birthDate?: string | null;
  email: string;
  phone: string;
  address: string;
  familyName: string;
  children: RegistrationChildInput[];
}

export interface SchoolRegistrationPayload {
  officialName: string;
  schoolType: 'primary' | 'middle_school' | 'high_school' | 'university' | 'training_institute' | 'other';
  educationLevel: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  professionalEmail: string;
  legalRepresentativeName: string;
  legalRepresentativeRole: string;
  estimatedStudentCount: number;
  officialSchoolCode?: string | null;
  academicYear: string;
}

export interface RegistrationRequest {
  id: string;
  referenceCode: string;
  applicantUid: string;
  applicantEmail: string;
  emailVerified: boolean;
  profileType: RegistrationProfileType;
  status: RegistrationStatus;
  termsAccepted: boolean;
  termsAcceptedAt: string;
  studentPayload?: StudentRegistrationPayload | null;
  parentPayload?: ParentRegistrationPayload | null;
  schoolPayload?: SchoolRegistrationPayload | null;
  attachments: RegistrationAttachment[];
  adminComments: Array<{
    id: string;
    authorUid: string;
    authorName: string;
    message: string;
    createdAt: string;
  }>;
  decisionHistory: RegistrationDecisionEntry[];
  additionalInfoPrompt?: string | null;
  rejectionReason?: string | null;
  reviewedByUid?: string | null;
  generatedInviteCode?: string | null;
  activatedResources?: {
    accountUid: string;
    schoolId?: string | null;
    familyId?: string | null;
    profileIds?: string[];
  } | null;
  expiresAt?: string | null;
  createdAt?: any;
  updatedAt?: any;
}

export interface RegistrationDocumentRule {
  id: string;
  schoolType: SchoolRegistrationPayload['schoolType'] | 'all';
  country: string; // e.g. 'FR', 'CI', 'SN', 'MA', 'ALL'
  requiredDocTypes: string[];
  optionalDocTypes: string[];
}

export interface PlatformNotification {
  id: string;
  recipientUid: string;
  recipientEmail?: string | null;
  type:
    | 'registration_submitted'
    | 'registration_under_review'
    | 'additional_info_required'
    | 'registration_approved'
    | 'registration_rejected'
    | 'account_activated'
    | 'invitation_received'
    | 'exam_reminder'
    | 'system';
  title: string;
  body: string;
  read: boolean;
  emailDeliveryStatus: 'sent' | 'failed' | 'skipped_unconfigured';
  emailError?: string | null;
  relatedResourceId?: string | null;
  createdAt?: any;
}

// =============================================================================
// PARTIE 2, 3 & 4 — MATIÈRES COMPOSÉES, HISTORIQUE PÉRIODES, PARTIELS & LMD
// =============================================================================
export type SubjectKind = 'simple' | 'composite';
export type PedagogicalMode = 'school_classic' | 'university_lmd' | 'mixed';
export type PeriodRecordMode = 'detailed' | 'summary';
export type PeriodStatus = 'active' | 'completed' | 'upcoming';
export type PeriodSource = 'calculated' | 'manual';
export type PeriodCategory = 'trimester' | 'semester' | 'academic_year' | 'custom';

export type ExamSessionType = 'normal' | 'second_session' | 'retake' | 'exceptional';
export type ExamStatus =
  | 'PLANNED'
  | 'UPCOMING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'RESULT_PENDING'
  | 'GRADE_PUBLISHED'
  | 'CANCELLED'
  | 'POSTPONED';
export type ExamAttendanceStatus =
  | 'present'
  | 'absent_justified'
  | 'absent_unjustified'
  | 'pending_result';
export type ExamCalculationMethod = 'continuous_only' | 'cc_plus_terminal' | 'terminal_only';
export type RetakeRule = 'keep_best' | 'replace_with_retake' | 'cap_at_pass';

export interface SubjectComponent {
  id: string;
  subjectId: string;
  name: string;
  internalCoefficient: number;
  order: number;
  goal?: number;
  color?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface Subject {
  id: string;
  name: string;
  coefficient: number;
  color: string;
  goal: number;
  icon?: string;
  originType?: ManagementOwnerType;
  schoolSubjectId?: string | null;
  // Composite extension (Part 2)
  subjectKind?: SubjectKind;
  // LMD / Exam rule extension (Part 4)
  teachingUnitId?: string | null;
  ecueCredits?: number;
  calculationMethod?: ExamCalculationMethod;
  ccWeightPercent?: number;
  terminalWeightPercent?: number;
  retakeRule?: RetakeRule;
  validationThreshold?: number;
  eliminatoryThreshold?: number | null;
  compensationEnabled?: boolean;
  countUnjustifiedAbsenceAsZero?: boolean;
}

export interface Grade {
  id: string;
  subjectId: string;
  periodId: string;
  name?: string;
  grade?: number;
  maxGrade: number;
  type: EvaluationType;
  customTypeLabel?: string;
  date: string;
  comment?: string;
  bonus?: number;
  isOfficial?: boolean;
  enteredByUid?: string;
  // Composite & Exam extensions
  componentId?: string | null;
  examSessionId?: string | null;
  sessionType?: ExamSessionType;
  attendanceStatus?: ExamAttendanceStatus;
}

export interface Period {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  goal?: number;
  originType?: ManagementOwnerType;
  isArchived?: boolean;
  schoolPeriodId?: string | null;
  // Historical period extensions (Part 3)
  academicYearId?: string | null;
  academicYearLabel?: string | null;
  periodCategory?: PeriodCategory;
  recordMode?: PeriodRecordMode;
  periodAverage?: number | null;
  annualWeight?: number;
  status?: PeriodStatus;
  source?: PeriodSource;
  comment?: string | null;
  manualSummarySnapshot?: {
    periodAverage: number;
    comment?: string | null;
    convertedAt: string;
  } | null;
}

export interface AcademicYearRecord {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  pedagogicalMode: PedagogicalMode;
  createdBy?: string;
  ownerId?: string;
  studentId?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface TeachingUnit {
  id: string;
  name: string;
  code?: string;
  periodId: string;
  academicYearId?: string | null;
  credits: number;
  coefficient: number;
  compensationEnabled: boolean;
  validationThreshold: number;
  eliminatoryThreshold?: number | null;
  ecueSubjectIds: string[];
  createdBy?: string;
  ownerId?: string;
  studentId?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface ExamSession {
  id: string;
  title: string;
  examType: EvaluationType;
  customTypeLabel?: string | null;
  description?: string | null;
  subjectId: string;
  componentId?: string | null;
  teachingUnitId?: string | null;
  periodId: string;
  academicYearId?: string | null;
  schoolId?: string | null;
  date: string;
  startTime: string;
  endTime?: string | null;
  durationMinutes?: number | null;
  room?: string | null;
  additionalInfo?: string | null;
  maxGrade: number;
  gradingScaleLabel?: string | null;
  coefficient: number;
  finalWeightPercent?: number | null;
  targetScore?: number | null;
  sessionType: ExamSessionType;
  status: ExamStatus;
  attendanceStatus: ExamAttendanceStatus;
  linkedGradeId?: string | null;
  originalExamId?: string | null;
  reminderMinutesBefore?: number | null;
  publishedAt?: string | null;
  createdBy?: string;
  ownerId?: string;
  studentId?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface AcademicRegulationRecord {
  id: string;
  scopeType: 'school' | 'profile';
  scopeId: string;
  pedagogicalMode: PedagogicalMode;
  defaultCalculationMethod: ExamCalculationMethod;
  defaultCcWeightPercent: number;
  defaultTerminalWeightPercent: number;
  defaultValidationThreshold: number;
  defaultEliminatoryThreshold?: number | null;
  compensationEnabled: boolean;
  defaultRetakeRule: RetakeRule;
  countUnjustifiedAbsenceAsZero: boolean;
  updatedBy?: string;
  updatedAt?: any;
}

export interface Simulation {
  id: string;
  ownerUid: string;
  subjectId: string;
  periodId: string;
  name: string;
  maxGrade: number;
  type: EvaluationType;
}

export interface AccountProfile {
  uid: string;
  displayName: string;
  preferredLanguage: Language;
  theme: Theme;
  onboardingComplete: boolean;
  hasMigratedLocal: boolean;
  accountStatus?: AccountStatus;
  suspensionReason?: string | null;
  primarySpaceHint?: WorkspaceSpace | null;
  activeRegistrationRequestId?: string | null;
  lastClaimedInviteId?: string | null;
  createdAt?: any;
  updatedAt?: any;
}

export interface AccountPrivatePii {
  email: string;
  phone?: string;
  consentStatus: ConsentStatus;
}

export interface AccountSchoolLink {
  schoolId: string;
  schoolName: string;
  role: SchoolRole;
}

export interface AccountFamilyLink {
  familyId: string;
  familyName: string;
  role: FamilyRole;
}

export interface AcademicProfile {
  id: string;
  firstName: string;
  lastName: string;
  managementOwnerType: ManagementOwnerType;
  managementOwnerId: string;
  studentAccountUid?: string | null;
  schoolId?: string | null;
  classId?: string | null;
  className?: string | null;
  pedagogicalMode?: PedagogicalMode;
  status: 'active' | 'archived';
  createdByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface School {
  id: string;
  name: string;
  academicYear: string;
  ownerUid: string;
  status: SchoolStatus;
  statusReason?: string | null;
  reviewedByUid?: string | null;
  planTier?: 'free' | 'standard' | 'enterprise';
  pedagogicalMode?: PedagogicalMode;
  schoolType?: SchoolRegistrationPayload['schoolType'];
  country?: string | null;
  createdAt?: any;
  updatedAt?: any;
}

export interface SchoolMember {
  uid: string;
  displayName: string;
  role: SchoolRole;
  assignedClassIds: string[];
  status: 'active' | 'suspended';
}

export interface SchoolClass {
  id: string;
  name: string;
  level: string;
  academicYear: string;
}

export interface SchoolPeriodTemplate {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  goal?: number;
}

export interface SchoolSubjectTemplate {
  id: string;
  name: string;
  coefficient: number;
  color: string;
  goal: number;
  icon?: string;
  subjectKind?: SubjectKind;
}

export interface Family {
  id: string;
  name: string;
  primaryParentUid: string;
  status: 'active' | 'archived';
  createdAt?: any;
}

export interface FamilyMember {
  uid: string;
  displayName: string;
  role: FamilyRole;
  status: 'active' | 'revoked';
  claimInviteId?: string | null;
  pendingGrantId?: string | null;
  createdAt?: any;
  updatedAt?: any;
}

export interface FamilyStudentLink {
  id: string;
  parentUid: string;
  profileId: string;
  familyId?: string | null;
  schoolId?: string | null;
  parentLabel?: string | null;
  accessMode: AccessMode;
  claimInviteId?: string | null;
  pendingGrantId?: string | null;
  status: 'active' | 'revoked';
  createdAt?: any;
  updatedAt?: any;
}

export interface FamilySchoolLink {
  id: string;
  schoolId: string;
  profileId: string;
  parentLabel: string;
  parentUid?: string | null;
  claimInviteId?: string | null;
  pendingGrantId?: string | null;
  status: 'pending' | 'active' | 'revoked';
  createdByUid: string;
  createdAt?: any;
}

export interface AccountDirectoryEntry {
  uid: string;
  displayName: string;
  emailHash: string;
  accountStatus: AccountStatus;
  updatedAt?: any;
}

export type PendingEmailGrantStatus = 'pending' | 'activated' | 'revoked';

export interface PendingEmailGrant {
  id: string;
  targetType: InvitationTargetType;
  targetEmail: string;
  emailHash: string;
  schoolId?: string | null;
  schoolName?: string | null;
  familyId?: string | null;
  familyName?: string | null;
  profileId?: string | null;
  profileLabel?: string | null;
  roleToGrant: InvitationRole;
  accessMode?: AccessMode | null;
  relationLabel?: string | null;
  inviterName?: string | null;
  status: PendingEmailGrantStatus;
  activatedByUid?: string | null;
  activatedAt?: any;
  revokedAt?: any;
  createdByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface DirectAccessGrantResult {
  outcome: 'added_immediately' | 'pending_first_login';
  targetEmail: string;
  targetUid?: string;
  targetDisplayName?: string;
  grantId?: string;
}

export interface Invitation {
  id: string;
  targetType: InvitationTargetType;
  schoolId?: string | null;
  schoolName?: string | null;
  familyId?: string | null;
  familyName?: string | null;
  profileId?: string | null;
  profileLabel?: string | null;
  roleToGrant: InvitationRole;
  accessMode?: AccessMode | null;
  relationLabel?: string | null;
  targetEmail?: string | null;
  tokenHash?: string | null;
  inviterName?: string | null;
  status: 'pending' | 'claimed' | 'revoked';
  usedCount: number;
  claimedByUid?: string | null;
  expiresAt: any;
  claimedAt?: any;
  revokedAt?: any;
  replacedByInviteId?: string | null;
  createdByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface InvitationPreview {
  inviteId: string;
  targetType: InvitationTargetType;
  roleToGrant: InvitationRole;
  accessMode?: AccessMode | null;
  relationLabel?: string | null;
  organizationName: string;
  profileLabel: string;
  inviterName: string;
  targetEmail?: string | null;
  expiresAtMs: number;
  schoolId?: string | null;
  familyId?: string | null;
  profileId?: string | null;
  needsAutonomousProfile?: boolean;
}

export interface PlatformAdminRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'platform_admin' | 'platform_support';
  permissions: PlatformPermission[];
  scopeNotes?: string | null;
  status: 'active' | 'revoked';
  assignedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface PlatformGlobalConfig {
  platformName: string;
  tagline: string;
  brandColor: string;
  logoMarkUrl?: string | null;
  availableLanguages: Language[];
  requireSchoolApproval: boolean;
  allowAutonomousRegistration: boolean;
  enableFutureSubscriptionsModule: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  platformVersion: string;
  registrationContactEmail?: string | null;
  registrationDocumentRules?: RegistrationDocumentRule[];
  defaultRetakeRule?: RetakeRule;
  maxDocumentSizeMB?: number;
  maxRegistrationUploadSizeMB?: number;
  allowedDocumentTypes?: string[];
  maxDocumentsPerRequest?: number;
  invitationValidityHours?: number;
  tempDocumentRetentionHours?: number;
  updatedByUid?: string;
  updatedAt?: any;
}

export interface SystemAnnouncement {
  id: string;
  title: string;
  message: string;
  audience: 'all' | 'schools' | 'parents' | 'students';
  severity: 'info' | 'warning' | 'maintenance';
  active: boolean;
  createdByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface SupportTicket {
  id: string;
  authorUid: string;
  authorDisplayName: string;
  authorEmail?: string | null;
  profileContext: 'school' | 'family' | 'student' | 'platform';
  subject: string;
  description: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  assignedToUid?: string | null;
  assignedToName?: string | null;
  createdAt?: any;
  updatedAt?: any;
}

export interface SupportMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: 'user' | 'support' | 'admin';
  body: string;
  createdAt?: any;
}

export interface SupportSession {
  id: string;
  actorUid: string;
  actorName: string;
  targetUid: string;
  targetName: string;
  ticketId?: string | null;
  reason: string;
  mode: 'read_only';
  status: 'active' | 'revoked' | 'expired';
  expiresAt: any;
  revokedAt?: any;
  createdAt?: any;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reason?: string | null;
  result: 'success' | 'denied' | 'error';
  details?: string | null;
  createdAt?: any;
}