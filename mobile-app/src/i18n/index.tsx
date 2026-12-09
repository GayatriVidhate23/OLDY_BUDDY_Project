import { useState, createContext, useContext, useEffect } from 'react';
import { storage } from '../services/storage';

type LanguageCode = 'en' | 'hi' | 'mr';

const translations = {
  en: {
    hello: 'Hello',
    talkToBuddy: 'Talk to Buddy',
    myReminders: 'My Reminders',
    callFamily: 'Call Family',
    iNeedHelp: 'I Need Help',
    login: 'Login',
    signOut: 'Sign Out',
    elderGreeting: 'Hello, I am your Buddy',
    isMomOkay: 'Is Mom okay?',
    notSupported: 'Not supported in this app',
  },
  hi: {
    hello: 'नमस्ते',
    talkToBuddy: 'बडी से बात करें',
    myReminders: 'मेरे रिमाइंडर',
    callFamily: 'परिवार को कॉल करें',
    iNeedHelp: 'मुझे मदद चाहिए',
    login: 'लॉग इन करें',
    signOut: 'साइन आउट',
    elderGreeting: 'नमस्ते, मैं आपका बडी हूँ',
    isMomOkay: 'क्या माँ ठीक हैं?',
    notSupported: 'इस ऐप में समर्थित नहीं है',
  },
  mr: {
    hello: 'नमस्कार',
    talkToBuddy: 'बडीशी बोला',
    myReminders: 'माझी स्मरणपत्रे',
    callFamily: 'कुटुंबाला कॉल करा',
    iNeedHelp: 'मला मदत हवी आहे',
    login: 'लॉग इन करा',
    signOut: 'साइन आउट',
    elderGreeting: 'नमस्कार, मी तुमचा बडी आहे',
    isMomOkay: 'आई ठीक आहेत का?',
    notSupported: 'या ॲपमध्ये समर्थित नाही',
  },
};

type Translations = typeof translations.en;

interface I18nContextType {
  lang: LanguageCode;
  t: (key: keyof Translations) => string;
  setLang: (lang: LanguageCode) => void;
}

export const I18nContext = createContext<I18nContextType | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LanguageCode>('en');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    storage.getItem('language_pref').then((val) => {
      if (val === 'en' || val === 'hi' || val === 'mr') {
        setLangState(val);
      } else if (val) {
        setLangState('hi');
      }
      setLoaded(true);
    });
  }, []);

  const setLang = async (newLang: LanguageCode) => {
    setLangState(newLang);
    await storage.setItem('language_pref', newLang);
  };

  const t = (key: keyof Translations) => {
    return translations[lang][key] || translations['en'][key];
  };

  if (!loaded) return null;

  return (
    <I18nContext.Provider value={{ lang, t, setLang }}>
      {children}
    </I18nContext.Provider>
  );
}

export const useTranslation = () => {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useTranslation must be used within I18nProvider');
  return context;
};
