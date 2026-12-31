/**
 * Centralized typography constants and print font loader synchronized verbatim
 * with `index.html` Google Fonts and `src/index.css` CSS variables.
 *
 * Do NOT invent or override fonts here — keep aligned with `src/index.css`:
 *   --font-sans:    "Hind Siliguri", "Noto Sans Bengali", "Plus Jakarta Sans", "Kohinoor Bangla", "Bangla Sangam MN", system-ui, sans-serif
 *   --font-display: "Abril Fatface", "Hind Siliguri", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", serif
 *   --font-mono:    "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace
 */

export const FONT_FAMILY_SANS =
  '"Hind Siliguri", "Noto Sans Bengali", "Plus Jakarta Sans", "Kohinoor Bangla", "Bangla Sangam MN", system-ui, sans-serif';

export const FONT_FAMILY_DISPLAY =
  '"Abril Fatface", "Hind Siliguri", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", serif';

export const FONT_FAMILY_MONO =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

/** Inline style matching website header/logo typography (no faux bold on Abril Fatface). */
export const BRAND_DISPLAY_STYLE = {
  fontFamily: FONT_FAMILY_DISPLAY,
  fontWeight: 400 as const,
  fontSynthesis: 'none' as const,
};

/** Exact font descriptors declared in `index.html`. */
const PRINT_FONT_DESCRIPTORS: readonly string[] = [
  '400 24px "Abril Fatface"',
  '400 14px "Hind Siliguri"',
  '500 14px "Hind Siliguri"',
  '600 14px "Hind Siliguri"',
  '700 14px "Hind Siliguri"',
  '400 14px "Noto Sans Bengali"',
  '500 14px "Noto Sans Bengali"',
  '600 14px "Noto Sans Bengali"',
  '700 14px "Noto Sans Bengali"',
  '500 14px "Plus Jakarta Sans"',
  '600 14px "Plus Jakarta Sans"',
  '700 14px "Plus Jakarta Sans"',
  '500 14px "JetBrains Mono"',
  '600 14px "JetBrains Mono"',
  '700 14px "JetBrains Mono"',
];

/** Sample Bengali & English glyphs so browsers fetch the unicode-range subsets needed in print. */
const PRELOAD_SAMPLE_TEXT = 'BAPARI SHOP অআইঈউঊকখগঘঙযুক্তাক্ষর 0123456789০১২৩৪৫৬৭৮৯৳';

/**
 * Ensures all website Bengali, English, Display (Logo/Brand), and Monospace font faces
 * are fetched and ready before opening any print dialog, rendering canvas barcode text,
 * or capturing PDF snapshots via html2canvas-pro.
 */
export async function ensurePrintFontsLoaded(timeoutMs = 5000): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts) {
    return;
  }

  const fontSet = document.fonts;
  const loadTasks: Promise<unknown>[] = [fontSet.ready];

  if (typeof fontSet.load === 'function') {
    for (const descriptor of PRINT_FONT_DESCRIPTORS) {
      loadTasks.push(
        fontSet.load(descriptor, PRELOAD_SAMPLE_TEXT).catch(() => {
          // Graceful no-op if a font subset is temporarily blocked offline
        })
      );
    }
  }

  const timeoutPromise = new Promise<void>((resolve) => {
    window.setTimeout(resolve, timeoutMs);
  });

  await Promise.race([Promise.allSettled(loadTasks), timeoutPromise]);

  // Let layout/canvas flush loaded glyphs before capture or window.print()
  await new Promise<void>((resolve) => {
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
    } else {
      window.setTimeout(resolve, 32);
    }
  });
}

/**
 * Waits for every `<img>` inside a print iframe document to complete decoding
 * before invoking `iframe.contentWindow.print()`.
 */
export async function waitForImagesLoaded(doc: Document, timeoutMs = 4000): Promise<void> {
  const images = Array.from(doc.querySelectorAll('img'));
  if (images.length === 0) return;

  const waitEach = images.map((img) => {
    if (img.complete && img.naturalWidth > 0) {
      return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const done = () => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        resolve();
      };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
    });
  });

  const timeoutPromise = new Promise<void>((resolve) => {
    window.setTimeout(resolve, timeoutMs);
  });

  await Promise.race([Promise.allSettled(waitEach), timeoutPromise]);
}
