import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { type AppLanguage, translateBnToEn } from './bnEnDictionary';

const STORAGE_KEY = 'bapari_lang_v1';
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'CODE', 'PRE']);
const BN_RE = /[\u0980-\u09FF]/;

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'bn',
  setLang: () => {},
  toggleLang: () => {},
});

function readStoredLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'bn') return saved;
  } catch {
    // Ignore storage read errors in restricted frames
  }
  return 'bn';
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
  const [lang, setLangState] = useState<AppLanguage>(() => readStoredLanguage());

  // Store exact original text/attributes so switching EN -> BN restores 100% lossless Bengali
  const originalTextMapRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const originalAttrMapRef = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const originalTitleRef = useRef<string>(typeof document !== 'undefined' ? document.title : '');
  const isApplyingRef = useRef(false);

  const applyToTextNode = useCallback((node: Text, targetLang: AppLanguage) => {
    const parent = node.parentElement;
    if (!parent || shouldSkipElement(parent)) return;

    const current = node.nodeValue ?? '';
    const map = originalTextMapRef.current;

    if (targetLang === 'en') {
      if (BN_RE.test(current)) {
        map.set(node, current);
        const translated = translateBnToEn(current);
        if (translated !== current) {
          node.nodeValue = translated;
        }
      }
    } else {
      const orig = map.get(node);
      if (orig !== undefined && current !== orig) {
        node.nodeValue = orig;
      }
    }
  }, []);

  const applyToElementAttrs = useCallback((el: Element, targetLang: AppLanguage) => {
    if (shouldSkipElement(el)) return;
    const attrMap = originalAttrMapRef.current;

    for (const attr of TRANSLATABLE_ATTRS) {
      if (!el.hasAttribute(attr)) continue;
      const current = el.getAttribute(attr) ?? '';
      let stored = attrMap.get(el);

      if (targetLang === 'en') {
        if (BN_RE.test(current)) {
          if (!stored) {
            stored = {};
            attrMap.set(el, stored);
          }
          stored[attr] = current;
          const translated = translateBnToEn(current);
          if (translated !== current) {
            el.setAttribute(attr, translated);
          }
        }
      } else if (stored && stored[attr] !== undefined && current !== stored[attr]) {
        el.setAttribute(attr, stored[attr]);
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

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'bn' ? 'en' : 'bn');
  }, [lang, setLang]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && (e.newValue === 'bn' || e.newValue === 'en')) {
        setLangState(e.newValue);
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

    if (lang !== 'en' || !document.body) {
      return;
    }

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
            walkAndApply(node, 'en');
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
          if (target.nodeValue && BN_RE.test(target.nodeValue)) {
            originalTextMapRef.current.set(target, target.nodeValue);
            schedule(target);
          } else {
            originalTextMapRef.current.delete(target);
          }
        } else if (m.type === 'attributes' && m.attributeName) {
          const el = m.target as Element;
          const val = el.getAttribute(m.attributeName);
          if (val && BN_RE.test(val)) {
            let stored = originalAttrMapRef.current.get(el);
            if (!stored) {
              stored = {};
              originalAttrMapRef.current.set(el, stored);
            }
            stored[m.attributeName] = val;
            schedule(el);
          } else {
            const stored = originalAttrMapRef.current.get(el);
            if (stored) delete stored[m.attributeName];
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
    <LanguageContext.Provider value={{ lang, setLang, toggleLang }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
