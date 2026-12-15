import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  AcademicProfile,
  AcademicRegulationRecord,
  AccountFamilyLink,
  AccountProfile,
  AccountSchoolLink,
  ConsentStatus,
  EvaluationType,
  ExamAttendanceStatus,
  ExamSession,
  FamilyStudentLink,
  Grade,
  Language,
  Period,
  PlatformGlobalConfig,
  PlatformNotification,
  SchoolPeriodTemplate,
  SchoolSubjectTemplate,
  Simulation,
  Subject,
  SubjectComponent,
  SupportSession,
  SystemAnnouncement,
  TeachingUnit,
  Theme,
  ThemePreference,
  WorkspaceSpace,
} from './types';
import DashboardTab from './components/DashboardTab';
import SubjectsTab from './components/SubjectsTab';
import GradesTab from './components/GradesTab';
import PeriodsTab from './components/PeriodsTab';
import ExamsTab from './components/ExamsTab';
import GuideTab from './components/GuideTab';
import ConsentBanner from './components/ConsentBanner';
import AdModal from './components/AdModal';
import Logo from './components/Logo';
import ChronoFlowFAB from './components/ChronoFlowFAB';
import AuthScreen from './components/AuthScreen';
import OnboardingWorkspaceModal from './components/OnboardingWorkspaceModal';
import SpaceSelectionScreen from './components/SpaceSelectionScreen';
import SchoolWorkspace from './components/SchoolWorkspace';
import UserAvatarBadge from './components/UserAvatarTrigger';
import ProfileSettingsWorkspace, {
  ProfileSettingsCategory,
} from './components/profile-settings/ProfileSettingsWorkspace';
import { resolveEffectiveTheme } from './src/domain/profileSettingsHelpers';
import PWAInstallButton from './components/PWAInstallButton';
import OfflineIndicator from './components/OfflineIndicator';
import SuperAdminConsole from './components/superadmin/SuperAdminConsole';
import SupportWidgetModal from './components/SupportWidgetModal';
import { translations } from './translations';
import { auth } from './src/firebase/client';
import {
  computeAnnualAverage,
  computeCalculatedPeriodGoal,
  computeCompositeSubjectGoal,
  computeOverallAverage,
} from './src/domain/academicEngine';
import {
  activatePendingEmailGrantsForUser,
  addExamSessionDoc,
  addGradeDoc,
  addPeriodDoc,
  addSimulationDoc,
  addSubjectComponentDoc,
  addSubjectDoc,
  addTeachingUnitDoc,
  convertSimpleSubjectToComposite,
  convertSummaryPeriodToDetailed,
  deleteExamSessionDoc,
  deleteGradeDoc,
  deletePeriodDoc,
  deleteSimulationDoc,
  deleteSubjectComponentDoc,
  deleteSubjectDoc,
  deleteTeachingUnitDoc,
  ensureAccountDocuments,
  loadAccessibleAcademicProfiles,
  migrateLocalStorageToProfile,
  publishExamResultAtomic,
  readLegacyLocalStorage,
  saveProfileAcademicRegulation,
  subscribeAcademicProfileData,
  subscribeAccountLinks,
  subscribeAccountProfile,
  subscribeFamilyChildrenChanges,
  subscribePendingEmailGrantsForUser,
  subscribeStudentOwnProfileChanges,
  syncTemplatesToStudentProfile,
  updateAccountConsent,
  updateAccountPreferences,
  updateExamSessionDoc,
  updateGradeDoc,
  updatePeriodDoc,
  updateSubjectComponentDoc,
  updateSubjectDoc,
} from './src/services/trimoService';
import {
  markNotificationRead,
  subscribeMyNotifications,
} from './src/services/registrationService';
import {
  DEFAULT_PLATFORM_CONFIG,
  ResolvedOperatorPrivilege,
  resolvePlatformPrivilege,
  revokeAuditedSupportSession,
  subscribeAnnouncements,
  subscribeGlobalConfig,
  subscribeTargetSupportSessions,
} from './src/services/superAdminService';
import {
  ArrowLeft,
  Award,
  BarChart,
  Bell,
  Book,
  Building2,
  Calendar,
  Check,
  CheckCircle,
  ChevronDown,
  ClipboardCheck,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  LifeBuoy,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Upload,
  User as UserIcon,
  Users,
  Wrench,
  X,
} from 'lucide-react';

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
  }
}

export type Tab = 'dashboard' | 'subjects' | 'grades' | 'periods' | 'exams' | 'guide';

const App: React.FC = () => {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem('trimo_language');
    return saved === 'en' || saved === 'fr' ? saved : 'fr';
  });
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    const savedPref = localStorage.getItem('trimo_theme_preference');
    if (savedPref === 'light' || savedPref === 'dark' || savedPref === 'system') {
      return savedPref;
    }
    const legacy = localStorage.getItem('theme');
    return legacy === 'dark' || legacy === 'light' ? legacy : 'light';
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const theme: Theme = useMemo(
    () => resolveEffectiveTheme(themePreference, systemPrefersDark),
    [themePreference, systemPrefersDark]
  );

  const [consentStatus, setConsentStatus] = useState<ConsentStatus>(() => {
    const saved = localStorage.getItem('consentStatus');
    return saved === 'granted' || saved === 'denied' ? saved : 'pending';
  });

  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [schoolLinks, setSchoolLinks] = useState<AccountSchoolLink[]>([]);
  const [familyLinks, setFamilyLinks] = useState<AccountFamilyLink[]>([]);
  const [studentLinks, setStudentLinks] = useState<FamilyStudentLink[]>([]);
  const [accessibleProfiles, setAccessibleProfiles] = useState<AcademicProfile[]>([]);
  const [linksReady, setLinksReady] = useState(false);

  const [activeSpace, setActiveSpace] = useState<WorkspaceSpace>('student');
  const [activeSchoolId, setActiveSchoolId] = useState<string | null>(null);
  const [selectedSchoolStudent, setSelectedSchoolStudent] = useState<AcademicProfile | null>(null);
  const [schoolTemplatesCache, setSchoolTemplatesCache] = useState<{
    periods: SchoolPeriodTemplate[];
    subjects: SchoolSubjectTemplate[];
  }>({ periods: [], subjects: [] });
  const [selectedChildProfileId, setSelectedChildProfileId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [periods, setPeriods] = useState<Period[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectComponents, setSubjectComponents] = useState<SubjectComponent[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [simulations, setSimulations] = useState<Simulation[]>([]);
  const [teachingUnits, setTeachingUnits] = useState<TeachingUnit[]>([]);
  const [examSessions, setExamSessions] = useState<ExamSession[]>([]);
  const [academicRegulation, setAcademicRegulation] = useState<AcademicRegulationRecord | null>(
    null
  );
  const [activePeriodId, setActivePeriodId] = useState<string | null>(null);

  const [isWorkspaceModalOpen, setIsWorkspaceModalOpen] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationBannerDismissed, setMigrationBannerDismissed] = useState(false);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSpaceMenuOpen, setIsSpaceMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isAdModalOpen, setIsAdModalOpen] = useState(false);
  const [showChronoFlowFab, setShowChronoFlowFab] = useState<boolean>(() => {
    return localStorage.getItem('showChronoFlowFab') === 'true';
  });
  const [gradeAlertsEnabled, setGradeAlertsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('trimo_grade_alerts') !== 'false';
  });

  // Super Admin route & platform governance states
  const [isSuperAdminRoute, setIsSuperAdminRoute] = useState<boolean>(() =>
    window.location.pathname.startsWith('/super-admin')
  );
  const [platformPrivilege, setPlatformPrivilege] = useState<ResolvedOperatorPrivilege | null>(null);
  const [privilegeReady, setPrivilegeReady] = useState(false);
  const [globalConfig, setGlobalConfig] = useState<PlatformGlobalConfig>(DEFAULT_PLATFORM_CONFIG);
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [activeBreakGlassSessions, setActiveBreakGlassSessions] = useState<SupportSession[]>([]);
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);

  // Notification states
  const [myNotifications, setMyNotifications] = useState<PlatformNotification[]>([]);
  const [isNotifDropdownOpen, setIsNotifDropdownOpen] = useState(false);

  // Profile & Settings dedicated view
  const [isProfileSettingsOpen, setIsProfileSettingsOpen] = useState(false);
  const [profileSettingsCategory, setProfileSettingsCategory] =
    useState<ProfileSettingsCategory>('personal');
  const [profileReturnSource, setProfileReturnSource] = useState<
    'workspace' | 'space_selection' | 'super_admin'
  >('space_selection');

  // Strict Auth -> Space Selection -> Workspace routing
  const [activeView, setActiveView] = useState<'space_selection' | 'workspace'>(() => {
    if (window.location.pathname.startsWith('/invite')) {
      window.history.replaceState({}, '', '/');
    }
    return 'space_selection';
  });

  const menuRef = useRef<HTMLDivElement>(null);
  const spaceMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const isInitialGradesCheck = useRef(true);

  const t = translations[language];

  const navigateToSuperAdmin = useCallback(() => {
    if (!window.location.pathname.startsWith('/super-admin')) {
      window.history.pushState({}, '', '/super-admin');
    }
    setIsSuperAdminRoute(true);
  }, []);

  const exitSuperAdmin = useCallback(() => {
    if (window.location.pathname.startsWith('/super-admin')) {
      window.history.pushState({}, '', '/');
    }
    setIsSuperAdminRoute(false);
    setActiveView('space_selection');
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsSuperAdminRoute(window.location.pathname.startsWith('/super-admin'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Global platform config & announcements subscriptions
  useEffect(() => {
    const unsubCfg = subscribeGlobalConfig(setGlobalConfig);
    const unsubAnn = subscribeAnnouncements(setAnnouncements);
    return () => {
      unsubCfg();
      unsubAnn();
    };
  }, []);

  // Listen for OS color-scheme changes when 'system' theme preference is active
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Apply theme
  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
    localStorage.setItem('trimo_theme_preference', themePreference);
  }, [theme, themePreference]);

  useEffect(() => {
    localStorage.setItem('trimo_language', language);
  }, [language]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setAuthUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setAccount(null);
        setSchoolLinks([]);
        setFamilyLinks([]);
        setStudentLinks([]);
        setAccessibleProfiles([]);
        setSelectedSchoolStudent(null);
        setSelectedChildProfileId(null);
        setActiveSchoolId(null);
        setPlatformPrivilege(null);
        setPrivilegeReady(true);
        setActiveBreakGlassSessions([]);
        setMyNotifications([]);
        setActiveView('space_selection');
        setLinksReady(false);
      }
    });
    return unsub;
  }, []);

  // Account, governance privilege, & link listeners when verified
  useEffect(() => {
    if (!authUser || !authUser.emailVerified) {
      setPrivilegeReady(true);
      return;
    }

    let active = true;
    let accountReady = false;
    let grantActivationInFlight = false;
    let grantActivationQueued = false;
    setLinksReady(false);
    setPrivilegeReady(false);

    const runAutoGrantSync = async () => {
      if (!active || !accountReady) {
        grantActivationQueued = true;
        return;
      }
      if (grantActivationInFlight) {
        grantActivationQueued = true;
        return;
      }
      grantActivationInFlight = true;
      try {
        do {
          grantActivationQueued = false;
          const grantRes = await activatePendingEmailGrantsForUser(authUser);
          if (!active) return;
          if (grantRes.activatedCount > 0) {
            void refreshProfilesRef.current();
            if (gradeAlertsEnabled) {
              setNoticeBanner(
                language === 'en'
                  ? `${grantRes.activatedCount} new shared space(s) automatically added to your account.`
                  : `${grantRes.activatedCount} nouvel(aux) espace(s) partagé(s) ajouté(s) automatiquement à votre compte.`
              );
              setTimeout(() => setNoticeBanner(null), 6000);
            }
          }
        } while (grantActivationQueued && active);
      } catch {
        // ignore transient errors; listener retries on next change
      } finally {
        grantActivationInFlight = false;
      }
    };

    void (async () => {
      try {
        const acc = await ensureAccountDocuments(authUser, { language, theme, consentStatus });
        if (!active) return;
        setAccount(acc);
        if (acc.preferredLanguage === 'en' || acc.preferredLanguage === 'fr') {
          setLanguage(acc.preferredLanguage);
        }
        if (
          (acc.theme === 'dark' || acc.theme === 'light') &&
          localStorage.getItem('trimo_theme_preference') !== 'system'
        ) {
          setThemePreference(acc.theme);
        }
        accountReady = true;
        await runAutoGrantSync();
      } catch {
        // ignore transient bootstrap errors; links listener still runs
      }
    })();

    resolvePlatformPrivilege(authUser).then((priv) => {
      if (!active) return;
      setPlatformPrivilege(priv);
      setPrivilegeReady(true);
    });

    const unsubAccount = subscribeAccountProfile(authUser.uid, (acc) => {
      if (!active || !acc) return;
      setAccount(acc);
    });

    const unsubSupportSessions = subscribeTargetSupportSessions(authUser.uid, (sessions) => {
      if (!active) return;
      setActiveBreakGlassSessions(sessions);
    });

    const unsubNotifications = subscribeMyNotifications(authUser.uid, (notifs) => {
      if (!active) return;
      setMyNotifications(notifs);
    });

    const unsubLinks = subscribeAccountLinks(
      authUser.uid,
      (sLinks) => {
        if (!active) return;
        setSchoolLinks(sLinks);
        setLinksReady(true);
      },
      (fLinks) => {
        if (!active) return;
        setFamilyLinks(fLinks);
        setLinksReady(true);
      },
      (stLinks) => {
        if (!active) return;
        setStudentLinks(stLinks);
        setLinksReady(true);
      }
    );

    const unsubPendingGrants = subscribePendingEmailGrantsForUser(authUser, () => {
      if (!active) return;
      void runAutoGrantSync();
    });

    const unsubStudentProfiles = subscribeStudentOwnProfileChanges(authUser.uid, () => {
      if (!active) return;
      void refreshProfilesRef.current();
    });

    return () => {
      active = false;
      unsubAccount();
      unsubSupportSessions();
      unsubNotifications();
      unsubLinks();
      unsubPendingGrants();
      unsubStudentProfiles();
    };
  }, [authUser]);

  // Refresh accessible academic profiles when studentLinks or familyLinks change
  const refreshProfiles = useCallback(async () => {
    if (!authUser || !authUser.emailVerified) return;
    const loaded = await loadAccessibleAcademicProfiles(authUser.uid, studentLinks, familyLinks);
    setAccessibleProfiles(loaded);
  }, [authUser, studentLinks, familyLinks]);

  const refreshProfilesRef = useRef(refreshProfiles);
  useEffect(() => {
    refreshProfilesRef.current = refreshProfiles;
  }, [refreshProfiles]);

  useEffect(() => {
    void refreshProfiles();
  }, [refreshProfiles]);

  const familyIdsKey = useMemo(
    () =>
      familyLinks
        .map((f) => f.familyId)
        .filter(Boolean)
        .sort()
        .join(','),
    [familyLinks]
  );

  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !familyIdsKey) return;
    return subscribeFamilyChildrenChanges(familyIdsKey.split(','), () => {
      void refreshProfilesRef.current();
    });
  }, [authUser, familyIdsKey]);

  const studentOwnProfiles = useMemo(
    () => accessibleProfiles.filter((p) => p.studentAccountUid === authUser?.uid),
    [accessibleProfiles, authUser]
  );

  const familyChildProfiles = useMemo(() => {
    const linkedIds = new Set(studentLinks.map((l) => l.profileId));
    const activeFamilyIds = new Set(familyLinks.map((f) => f.familyId));
    return accessibleProfiles.filter(
      (p) =>
        linkedIds.has(p.id) ||
        (p.managementOwnerType === 'family' && activeFamilyIds.has(p.managementOwnerId))
    );
  }, [accessibleProfiles, studentLinks, familyLinks]);

  const autonomousStudentProfile = useMemo(
    () =>
      studentOwnProfiles.find(
        (p) => p.managementOwnerType === 'student' && p.managementOwnerId === authUser?.uid
      ) || null,
    [studentOwnProfiles, authUser]
  );

  const hasSchoolSpace = schoolLinks.length > 0;
  const hasFamilySpace = familyLinks.length > 0 || familyChildProfiles.length > 0;
  const hasStudentSpace = studentOwnProfiles.length > 0;
  const hasAnyWorkspace = hasSchoolSpace || hasFamilySpace || hasStudentSpace;

  // Keep activeSpace & selected entity coherent
  useEffect(() => {
    if (schoolLinks.length > 0 && (!activeSchoolId || !schoolLinks.some((s) => s.schoolId === activeSchoolId))) {
      setActiveSchoolId(schoolLinks[0].schoolId);
    } else if (schoolLinks.length === 0) {
      setActiveSchoolId(null);
      setSelectedSchoolStudent(null);
    }
  }, [schoolLinks, activeSchoolId]);

  useEffect(() => {
    if (
      familyChildProfiles.length > 0 &&
      (!selectedChildProfileId || !familyChildProfiles.some((p) => p.id === selectedChildProfileId))
    ) {
      setSelectedChildProfileId(familyChildProfiles[0].id);
    } else if (familyChildProfiles.length === 0) {
      setSelectedChildProfileId(null);
    }
  }, [familyChildProfiles, selectedChildProfileId]);

  useEffect(() => {
    if (activeSpace === 'school' && !hasSchoolSpace) {
      if (hasFamilySpace) setActiveSpace('family');
      else if (hasStudentSpace) setActiveSpace('student');
    } else if (activeSpace === 'family' && !hasFamilySpace) {
      if (hasSchoolSpace) setActiveSpace('school');
      else if (hasStudentSpace) setActiveSpace('student');
    } else if (activeSpace === 'student' && !hasStudentSpace) {
      if (hasSchoolSpace) setActiveSpace('school');
      else if (hasFamilySpace) setActiveSpace('family');
    }
  }, [activeSpace, hasSchoolSpace, hasFamilySpace, hasStudentSpace]);

  // Active academic profile resolved from activeSpace
  const activeProfile: AcademicProfile | null = useMemo(() => {
    if (activeSpace === 'school') {
      return selectedSchoolStudent;
    }
    if (activeSpace === 'family') {
      return familyChildProfiles.find((p) => p.id === selectedChildProfileId) || familyChildProfiles[0] || null;
    }
    return studentOwnProfiles[0] || null;
  }, [activeSpace, selectedSchoolStudent, familyChildProfiles, selectedChildProfileId, studentOwnProfiles]);

  // Determine read-only permission
  const isReadOnly = useMemo(() => {
    if (!activeProfile) return true;
    if (activeSpace === 'school') {
      return false; // School staff opening a school profile can edit official grades
    }
    if (activeSpace === 'family') {
      if (activeProfile.managementOwnerType === 'school') {
        return true;
      }
      const directLink = studentLinks.find((l) => l.profileId === activeProfile.id);
      if (directLink) {
        return directLink.accessMode !== 'manage';
      }
      if (activeProfile.managementOwnerType === 'family') {
        const famLink = familyLinks.find((f) => f.familyId === activeProfile.managementOwnerId);
        return !famLink || famLink.role === 'parent_reader';
      }
      return true;
    }
    // Student space: writable only if student owns management
    return activeProfile.managementOwnerType !== 'student';
  }, [activeProfile, activeSpace, studentLinks, familyLinks]);

  // Subscribe to academic data for activeProfile
  useEffect(() => {
    setPeriods([]);
    setSubjects([]);
    setSubjectComponents([]);
    setGrades([]);
    setSimulations([]);
    setTeachingUnits([]);
    setExamSessions([]);
    setAcademicRegulation(null);
    setActivePeriodId(null);
    isInitialGradesCheck.current = true;

    if (!activeProfile || !authUser) return;

    const unsub = subscribeAcademicProfileData(
      activeProfile.id,
      authUser.uid,
      setPeriods,
      setSubjects,
      setGrades,
      setSimulations,
      {
        onSubjectComponents: setSubjectComponents,
        onTeachingUnits: setTeachingUnits,
        onExamSessions: setExamSessions,
        onRegulation: setAcademicRegulation,
      }
    );
    return unsub;
  }, [activeProfile?.id, authUser?.uid]);

  // Select default active period intelligently
  useEffect(() => {
    if (periods.length === 0) {
      setActivePeriodId(null);
      return;
    }
    if (activePeriodId && periods.some((p) => p.id === activePeriodId)) {
      return;
    }
    const now = new Date();
    const activeNonArchived = periods.filter((p) => !p.isArchived);
    const pool = activeNonArchived.length > 0 ? activeNonArchived : periods;
    const current = pool.find((p) => {
      const start = new Date(p.startDate);
      const end = new Date(p.endDate);
      return now >= start && now <= end;
    });
    setActivePeriodId((current || pool[0]).id);
  }, [periods, activePeriodId]);

  // Click outside header dropdown menus
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) {
        setIsMobileMenuOpen(false);
      }
      if (spaceMenuRef.current && !spaceMenuRef.current.contains(target)) {
        setIsSpaceMenuOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setIsUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setIsNotifDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Onboarding checklist completion tracking
  const isOnboardingComplete = account?.onboardingComplete ?? false;
  useEffect(() => {
    if (!authUser || !account || isReadOnly) return;
    const realGradesExist = grades.some((g) => typeof g.grade === 'number');
    if (periods.length > 0 && subjects.length > 0 && realGradesExist && !account.onboardingComplete) {
      const timer = setTimeout(() => {
        setAccount((prev) => (prev ? { ...prev, onboardingComplete: true } : prev));
        void updateAccountPreferences(authUser.uid, { onboardingComplete: true });
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [periods, subjects, grades, account, authUser, isReadOnly]);

  // ChronoFlow Ad trigger after 5 logged grades
  useEffect(() => {
    if (isReadOnly) return;
    const realGradesCount = grades.filter((g) => typeof g.grade === 'number').length;
    const adShown = localStorage.getItem('chronoFlowAdShown') === 'true';

    if (realGradesCount >= 5 && !adShown && !isInitialGradesCheck.current) {
      setIsAdModalOpen(true);
      localStorage.setItem('chronoFlowAdShown', 'true');
    }
    if (grades.length > 0 || subjects.length > 0) {
      isInitialGradesCheck.current = false;
    }
  }, [grades, subjects, isReadOnly]);

  const handleLanguageChange = (newLang: Language) => {
    setLanguage(newLang);
    if (authUser && authUser.emailVerified) {
      void updateAccountPreferences(authUser.uid, { preferredLanguage: newLang });
    }
  };

  const handleThemeChange = (newTheme: Theme) => {
    setThemePreference(newTheme);
    if (authUser && authUser.emailVerified) {
      void updateAccountPreferences(authUser.uid, { theme: newTheme });
    }
  };

  const handleThemePreferenceChange = (pref: ThemePreference) => {
    setThemePreference(pref);
    const resolved = resolveEffectiveTheme(pref, systemPrefersDark);
    if (authUser && authUser.emailVerified) {
      void updateAccountPreferences(authUser.uid, { theme: resolved });
    }
  };

  const handleToggleChronoFlowFab = (enabled: boolean) => {
    setShowChronoFlowFab(enabled);
    localStorage.setItem('showChronoFlowFab', enabled ? 'true' : 'false');
  };

  const handleToggleGradeAlerts = (enabled: boolean) => {
    setGradeAlertsEnabled(enabled);
    localStorage.setItem('trimo_grade_alerts', enabled ? 'true' : 'false');
  };

  const openProfileSettings = useCallback(
    (
      category: ProfileSettingsCategory = 'personal',
      source: 'workspace' | 'space_selection' | 'super_admin' = 'workspace'
    ) => {
      setProfileSettingsCategory(category);
      setProfileReturnSource(source);
      setIsProfileSettingsOpen(true);
      setIsUserMenuOpen(false);
      setIsMobileMenuOpen(false);
      setIsSpaceMenuOpen(false);
    },
    []
  );

  const handleConsent = (granted: boolean) => {
    const status: ConsentStatus = granted ? 'granted' : 'denied';
    localStorage.setItem('consentStatus', status);
    setConsentStatus(status);
    if (authUser && authUser.emailVerified) {
      void updateAccountConsent(authUser.uid, status);
    }
    if (window.gtag) {
      window.gtag('consent', 'update', {
        analytics_storage: granted ? 'granted' : 'denied',
      });
    }
  };

  // Legacy localStorage migration detection
  const legacySnapshot = useMemo(() => readLegacyLocalStorage(), [account?.hasMigratedLocal]);
  const showMigrationBanner = Boolean(
    account &&
      !account.hasMigratedLocal &&
      !migrationBannerDismissed &&
      legacySnapshot.hasData &&
      activeProfile &&
      !isReadOnly &&
      (activeProfile.managementOwnerType === 'student' ||
        activeProfile.managementOwnerType === 'family')
  );

  const handleMigrateLocalStorage = async () => {
    if (!authUser || !activeProfile) return;
    const originType = activeProfile.managementOwnerType === 'family' ? 'family' : 'student';
    setMigrationBusy(true);
    try {
      await migrateLocalStorageToProfile(authUser.uid, activeProfile.id, originType);
      setAccount((prev) => (prev ? { ...prev, hasMigratedLocal: true } : prev));
      setNoticeBanner(t.migrationDoneNotice);
      setTimeout(() => setNoticeBanner(null), 5000);
    } finally {
      setMigrationBusy(false);
    }
  };

  const handleSkipMigration = async () => {
    setMigrationBannerDismissed(true);
    if (authUser) {
      setAccount((prev) => (prev ? { ...prev, hasMigratedLocal: true } : prev));
      await updateAccountPreferences(authUser.uid, { hasMigratedLocal: true });
    }
  };

  // Academic computations
  const gradesForActivePeriod = useMemo(
    () => (activePeriodId ? grades.filter((g) => g.periodId === activePeriodId) : []),
    [grades, activePeriodId]
  );

  const simulationsForActivePeriod = useMemo(
    () => (activePeriodId ? simulations.filter((s) => s.periodId === activePeriodId) : []),
    [simulations, activePeriodId]
  );

  const calculatedPeriodGoal = useMemo(
    () => computeCalculatedPeriodGoal(subjects, subjectComponents),
    [subjects, subjectComponents]
  );

  const activePeriod = useMemo(
    () => periods.find((p) => p.id === activePeriodId) ?? null,
    [periods, activePeriodId]
  );

  const activePeriodGoal = useMemo(
    () => activePeriod?.goal ?? calculatedPeriodGoal,
    [activePeriod, calculatedPeriodGoal]
  );

  const overallAverage = useMemo(
    () => computeOverallAverage(gradesForActivePeriod, subjects, subjectComponents),
    [gradesForActivePeriod, subjects, subjectComponents]
  );

  const { periodsInSameYear, annualAverage } = useMemo(
    () => computeAnnualAverage(periods, activePeriod, grades, subjects, subjectComponents),
    [periods, activePeriod, grades, subjects, subjectComponents]
  );

  // Firestore CRUD handlers for activeProfile
  const originTypeForWrites: 'student' | 'family' | 'school' =
    activeSpace === 'school' ? 'school' : activeProfile?.managementOwnerType || 'student';

  const addSubject = async (subjectData: Omit<Subject, 'id'>): Promise<string | void> => {
    if (!activeProfile || isReadOnly) return;
    return addSubjectDoc(activeProfile.id, subjectData, originTypeForWrites);
  };

  const updateSubject = (updatedSubject: Subject) => {
    if (!activeProfile || isReadOnly) return;
    void updateSubjectDoc(activeProfile.id, updatedSubject);
  };

  const deleteSubject = (subjectId: string) => {
    if (!activeProfile || isReadOnly) return;
    const gradesInSubject = grades.filter((g) => g.subjectId === subjectId);
    const compsInSubject = subjectComponents.filter((c) => c.subjectId === subjectId);
    void deleteSubjectDoc(activeProfile.id, subjectId, gradesInSubject, compsInSubject);
  };

  const syncCompositeParentGoalIfNeeded = async (
    subjectId: string,
    nextComponentsForSubject: SubjectComponent[]
  ) => {
    if (!activeProfile || isReadOnly) return;
    const parent = subjects.find((s) => s.id === subjectId);
    if (!parent || parent.subjectKind !== 'composite') return;
    const autoGoal = computeCompositeSubjectGoal(nextComponentsForSubject);
    if (autoGoal !== null && Math.abs((parent.goal ?? 0) - autoGoal) > 0.001) {
      await updateSubjectDoc(activeProfile.id, { ...parent, goal: autoGoal });
    }
  };

  const handleAddComponent = async (
    comp: Omit<SubjectComponent, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!activeProfile || isReadOnly) return;
    const createdId = await addSubjectComponentDoc(activeProfile.id, comp);
    const existingForSubject = subjectComponents.filter((c) => c.subjectId === comp.subjectId);
    await syncCompositeParentGoalIfNeeded(comp.subjectId, [
      ...existingForSubject,
      { ...comp, id: createdId || 'temp' },
    ]);
    return createdId;
  };

  const handleUpdateComponent = async (comp: SubjectComponent) => {
    if (!activeProfile || isReadOnly) return;
    await updateSubjectComponentDoc(activeProfile.id, comp);
    const nextForSubject = subjectComponents.map((c) => (c.id === comp.id ? comp : c));
    await syncCompositeParentGoalIfNeeded(
      comp.subjectId,
      nextForSubject.filter((c) => c.subjectId === comp.subjectId)
    );
  };

  const handleDeleteComponent = async (componentId: string) => {
    if (!activeProfile || isReadOnly) return;
    const target = subjectComponents.find((c) => c.id === componentId);
    await deleteSubjectComponentDoc(activeProfile.id, componentId);
    if (target) {
      const remainingForSubject = subjectComponents.filter(
        (c) => c.subjectId === target.subjectId && c.id !== componentId
      );
      await syncCompositeParentGoalIfNeeded(target.subjectId, remainingForSubject);
    }
  };

  const handleConvertSubjectToComposite = async (
    subject: Subject,
    initialComponentName: string,
    internalCoefficient: number
  ) => {
    if (!activeProfile || isReadOnly) return;
    await convertSimpleSubjectToComposite(
      activeProfile.id,
      subject,
      initialComponentName,
      internalCoefficient,
      grades
    );
  };

  const addGrade = (gradeData: Omit<Grade, 'id' | 'date' | 'periodId'>) => {
    if (!activeProfile || !authUser || !activePeriodId || isReadOnly) return;
    const isOfficial = activeSpace === 'school';
    void addGradeDoc(
      activeProfile.id,
      authUser.uid,
      { ...gradeData, periodId: activePeriodId },
      isOfficial
    );
  };

  const updateGrade = (updatedGrade: Grade) => {
    if (!activeProfile || !authUser || isReadOnly) return;
    void updateGradeDoc(activeProfile.id, authUser.uid, updatedGrade);
  };

  const deleteGrade = (gradeId: string) => {
    if (!activeProfile || isReadOnly) return;
    void deleteGradeDoc(activeProfile.id, gradeId);
  };

  const addPeriod = async (periodData: Omit<Period, 'id'>) => {
    if (!activeProfile || isReadOnly) return;
    const newId = await addPeriodDoc(activeProfile.id, periodData, originTypeForWrites);
    if (!activePeriodId) {
      setActivePeriodId(newId);
    }
  };

  const updatePeriod = (updatedPeriod: Period) => {
    if (!activeProfile || isReadOnly) return;
    void updatePeriodDoc(activeProfile.id, updatedPeriod);
  };

  const deletePeriod = (periodId: string) => {
    if (!activeProfile || isReadOnly) return;
    const gradesInPeriod = grades.filter((g) => g.periodId === periodId);
    void deletePeriodDoc(activeProfile.id, periodId, gradesInPeriod);
    if (activePeriodId === periodId) {
      const remaining = periods.filter((p) => p.id !== periodId);
      setActivePeriodId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  const handleConvertSummaryToDetailed = async (period: Period) => {
    if (!activeProfile || isReadOnly) return;
    await convertSummaryPeriodToDetailed(activeProfile.id, period);
  };

  const handleAddExam = async (
    exam: Omit<ExamSession, 'id' | 'createdBy' | 'ownerId' | 'studentId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!activeProfile || !authUser || isReadOnly) return;
    return addExamSessionDoc(activeProfile.id, authUser.uid, exam);
  };

  const handleUpdateExam = async (exam: ExamSession) => {
    if (!activeProfile || isReadOnly) return;
    await updateExamSessionDoc(activeProfile.id, exam);
  };

  const handleDeleteExam = async (examId: string) => {
    if (!activeProfile || isReadOnly) return;
    await deleteExamSessionDoc(activeProfile.id, examId);
  };

  const handlePublishExamResult = async (params: {
    exam: ExamSession;
    score: number | null;
    bonus?: number | null;
    attendanceStatus: ExamAttendanceStatus;
    comment?: string;
  }) => {
    if (!activeProfile || !authUser || isReadOnly) return;
    await publishExamResultAtomic({
      profileId: activeProfile.id,
      uid: authUser.uid,
      exam: params.exam,
      score: params.score,
      bonus: params.bonus,
      attendanceStatus: params.attendanceStatus,
      comment: params.comment,
      isOfficial: activeSpace === 'school',
    });
  };

  const handleAddTeachingUnit = async (
    ue: Omit<TeachingUnit, 'id' | 'createdBy' | 'ownerId' | 'studentId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!activeProfile || !authUser || isReadOnly) return;
    return addTeachingUnitDoc(activeProfile.id, authUser.uid, ue);
  };

  const handleDeleteTeachingUnit = async (ueId: string) => {
    if (!activeProfile || isReadOnly) return;
    await deleteTeachingUnitDoc(activeProfile.id, ueId);
  };

  const handleSaveRegulation = async (
    reg: Omit<
      AcademicRegulationRecord,
      'id' | 'scopeType' | 'scopeId' | 'updatedBy' | 'updatedAt'
    >
  ) => {
    if (!activeProfile || !authUser || isReadOnly) return;
    await saveProfileAcademicRegulation(activeProfile.id, authUser.uid, reg);
  };

  const handleAddSimulation = async (sim: {
    subjectId: string;
    periodId: string;
    name: string;
    maxGrade: number;
    type: EvaluationType;
  }) => {
    if (!activeProfile || !authUser) return;
    await addSimulationDoc(activeProfile.id, authUser.uid, sim);
  };

  const handleDeleteSimulation = async (simId: string) => {
    if (!activeProfile) return;
    await deleteSimulationDoc(activeProfile.id, simId);
  };

  const handleSyncSchoolTemplates = async () => {
    if (!selectedSchoolStudent) return;
    setSyncBusy(true);
    try {
      const added = await syncTemplatesToStudentProfile(
        selectedSchoolStudent.id,
        periods,
        subjects,
        schoolTemplatesCache.periods,
        schoolTemplatesCache.subjects
      );
      setNoticeBanner(`${added} élément(s) appliqué(s) au profil élève.`);
      setTimeout(() => setNoticeBanner(null), 4000);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleAdDismiss = () => {
    setIsAdModalOpen(false);
    setShowChronoFlowFab(true);
    localStorage.setItem('showChronoFlowFab', 'true');
  };

  const handleWorkspaceCompleted = async (result: {
    space: WorkspaceSpace;
    profileId?: string;
    schoolId?: string;
  }) => {
    setIsWorkspaceModalOpen(false);
    setActiveSpace(result.space);
    if (result.space === 'school' && result.schoolId) {
      setActiveSchoolId(result.schoolId);
      setSelectedSchoolStudent(null);
    }
    if (result.space === 'family' && result.profileId) {
      setSelectedChildProfileId(result.profileId);
    }
    setActiveView('workspace');
    await refreshProfiles();
  };

  const showAcademicShell =
    activeSpace !== 'school' || selectedSchoolStudent !== null;

  const renderTabContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <DashboardTab
            subjects={subjects}
            subjectComponents={subjectComponents}
            grades={gradesForActivePeriod}
            allGrades={grades}
            periods={periods}
            examSessions={examSessions}
            overallAverage={overallAverage}
            periodGoal={activePeriodGoal}
            activePeriod={activePeriod}
            periodsExist={periods.length > 0}
            gradesExist={grades.length > 0}
            onboardingComplete={isOnboardingComplete}
            isReadOnly={isReadOnly}
            simulations={simulationsForActivePeriod}
            onAddSimulation={handleAddSimulation}
            onDeleteSimulation={handleDeleteSimulation}
            onNavigate={setActiveTab}
            language={language}
            t={t}
          />
        );
      case 'subjects':
        return (
          <SubjectsTab
            subjects={subjects}
            grades={gradesForActivePeriod}
            subjectComponents={subjectComponents}
            teachingUnits={teachingUnits}
            addSubject={addSubject}
            updateSubject={updateSubject}
            deleteSubject={deleteSubject}
            onAddComponent={handleAddComponent}
            onUpdateComponent={handleUpdateComponent}
            onDeleteComponent={handleDeleteComponent}
            onConvertToComposite={handleConvertSubjectToComposite}
            isReadOnly={isReadOnly}
            language={language}
            t={t}
          />
        );
      case 'grades':
        return (
          <GradesTab
            grades={gradesForActivePeriod}
            subjects={subjects}
            subjectComponents={subjectComponents}
            addGrade={addGrade}
            updateGrade={updateGrade}
            deleteGrade={deleteGrade}
            activePeriodId={activePeriodId}
            periodGoal={activePeriodGoal}
            isReadOnly={isReadOnly}
            simulations={simulationsForActivePeriod}
            onAddSimulation={handleAddSimulation}
            onDeleteSimulation={handleDeleteSimulation}
            language={language}
            t={t}
          />
        );
      case 'periods':
        return (
          <PeriodsTab
            periods={periods}
            grades={grades}
            subjects={subjects}
            subjectComponents={subjectComponents}
            addPeriod={addPeriod}
            updatePeriod={updatePeriod}
            deletePeriod={deletePeriod}
            onConvertSummaryToDetailed={handleConvertSummaryToDetailed}
            activePeriodId={activePeriodId}
            setActivePeriodId={setActivePeriodId}
            calculatedPeriodGoal={calculatedPeriodGoal}
            isReadOnly={isReadOnly}
            language={language}
            t={t}
          />
        );
      case 'exams':
        return (
          <ExamsTab
            subjects={subjects}
            subjectComponents={subjectComponents}
            grades={grades}
            periods={periods}
            activePeriodId={activePeriodId}
            examSessions={examSessions}
            teachingUnits={teachingUnits}
            regulation={academicRegulation}
            onAddExam={handleAddExam}
            onUpdateExam={handleUpdateExam}
            onDeleteExam={handleDeleteExam}
            onPublishExamResult={handlePublishExamResult}
            onAddTeachingUnit={handleAddTeachingUnit}
            onDeleteTeachingUnit={handleDeleteTeachingUnit}
            onSaveRegulation={handleSaveRegulation}
            isReadOnly={isReadOnly}
            schoolId={activeProfile?.schoolId || null}
            language={language}
            t={t}
          />
        );
      case 'guide':
        return <GuideTab t={t} />;
      default:
        return null;
    }
  };

  const MobileTabButton = ({
    tab,
    icon: Icon,
    label,
  }: {
    tab: Tab;
    icon: React.ElementType;
    label: string;
  }) => (
    <button
      onClick={() => setActiveTab(tab)}
      className={`flex-1 flex flex-col items-center justify-center gap-1 py-2 text-sm font-medium transition-colors ${
        activeTab === tab
          ? 'text-blue-600 dark:text-blue-400'
          : 'text-slate-600 dark:text-slate-300 hover:text-blue-500 dark:hover:text-blue-400'
      }`}
    >
      <Icon size={22} />
      <span className="text-xs">{label}</span>
    </button>
  );

  const DesktopTabButton = ({ tab, label }: { tab: Tab; label: string }) => (
    <button
      type="button"
      onClick={() => setActiveTab(tab)}
      className={`py-2 text-sm font-semibold transition-colors border-b-2 whitespace-nowrap shrink-0 ${
        activeTab === tab
          ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
          : 'text-slate-600 dark:text-slate-300 border-transparent hover:text-blue-500 hover:border-blue-500/50 dark:hover:text-blue-400'
      }`}
    >
      {label}
    </button>
  );

  const ThemeButton = ({
    newTheme,
    icon: Icon,
    label,
  }: {
    newTheme: Theme;
    icon: React.ElementType;
    label: string;
  }) => (
    <button
      onClick={() => handleThemeChange(newTheme)}
      className={`p-1.5 rounded-md transition-colors w-full flex justify-center ${
        theme === newTheme
          ? 'bg-white dark:bg-slate-800 shadow'
          : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
      }`}
      aria-label={label}
      title={label}
    >
      <Icon size={18} />
    </button>
  );

  const LanguageButton = ({
    newLang,
    label,
    fullLabel,
  }: {
    newLang: Language;
    label: string;
    fullLabel: string;
  }) => (
    <button
      onClick={() => handleLanguageChange(newLang)}
      className={`px-2 py-0.5 rounded-md transition-colors font-medium w-full ${
        language === newLang
          ? 'bg-white dark:bg-slate-800 shadow text-blue-600 dark:text-blue-400'
          : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
      }`}
      aria-label={fullLabel}
      title={fullLabel}
    >
      {label}
    </button>
  );

  // Loading auth state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex flex-col items-center justify-center gap-4 p-6">
        <Logo size="md" />
        <div className="w-7 h-7 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Auth / email verification gate
  if (!authUser || !authUser.emailVerified) {
    return (
      <>
        <AuthScreen
          unverifiedUser={authUser && !authUser.emailVerified ? authUser : null}
          pendingInviteNotice={false}
          language={language}
          setLanguage={handleLanguageChange}
          theme={theme}
          setTheme={handleThemeChange}
          t={t}
        />
        <OfflineIndicator t={t} />
      </>
    );
  }

  // Dedicated « Mon profil et paramètres » view (accessible from anywhere)
  if (isProfileSettingsOpen) {
    const backLabel =
      profileReturnSource === 'super_admin'
        ? t.profileSettings.backToConsole
        : profileReturnSource === 'workspace' && hasAnyWorkspace
          ? t.profileSettings.backToWorkspace
          : t.profileSettings.backToSpaces;

    return (
      <>
        <ProfileSettingsWorkspace
          user={authUser}
          account={account}
          schoolLinks={schoolLinks}
          familyLinks={familyLinks}
          studentLinks={studentLinks}
          studentOwnProfiles={studentOwnProfiles}
          familyChildProfiles={familyChildProfiles}
          activeChildProfileId={selectedChildProfileId}
          platformPrivilege={platformPrivilege}
          activeBreakGlassSessions={activeBreakGlassSessions}
          globalConfig={globalConfig}
          language={language}
          themePreference={themePreference}
          consentStatus={consentStatus}
          showChronoFlowFab={showChronoFlowFab}
          gradeAlertsEnabled={gradeAlertsEnabled}
          initialCategory={profileSettingsCategory}
          backLabel={backLabel}
          onBack={() => {
            setIsProfileSettingsOpen(false);
            if (profileReturnSource === 'super_admin') {
              navigateToSuperAdmin();
            } else if (profileReturnSource === 'workspace' && hasAnyWorkspace) {
              setActiveView('workspace');
            } else {
              setActiveView('space_selection');
            }
          }}
          onSelectSpace={(space, schoolId) => {
            setIsProfileSettingsOpen(false);
            setIsSuperAdminRoute(false);
            if (window.location.pathname.startsWith('/super-admin')) {
              window.history.pushState({}, '', '/');
            }
            setActiveSpace(space);
            if (space === 'school' && schoolId) {
              setActiveSchoolId(schoolId);
              setSelectedSchoolStudent(null);
            }
            setActiveView('workspace');
          }}
          onOpenChildDashboard={(profileId) => {
            setIsProfileSettingsOpen(false);
            setIsSuperAdminRoute(false);
            setActiveSpace('family');
            setSelectedChildProfileId(profileId);
            setActiveTab('dashboard');
            setActiveView('workspace');
          }}
          onOpenSuperAdmin={() => {
            setIsProfileSettingsOpen(false);
            navigateToSuperAdmin();
          }}
          onOpenWorkspaceModal={() => setIsWorkspaceModalOpen(true)}
          onOpenSupport={() => setIsSupportModalOpen(true)}
          onLanguageChange={handleLanguageChange}
          onThemePreferenceChange={handleThemePreferenceChange}
          onConsentChange={handleConsent}
          onToggleChronoFlowFab={handleToggleChronoFlowFab}
          onToggleGradeAlerts={handleToggleGradeAlerts}
          t={t}
        />

        {isWorkspaceModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-3xl">
              <OnboardingWorkspaceModal
                user={authUser}
                autonomousProfile={autonomousStudentProfile}
                account={account}
                canClose={true}
                onClose={() => setIsWorkspaceModalOpen(false)}
                onCompleted={async (res) => {
                  setIsProfileSettingsOpen(false);
                  await handleWorkspaceCompleted(res);
                }}
                t={t}
              />
            </div>
          </div>
        )}

        <SupportWidgetModal
          isOpen={isSupportModalOpen}
          onClose={() => setIsSupportModalOpen(false)}
          language={language}
          uid={authUser.uid}
          displayName={account?.displayName || authUser.displayName || authUser.email || 'Utilisateur'}
          email={authUser.email}
          activeSpace={activeSpace}
          activeBreakGlassSessions={activeBreakGlassSessions}
        />
        <OfflineIndicator t={t} />
      </>
    );
  }

  // Dedicated /super-admin sovereign console route
  if (isSuperAdminRoute) {
    if (!privilegeReady || !platformPrivilege) {
      return (
        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-4 p-6">
          <Logo variant="white" size="md" />
          <div className="w-7 h-7 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }

    return (
      <>
        <SuperAdminConsole
          user={authUser}
          displayName={account?.displayName || authUser.displayName || authUser.email || 'Admin'}
          privilege={platformPrivilege}
          language={language}
          theme={theme}
          globalConfig={globalConfig}
          announcements={announcements}
          onToggleLanguage={() => handleLanguageChange(language === 'fr' ? 'en' : 'fr')}
          onToggleTheme={() => handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
          onExitConsole={exitSuperAdmin}
          onOpenProfileSettings={(cat) => openProfileSettings(cat || 'personal', 'super_admin')}
        />
        <OfflineIndicator t={t} />
      </>
    );
  }

  // Global maintenance gate (Super Admin operators can bypass or open console)
  if (globalConfig.maintenanceMode && !platformPrivilege?.isOperator) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 p-7 text-center space-y-4 shadow-xl">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Wrench className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold">{t.maintenanceTitle}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {globalConfig.maintenanceMessage || t.maintenanceFallbackMsg}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsSupportModalOpen(true)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {t.supportButton}
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold"
            >
              {t.signOut}
            </button>
          </div>
        </div>
        <SupportWidgetModal
          isOpen={isSupportModalOpen}
          onClose={() => setIsSupportModalOpen(false)}
          language={language}
          uid={authUser.uid}
          displayName={account?.displayName || authUser.email || 'Utilisateur'}
          email={authUser.email}
          activeSpace={activeSpace}
          activeBreakGlassSessions={activeBreakGlassSessions}
        />
      </div>
    );
  }

  // Suspended user account screen (blocks workspace while preserving support access)
  if (account?.accountStatus === 'suspended' && !platformPrivilege?.isOperator) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 p-7 text-center space-y-4 shadow-xl">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold">{t.accountSuspendedTitle}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.accountSuspendedDesc}</p>
          {account.suspensionReason && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {account.suspensionReason}
            </div>
          )}
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsSupportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              <LifeBuoy size={14} />
              {t.supportButton}
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {t.signOut}
            </button>
          </div>
        </div>
        <SupportWidgetModal
          isOpen={isSupportModalOpen}
          onClose={() => setIsSupportModalOpen(false)}
          language={language}
          uid={authUser.uid}
          displayName={account.displayName}
          email={authUser.email}
          activeSpace={activeSpace}
          activeBreakGlassSessions={activeBreakGlassSessions}
        />
      </div>
    );
  }

  // Wait for account links & privilege before presenting Space Selection
  if (!linksReady || !privilegeReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex flex-col items-center justify-center gap-4 p-6">
        <Logo size="md" />
        <div className="w-7 h-7 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Mandatory Post-Auth Space Selection Screen (« CHOISISSEZ VOTRE ESPACE » + Invitation joining)
  if (activeView === 'space_selection' || (!hasAnyWorkspace && activeView === 'workspace')) {
    return (
      <>
        <SpaceSelectionScreen
          user={authUser}
          account={account}
          schoolLinks={schoolLinks}
          familyLinks={familyLinks}
          studentOwnProfiles={studentOwnProfiles}
          familyChildProfiles={familyChildProfiles}
          autonomousStudentProfile={autonomousStudentProfile}
          platformPrivilege={platformPrivilege}
          notifications={myNotifications}
          globalConfig={globalConfig}
          language={language}
          theme={theme}
          onToggleLanguage={() => handleLanguageChange(language === 'fr' ? 'en' : 'fr')}
          onToggleTheme={() => handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
          onSelectSpace={(space, schoolId) => {
            setActiveSpace(space);
            if (space === 'school' && schoolId) {
              setActiveSchoolId(schoolId);
              setSelectedSchoolStudent(null);
            }
            setActiveView('workspace');
          }}
          onWorkspaceCreated={handleWorkspaceCompleted}
          onOpenSuperAdmin={navigateToSuperAdmin}
          onOpenProfileSettings={(cat) => openProfileSettings(cat || 'personal', 'space_selection')}
          onOpenSupport={() => setIsSupportModalOpen(true)}
          onMarkNotificationRead={(id) => {
            void markNotificationRead(id);
          }}
          onSignOut={() => void signOut(auth)}
          t={t}
        />
        <SupportWidgetModal
          isOpen={isSupportModalOpen}
          onClose={() => setIsSupportModalOpen(false)}
          language={language}
          uid={authUser.uid}
          displayName={account?.displayName || authUser.email || 'Utilisateur'}
          email={authUser.email}
          activeSpace={activeSpace}
          activeBreakGlassSessions={activeBreakGlassSessions}
        />
        <OfflineIndicator t={t} />
      </>
    );
  }

  const unreadNotifCount = myNotifications.filter((n) => !n.read).length;

  const targetedAnnouncements = announcements.filter(
    (ann) =>
      ann.active &&
      (ann.audience === 'all' ||
        (ann.audience === 'schools' && activeSpace === 'school') ||
        (ann.audience === 'parents' && activeSpace === 'family') ||
        (ann.audience === 'students' && activeSpace === 'student'))
  );

  const activeSpaceLabel =
    activeSpace === 'school'
      ? t.spaceSchool
      : activeSpace === 'family'
        ? t.spaceFamily
        : t.spaceStudent;

  const ActiveSpaceIcon =
    activeSpace === 'school'
      ? Building2
      : activeSpace === 'family'
        ? Users
        : GraduationCap;

  return (
    <div className="bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 min-h-screen font-sans">
      <header className="bg-white dark:bg-slate-800 shadow-sm border-b border-slate-200 dark:border-slate-700/80 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex justify-between items-center gap-4">
          {/* Zone 1 & 2: Logo + Single-line Desktop Navigation */}
          <div className="flex items-center gap-5 lg:gap-7 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedSchoolStudent(null);
                setActiveTab('dashboard');
              }}
              className="shrink-0 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-slate-800 focus:ring-blue-500 rounded-md"
              aria-label={t.dashboard}
            >
              <Logo className="h-8 w-auto text-blue-700 dark:text-blue-400" />
            </button>

            {/* Primary Desktop Academic Tabs (lg+) */}
            {showAcademicShell && activeProfile && (
              <nav className="hidden lg:flex items-center gap-5 xl:gap-6 min-w-0" aria-label="Navigation principale">
                <DesktopTabButton tab="dashboard" label={t.dashboard} />
                <DesktopTabButton tab="subjects" label={t.subjects} />
                <DesktopTabButton tab="grades" label={t.grades} />
                <DesktopTabButton tab="periods" label={t.periods} />
                <DesktopTabButton tab="exams" label={t.exams} />
              </nav>
            )}
          </div>

          {/* Zone 3: Average, Space Dropdown, Notifications, & Desktop/Responsive Controls */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {showAcademicShell && activeProfile && subjects.length > 0 && (
              <div className="text-right pr-1 whitespace-nowrap shrink-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden xl:block leading-none">
                  {t.overallAverage}
                </p>
                <p className="text-sm sm:text-base font-bold text-blue-600 dark:text-blue-400 leading-tight tabular-nums">
                  {overallAverage.toFixed(2)}
                  <span className="text-xs font-normal text-slate-500">/20</span>
                </p>
              </div>
            )}

            {/* Compact Space Switcher Dropdown (sm+) */}
            {hasAnyWorkspace && (
              <div ref={spaceMenuRef} className="hidden sm:block relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsSpaceMenuOpen((prev) => !prev);
                    setIsNotifDropdownOpen(false);
                    setIsMobileMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 transition-colors"
                  aria-expanded={isSpaceMenuOpen}
                  aria-haspopup="menu"
                >
                  <ActiveSpaceIcon size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{activeSpaceLabel}</span>
                  <ChevronDown size={14} className="text-slate-400 shrink-0" />
                </button>

                {isSpaceMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 p-2 z-40 space-y-1">
                    <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {t.switchSpace}
                    </p>
                    {hasSchoolSpace && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSpace('school');
                          setSelectedSchoolStudent(null);
                          setIsSpaceMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 whitespace-nowrap ${
                          activeSpace === 'school'
                            ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Building2 size={14} /> {t.spaceSchool}
                        </span>
                        {activeSpace === 'school' && <Check size={14} />}
                      </button>
                    )}
                    {hasFamilySpace && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSpace('family');
                            setSelectedSchoolStudent(null);
                            setIsSpaceMenuOpen(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 whitespace-nowrap ${
                            activeSpace === 'family'
                              ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <Users size={14} /> {t.spaceFamily}
                          </span>
                          {activeSpace === 'family' && <Check size={14} />}
                        </button>
                        {familyChildProfiles.length > 1 && (
                          <div className="pl-6 pr-1 py-0.5 space-y-0.5">
                            {familyChildProfiles.map((child) => {
                              const selectedChild =
                                activeSpace === 'family' && activeProfile?.id === child.id;
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveSpace('family');
                                    setSelectedChildProfileId(child.id);
                                    setSelectedSchoolStudent(null);
                                    setIsSpaceMenuOpen(false);
                                  }}
                                  className={`w-full text-left px-2 py-1.5 rounded-md text-[11px] font-medium flex items-center justify-between gap-2 truncate ${
                                    selectedChild
                                      ? 'bg-emerald-50/80 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                                  }`}
                                >
                                  <span className="truncate">
                                    {child.firstName} {child.lastName}
                                  </span>
                                  {selectedChild && <Check size={12} className="shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                    {hasStudentSpace && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSpace('student');
                          setSelectedSchoolStudent(null);
                          setIsSpaceMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 whitespace-nowrap ${
                          activeSpace === 'student'
                            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <GraduationCap size={14} /> {t.spaceStudent}
                        </span>
                        {activeSpace === 'student' && <Check size={14} />}
                      </button>
                    )}
                    <div className="border-t border-slate-200 dark:border-slate-700 my-1 pt-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsSpaceMenuOpen(false);
                          setSelectedSchoolStudent(null);
                          setActiveView('space_selection');
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2 whitespace-nowrap"
                      >
                        <LayoutGrid size={14} className="text-indigo-500" />
                        {t.changeSpaceBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSpaceMenuOpen(false);
                          setIsWorkspaceModalOpen(true);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 flex items-center gap-2 whitespace-nowrap"
                      >
                        <Plus size={14} />
                        {t.addWorkspace}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="inline-flex shrink-0">
              <PWAInstallButton t={t} compactOnMobile />
            </div>

            {/* Notifications Bell */}
            <div ref={notifRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsNotifDropdownOpen((prev) => !prev);
                  setIsSpaceMenuOpen(false);
                  setIsUserMenuOpen(false);
                  setIsMobileMenuOpen(false);
                }}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                aria-label="Notifications"
              >
                <Bell size={18} />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifCount}
                  </span>
                )}
              </button>
              {isNotifDropdownOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white dark:bg-slate-800 rounded-xl shadow-xl border dark:border-slate-700 p-3 z-40 space-y-2">
                  <div className="flex items-center justify-between border-b dark:border-slate-700 pb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsNotifDropdownOpen(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {myNotifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      {language === 'fr' ? 'Aucune notification.' : 'No notifications.'}
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto space-y-2">
                      {myNotifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            if (!n.read) void markNotificationRead(n.id);
                          }}
                          className={`p-2.5 rounded-lg border text-xs cursor-pointer ${
                            n.read
                              ? 'border-slate-200 dark:border-slate-700 opacity-75'
                              : 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/30'
                          }`}
                        >
                          <p className="font-bold text-slate-900 dark:text-slate-100">{n.title}</p>
                          <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Wide Desktop Inline Utilities (xl+) */}
            <div className="hidden xl:flex items-center gap-2 shrink-0">
              {platformPrivilege?.isOperator && (
                <button
                  type="button"
                  onClick={navigateToSuperAdmin}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 whitespace-nowrap shrink-0"
                  title={t.superAdminEntry}
                >
                  <ShieldCheck size={14} />
                  <span>{t.superAdminEntry}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsSupportModalOpen(true)}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0"
                aria-label={t.supportButton}
                title={t.supportButton}
              >
                <LifeBuoy size={18} />
              </button>

              {showAcademicShell && activeProfile && (
                <button
                  type="button"
                  onClick={() => setActiveTab('guide')}
                  className={`p-2 rounded-lg transition-colors shrink-0 ${
                    activeTab === 'guide'
                      ? 'bg-slate-200 dark:bg-slate-700 text-blue-600 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                  aria-label={t.guide}
                  title={t.guide}
                >
                  <HelpCircle size={18} />
                </button>
              )}

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200 dark:bg-slate-700 shrink-0">
                <ThemeButton newTheme="light" icon={Sun} label={t.lightTheme} />
                <ThemeButton newTheme="dark" icon={Moon} label={t.darkTheme} />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs shrink-0">
                <LanguageButton newLang="fr" label={t.langFrShort} fullLabel={t.langFrFull} />
                <LanguageButton newLang="en" label={t.langEnShort} fullLabel={t.langEnFull} />
              </div>

              <button
                type="button"
                onClick={() => signOut(auth)}
                className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
                aria-label={t.signOut}
                title={t.signOut}
              >
                <LogOut size={18} />
              </button>
            </div>

            {/* Discreet User Avatar & Profile Menu */}
            <div ref={userMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsUserMenuOpen((prev) => !prev);
                  setIsSpaceMenuOpen(false);
                  setIsNotifDropdownOpen(false);
                  setIsMobileMenuOpen(false);
                }}
                className="inline-flex items-center gap-1.5 p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                aria-label={t.profileSettings.title}
                title={t.profileSettings.title}
                aria-expanded={isUserMenuOpen}
                aria-haspopup="menu"
              >
                <UserAvatarBadge
                  displayName={account?.displayName || authUser.displayName}
                  email={authUser.email}
                  photoURL={authUser.photoURL}
                  size="sm"
                />
              </button>

              {isUserMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 p-2 z-40 space-y-1">
                  <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-700 mb-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {account?.displayName || authUser.displayName || authUser.email}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                      {authUser.email}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openProfileSettings('personal', 'workspace')}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2"
                  >
                    <Settings size={14} className="text-blue-600 dark:text-blue-400" />
                    <span>{t.profileSettings.title}</span>
                  </button>

                  {hasFamilySpace && (
                    <button
                      type="button"
                      onClick={() => openProfileSettings('family', 'workspace')}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2"
                    >
                      <Users size={14} className="text-emerald-600 dark:text-emerald-400" />
                      <span>{t.profileSettings.nav.family}</span>
                    </button>
                  )}

                  {hasStudentSpace && (
                    <button
                      type="button"
                      onClick={() => openProfileSettings('student_profile', 'workspace')}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2"
                    >
                      <GraduationCap size={14} className="text-blue-600 dark:text-blue-400" />
                      <span>{t.profileSettings.nav.studentProfile}</span>
                    </button>
                  )}

                  {hasSchoolSpace && (
                    <button
                      type="button"
                      onClick={() => openProfileSettings('school_org', 'workspace')}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2"
                    >
                      <Building2 size={14} className="text-indigo-600 dark:text-indigo-400" />
                      <span>{t.profileSettings.nav.schoolOrg}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openProfileSettings('help', 'workspace')}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2"
                  >
                    <HelpCircle size={14} className="text-slate-500" />
                    <span>{t.profileSettings.nav.help}</span>
                  </button>

                  <div className="border-t border-slate-200 dark:border-slate-700 pt-1 mt-1">
                    <button
                      type="button"
                      onClick={() => signOut(auth)}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2"
                    >
                      <LogOut size={14} />
                      <span>{t.signOut}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Responsive Menu Drawer/Dropdown (< xl: covers mobile, tablet, and 1024px-1279px laptops) */}
            <div ref={menuRef} className="xl:hidden relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen((prev) => !prev);
                  setIsSpaceMenuOpen(false);
                  setIsUserMenuOpen(false);
                  setIsNotifDropdownOpen(false);
                }}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                aria-label="Menu"
                aria-expanded={isMobileMenuOpen}
              >
                <Menu size={20} />
              </button>
              {isMobileMenuOpen && (
                <div className="absolute top-full right-0 mt-2 w-64 bg-white dark:bg-slate-800 rounded-xl shadow-xl p-3 z-40 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="pb-2 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                    <Logo size="sm" />
                  </div>
                  <button
                    type="button"
                    onClick={() => openProfileSettings('personal', 'workspace')}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700/60"
                  >
                    <UserAvatarBadge
                      displayName={account?.displayName || authUser.displayName}
                      email={authUser.email}
                      photoURL={authUser.photoURL}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {t.profileSettings.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {account?.displayName || authUser.email}
                      </p>
                    </div>
                  </button>
                  {hasAnyWorkspace && (
                    <div className="sm:hidden">
                      <p className="text-xs font-semibold text-slate-500 mb-1.5">{t.switchSpace}</p>
                      <div className="flex flex-col gap-1">
                        {hasSchoolSpace && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSpace('school');
                              setSelectedSchoolStudent(null);
                              setIsMobileMenuOpen(false);
                            }}
                            className={`text-left px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-2 ${
                              activeSpace === 'school'
                                ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300'
                                : ''
                            }`}
                          >
                            <Building2 size={14} /> {t.spaceSchool}
                          </button>
                        )}
                        {hasFamilySpace && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSpace('family');
                                setSelectedSchoolStudent(null);
                                setIsMobileMenuOpen(false);
                              }}
                              className={`text-left px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-2 ${
                                activeSpace === 'family'
                                  ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300'
                                  : ''
                              }`}
                            >
                              <Users size={14} /> {t.spaceFamily}
                            </button>
                            {familyChildProfiles.length > 1 && (
                              <div className="pl-6 space-y-0.5">
                                {familyChildProfiles.map((child) => (
                                  <button
                                    key={child.id}
                                    type="button"
                                    onClick={() => {
                                      setActiveSpace('family');
                                      setSelectedChildProfileId(child.id);
                                      setSelectedSchoolStudent(null);
                                      setIsMobileMenuOpen(false);
                                    }}
                                    className={`w-full text-left px-2 py-1 rounded text-[11px] truncate ${
                                      activeSpace === 'family' && activeProfile?.id === child.id
                                        ? 'font-bold text-emerald-600 dark:text-emerald-300'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {child.firstName} {child.lastName}
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                        {hasStudentSpace && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSpace('student');
                              setSelectedSchoolStudent(null);
                              setIsMobileMenuOpen(false);
                            }}
                            className={`text-left px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-2 ${
                              activeSpace === 'student'
                                ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300'
                                : ''
                            }`}
                          >
                            <GraduationCap size={14} /> {t.spaceStudent}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            setSelectedSchoolStudent(null);
                            setActiveView('space_selection');
                          }}
                          className="text-left px-2.5 py-1.5 rounded-md text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-2"
                        >
                          <LayoutGrid size={14} /> {t.changeSpaceBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsWorkspaceModalOpen(true);
                            setIsMobileMenuOpen(false);
                          }}
                          className="text-left px-2.5 py-1.5 rounded-md text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-2"
                        >
                          <Plus size={14} /> {t.addWorkspace}
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      {t.theme}
                    </p>
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-700">
                      <ThemeButton newTheme="light" icon={Sun} label={t.lightTheme} />
                      <ThemeButton newTheme="dark" icon={Moon} label={t.darkTheme} />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      {t.language}
                    </p>
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-sm">
                      <LanguageButton newLang="fr" label={t.langFrShort} fullLabel={t.langFrFull} />
                      <LanguageButton newLang="en" label={t.langEnShort} fullLabel={t.langEnFull} />
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-slate-700">
                    {showAcademicShell && activeProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('guide');
                          setIsMobileMenuOpen(false);
                        }}
                        className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700/60"
                      >
                        <HelpCircle size={14} />
                        {t.guide}
                      </button>
                    )}

                    {platformPrivilege?.isOperator && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          navigateToSuperAdmin();
                        }}
                        className="w-full py-2 px-3 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center gap-2 hover:bg-indigo-700"
                      >
                        <ShieldCheck size={14} />
                        {t.superAdminEntry}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setIsSupportModalOpen(true);
                      }}
                      className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700/60"
                    >
                      <LifeBuoy size={14} />
                      {t.supportButton}
                    </button>

                    <div className="flex justify-center">
                      <PWAInstallButton t={t} className="w-full" />
                    </div>

                    <button
                      type="button"
                      onClick={() => signOut(auth)}
                      className="w-full py-2 px-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-red-100 dark:hover:bg-red-900/30"
                    >
                      <LogOut size={14} />
                      {t.signOut}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Tablet & Narrow-Desktop Sub-Navigation Bar (640px - 1023px) */}
        {showAcademicShell && activeProfile && (
          <nav
            className="hidden sm:flex lg:hidden border-t border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/95"
            aria-label="Navigation académique"
          >
            <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 flex items-center gap-6 overflow-x-auto">
              <DesktopTabButton tab="dashboard" label={t.dashboard} />
              <DesktopTabButton tab="subjects" label={t.subjects} />
              <DesktopTabButton tab="grades" label={t.grades} />
              <DesktopTabButton tab="periods" label={t.periods} />
              <DesktopTabButton tab="exams" label={t.exams} />
            </div>
          </nav>
        )}
      </header>

      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24">
        {/* Global Announcements & Active Break-Glass Support Transparency */}
        {targetedAnnouncements.length > 0 && (
          <div className="mb-4 space-y-2">
            {targetedAnnouncements.map((ann) => (
              <div
                key={ann.id}
                className={`p-3.5 rounded-xl border text-sm flex items-start gap-3 ${
                  ann.severity === 'maintenance'
                    ? 'bg-rose-50 dark:bg-rose-900/20 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                    : ann.severity === 'warning'
                      ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                      : 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200'
                }`}
              >
                <Megaphone size={16} className="shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">{ann.title}</span> — <span>{ann.message}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeBreakGlassSessions.length > 0 && (
          <div className="mb-5 space-y-2">
            {activeBreakGlassSessions.map((session) => (
              <div
                key={session.id}
                className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert size={16} className="shrink-0 text-amber-600" />
                  <span>
                    <span className="font-bold">{t.breakGlassBannerTitle}</span> · {session.actorName} (
                    {session.reason})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void revokeAuditedSupportSession({
                      session,
                      actorUid: authUser.uid,
                      actorRole: 'user',
                    })
                  }
                  className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700"
                >
                  {t.breakGlassBannerRevoke}
                </button>
              </div>
            ))}
          </div>
        )}

        {noticeBanner && (
          <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle size={16} />
              {noticeBanner}
            </span>
            <button type="button" onClick={() => setNoticeBanner(null)}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* Workspace Content */}
        <>
            {/* LocalStorage migration banner */}
            {showMigrationBanner && (
              <div className="mb-6 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h3 className="font-bold text-sm text-blue-900 dark:text-blue-200 flex items-center gap-2">
                    <Upload size={16} />
                    {t.migrationBannerTitle}
                  </h3>
                  <p className="text-xs text-blue-700 dark:text-blue-300 mt-0.5">
                    {t.migrationBannerDesc(
                      legacySnapshot.periods.length,
                      legacySnapshot.subjects.length,
                      legacySnapshot.grades.length
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleSkipMigration}
                    disabled={migrationBusy}
                    className="px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 text-xs font-semibold text-blue-800 dark:text-blue-200 hover:bg-blue-100/60"
                  >
                    {t.migrationSkipBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleMigrateLocalStorage}
                    disabled={migrationBusy}
                    className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                  >
                    {t.migrationImportBtn}
                  </button>
                </div>
              </div>
            )}

            {/* School Space */}
            {activeSpace === 'school' && activeSchoolId && !selectedSchoolStudent && (
              <div className="space-y-4">
                {schoolLinks.length > 1 && (
                  <div className="flex items-center gap-3">
                    <select
                      value={activeSchoolId}
                      onChange={(e) => setActiveSchoolId(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-semibold"
                    >
                      {schoolLinks.map((s) => (
                        <option key={s.schoolId} value={s.schoolId}>
                          {s.schoolName} ({s.role})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <SchoolWorkspace
                  user={authUser}
                  schoolId={activeSchoolId}
                  language={language}
                  validityHours={globalConfig.invitationValidityHours}
                  onOpenStudentProfile={(profile, pTemplates, sTemplates) => {
                    setSchoolTemplatesCache({ periods: pTemplates, subjects: sTemplates });
                    setSelectedSchoolStudent(profile);
                    setActiveTab('grades');
                  }}
                  t={t}
                />
              </div>
            )}

            {/* School Managing a Specific Student */}
            {activeSpace === 'school' && selectedSchoolStudent && (
              <div className="mb-6 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedSchoolStudent(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/50"
                  >
                    <ArrowLeft size={14} />
                    {t.backToSchoolConsole}
                  </button>
                  <div>
                    <p className="font-bold text-sm text-indigo-950 dark:text-indigo-100">
                      {selectedSchoolStudent.firstName} {selectedSchoolStudent.lastName}
                    </p>
                    <p className="text-xs text-indigo-700 dark:text-indigo-300">
                      {selectedSchoolStudent.className || 'Classe'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSyncSchoolTemplates}
                  disabled={syncBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  <RefreshCw size={14} className={syncBusy ? 'animate-spin' : ''} />
                  {t.syncTemplatesBtn}
                </button>
              </div>
            )}

            {/* Family/Student management bars removed from main workspace — all relocated to « Mon profil et paramètres » */}

            {/* Read-only Affiliation Notice */}
            {showAcademicShell && activeProfile && isReadOnly && (
              <div className="mb-6 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex items-start gap-3">
                <Lock size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    {(activeSpace === 'family' && activeProfile.managementOwnerType !== 'school'
                      ? t.readOnlyParentBadge
                      : t.readOnlyOfficialBadge)}{' '}
                    · {activeProfile.firstName} {activeProfile.lastName}
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                    {activeProfile.managementOwnerType === 'school'
                      ? t.readOnlySchoolNotice
                      : activeSpace === 'family' && activeProfile.managementOwnerType === 'student'
                        ? t.readOnlyStudentParentNotice
                        : activeSpace === 'family'
                          ? t.readOnlyFamilyReaderNotice
                          : t.readOnlyFamilyNotice}
                  </p>
                </div>
              </div>
            )}

            {/* Academic Shell (Dashboard / Subjects / Grades / Periods / Guide) */}
            {showAcademicShell && activeProfile && (
              <>
                {activeTab !== 'dashboard' && activeTab !== 'guide' && (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6 gap-4">
                    <div className="flex-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {activeProfile.firstName} {activeProfile.lastName} ·{' '}
                      {activeProfile.managementOwnerType === 'school'
                        ? t.managedBySchool
                        : activeProfile.managementOwnerType === 'family'
                        ? t.managedByFamily
                        : activeSpace === 'family'
                          ? t.managedByStudentParentCoManage
                          : t.managedByStudent}
                    </div>
                    <div className="flex justify-center sm:justify-end items-start gap-4">
                      {periodsInSameYear.length > 1 && annualAverage > 0 && (
                        <div className="text-center sm:text-right">
                          <p className="text-sm text-slate-500 dark:text-slate-400">
                            {t.annualAverage}
                          </p>
                          <p className="text-3xl font-bold text-purple-600 dark:text-purple-400">
                            {annualAverage.toFixed(2)}
                            <span className="text-lg font-normal text-slate-500">/20</span>
                          </p>
                        </div>
                      )}
                      {subjects.length > 0 && (
                        <div className="text-center sm:text-right">
                          <p className="text-sm text-slate-500 dark:text-slate-400">
                            {t.periodGoalHeader}
                          </p>
                          <p className="text-3xl font-bold text-slate-600 dark:text-slate-400">
                            {activePeriodGoal.toFixed(2)}
                            <span className="text-lg font-normal text-slate-500">/20</span>
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div>{renderTabContent()}</div>
              </>
            )}
          </>
      </main>

      {/* Mobile Navigation */}
      {showAcademicShell && activeProfile && (
        <nav className="fixed bottom-0 left-0 right-0 z-20 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 sm:hidden">
          <div className="container mx-auto flex justify-around h-16 max-w-lg">
            <MobileTabButton tab="dashboard" icon={BarChart} label={t.dashboard} />
            <MobileTabButton tab="subjects" icon={Book} label={t.subjects} />
            <MobileTabButton tab="grades" icon={ClipboardCheck} label={t.grades} />
            <MobileTabButton tab="periods" icon={Calendar} label={t.periods} />
            <MobileTabButton tab="exams" icon={Award} label={t.exams} />
          </div>
        </nav>
      )}

      {/* Additional Workspace Creation / Invite Claim Modal */}
      {isWorkspaceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl">
            <OnboardingWorkspaceModal
              user={authUser}
              autonomousProfile={autonomousStudentProfile}
              account={account}
              canClose={true}
              onClose={() => setIsWorkspaceModalOpen(false)}
              onCompleted={handleWorkspaceCompleted}
              t={t}
            />
          </div>
        </div>
      )}

      <SupportWidgetModal
        isOpen={isSupportModalOpen}
        onClose={() => setIsSupportModalOpen(false)}
        language={language}
        uid={authUser.uid}
        displayName={account?.displayName || authUser.displayName || authUser.email || 'Utilisateur'}
        email={authUser.email}
        activeSpace={activeSpace}
        activeBreakGlassSessions={activeBreakGlassSessions}
      />

      {consentStatus === 'pending' && <ConsentBanner onConsent={handleConsent} t={t} />}
      <AdModal
        isOpen={isAdModalOpen}
        onDiscover={() => setIsAdModalOpen(false)}
        onDismiss={handleAdDismiss}
        t={t}
      />
      {showChronoFlowFab && <ChronoFlowFAB t={t} />}
      <OfflineIndicator t={t} />
    </div>
  );
};

export default App;