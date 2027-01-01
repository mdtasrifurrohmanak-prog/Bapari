import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { type AppLanguage, translateBnToEn, translateEnToBn } from './bnEnDictionary';

export type LanguageScope = 'login' | 'customer' | 'admin';

const LEGACY_STORAGE_KEY = 'bapari_lang_v1';
const SCOPE_STORAGE_KEYS: Record<LanguageScope, string> = {
  login: 'bapari_lang_login_v1',
  customer: 'bapari_lang_customer_v1',
  admin: 'bapari_lang_admin_v1',
};

const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'CODE', 'PRE']);
const BN_RE = /[\u0980-\u09FF]/;
const LATIN_RE = /[A-Za-z]/;

interface LanguageContextValue {
  lang: AppLanguage;
  langScope: LanguageScope;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  setScope: (nextScope: LanguageScope) => void;
  setLangForScope: (targetScope: LanguageScope, next: AppLanguage) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'bn',
  langScope: 'login',
  setLang: () => {},
  toggleLang: () => {},
  setScope: () => {},
  setLangForScope: () => {},
});

function readStoredLanguageForScope(scope: LanguageScope): AppLanguage {
  if (typeof window === 'undefined') return 'bn';
  try {
    const scoped = localStorage.getItem(SCOPE_STORAGE_KEYS[scope]);
    if (scoped === 'en' || scoped === 'bn') return scoped;
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy === 'en' || legacy === 'bn') return legacy;
  } catch {
    // Ignore storage read errors in restricted frames
  }
  return 'bn';
}

function writeStoredLanguageForScope(scope: LanguageScope, next: AppLanguage): void {
  try {
    localStorage.setItem(SCOPE_STORAGE_KEYS[scope], next);
  } catch {
    // Ignore storage write errors
  }
}

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (curr.hasAttribute('data-no-translate')) return true;
    if (SKIP_TAGS.has(curr.tagName)) return true;
    curr = curr.parentElement;
  }
  return false;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [langScope, setLangScopeState] = useState<LanguageScope>('login');
  const [langByScope, setLangByScope] = useState<Record<LanguageScope, AppLanguage>>(() => ({
    login: readStoredLanguageForScope('login'),
    customer: readStoredLanguageForScope('customer'),
    admin: readStoredLanguageForScope('admin'),
  }));

  // Tracks when a user explicitly changes language on the Login screen so the
  // newly entered Customer or Admin session adopts that choice immediately.
  const pendingLoginChoiceRef = useRef<AppLanguage | null>(null);

  // Bidirectional lossless WeakMaps:
  // origBnMap holds original Bengali text/attrs translated to English.
  // origEnMap holds original English UI text/attrs translated to Bengali.
  const origBnTextMapRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const origEnTextMapRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const origBnAttrMapRef = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const origEnAttrMapRef = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const originalTitleRef = useRef<string>(typeof document !== 'undefined' ? document.title : '');
  const isApplyingRef = useRef(false);

  const lang = langByScope[langScope];

  const applyToTextNode = useCallback((node: Text, targetLang: AppLanguage) => {
    const parent = node.parentElement;
    if (!parent || shouldSkipElement(parent)) return;

    const current = node.nodeValue ?? '';
    const bnMap = origBnTextMapRef.current;
    const enMap = origEnTextMapRef.current;

    if (targetLang === 'en') {
      // Restore originally English UI text if we previously translated it to BN
      const origEn = enMap.get(node);
      if (origEn !== undefined) {
        if (current !== origEn) node.nodeValue = origEn;
        return;
      }
      // Translate Bengali text to English
      if (BN_RE.test(current)) {
        const translated = translateBnToEn(current);
        if (translated !== current) {
          bnMap.set(node, current);
          node.nodeValue = translated;
        }
      }
    } else {
      // Restore originally Bengali text if we previously translated it to EN
      const origBn = bnMap.get(node);
      if (origBn !== undefined) {
        if (current !== origBn) node.nodeValue = origBn;
        return;
      }
      // Translate exact English UI labels to Bengali
      if (LATIN_RE.test(current) && !BN_RE.test(current)) {
        const translated = translateEnToBn(current);
        if (translated !== current) {
          enMap.set(node, current);
          node.nodeValue = translated;
        }
      }
    }
  }, []);

  const applyToElementAttrs = useCallback((el: Element, targetLang: AppLanguage) => {
    if (shouldSkipElement(el)) return;
    const bnAttrMap = origBnAttrMapRef.current;
    const enAttrMap = origEnAttrMapRef.current;

    for (const attr of TRANSLATABLE_ATTRS) {
      if (!el.hasAttribute(attr)) continue;
      const current = el.getAttribute(attr) ?? '';
      const storedBn = bnAttrMap.get(el);
      const storedEn = enAttrMap.get(el);

      if (targetLang === 'en') {
        if (storedEn && storedEn[attr] !== undefined) {
          if (current !== storedEn[attr]) el.setAttribute(attr, storedEn[attr]);
          continue;
        }
        if (BN_RE.test(current)) {
          const translated = translateBnToEn(current);
          if (translated !== current) {
            const nextStored = storedBn ?? {};
            nextStored[attr] = current;
            bnAttrMap.set(el, nextStored);
            el.setAttribute(attr, translated);
          }
        }
      } else {
        if (storedBn && storedBn[attr] !== undefined) {
          if (current !== storedBn[attr]) el.setAttribute(attr, storedBn[attr]);
          continue;
        }
        if (LATIN_RE.test(current) && !BN_RE.test(current)) {
          const translated = translateEnToBn(current);
          if (translated !== current) {
            const nextStored = storedEn ?? {};
            nextStored[attr] = current;
            enAttrMap.set(el, nextStored);
            el.setAttribute(attr, translated);
          }
        }
      }
    }
  }, []);

  const walkAndApply = useCallback(
    (root: Node, targetLang: AppLanguage) => {
      if (root.nodeType === Node.TEXT_NODE) {
        applyToTextNode(root as Text, targetLang);
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) {
        return;
      }
      if (root.nodeType === Node.ELEMENT_NODE) {
        const el = root as Element;
        if (shouldSkipElement(el)) return;
        applyToElementAttrs(el, targetLang);
      }

      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode(node) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const el = node as Element;
              if (el.hasAttribute('data-no-translate') || SKIP_TAGS.has(el.tagName)) {
                return NodeFilter.FILTER_REJECT;
              }
              return NodeFilter.FILTER_ACCEPT;
            }
            return NodeFilter.FILTER_ACCEPT;
          },
        }
      );

      let curr = walker.nextNode();
      while (curr) {
        if (curr.nodeType === Node.TEXT_NODE) {
          applyToTextNode(curr as Text, targetLang);
        } else if (curr.nodeType === Node.ELEMENT_NODE) {
          applyToElementAttrs(curr as Element, targetLang);
        }
        curr = walker.nextNode();
      }
    },
    [applyToElementAttrs, applyToTextNode]
  );

  const setLangForScope = useCallback((targetScope: LanguageScope, next: AppLanguage) => {
    setLangByScope((prev) => ({ ...prev, [targetScope]: next }));
    writeStoredLanguageForScope(targetScope, next);
    if (targetScope === 'login') {
      pendingLoginChoiceRef.current = next;
    }
  }, []);

  const setLang = useCallback(
    (next: AppLanguage) => {
      setLangForScope(langScope, next);
    },
    [langScope, setLangForScope]
  );

  const toggleLang = useCallback(() => {
    setLang(lang === 'bn' ? 'en' : 'bn');
  }, [lang, setLang]);

  const setScope = useCallback((nextScope: LanguageScope) => {
    setLangScopeState((prevScope) => {
      if (prevScope === nextScope) return prevScope;
      // If user explicitly picked a language on Login right before signing in,
      // apply and persist that choice into the newly entered panel scope.
      if (
        prevScope === 'login' &&
        (nextScope === 'customer' || nextScope === 'admin') &&
        pendingLoginChoiceRef.current
      ) {
        const chosen = pendingLoginChoiceRef.current;
        pendingLoginChoiceRef.current = null;
        setLangByScope((prev) => ({ ...prev, [nextScope]: chosen }));
        writeStoredLanguageForScope(nextScope, chosen);
      }
      return nextScope;
    });
  }, []);

  // Sync cross-tab storage updates strictly within each isolated scope
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.newValue !== 'bn' && e.newValue !== 'en') return;
      if (e.key === SCOPE_STORAGE_KEYS.login) {
        setLangByScope((prev) => ({ ...prev, login: e.newValue as AppLanguage }));
      } else if (e.key === SCOPE_STORAGE_KEYS.customer) {
        setLangByScope((prev) => ({ ...prev, customer: e.newValue as AppLanguage }));
      } else if (e.key === SCOPE_STORAGE_KEYS.admin) {
        setLangByScope((prev) => ({ ...prev, admin: e.newValue as AppLanguage }));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;

    // Sync document.title
    if (lang === 'en') {
      if (BN_RE.test(document.title)) {
        originalTitleRef.current = document.title;
      }
      const nextTitle = translateBnToEn(originalTitleRef.current || document.title);
      if (document.title !== nextTitle) document.title = nextTitle;
    } else if (originalTitleRef.current && document.title !== originalTitleRef.current) {
      document.title = originalTitleRef.current;
    }

    isApplyingRef.current = true;
    try {
      if (document.body) {
        walkAndApply(document.body, lang);
      }
    } finally {
      isApplyingRef.current = false;
    }

    if (!document.body) return;

    const pendingNodes = new Set<Node>();
    let rafId: number | null = null;

    const flush = () => {
      rafId = null;
      if (pendingNodes.size === 0) return;
      const batch = Array.from(pendingNodes);
      pendingNodes.clear();

      isApplyingRef.current = true;
      try {
        for (const node of batch) {
          if (node.isConnected) {
            walkAndApply(node, lang);
          }
        }
      } finally {
        isApplyingRef.current = false;
      }
    };

    const schedule = (node: Node) => {
      pendingNodes.add(node);
      if (rafId === null) {
        rafId = requestAnimationFrame(flush);
      }
    };

    const observer = new MutationObserver((mutations) => {
      if (isApplyingRef.current) return;
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => schedule(n));
        } else if (m.type === 'characterData') {
          const target = m.target as Text;
          const val = target.nodeValue ?? '';
          if (lang === 'en' && BN_RE.test(val)) {
            origEnTextMapRef.current.delete(target);
            schedule(target);
          } else if (lang === 'bn' && LATIN_RE.test(val) && !BN_RE.test(val)) {
            origBnTextMapRef.current.delete(target);
            schedule(target);
          } else {
            origBnTextMapRef.current.delete(target);
            origEnTextMapRef.current.delete(target);
          }
        } else if (m.type === 'attributes' && m.attributeName) {
          const el = m.target as Element;
          const val = el.getAttribute(m.attributeName) ?? '';
          if (lang === 'en' && BN_RE.test(val)) {
            schedule(el);
          } else if (lang === 'bn' && LATIN_RE.test(val) && !BN_RE.test(val)) {
            schedule(el);
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });

    return () => {
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [lang, walkAndApply]);

  return (
    <LanguageContext.Provider
      value={{ lang, langScope, setLang, toggleLang, setScope, setLangForScope }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
