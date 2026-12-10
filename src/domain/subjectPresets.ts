import type { IconName } from '../../components/IconPicker';

export const SUBJECT_COLOR_PALETTE: readonly string[] = [
  '#2563eb', // Cobalt Blue
  '#16a34a', // Emerald Green
  '#dc2626', // Crimson Red
  '#9333ea', // Purple
  '#ea580c', // Vivid Orange
  '#0891b2', // Cyan
  '#db2777', // Magenta Pink
  '#4f46e5', // Indigo
  '#ca8a04', // Amber Gold
  '#059669', // Jade
  '#e11d48', // Rose
  '#7c3aed', // Violet
  '#0284c7', // Sky Blue
  '#65a30d', // Lime Green
  '#d97706', // Warm Ochre
  '#0d9488', // Teal
  '#c026d3', // Fuchsia
  '#0369a1', // Deep Ocean
  '#be123c', // Ruby
  '#15803d', // Forest Green
  '#b45309', // Copper
  '#1d4ed8', // Royal Blue
  '#6d28d9', // Deep Violet
  '#475569', // Slate
];

function normalizeHex(hex: string | null | undefined): string | null {
  if (!hex) return null;
  const trimmed = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function colorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Picks a random #rrggbb color not already present in `existingColors`.
 * Prioritizes visually distinct curated colors; when all curated colors are used,
 * generates a vivid random HSL color maximizing distance from existing colors.
 */
export function pickUniqueRandomSubjectColor(
  existingColors: Iterable<string | null | undefined>
): string {
  const usedList: string[] = [];
  const usedSet = new Set<string>();
  for (const raw of existingColors) {
    const norm = normalizeHex(raw);
    if (norm && !usedSet.has(norm)) {
      usedSet.add(norm);
      usedList.push(norm);
    }
  }

  const unusedCurated = SUBJECT_COLOR_PALETTE.filter((c) => !usedSet.has(c.toLowerCase()));
  if (unusedCurated.length > 0) {
    // Prefer colors with strong perceptual separation from already-used colors
    const wellSeparated = unusedCurated.filter((candidate) =>
      usedList.every((used) => colorDistance(candidate, used) >= 55)
    );
    const pool = wellSeparated.length > 0 ? wellSeparated : unusedCurated;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // All curated colors are exhausted: synthesize random vivid colors and pick the most distinct unused one
  let bestCandidate = '';
  let bestMinDist = -1;
  for (let i = 0; i < 64; i++) {
    const h = Math.floor(Math.random() * 360);
    const s = 66 + Math.floor(Math.random() * 20);
    const l = 42 + Math.floor(Math.random() * 14);
    const hex = hslToHex(h, s, l);
    if (usedSet.has(hex)) continue;
    const minDist =
      usedList.length === 0
        ? 999
        : Math.min(...usedList.map((used) => colorDistance(hex, used)));
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestCandidate = hex;
    }
  }

  if (bestCandidate) return bestCandidate;

  // Deterministic final fallback guaranteeing uniqueness
  for (let n = 0; n < 4096; n++) {
    const hex = `#${((0x1855aa + n * 7919) % 0xffffff).toString(16).padStart(6, '0')}`;
    if (!usedSet.has(hex)) return hex;
  }
  return '#2563eb';
}

export function normalizeSuggestionText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’\-_/.,:;()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface IconRule {
  icon: IconName;
  exactTerms: string[];
  stemTerms: string[];
}

const ICON_RULES: IconRule[] = [
  {
    icon: 'Calculator',
    exactTerms: ['math', 'maths', 'calcul', 'arithmetique', 'comptabilite', 'compta', 'actuariat'],
    stemTerms: ['mathemat', 'arithm', 'calcul', 'comptab', 'statist'],
  },
  {
    icon: 'Sigma',
    exactTerms: ['algebre', 'analyse', 'statistique', 'statistiques', 'probabilite', 'probabilites', 'stats', 'topologie'],
    stemTerms: ['algebr', 'probab', 'stochast', 'econometr', 'statist'],
  },
  {
    icon: 'Pi',
    exactTerms: ['geometrie', 'trigonometrie', 'trigo'],
    stemTerms: ['geometr', 'trigonom'],
  },
  {
    icon: 'Atom',
    exactTerms: ['physique', 'physics', 'quantique', 'nucleaire', 'thermodynamique', 'optique', 'astrophysique', 'pc'],
    stemTerms: ['physiq', 'quant', 'nuclea', 'thermodyn', 'astrophys', 'optiqu'],
  },
  {
    icon: 'FlaskConical',
    exactTerms: ['chimie', 'chemistry', 'biochimie', 'organique', 'laboratoire', 'tp chimie'],
    stemTerms: ['chimi', 'chemi', 'molecul', 'pharmac'],
  },
  {
    icon: 'Microscope',
    exactTerms: ['svt', 'biologie', 'bio', 'microbiologie', 'histologie', 'science', 'sciences', 'tp'],
    stemTerms: ['biolog', 'microb', 'cellul', 'immunol', 'bacteri'],
  },
  {
    icon: 'Dna',
    exactTerms: ['genetique', 'genomique', 'biotechnologie', 'biotech'],
    stemTerms: ['genet', 'genom', 'adn', 'dna', 'biotech', 'bioch'],
  },
  {
    icon: 'HeartPulse',
    exactTerms: ['medecine', 'sante', 'anatomie', 'physiologie', 'secourisme', 'infirmier', 'cardiologie', 'pass', 'las'],
    stemTerms: ['medec', 'anatom', 'physiol', 'pathol', 'chirurg', 'infirm', 'cliniqu', 'sanit'],
  },
  {
    icon: 'Leaf',
    exactTerms: ['ecologie', 'environnement', 'agronomie', 'botanique', 'geologie', 'terre', 'climat', 'developpement durable'],
    stemTerms: ['ecolog', 'environ', 'agron', 'botan', 'geolog', 'veget', 'forest'],
  },
  {
    icon: 'Brain',
    exactTerms: ['philosophie', 'philo', 'psychologie', 'psycho', 'neurosciences', 'cognition', 'sociologie', 'socio', 'logique'],
    stemTerms: ['philosoph', 'psychol', 'neurosc', 'cognit', 'sociol', 'anthrop'],
  },
  {
    icon: 'Languages',
    exactTerms: [
      'anglais', 'english', 'espagnol', 'spanish', 'allemand', 'german', 'italien', 'portugais',
      'arabe', 'chinois', 'mandarin', 'japonais', 'russe', 'lv1', 'lv2', 'lv3', 'lve', 'langue', 'langues', 'traduction', 'anglais des affaires',
    ],
    stemTerms: ['langue', 'linguist', 'traduc', 'anglai', 'espagn', 'alleman', 'italien', 'chinois', 'japonai', 'biling'],
  },
  {
    icon: 'Pencil',
    exactTerms: ['francais', 'french', 'orthographe', 'grammaire', 'redaction', 'ecriture', 'dictee', 'expression ecrite', 'synthese'],
    stemTerms: ['francai', 'orthogr', 'gramm', 'redac', 'ecrit', 'dissert'],
  },
  {
    icon: 'BookOpen',
    exactTerms: ['lecture', 'comprehension', 'lettres', 'humanites', 'hlp', 'latin', 'grec'],
    stemTerms: ['lectur', 'lettre', 'humanit', 'classiq', 'roman', 'poesie'],
  },
  {
    icon: 'Book',
    exactTerms: ['litterature', 'literature', 'culture generale', 'documentation', 'bibliographie'],
    stemTerms: ['litterat', 'cultur'],
  },
  {
    icon: 'MessageCircle',
    exactTerms: ['oral', 'grand oral', 'expression orale', 'communication', 'rhetorique', 'eloquence', 'debat', 'presentation'],
    stemTerms: ['communi', 'rhetor', 'eloquen', 'expression oral', 'prise de parole'],
  },
  {
    icon: 'Landmark',
    exactTerms: ['histoire', 'history', 'hg', 'institutions', 'sciences politiques', 'science po', 'hggsp', 'patrimoine', 'civilisation'],
    stemTerms: ['histoir', 'histor', 'politiq', 'geopol', 'institu', 'civilis'],
  },
  {
    icon: 'Globe',
    exactTerms: ['geographie', 'geo', 'geography', 'relations internationales', 'cartographie', 'monde'],
    stemTerms: ['geograp', 'cartogr', 'internat', 'mondial', 'territ'],
  },
  {
    icon: 'ScrollText',
    exactTerms: ['droit constitutionnel', 'lettres classiques', 'histoire ancienne', 'archive', 'charte'],
    stemTerms: ['constitut', 'antiqu', 'mythol', 'paleog'],
  },
  {
    icon: 'Scale',
    exactTerms: ['droit', 'law', 'juridique', 'justice', 'emc', 'ethique', 'deontologie', 'fiscalite', 'penal', 'civil'],
    stemTerms: ['droit', 'jurid', 'justic', 'penal', 'constit', 'ethiqu', 'deontol', 'legisl'],
  },
  {
    icon: 'TrendingUp',
    exactTerms: ['economie', 'eco', 'economics', 'ses', 'finance', 'marches', 'macroeconomie', 'microeconomie', 'bourse'],
    stemTerms: ['econom', 'financ', 'macroec', 'microec', 'burs', 'invest'],
  },
  {
    icon: 'Briefcase',
    exactTerms: ['management', 'gestion', 'commerce', 'marketing', 'entreprise', 'rh', 'ressources humaines', 'strategie', 'stmg', 'audit'],
    stemTerms: ['manag', 'gesti', 'commerc', 'market', 'entrepr', 'entrepre', 'vent', 'negoc'],
  },
  {
    icon: 'Coins',
    exactTerms: ['comptabilite generale', 'finance entreprise', 'tresorerie', 'budget', 'fiscal', 'banque'],
    stemTerms: ['tresor', 'fiscal', 'banqu', 'audit'],
  },
  {
    icon: 'Code',
    exactTerms: ['informatique', 'info', 'nsi', 'snt', 'code', 'programmation', 'developpement', 'dev', 'web', 'html', 'python', 'javascript', 'java'],
    stemTerms: ['informat', 'program', 'develop', 'logiciel', 'codag', 'web'],
  },
  {
    icon: 'Terminal',
    exactTerms: ['algorithmique', 'algo', 'systeme', 'systemes', 'linux', 'unix', 'devops', 'reseau', 'reseaux', 'cybersecurite', 'securite'],
    stemTerms: ['algorit', 'system', 'reseau', 'cyber', 'securit', 'compil'],
  },
  {
    icon: 'Database',
    exactTerms: ['bdd', 'sql', 'data', 'data science', 'big data', 'donnees', 'nosql'],
    stemTerms: ['base de donn', 'bases de donn', 'donnee', 'datasci', 'analytics'],
  },
  {
    icon: 'Cpu',
    exactTerms: ['electronique', 'architecture', 'si', 'automatique', 'microcontroleur', 'embarque', 'hardware', 'sti2d'],
    stemTerms: ['electron', 'automat', 'micropro', 'numeriq', 'signal', 'telec'],
  },
  {
    icon: 'Bot',
    exactTerms: ['ia', 'ai', 'intelligence artificielle', 'robotique', 'machine learning', 'deep learning', 'mecatronique'],
    stemTerms: ['robot', 'mecatron', 'intelligence artif', 'neural'],
  },
  {
    icon: 'Wrench',
    exactTerms: ['mecanique', 'meca', 'technologie', 'techno', 'atelier', 'maintenance', 'genie mecanique', 'fabrication'],
    stemTerms: ['mecaniq', 'technol', 'indus', 'fabric', 'mainten'],
  },
  {
    icon: 'Zap',
    exactTerms: ['electricite', 'electrotechnique', 'energie', 'energies', 'electromagnetisme'],
    stemTerms: ['electr', 'energe', 'electromagn'],
  },
  {
    icon: 'Compass',
    exactTerms: ['architecture', 'dessin technique', 'cao', 'dao', 'topographie', 'navigation'],
    stemTerms: ['archit', 'topogr', 'dessin indus', 'modelis'],
  },
  {
    icon: 'Building2',
    exactTerms: ['genie civil', 'urbanisme', 'btp', 'construction', 'amenagement'],
    stemTerms: ['urban', 'construc', 'batiment', 'genie civil'],
  },
  {
    icon: 'Palette',
    exactTerms: ['art', 'arts', 'arts plastiques', 'dessin', 'peinture', 'beaux arts', 'graphisme', 'design'],
    stemTerms: ['artistiq', 'plastiqu', 'peintur', 'dessin', 'sculpt', 'graphi', 'illustrat'],
  },
  {
    icon: 'PenTool',
    exactTerms: ['design graphique', 'calligraphie', 'typographie', 'arts appliques', 'std2a'],
    stemTerms: ['calligr', 'typogr', 'maquet', 'ux', 'ui'],
  },
  {
    icon: 'Camera',
    exactTerms: ['photographie', 'photo', 'audiovisuel', 'medias', 'journalisme'],
    stemTerms: ['photogr', 'audiovis', 'journal', 'media'],
  },
  {
    icon: 'Film',
    exactTerms: ['cinema', 'montage', 'animation', 'video', 'realisation'],
    stemTerms: ['cinem', 'animat', 'montag', 'scenari'],
  },
  {
    icon: 'Music',
    exactTerms: ['musique', 'music', 'solfege', 'chant', 'instrument', 'harmonie', 'chorale', 'conservatoire'],
    stemTerms: ['musi', 'solfeg', 'choral', 'acoust', 'instrum'],
  },
  {
    icon: 'Theater',
    exactTerms: ['theatre', 'arts dramatiques', 'drama', 'scene', 'improvisation'],
    stemTerms: ['theatr', 'dramat', 'scen'],
  },
  {
    icon: 'Dumbbell',
    exactTerms: ['sport', 'eps', 'education physique', 'natation', 'athletisme', 'gym', 'pe', 'staps', 'fitness'],
    stemTerms: ['sport', 'physique et sport', 'athlet', 'gymnast', 'entrain'],
  },
  {
    icon: 'ChefHat',
    exactTerms: ['cuisine', 'gastronomie', 'hotellerie', 'restauration', 'patisserie', 'nutrition'],
    stemTerms: ['cuisin', 'gastron', 'hotell', 'patiss', 'culinair', 'nutri'],
  },
  {
    icon: 'GraduationCap',
    exactTerms: ['methodologie', 'methode', 'stage', 'memoire', 'these', 'soutenance', 'projet', 'pfe', 'orientation', 'tpe'],
    stemTerms: ['methodo', 'soutenan', 'orientat', 'tutor', 'universit'],
  },
];

export interface IconSuggestionResult {
  primary: IconName;
  suggestions: IconName[];
}

export function suggestSubjectIcons(name: string): IconSuggestionResult {
  const normalized = normalizeSuggestionText(name);
  if (!normalized) {
    return { primary: 'Book', suggestions: ['Book', 'Calculator', 'FlaskConical', 'Languages'] };
  }

  const words = normalized.split(' ').filter(Boolean);
  const scores = new Map<IconName, number>();

  for (const rule of ICON_RULES) {
    let score = 0;

    // Exact token & multi-word phrase matches
    for (const term of rule.exactTerms) {
      if (term.includes(' ')) {
        if (normalized.includes(term)) {
          score += 20 + term.length;
        }
      } else {
        for (const w of words) {
          if (w === term) {
            score += 25 + term.length;
          }
        }
      }
    }

    // Stem / prefix matches (for plurals, inflections, compounds like "biologie", "mathematiques")
    for (const stem of rule.stemTerms) {
      if (stem.includes(' ')) {
        if (normalized.includes(stem)) {
          score += 14 + stem.length;
        }
      } else {
        for (const w of words) {
          if (w.startsWith(stem) || (stem.length >= 5 && w.includes(stem))) {
            score += 12 + stem.length;
          }
        }
      }
    }

    if (score > 0) {
      scores.set(rule.icon, (scores.get(rule.icon) || 0) + score);
    }
  }

  const ranked = Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([icon]) => icon);

  if (ranked.length === 0) {
    return { primary: 'Book', suggestions: ['Book', 'Pencil', 'Calculator', 'FlaskConical'] };
  }

  return {
    primary: ranked[0],
    suggestions: ranked.slice(0, 5),
  };
}
