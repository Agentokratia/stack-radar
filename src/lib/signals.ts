/**
 * Signals Layer - Infer business insights from detected technologies
 */

import { DetectedTech } from './detector';

export interface CompanySignals {
  companyType: 'startup' | 'smb' | 'enterprise' | 'unknown';
  businessModel: 'saas' | 'ecommerce' | 'agency' | 'media' | 'marketplace' | 'unknown';
  activelySelling: boolean;
  marketingMaturity: 'none' | 'basic' | 'intermediate' | 'advanced';
  techSophistication: 'legacy' | 'standard' | 'modern' | 'cutting-edge';
}

export interface Gap {
  category: string;
  insight: string;
  opportunity: string;
}

export interface SignalsResult {
  company: CompanySignals;
  gaps: Gap[];
  leadScore: number;
}

// Technology categorization for signal detection
const TECH_SIGNALS = {
  // Enterprise indicators
  enterprise: [
    'Salesforce', 'SAP', 'Oracle', 'Microsoft Dynamics', 'Workday',
    'ServiceNow', 'Adobe Experience Manager', 'Sitecore', 'Optimizely',
    'OneTrust', 'Coveo', 'Medallia', 'Qualtrics',
  ],

  // Startup/Modern tech indicators
  startup: [
    'Vercel', 'Netlify', 'Supabase', 'PlanetScale', 'Railway',
    'Clerk', 'Next.js', 'Remix', 'SvelteKit', 'Astro',
    'Tailwind CSS', 'Plausible', 'PostHog', 'Linear',
  ],

  // E-commerce platforms
  ecommerce: [
    'Shopify', 'WooCommerce', 'Magento', 'BigCommerce', 'PrestaShop',
    'OpenCart', 'Wix Stores', 'Squarespace Commerce', 'Snipcart', 'Gumroad',
    'Stripe', 'PayPal', 'Square', 'Klarna', 'Afterpay',
  ],

  // SaaS indicators - tools commonly used by SaaS companies
  saas: [
    // Subscription/billing
    'Stripe', 'Paddle', 'Chargebee', 'Recurly', 'LemonSqueezy',
    // Auth providers
    'Auth0', 'Clerk', 'Supabase', 'Firebase', 'Okta', 'WorkOS',
    // Customer support/success
    'Intercom', 'Crisp', 'Drift', 'Zendesk', 'Freshdesk',
    // Product analytics & monitoring
    'Sentry', 'LogRocket', 'PostHog', 'Amplitude', 'Mixpanel', 'Pendo', 'FullStory',
    // Feature flags & experimentation
    'LaunchDarkly', 'Split', 'Statsig', 'Optimizely',
    // Modern deployment (B2B SaaS signals)
    'Vercel', 'Netlify', 'Cloudflare Workers',
    // Documentation
    'ReadMe', 'GitBook', 'Docusaurus',
  ],

  // Marketing tools - basic
  marketingBasic: [
    'Google Analytics', 'Google Tag Manager', 'Facebook Pixel',
    'Mailchimp', 'HubSpot',
  ],

  // Marketing tools - advanced
  marketingAdvanced: [
    'Segment', 'Mixpanel', 'Amplitude', 'Heap', 'FullStory',
    'Optimizely', 'VWO', 'LaunchDarkly', 'Split',
    'Marketo', 'Pardot', 'Eloqua', 'Customer.io',
    'Klaviyo', '6sense', 'Clearbit', 'ZoomInfo',
  ],

  // Payment processing (actively selling)
  payments: [
    'Stripe', 'PayPal', 'Square', 'Braintree', 'Adyen',
    'Paddle', 'Chargebee', 'Recurly', 'LemonSqueezy',
    'Klarna', 'Afterpay', 'Affirm', 'Sezzle',
  ],

  // Legacy/older tech
  legacy: [
    'jQuery', 'Bootstrap', 'WordPress', 'Drupal', 'Joomla',
    'PHP', 'ASP.NET', 'ColdFusion',
  ],

  // Cutting-edge tech
  cuttingEdge: [
    'Astro', 'Qwik', 'SolidJS', 'Fresh', 'Bun',
    'Deno', 'EdgeDB', 'Turso', 'Neon',
    'Vercel Edge Functions', 'Cloudflare Workers',
  ],

  // Chat/support tools
  chat: [
    'Intercom', 'Drift', 'Crisp', 'Zendesk', 'Freshdesk',
    'LiveChat', 'Tidio', 'Tawk.to', 'Olark', 'HubSpot',
  ],

  // Email marketing
  email: [
    'Mailchimp', 'Klaviyo', 'ConvertKit', 'Drip', 'ActiveCampaign',
    'Customer.io', 'Brevo', 'SendGrid', 'Postmark',
  ],

  // Analytics
  analytics: [
    'Google Analytics', 'Mixpanel', 'Amplitude', 'Heap', 'PostHog',
    'Plausible', 'Fathom', 'Matomo', 'Pendo', 'FullStory',
    'Vercel Analytics', 'Vercel Speed Insights', 'Sentry', 'LogRocket',
    'Clarity', 'Hotjar', 'Segment', 'Cloudflare Browser Insights',
    'Cloudflare Web Analytics', 'Simple Analytics', 'Umami',
  ],

  // A/B testing
  abTesting: [
    'Optimizely', 'VWO', 'Google Optimize', 'AB Tasty', 'Split',
    'LaunchDarkly', 'Statsig', 'Eppo',
  ],
};

/**
 * Check if detected technologies include any from a category
 */
function hasAnyTech(detected: DetectedTech[], techList: string[]): boolean {
  const detectedNames = detected.map(d => d.name.toLowerCase());
  return techList.some(tech => detectedNames.includes(tech.toLowerCase()));
}

/**
 * Count matching technologies
 */
function countMatchingTech(detected: DetectedTech[], techList: string[]): number {
  const detectedNames = detected.map(d => d.name.toLowerCase());
  return techList.filter(tech => detectedNames.includes(tech.toLowerCase())).length;
}

/**
 * Infer company type from technology stack
 */
function inferCompanyType(detected: DetectedTech[]): CompanySignals['companyType'] {
  const enterpriseCount = countMatchingTech(detected, TECH_SIGNALS.enterprise);
  const startupCount = countMatchingTech(detected, TECH_SIGNALS.startup);

  if (enterpriseCount >= 2) return 'enterprise';
  if (startupCount >= 2) return 'startup';
  if (detected.length > 10) return 'enterprise';
  if (detected.length > 5) return 'smb';
  if (startupCount >= 1) return 'startup';

  return 'unknown';
}

/**
 * Infer business model from technology stack
 */
function inferBusinessModel(detected: DetectedTech[]): CompanySignals['businessModel'] {
  const ecommerceCount = countMatchingTech(detected, TECH_SIGNALS.ecommerce);
  const saasCount = countMatchingTech(detected, TECH_SIGNALS.saas);

  // Strong e-commerce platforms (definitive signal)
  if (hasAnyTech(detected, ['Shopify', 'WooCommerce', 'Magento', 'BigCommerce', 'PrestaShop'])) {
    return 'ecommerce';
  }

  // Strong e-commerce signal from multiple tools
  if (ecommerceCount >= 2) return 'ecommerce';

  // SaaS indicators - modern stack signals
  // Having Intercom/Zendesk + Sentry/monitoring = likely SaaS
  const hasCustomerSupport = hasAnyTech(detected, ['Intercom', 'Crisp', 'Drift', 'Zendesk', 'Freshdesk']);
  const hasProductMonitoring = hasAnyTech(detected, ['Sentry', 'LogRocket', 'PostHog', 'Amplitude', 'Mixpanel', 'FullStory']);
  const hasModernHosting = hasAnyTech(detected, ['Vercel', 'Netlify', 'Cloudflare Workers']);
  const hasSubscriptionBilling = hasAnyTech(detected, ['Stripe', 'Paddle', 'Chargebee', 'Recurly']);

  // Strong SaaS signal: customer support + product monitoring
  if (hasCustomerSupport && hasProductMonitoring) return 'saas';

  // Strong SaaS signal: modern hosting + monitoring
  if (hasModernHosting && hasProductMonitoring) return 'saas';

  // SaaS signal: subscription billing + any other SaaS indicator
  if (hasSubscriptionBilling && saasCount >= 2) return 'saas';

  // General SaaS threshold
  if (saasCount >= 3) return 'saas';

  // Check for CMS-heavy (likely agency or media)
  const cmsCount = detected.filter(d => d.category === 'cms').length;
  if (cmsCount >= 2) return 'media';

  return 'unknown';
}

/**
 * Infer marketing maturity
 */
function inferMarketingMaturity(detected: DetectedTech[]): CompanySignals['marketingMaturity'] {
  const advancedCount = countMatchingTech(detected, TECH_SIGNALS.marketingAdvanced);
  const basicCount = countMatchingTech(detected, TECH_SIGNALS.marketingBasic);

  if (advancedCount >= 3) return 'advanced';
  if (advancedCount >= 1 || basicCount >= 2) return 'intermediate';
  if (basicCount >= 1) return 'basic';

  return 'none';
}

/**
 * Infer tech sophistication
 */
function inferTechSophistication(detected: DetectedTech[]): CompanySignals['techSophistication'] {
  const cuttingEdgeCount = countMatchingTech(detected, TECH_SIGNALS.cuttingEdge);
  const startupCount = countMatchingTech(detected, TECH_SIGNALS.startup);
  const legacyCount = countMatchingTech(detected, TECH_SIGNALS.legacy);

  if (cuttingEdgeCount >= 1) return 'cutting-edge';
  if (startupCount >= 2) return 'modern';
  if (legacyCount >= 2) return 'legacy';

  return 'standard';
}

/**
 * Identify gaps and opportunities
 */
function identifyGaps(detected: DetectedTech[]): Gap[] {
  const gaps: Gap[] = [];

  // Check for missing analytics
  if (!hasAnyTech(detected, TECH_SIGNALS.analytics)) {
    gaps.push({
      category: 'analytics',
      insight: 'No analytics tool detected',
      opportunity: 'They may need help understanding their users',
    });
  }

  // E-commerce without email marketing
  if (hasAnyTech(detected, TECH_SIGNALS.ecommerce) && !hasAnyTech(detected, TECH_SIGNALS.email)) {
    gaps.push({
      category: 'email',
      insight: 'E-commerce site without email marketing',
      opportunity: 'Potential for Klaviyo, Drip, or similar',
    });
  }

  // Has payments but no chat
  if (hasAnyTech(detected, TECH_SIGNALS.payments) && !hasAnyTech(detected, TECH_SIGNALS.chat)) {
    gaps.push({
      category: 'support',
      insight: 'Selling online but no live chat',
      opportunity: 'Potential for Intercom, Crisp, or Zendesk',
    });
  }

  // High-traffic signals but no A/B testing
  if (hasAnyTech(detected, TECH_SIGNALS.marketingAdvanced) && !hasAnyTech(detected, TECH_SIGNALS.abTesting)) {
    gaps.push({
      category: 'optimization',
      insight: 'Advanced marketing but no A/B testing',
      opportunity: 'Potential for Optimizely, VWO, or Split',
    });
  }

  // Basic analytics only
  if (hasAnyTech(detected, ['Google Analytics']) && !hasAnyTech(detected, ['Mixpanel', 'Amplitude', 'Heap', 'PostHog'])) {
    gaps.push({
      category: 'analytics',
      insight: 'Only basic analytics (GA)',
      opportunity: 'Potential for product analytics like Mixpanel or Amplitude',
    });
  }

  // No CRM detected for B2B signals
  if (hasAnyTech(detected, TECH_SIGNALS.saas) && !hasAnyTech(detected, ['Salesforce', 'HubSpot', 'Pipedrive'])) {
    gaps.push({
      category: 'crm',
      insight: 'SaaS company without CRM detected',
      opportunity: 'May need HubSpot, Salesforce, or Pipedrive',
    });
  }

  return gaps;
}

/**
 * Calculate lead score (0-100)
 */
function calculateLeadScore(detected: DetectedTech[], signals: CompanySignals, gaps: Gap[]): number {
  let score = 50; // Base score

  // Positive signals
  if (signals.activelySelling) score += 15;
  if (signals.companyType === 'startup') score += 10;
  if (signals.companyType === 'smb') score += 5;
  if (signals.businessModel !== 'unknown') score += 10;
  if (signals.techSophistication === 'modern' || signals.techSophistication === 'cutting-edge') score += 5;

  // Marketing maturity
  if (signals.marketingMaturity === 'basic') score += 5;
  if (signals.marketingMaturity === 'intermediate') score += 3;
  // Advanced marketing = they're probably already covered
  if (signals.marketingMaturity === 'advanced') score -= 5;

  // Gaps = opportunities
  score += gaps.length * 5;

  // Enterprise = harder to sell to
  if (signals.companyType === 'enterprise') score -= 10;

  // Normalize
  return Math.max(0, Math.min(100, score));
}

/**
 * Main function: Analyze technologies and return signals
 */
export function analyzeSignals(detected: DetectedTech[]): SignalsResult {
  const signals: CompanySignals = {
    companyType: inferCompanyType(detected),
    businessModel: inferBusinessModel(detected),
    activelySelling: hasAnyTech(detected, TECH_SIGNALS.payments),
    marketingMaturity: inferMarketingMaturity(detected),
    techSophistication: inferTechSophistication(detected),
  };

  const gaps = identifyGaps(detected);
  const leadScore = calculateLeadScore(detected, signals, gaps);

  return {
    company: signals,
    gaps,
    leadScore,
  };
}
