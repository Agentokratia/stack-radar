import { fingerprints, TechFingerprint } from './fingerprints-wappalyzer';

export interface DetectedTech {
  name: string;
  category: string;
  confidence: 'high' | 'medium' | 'low';
  website?: string;
  evidence: string[];
}

export interface DetectionResult {
  url: string;
  technologies: DetectedTech[];
  categories: Record<string, DetectedTech[]>;
  timestamp: string;
  scanDuration: number;
}

export interface PageData {
  html: string;
  headers: Record<string, string>;
  scripts: string[];
  globals: string[];
  cookies: string[];
  metas: { name: string; content: string }[];
}

/**
 * Detect technologies based on collected page data
 */
export function detectTechnologies(pageData: PageData): DetectedTech[] {
  const detected: DetectedTech[] = [];
  const { html, headers, scripts, globals, cookies, metas } = pageData;

  for (const fingerprint of fingerprints) {
    const evidence: string[] = [];
    let matchCount = 0;
    let totalPatterns = 0;

    // Check HTML patterns
    if (fingerprint.patterns.html) {
      totalPatterns += fingerprint.patterns.html.length;
      for (const pattern of fingerprint.patterns.html) {
        if (pattern.test(html)) {
          matchCount++;
          evidence.push(`HTML: ${pattern.source.slice(0, 30)}...`);
        }
      }
    }

    // Check headers
    if (fingerprint.patterns.headers) {
      totalPatterns += fingerprint.patterns.headers.length;
      for (const { name, pattern } of fingerprint.patterns.headers) {
        const headerValue = headers[name.toLowerCase()];
        if (headerValue && pattern.test(headerValue)) {
          matchCount++;
          evidence.push(`Header: ${name}=${headerValue.slice(0, 30)}`);
        }
      }
    }

    // Check external scripts
    if (fingerprint.patterns.scripts) {
      totalPatterns += fingerprint.patterns.scripts.length;
      for (const pattern of fingerprint.patterns.scripts) {
        const matchingScript = scripts.find(src => pattern.test(src));
        if (matchingScript) {
          matchCount++;
          evidence.push(`Script: ${matchingScript.slice(0, 50)}...`);
        }
      }
    }

    // Check global variables
    if (fingerprint.patterns.globals) {
      totalPatterns += fingerprint.patterns.globals.length;
      for (const globalName of fingerprint.patterns.globals) {
        if (globals.includes(globalName)) {
          matchCount++;
          evidence.push(`Global: window.${globalName}`);
        }
      }
    }

    // Check cookies
    if (fingerprint.patterns.cookies) {
      totalPatterns += fingerprint.patterns.cookies.length;
      for (const cookieName of fingerprint.patterns.cookies) {
        if (cookies.some(c => c.toLowerCase().includes(cookieName.toLowerCase()))) {
          matchCount++;
          evidence.push(`Cookie: ${cookieName}`);
        }
      }
    }

    // Check meta tags
    if (fingerprint.patterns.meta) {
      totalPatterns += fingerprint.patterns.meta.length;
      for (const metaPattern of fingerprint.patterns.meta) {
        const meta = metas.find(m => m.name.toLowerCase() === metaPattern.name.toLowerCase());
        if (meta) {
          if (!metaPattern.pattern || metaPattern.pattern.test(meta.content)) {
            matchCount++;
            evidence.push(`Meta: ${meta.name}="${meta.content.slice(0, 30)}"`);
          }
        }
      }
    }

    // If we have matches, add to detected
    if (matchCount > 0) {
      // Calculate confidence based on match ratio
      const matchRatio = matchCount / Math.max(totalPatterns, 1);
      let confidence: 'high' | 'medium' | 'low';

      if (matchCount >= 2 || matchRatio >= 0.5) {
        confidence = 'high';
      } else if (matchRatio >= 0.25) {
        confidence = 'medium';
      } else {
        confidence = 'low';
      }

      detected.push({
        name: fingerprint.name,
        category: fingerprint.category,
        confidence,
        website: fingerprint.website,
        evidence,
      });
    }
  }

  // Sort by confidence then alphabetically
  const confidenceOrder = { high: 0, medium: 1, low: 2 };
  detected.sort((a, b) => {
    const confDiff = confidenceOrder[a.confidence] - confidenceOrder[b.confidence];
    if (confDiff !== 0) return confDiff;
    return a.name.localeCompare(b.name);
  });

  return detected;
}

/**
 * Group technologies by category
 */
export function groupByCategory(technologies: DetectedTech[]): Record<string, DetectedTech[]> {
  const grouped: Record<string, DetectedTech[]> = {};

  for (const tech of technologies) {
    if (!grouped[tech.category]) {
      grouped[tech.category] = [];
    }
    grouped[tech.category].push(tech);
  }

  return grouped;
}

/**
 * Script to extract page data (runs in browser context)
 */
export const extractionScript = `
  (() => {
    // Get page title
    const title = document.title || null;

    // Get meta description
    const descMeta = document.querySelector('meta[name="description"]') ||
                     document.querySelector('meta[property="og:description"]');
    const description = descMeta ? descMeta.getAttribute('content') : null;

    // Get all script sources
    const scripts = Array.from(document.querySelectorAll('script[src]'))
      .map(s => s.src)
      .filter(Boolean);

    // Get meta tags
    const metas = Array.from(document.querySelectorAll('meta[name], meta[property]'))
      .map(m => ({
        name: m.getAttribute('name') || m.getAttribute('property') || '',
        content: m.getAttribute('content') || ''
      }))
      .filter(m => m.name);

    // Check for common globals (we can't enumerate all, but check known ones)
    const globalsToCheck = [
      'React', '__REACT_DEVTOOLS_GLOBAL_HOOK__',
      'Vue', '__VUE__', '__VUE_DEVTOOLS_GLOBAL_HOOK__',
      'angular', 'ng', 'getAllAngularRootElements',
      'jQuery', '$',
      '__NEXT_DATA__', 'next',
      '__NUXT__', '$nuxt',
      '__svelte',
      '__remixContext',
      'htmx', 'Alpine',
      'Shopify', 'Drupal', 'Mage',
      'gtag', 'ga', 'dataLayer',
      'analytics', 'mixpanel', 'amplitude', 'hj',
      'plausible', 'fathom', 'posthog', 'heap', 'clarity',
      'FS', 'LogRocket',
      'Stripe', 'paypal', 'Square', 'Paddle', 'Chargebee',
      'Intercom', 'drift', '_hsq', 'HubSpotConversations',
      '$crisp', 'CRISP_WEBSITE_ID', 'zE',
      'fbq', 'ttq',
      'grecaptcha', 'hcaptcha', 'turnstile',
      'wc', 'woocommerce_params',
      'Snipcart', 'auth0', 'Clerk',
      'supabase', 'firebase',
      'io', '__APOLLO_CLIENT__', '__APOLLO_STATE__',
      'Sentry', '__SENTRY__', 'LDClient',
      'DD_RUM', 'DD_LOGS',
      'webpackChunk', '__webpack_require__',
      '_learnq', '_cio', 'klaviyo'
    ];

    const globals = globalsToCheck.filter(g => {
      try {
        return typeof window[g] !== 'undefined';
      } catch {
        return false;
      }
    });

    // Get cookies (names only for privacy)
    const cookies = document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(Boolean);

    return {
      title,
      description,
      scripts,
      metas,
      globals,
      cookies
    };
  })();
`;
