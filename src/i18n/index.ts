// Interface translations (fork customization, see CUSTOMIZACOES.md).
// Texts live in locales/<lng>.json with stable keys: <path of the component>.<slug of the English text>.
// Default language is pt-BR; override with VITE_DEFAULT_LOCALE or localStorage "locale" (setLocale).
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { enUS, ptBR } from 'date-fns/locale';
import en from './locales/en.json';
import ptBRMessages from './locales/pt-BR.json';

export const SUPPORTED_LOCALES = ['pt-BR', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
const STORAGE_KEY = 'locale';

function initialLocale(): Locale {
  let stored: string | null = null;
  try {
    stored = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  } catch {
    stored = null;
  }
  const wanted = stored || import.meta.env.VITE_DEFAULT_LOCALE || 'pt-BR';
  return (SUPPORTED_LOCALES as readonly string[]).includes(wanted) ? (wanted as Locale) : 'pt-BR';
}

// Synchronous init (inline resources, initAsync: false) so module-level t() calls already get translations.
i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, 'pt-BR': { translation: ptBRMessages } },
  lng: initialLocale(),
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false }, // React already escapes
});

if (typeof document !== 'undefined') document.documentElement.lang = i18n.language;

export const t = i18n.t.bind(i18n);

/** Intl locale for dates and numbers (toLocaleDateString, Intl.DateTimeFormat). */
export const locale = (): string => (i18n.language === 'en' ? 'en-US' : i18n.language);

/** date-fns locale for format()/formatDistanceToNow(). */
export const dateLocale = () => (i18n.language === 'en' ? enUS : ptBR);

/** Switch language; texts computed at module load need a reload. */
export function setLocale(lng: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // storage unavailable: language change lasts only for this page
  }
  window.location.reload();
}

export default i18n;
