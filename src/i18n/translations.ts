export type Language = 'fr' | 'en' | 'ar';

export const TRANSLATIONS: Record<
  Language,
  {
    brand: string;
    subtitle: string;
    setupTitle: string;
    setupSubtitle: string;
    loginTitle: string;
    loginSubtitle: string;
    email: string;
    password: string;
    fullName: string;
    groupName: string;
    includeDemo: string;
    demoClientPasswordLabel: string;
    createAdminBtn: string;
    signInBtn: string;
    signOut: string;
    localOnlyBadge: string;
    connectedBadge: string;
    offlineServerWarning: string;
    nav: {
      overview: string;
      companies: string;
      dossiers: string;
      analysis: string;
      indicators: string;
      scenarios: string;
      bonds: string;
      actions: string;
      assistant: string;
      reports: string;
      notifications: string;
      users: string;
      audit: string;
      settings: string;
    };
    common: {
      company: string;
      period: string;
      search: string;
      status: string;
      save: string;
      cancel: string;
      create: string;
      submit: string;
      approve: string;
      reject: string;
      requestCorrection: string;
      launchDiagnosis: string;
      exportXlsx: string;
      exportCsv: string;
      exportPdf: string;
      loading: string;
      empty: string;
      demoNotice: string;
      actualLabel: string;
      simulationLabel: string;
      preliminaryLabel: string;
      missingInputs: string;
    };
  }
> = {
  fr: {
    brand: 'Stratum Finance',
    subtitle: 'Plateforme d’intelligence financière et d’aide à la décision',
    setupTitle: 'Configuration initiale de l’administrateur système',
    setupSubtitle: 'Créez le premier compte propriétaire local. Aucun mot de passe par défaut n’est intégré.',
    loginTitle: 'Connexion sécurisée',
    loginSubtitle: 'Accès cloisonné par rôle et par entité du groupe.',
    email: 'Adresse e-mail professionnelle',
    password: 'Mot de passe (8 caractères min.)',
    fullName: 'Nom complet',
    groupName: 'Nom du groupe / organisation',
    includeDemo: 'Charger le jeu de données synthétiques DEMO DATA (Groupe Horizon Industriel — hors OCP)',
    demoClientPasswordLabel: 'Mot de passe des comptes DEMO par rôle (optionnel)',
    createAdminBtn: 'Initialiser la plateforme',
    signInBtn: 'Se connecter',
    signOut: 'Déconnexion',
    localOnlyBadge: 'Mode Local Strict',
    connectedBadge: 'Mode Connecté Optionnel',
    offlineServerWarning: 'Déconnecté du serveur local — affichage hors ligne limité.',
    nav: {
      overview: 'Vue d’ensemble',
      companies: 'Sociétés & Filiales',
      dossiers: 'Dossiers & PDF',
      analysis: 'Analyse Financière',
      indicators: 'Indicateurs & Formules',
      scenarios: 'Moteur de Scénarios',
      bonds: 'Financement Obligataire',
      actions: 'Plans d’Action & Suivi',
      assistant: 'Assistant IA',
      reports: 'Rapports & Exports',
      notifications: 'Notifications',
      users: 'Utilisateurs & Accès',
      audit: 'Journal d’Audit',
      settings: 'Paramètres & Sauvegardes',
    },
    common: {
      company: 'Société',
      period: 'Exercice',
      search: 'Rechercher…',
      status: 'Statut',
      save: 'Enregistrer',
      cancel: 'Annuler',
      create: 'Créer',
      submit: 'Soumettre au manager',
      approve: 'Approuver le dossier',
      reject: 'Rejeter',
      requestCorrection: 'Demander correction',
      launchDiagnosis: 'Lancer le diagnostic',
      exportXlsx: 'Exporter XLSX',
      exportCsv: 'Exporter CSV',
      exportPdf: 'Exporter PDF',
      loading: 'Chargement des données…',
      empty: 'Aucune donnée enregistrée pour cette sélection.',
      demoNotice: 'DONNÉES DE DÉMONSTRATION SYNTHÉTIQUES (non issues d’entités réelles)',
      actualLabel: 'Réel approuvé',
      simulationLabel: 'Simulation conditionnelle',
      preliminaryLabel: 'Simulation préliminaire',
      missingInputs: 'Données manquantes',
    },
  },
  en: {
    brand: 'Stratum Finance',
    subtitle: 'Enterprise Financial Intelligence & Decision-Support Platform',
    setupTitle: 'Initial System Administrator Setup',
    setupSubtitle: 'Create the first local owner account. No hardcoded passwords are shipped.',
    loginTitle: 'Secure Sign In',
    loginSubtitle: 'Role-based and company-isolated access control.',
    email: 'Work Email',
    password: 'Password (min 8 chars)',
    fullName: 'Full Name',
    groupName: 'Corporate Group Name',
    includeDemo: 'Load synthetic DEMO DATA dataset (Groupe Horizon Industriel — non-OCP sample)',
    demoClientPasswordLabel: 'Demo role accounts password (optional)',
    createAdminBtn: 'Initialize Platform',
    signInBtn: 'Sign In',
    signOut: 'Sign Out',
    localOnlyBadge: 'Strict Local-Only',
    connectedBadge: 'Optional Connected',
    offlineServerWarning: 'Disconnected from local server — limited offline view.',
    nav: {
      overview: 'Overview',
      companies: 'Companies',
      dossiers: 'Dossiers & PDF',
      analysis: 'Financial Analysis',
      indicators: 'Indicators & Formulas',
      scenarios: 'Scenario Engine',
      bonds: 'Bond Financing',
      actions: 'Action Plans & Monitoring',
      assistant: 'AI Assistant',
      reports: 'Reports & Exports',
      notifications: 'Notifications',
      users: 'Users & Access',
      audit: 'Audit Log',
      settings: 'Settings & Backups',
    },
    common: {
      company: 'Company',
      period: 'Period',
      search: 'Search…',
      status: 'Status',
      save: 'Save',
      cancel: 'Cancel',
      create: 'Create',
      submit: 'Submit to Manager',
      approve: 'Approve Dossier',
      reject: 'Reject',
      requestCorrection: 'Request Correction',
      launchDiagnosis: 'Launch Diagnosis',
      exportXlsx: 'Export XLSX',
      exportCsv: 'Export CSV',
      exportPdf: 'Export PDF',
      loading: 'Loading data…',
      empty: 'No records found for this selection.',
      demoNotice: 'SYNTHETIC DEMO DATA (illustrative figures only)',
      actualLabel: 'Approved actual',
      simulationLabel: 'Conditional simulation',
      preliminaryLabel: 'Preliminary simulation',
      missingInputs: 'Missing inputs',
    },
  },
  ar: {
    brand: 'ستراتوم المالية',
    subtitle: 'منصة الذكاء المالي ودعم القرار المؤسسي',
    setupTitle: 'الإعداد الأولي لمسؤول النظام',
    setupSubtitle: 'أنشئ حساب المالك المحلي الأول. لا توجد كلمات مرور افتراضية مخزنة.',
    loginTitle: 'تسجيل دخول آمن',
    loginSubtitle: 'تحكم بالوصول معزول حسب الدور والشركة.',
    email: 'البريد الإلكتروني المهني',
    password: 'كلمة المرور (8 أحرف على الأقل)',
    fullName: 'الاسم الكامل',
    groupName: 'اسم المجموعة / المؤسسة',
    includeDemo: 'تحميل بيانات تجريبية اصطناعية DEMO DATA (أرقام توضيحية)',
    demoClientPasswordLabel: 'كلمة مرور الحسابات التجريبية للأدوار (اختياري)',
    createAdminBtn: 'تهيئة المنصة',
    signInBtn: 'تسجيل الدخول',
    signOut: 'تسجيل الخروج',
    localOnlyBadge: 'الوضع المحلي الصارم',
    connectedBadge: 'الوضع المتصل الاختياري',
    offlineServerWarning: 'انقطع الاتصال بالخادم المحلي — عرض محدود دون اتصال.',
    nav: {
      overview: 'نظرة عامة',
      companies: 'الشركات والفروع',
      dossiers: 'الملفات والوثائق',
      analysis: 'التحليل المالي',
      indicators: 'المؤشرات والمعادلات',
      scenarios: 'محرك السيناريوهات',
      bonds: 'التمويل بالسندات',
      actions: 'خطط العمل والمتابعة',
      assistant: 'المساعد الذكي',
      reports: 'التقارير والتصدير',
      notifications: 'الإشعارات',
      users: 'المستخدمون والصلاحيات',
      audit: 'سجل التدقيق',
      settings: 'الإعدادات والنسخ الاحتياطي',
    },
    common: {
      company: 'الشركة',
      period: 'الفترة المالية',
      search: 'بحث…',
      status: 'الحالة',
      save: 'حفظ',
      cancel: 'إلغاء',
      create: 'إنشاء',
      submit: 'إرسال للمدير',
      approve: 'اعتماد الملف',
      reject: 'رفض',
      requestCorrection: 'طلب تصحيح',
      launchDiagnosis: 'بدء التشخيص',
      exportXlsx: 'تصدير XLSX',
      exportCsv: 'تصدير CSV',
      exportPdf: 'تصدير PDF',
      loading: 'جارٍ تحميل البيانات…',
      empty: 'لا توجد سجلات لهذا الاختيار.',
      demoNotice: 'بيانات تجريبية اصطناعية (للعرض التوضيحي فقط)',
      actualLabel: 'فعلي معتمد',
      simulationLabel: 'محاكاة شرطية',
      preliminaryLabel: 'محاكاة أولية',
      missingInputs: 'بيانات مفقودة',
    },
  },
};
