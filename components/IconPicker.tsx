import React from 'react';
import * as Icons from 'lucide-react';
import { Sparkles } from 'lucide-react';

// Curated contextual icon library covering school & university disciplines
export const availableIcons = {
  Book: Icons.Book,
  BookOpen: Icons.BookOpen,
  Pencil: Icons.Pencil,
  PenTool: Icons.PenTool,
  Languages: Icons.Languages,
  MessageCircle: Icons.MessageCircle,
  Calculator: Icons.Calculator,
  Sigma: Icons.Sigma,
  Pi: Icons.Pi,
  Compass: Icons.Compass,
  Atom: Icons.Atom,
  FlaskConical: Icons.FlaskConical,
  Microscope: Icons.Microscope,
  Dna: Icons.Dna,
  Leaf: Icons.Leaf,
  HeartPulse: Icons.HeartPulse,
  Brain: Icons.Brain,
  Globe: Icons.Globe,
  Landmark: Icons.Landmark,
  ScrollText: Icons.ScrollText,
  Scale: Icons.Scale,
  TrendingUp: Icons.TrendingUp,
  Briefcase: Icons.Briefcase,
  Coins: Icons.Coins,
  Code: Icons.Code,
  Terminal: Icons.Terminal,
  Cpu: Icons.Cpu,
  Database: Icons.Database,
  Bot: Icons.Bot,
  Wrench: Icons.Wrench,
  Zap: Icons.Zap,
  Building2: Icons.Building2,
  Palette: Icons.Palette,
  Camera: Icons.Camera,
  Film: Icons.Film,
  Music: Icons.Music,
  Theater: Icons.Theater,
  Dumbbell: Icons.Dumbbell,
  ChefHat: Icons.ChefHat,
  GraduationCap: Icons.GraduationCap,
};

export type IconName = keyof typeof availableIcons;

export const iconLabelsFr: Record<IconName, string> = {
  Book: 'Littérature / Général',
  BookOpen: 'Lecture / Lettres',
  Pencil: 'Français / Rédaction',
  PenTool: 'Design / Calligraphie',
  Languages: 'Langues vivantes',
  MessageCircle: 'Oral / Communication',
  Calculator: 'Mathématiques / Calcul',
  Sigma: 'Algèbre / Statistiques',
  Pi: 'Géométrie / Trigonométrie',
  Compass: 'Architecture / Dessin tech.',
  Atom: 'Physique',
  FlaskConical: 'Chimie / Sciences',
  Microscope: 'SVT / Biologie',
  Dna: 'Génétique / Biochimie',
  Leaf: 'Écologie / Géologie',
  HeartPulse: 'Médecine / Santé',
  Brain: 'Philosophie / Psychologie',
  Globe: 'Géographie / Monde',
  Landmark: 'Histoire / Politique',
  ScrollText: 'Histoire ancienne / Classiques',
  Scale: 'Droit / Justice / EMC',
  TrendingUp: 'Économie / Finance',
  Briefcase: 'Gestion / Management',
  Coins: 'Comptabilité / Fiscalité',
  Code: 'Informatique / Code',
  Terminal: 'Algorithmique / Systèmes',
  Cpu: 'Électronique / Hardware',
  Database: 'Bases de données / Data',
  Bot: 'IA / Robotique',
  Wrench: 'Mécanique / Technologie',
  Zap: 'Électricité / Énergie',
  Building2: 'Génie civil / Urbanisme',
  Palette: 'Arts plastiques / Peinture',
  Camera: 'Photographie / Médias',
  Film: 'Cinéma / Audiovisuel',
  Music: 'Musique / Solfège',
  Theater: 'Théâtre / Arts dramatiques',
  Dumbbell: 'EPS / Sport',
  ChefHat: 'Cuisine / Hôtellerie',
  GraduationCap: 'Mémoire / Stage / Projet',
};

interface IconPickerProps {
  value: IconName | undefined;
  onChange: (iconName: IconName) => void;
  suggestedIcons?: IconName[];
  language?: 'fr' | 'en';
  t: any;
}

const IconPicker: React.FC<IconPickerProps> = ({
  value,
  onChange,
  suggestedIcons = [],
  language = 'fr',
  t,
}) => {
  const isFr = language === 'fr';
  const uniqueSuggestions = Array.from(new Set(suggestedIcons)).filter(
    (name) => name in availableIcons
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-sm font-medium">{t.icon}</label>
        {uniqueSuggestions.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
              <Sparkles size={12} />
              {isFr ? 'Suggestions :' : 'Suggested:'}
            </span>
            {uniqueSuggestions.map((iconName) => {
              const Icon = availableIcons[iconName];
              const isSelected = value === iconName;
              const label = isFr ? iconLabelsFr[iconName] : iconName;
              return (
                <button
                  key={`sug_${iconName}`}
                  type="button"
                  onClick={() => onChange(iconName)}
                  title={label}
                  aria-label={`${t.selectIcon} ${label}`}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800'
                  }`}
                >
                  <Icon size={14} />
                  <span className="hidden sm:inline">{label.split(' / ')[0]}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-2 p-2 border rounded-lg bg-slate-100 dark:bg-slate-900/50 dark:border-slate-700">
        {(Object.keys(availableIcons) as IconName[]).map((iconName) => {
          const Icon = availableIcons[iconName];
          const isSelected = value === iconName;
          const isSuggested = uniqueSuggestions.includes(iconName);
          const label = isFr ? iconLabelsFr[iconName] : iconName;
          return (
            <button
              key={iconName}
              type="button"
              onClick={() => onChange(iconName)}
              className={`relative flex items-center justify-center p-2 rounded-md transition-all duration-150 ${
                isSelected
                  ? 'bg-blue-500 text-white ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-800'
                  : isSuggested
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 ring-1 ring-indigo-300 dark:ring-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900'
                    : 'bg-white dark:bg-slate-600 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-slate-700 dark:text-slate-200'
              }`}
              aria-label={`${t.selectIcon} ${label}`}
              title={label}
            >
              <Icon size={20} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default IconPicker;