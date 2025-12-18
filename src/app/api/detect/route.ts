import { NextRequest, NextResponse } from 'next/server';
import puppeteer, { Browser } from 'puppeteer-core';
import chromium from '@sparticuz/chromium-min';
import { promises as dns } from 'dns';
import {
  detectTechnologies,
  extractionScript,
  PageData,
} from '@/lib/detector';
import { analyzeSignals } from '@/lib/signals';

// Structured API Response (lean, no redundant fields)
interface ApiResponse {
  url: string;
  domain: string;
  meta: {
    title: string | null;
    description: string | null;
    ssl: boolean;
    statusCode: number;
  };
  technologies: Array<{
    name: string;
    slug: string;
    category: string;
    confidence: 'high' | 'medium' | 'low';
    website?: string;
    evidence?: string[];
  }>;
  insights: {
    leadScore: number;
    companyType: string;
    businessModel: string;
    activelySelling: boolean;
    marketingMaturity: string;
    techSophistication: string;
    gaps: Array<{
      category: string;
      insight: string;
      opportunity: string;
    }>;
  };
  scan: {
    timestamp: string;
    durationMs: number;
  };
}

// Configuration
const API_VERSION = '1.0.0';
const DEFAULT_TIMEOUT = 15000;
const MAX_TIMEOUT = 30000;
const MAX_REQUEST_SIZE = 10 * 1024; // 10KB max request body
const JS_WAIT_TIME = 1000; // Wait for JS execution after page load
const BROWSER_IDLE_TIMEOUT = 60000; // Close browser after 60s idle
const MAX_RESPONSE_SIZE = 10 * 1024 * 1024; // 10MB max response size per resource
const BLOCKED_RESOURCE_TYPES = ['media', 'font']; // Block unnecessary resource types for faster scanning

// Browser pool for reuse across requests (works in warm serverless instances)
let browserInstance: Browser | null = null;
let browserIdleTimer: ReturnType<typeof setTimeout> | null = null;
let browserLockPromise: Promise<void> | null = null;
let browserLockResolve: (() => void) | null = null;

// Error codes for machine-readable responses
enum ErrorCode {
  INVALID_JSON = 'E001',
  MISSING_URL = 'E002',
  INVALID_URL = 'E003',
  INVALID_PROTOCOL = 'E004',
  PRIVATE_IP_BLOCKED = 'E005',
  DOMAIN_NOT_FOUND = 'E006',
  CONNECTION_REFUSED = 'E007',
  CONNECTION_TIMEOUT = 'E008',
  PAGE_ERROR = 'E009',
  UNAUTHORIZED = 'E010',
  PAYLOAD_TOO_LARGE = 'E011',
  REDIRECT_BLOCKED = 'E012',
  DETECTION_FAILED = 'E099',
}

// SSRF Protection - Block private/internal IPs and cloud metadata
const BLOCKED_HOSTNAMES = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /\.localhost$/i,
  /^metadata\.google\.internal$/i, // GCP metadata
  /^metadata\.azure\.com$/i, // Azure metadata
  /^169\.254\.169\.254$/, // AWS/Azure metadata IP
];

const BLOCKED_IP_PATTERNS = [
  /^127\./, // Loopback
  /^10\./, // Private Class A
  /^172\.(1[6-9]|2\d|3[01])\./, // Private Class B
  /^192\.168\./, // Private Class C
  /^169\.254\./, // Link-local / AWS metadata
  /^0\.0\.0\.0/, // Unspecified
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./, // Carrier-grade NAT
  /^::1$/, // IPv6 loopback
  /^fc00:/i, // IPv6 unique local
  /^fe80:/i, // IPv6 link-local
  /^fd[0-9a-f]{2}:/i, // IPv6 unique local
  /^::ffff:(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/, // IPv4-mapped IPv6
];

function isBlockedHostname(hostname: string): boolean {
  return BLOCKED_HOSTNAMES.some(pattern => pattern.test(hostname));
}

function isPrivateIP(ip: string): boolean {
  // Normalize IP - handle decimal and octal encoding
  const normalizedIP = normalizeIP(ip);
  return BLOCKED_IP_PATTERNS.some(pattern => pattern.test(normalizedIP));
}

// Normalize IP to catch encoding bypasses (decimal, octal, hex)
function normalizeIP(ip: string): string {
  // Check if it's a decimal-encoded IP (e.g., 2130706433 for 127.0.0.1)
  if (/^\d+$/.test(ip)) {
    const num = parseInt(ip, 10);
    if (num >= 0 && num <= 4294967295) {
      return [
        (num >>> 24) & 255,
        (num >>> 16) & 255,
        (num >>> 8) & 255,
        num & 255,
      ].join('.');
    }
  }

  // Check for octal-encoded octets (e.g., 0177.0.0.1 for 127.0.0.1)
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length === 4) {
      const normalized = parts.map(part => {
        if (part.startsWith('0x') || part.startsWith('0X')) {
          return parseInt(part, 16);
        } else if (part.startsWith('0') && part.length > 1) {
          return parseInt(part, 8);
        }
        return parseInt(part, 10);
      });
      if (normalized.every(n => !isNaN(n) && n >= 0 && n <= 255)) {
        return normalized.join('.');
      }
    }
  }

  return ip;
}

// Resolve DNS and validate all resolved IPs are safe
async function resolveAndValidateDNS(hostname: string): Promise<{ safe: boolean; error?: string }> {
  // First check if hostname itself is blocked
  if (isBlockedHostname(hostname)) {
    return { safe: false, error: `Hostname "${hostname}" is blocked` };
  }

  // Check if hostname is already an IP address
  if (/^[\d.]+$/.test(hostname) || hostname.includes(':')) {
    if (isPrivateIP(hostname)) {
      return { safe: false, error: `IP address "${hostname}" is blocked` };
    }
    return { safe: true };
  }

  // Resolve DNS
  try {
    const addresses = await dns.resolve4(hostname);

    // Check all resolved IPs
    for (const ip of addresses) {
      if (isPrivateIP(ip)) {
        return { safe: false, error: `Domain "${hostname}" resolves to blocked IP "${ip}"` };
      }
    }

    // Also check IPv6 if available
    try {
      const ipv6Addresses = await dns.resolve6(hostname);
      for (const ip of ipv6Addresses) {
        if (isPrivateIP(ip)) {
          return { safe: false, error: `Domain "${hostname}" resolves to blocked IPv6 "${ip}"` };
        }
      }
    } catch {
      // IPv6 resolution failed, that's okay
    }

    return { safe: true };
  } catch (err) {
    // DNS resolution failed - let Puppeteer handle it and return proper error
    return { safe: true };
  }
}

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Agentokratia-Secret',
};

interface DetectRequest {
  url: string;
  timeout?: number;
  includeEvidence?: boolean;
}

interface ErrorResponse {
  error: string;
  code: string;
  message?: string;
}

function jsonResponse<T>(data: T, status: number, requestId?: string): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: {
      ...corsHeaders,
      'X-API-Version': API_VERSION,
      'Cache-Control': 'public, max-age=3600', // Cache for 1 hour
      ...(requestId && { 'X-Request-Id': requestId }),
    },
  });
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

// Reset idle timer when browser is released
function resetBrowserIdleTimer() {
  if (browserIdleTimer) {
    clearTimeout(browserIdleTimer);
  }
  browserIdleTimer = setTimeout(async () => {
    if (browserInstance && !browserLockPromise) {
      await browserInstance.close().catch(() => {});
      browserInstance = null;
    }
  }, BROWSER_IDLE_TIMEOUT);
}

// Acquire browser lock (mutex) - prevents race conditions
async function acquireBrowserLock(): Promise<void> {
  // Wait for existing lock to be released
  while (browserLockPromise) {
    await browserLockPromise;
  }
  // Create new lock
  browserLockPromise = new Promise(resolve => {
    browserLockResolve = resolve;
  });
}

// Release browser lock
function releaseBrowserLock(): void {
  if (browserLockResolve) {
    browserLockResolve();
    browserLockResolve = null;
  }
  browserLockPromise = null;
  resetBrowserIdleTimer();
}

// Get or create a browser instance (pooled with mutex)
async function getBrowser(): Promise<Browser> {
  // Acquire lock to prevent race conditions
  await acquireBrowserLock();

  // Clear idle timer since we're using the browser
  if (browserIdleTimer) {
    clearTimeout(browserIdleTimer);
    browserIdleTimer = null;
  }

  // Check if existing browser is still connected
  if (browserInstance) {
    try {
      // Test if browser is still alive
      await browserInstance.version();
      return browserInstance;
    } catch {
      // Browser disconnected, create new one
      browserInstance = null;
    }
  }

  const isVercel = process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME;

  if (isVercel) {
    browserInstance = await puppeteer.launch({
      args: chromium.args,
      defaultViewport: { width: 1920, height: 1080 },
      executablePath: await chromium.executablePath(
        'https://github.com/Sparticuz/chromium/releases/download/v131.0.1/chromium-v131.0.1-pack.tar'
      ),
      headless: true,
    });
  } else {
    // Local development
    browserInstance = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
      executablePath:
        process.platform === 'darwin'
          ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
          : process.platform === 'win32'
            ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
            : '/usr/bin/google-chrome',
    });
  }

  return browserInstance;
}

// Helper to create URL-safe slug
function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse | ErrorResponse>> {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  // Validate secret (optional - can be disabled for public access)
  const secret = request.headers.get('X-Agentokratia-Secret');
  const requiredSecret = process.env.AGENTOKRATIA_SECRET;
  if (requiredSecret && secret !== requiredSecret) {
    return jsonResponse(
      { error: 'Unauthorized', code: ErrorCode.UNAUTHORIZED },
      401,
      requestId
    );
  }

  // Check request body size
  const contentLength = request.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_REQUEST_SIZE) {
    return jsonResponse(
      {
        error: 'Request body too large',
        code: ErrorCode.PAYLOAD_TOO_LARGE,
        message: `Maximum request size is ${MAX_REQUEST_SIZE} bytes`,
      },
      413,
      requestId
    );
  }

  // Parse request body
  let body: DetectRequest;
  try {
    const text = await request.text();
    if (text.length > MAX_REQUEST_SIZE) {
      return jsonResponse(
        {
          error: 'Request body too large',
          code: ErrorCode.PAYLOAD_TOO_LARGE,
          message: `Maximum request size is ${MAX_REQUEST_SIZE} bytes`,
        },
        413,
        requestId
      );
    }
    body = JSON.parse(text);
  } catch {
    return jsonResponse(
      { error: 'Invalid JSON in request body', code: ErrorCode.INVALID_JSON },
      400,
      requestId
    );
  }

  try {
    const { url, timeout: requestTimeout, includeEvidence = false } = body;

    // Validate URL
    if (!url) {
      return jsonResponse(
        { error: 'Missing required field: url', code: ErrorCode.MISSING_URL },
        400,
        requestId
      );
    }

    // Validate URL format
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return jsonResponse(
          {
            error: 'Invalid URL protocol. Only HTTP and HTTPS are allowed.',
            code: ErrorCode.INVALID_PROTOCOL,
          },
          400,
          requestId
        );
      }
    } catch {
      return jsonResponse(
        { error: 'Invalid URL format', code: ErrorCode.INVALID_URL },
        400,
        requestId
      );
    }

    // SSRF Protection - Resolve DNS and validate all IPs before visiting
    const dnsValidation = await resolveAndValidateDNS(parsedUrl.hostname);
    if (!dnsValidation.safe) {
      return jsonResponse(
        {
          error: 'Scanning private or internal addresses is not allowed',
          code: ErrorCode.PRIVATE_IP_BLOCKED,
          message: dnsValidation.error || `The hostname "${parsedUrl.hostname}" is blocked for security reasons.`,
        },
        400,
        requestId
      );
    }

    const timeout = Math.min(Math.max(requestTimeout || DEFAULT_TIMEOUT, 5000), MAX_TIMEOUT);

    // Get browser from pool (acquires lock)
    const browser = await getBrowser();
    const page = await browser.newPage();

    // Set desktop viewport
    await page.setViewport({ width: 1920, height: 1080 });
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
    );

    // Track blocked requests for error reporting
    let blockedBySSRF: string | null = null;

    // Pre-validated hostnames cache (validated asynchronously before request continues)
    const validatedHostnames = new Set<string>([parsedUrl.hostname]);
    const pendingValidations = new Map<string, Promise<{ safe: boolean; error?: string }>>();

    // Enable request interception for SSRF protection (DNS rebinding, redirects)
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      // Block unnecessary resource types for faster scanning
      if (BLOCKED_RESOURCE_TYPES.includes(request.resourceType())) {
        request.abort('blockedbyclient');
        return;
      }

      try {
        const reqUrl = new URL(request.url());

        // Only validate HTTP/HTTPS requests
        if (reqUrl.protocol !== 'http:' && reqUrl.protocol !== 'https:') {
          request.continue();
          return;
        }

        // Quick synchronous check for blocked hostnames (no DNS resolution)
        if (isBlockedHostname(reqUrl.hostname)) {
          blockedBySSRF = `Hostname "${reqUrl.hostname}" is blocked`;
          request.abort('blockedbyclient');
          return;
        }

        // Quick synchronous check for private IPs (no DNS resolution)
        if (/^[\d.]+$/.test(reqUrl.hostname) || reqUrl.hostname.includes(':')) {
          if (isPrivateIP(reqUrl.hostname)) {
            blockedBySSRF = `IP address "${reqUrl.hostname}" is blocked`;
            request.abort('blockedbyclient');
            return;
          }
        }

        // Already validated this hostname? Allow it.
        if (validatedHostnames.has(reqUrl.hostname)) {
          request.continue();
          return;
        }

        // New hostname - validate asynchronously but continue request
        // (first request to new host will proceed, DNS rebinding requires time-delayed attack)
        if (!pendingValidations.has(reqUrl.hostname)) {
          pendingValidations.set(reqUrl.hostname, resolveAndValidateDNS(reqUrl.hostname).then(result => {
            if (result.safe) {
              validatedHostnames.add(reqUrl.hostname);
            } else {
              blockedBySSRF = result.error || `Request to "${reqUrl.hostname}" blocked`;
            }
            return result;
          }));
        }

        request.continue();
      } catch {
        // If URL parsing fails, abort the request
        try {
          request.abort('failed');
        } catch {
          // Request may have already been handled
        }
      }
    });

    // Collect headers and check response size
    const responseHeaders: Record<string, string> = {};
    page.on('response', async (response) => {
      const respUrl = response.url();
      if (respUrl === url || respUrl === parsedUrl.href) {
        const headers = response.headers();
        Object.assign(responseHeaders, headers);
      }

      // Check Content-Length and abort if too large
      const contentLength = response.headers()['content-length'];
      if (contentLength && parseInt(contentLength, 10) > MAX_RESPONSE_SIZE) {
        // Can't abort response, but we log it - page will still load but slowly
        console.warn(`Large response blocked: ${response.url()} (${contentLength} bytes)`);
      }
    });

    // Navigate to the page
    let response;
    try {
      response = await page.goto(url, { waitUntil: 'networkidle2', timeout });
    } catch (navError) {
      await page.close().catch(() => {});
      releaseBrowserLock();

      // Check if navigation was blocked by SSRF protection
      if (blockedBySSRF) {
        return jsonResponse(
          {
            error: 'Request blocked by security policy',
            code: ErrorCode.REDIRECT_BLOCKED,
            message: blockedBySSRF,
          },
          400,
          requestId
        );
      }

      const errorMessage = navError instanceof Error ? navError.message : 'Unknown navigation error';

      if (errorMessage.includes('net::ERR_NAME_NOT_RESOLVED')) {
        return jsonResponse(
          {
            error: 'Domain not found',
            code: ErrorCode.DOMAIN_NOT_FOUND,
            message: `The domain "${parsedUrl.hostname}" could not be resolved.`,
          },
          400,
          requestId
        );
      }
      if (errorMessage.includes('net::ERR_CONNECTION_REFUSED')) {
        return jsonResponse(
          {
            error: 'Connection refused',
            code: ErrorCode.CONNECTION_REFUSED,
            message: 'The server refused the connection.',
          },
          502,
          requestId
        );
      }
      if (
        errorMessage.includes('net::ERR_CONNECTION_TIMED_OUT') ||
        errorMessage.includes('Timeout')
      ) {
        return jsonResponse(
          {
            error: 'Connection timeout',
            code: ErrorCode.CONNECTION_TIMEOUT,
            message: `The page took too long to load (timeout: ${timeout}ms).`,
          },
          504,
          requestId
        );
      }

      return jsonResponse(
        { error: 'Failed to load page', code: ErrorCode.PAGE_ERROR, message: errorMessage },
        502,
        requestId
      );
    }

    // Check HTTP status
    let statusCode = 200;
    if (response) {
      statusCode = response.status();
      if (statusCode >= 400) {
        await page.close().catch(() => {});
        releaseBrowserLock();
        return jsonResponse(
          { error: 'Page returned error status', code: ErrorCode.PAGE_ERROR, message: `HTTP ${statusCode}` },
          502,
          requestId
        );
      }
    }

    // Wait a bit for JS to execute
    await new Promise(resolve => setTimeout(resolve, JS_WAIT_TIME));

    // Get HTML content
    const html = await page.content();

    // Extract data using in-page script
    const extracted = await page.evaluate(extractionScript) as {
      title: string | null;
      description: string | null;
      scripts: string[];
      metas: { name: string; content: string }[];
      globals: string[];
      cookies: string[];
    };

    await page.close().catch(() => {});
    releaseBrowserLock();

    // Build page data object
    const pageData: PageData = {
      html,
      headers: responseHeaders,
      scripts: extracted.scripts,
      globals: extracted.globals,
      cookies: extracted.cookies,
      metas: extracted.metas,
    };

    // Detect technologies
    const detectedTechs = detectTechnologies(pageData);
    const signalsResult = analyzeSignals(detectedTechs);
    const scanDuration = Date.now() - startTime;

    // Build structured response (lean, no redundant fields)
    const result: ApiResponse = {
      url: parsedUrl.href,
      domain: parsedUrl.hostname,
      meta: {
        title: extracted.title,
        description: extracted.description,
        ssl: parsedUrl.protocol === 'https:',
        statusCode,
      },
      technologies: detectedTechs.map(t => ({
        name: t.name,
        slug: toSlug(t.name),
        category: t.category,
        confidence: t.confidence,
        ...(t.website && { website: t.website }),
        ...(includeEvidence && t.evidence.length > 0 && { evidence: t.evidence }),
      })),
      insights: {
        leadScore: signalsResult.leadScore,
        companyType: signalsResult.company.companyType,
        businessModel: signalsResult.company.businessModel,
        activelySelling: signalsResult.company.activelySelling,
        marketingMaturity: signalsResult.company.marketingMaturity,
        techSophistication: signalsResult.company.techSophistication,
        gaps: signalsResult.gaps,
      },
      scan: {
        timestamp: new Date().toISOString(),
        durationMs: scanDuration,
      },
    };

    return jsonResponse(result, 200, requestId);
  } catch (error) {
    // On unexpected error, close browser entirely (might be in bad state)
    if (browserInstance) {
      await browserInstance.close().catch(() => {});
      browserInstance = null;
    }
    // Always release the lock on error
    releaseBrowserLock();

    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return jsonResponse(
      { error: 'Detection failed', code: ErrorCode.DETECTION_FAILED, message: errorMessage },
      500,
      requestId
    );
  }
}
