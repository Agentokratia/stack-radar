'use client';

import { useState } from 'react';

interface DetectedTech {
  name: string;
  category: string;
  confidence: 'high' | 'medium' | 'low';
  website?: string;
  evidence: string[];
}

interface DetectionResult {
  url: string;
  technologies: DetectedTech[];
  categories: Record<string, DetectedTech[]>;
  timestamp: string;
  scanDuration: number;
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), includeEvidence: true }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || data.error || 'Detection failed');
      }

      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const categoryIcons: Record<string, string> = {
    frontend: '🎨',
    backend: '⚙️',
    cms: '📝',
    hosting: '☁️',
    analytics: '📊',
    cdn: '🌐',
    payments: '💳',
    marketing: '📣',
    security: '🔒',
    ecommerce: '🛒',
    database: '🗄️',
  };

  return (
    <main style={styles.main}>
      <div style={styles.container}>
        {/* Header */}
        <header style={styles.header}>
          <div style={styles.badge}>Agentokratia API</div>
          <h1 style={styles.title}>Tech Stack Detect</h1>
          <p style={styles.subtitle}>
            Identify the technologies powering any website.<br />
            Frameworks, analytics, payments, hosting, and more.
          </p>
        </header>

        {/* Demo Form */}
        <form onSubmit={handleSubmit} style={styles.form}>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://stripe.com"
            style={styles.input}
            disabled={loading}
          />
          <button type="submit" style={styles.button} disabled={loading}>
            {loading ? 'Scanning...' : 'Detect'}
          </button>
        </form>

        {/* Error */}
        {error && (
          <div style={styles.error}>
            {error}
          </div>
        )}

        {/* Results */}
        {result && (
          <div style={styles.results}>
            <div style={styles.resultHeader}>
              <span>Found {result.technologies.length} technologies</span>
              <span style={styles.duration}>{result.scanDuration}ms</span>
            </div>

            {Object.entries(result.categories).map(([category, techs]) => (
              <div key={category} style={styles.category}>
                <h3 style={styles.categoryTitle}>
                  {categoryIcons[category] || '📦'} {category}
                </h3>
                <div style={styles.techList}>
                  {techs.map((tech) => (
                    <div key={tech.name} style={styles.tech}>
                      <span style={styles.techName}>{tech.name}</span>
                      <span style={{
                        ...styles.confidence,
                        backgroundColor: tech.confidence === 'high' ? 'var(--green-light)' :
                          tech.confidence === 'medium' ? '#FEF3C7' : '#F3F4F6',
                        color: tech.confidence === 'high' ? 'var(--green)' :
                          tech.confidence === 'medium' ? '#D97706' : 'var(--stone)',
                      }}>
                        {tech.confidence}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* API Docs */}
        <section style={styles.docs}>
          <h2 style={styles.docsTitle}>API Usage</h2>

          <div style={styles.codeBlock}>
            <pre style={styles.code}>{`POST /api/detect
Content-Type: application/json

{
  "url": "https://example.com",
  "timeout": 15000,
  "includeEvidence": false
}`}</pre>
          </div>

          <h3 style={styles.docsSubtitle}>Response</h3>
          <div style={styles.codeBlock}>
            <pre style={styles.code}>{`{
  "url": "https://example.com",
  "technologies": [
    {
      "name": "Next.js",
      "category": "frontend",
      "confidence": "high",
      "website": "https://nextjs.org"
    },
    {
      "name": "Vercel",
      "category": "hosting",
      "confidence": "high"
    }
  ],
  "categories": {
    "frontend": [...],
    "hosting": [...]
  },
  "scanDuration": 2340,
  "timestamp": "2025-12-18T..."
}`}</pre>
          </div>

          <h3 style={styles.docsSubtitle}>Detectable Categories</h3>
          <div style={styles.categoryGrid}>
            {Object.entries(categoryIcons).map(([cat, icon]) => (
              <div key={cat} style={styles.categoryCard}>
                <span>{icon}</span>
                <span>{cat}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer style={styles.footer}>
          <p>Powered by <a href="https://agentokratia.com" style={styles.link}>Agentokratia</a></p>
          <p style={styles.footerNote}>100+ technologies • Pay per request • No API key needed</p>
        </footer>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  main: {
    minHeight: '100vh',
    padding: '48px 24px',
  },
  container: {
    maxWidth: '720px',
    margin: '0 auto',
  },
  header: {
    textAlign: 'center',
    marginBottom: '48px',
  },
  badge: {
    display: 'inline-block',
    padding: '4px 12px',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--green)',
    backgroundColor: 'var(--green-light)',
    borderRadius: '9999px',
    marginBottom: '16px',
  },
  title: {
    fontSize: '48px',
    fontWeight: 700,
    letterSpacing: '-2px',
    margin: '0 0 16px 0',
  },
  subtitle: {
    fontSize: '18px',
    color: 'var(--stone)',
    margin: 0,
  },
  form: {
    display: 'flex',
    gap: '12px',
    marginBottom: '24px',
  },
  input: {
    flex: 1,
    padding: '16px 20px',
    fontSize: '16px',
    border: '1px solid var(--sand)',
    borderRadius: '12px',
    outline: 'none',
    transition: 'border-color 0.15s',
  },
  button: {
    padding: '16px 32px',
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--white)',
    backgroundColor: 'var(--ink)',
    border: 'none',
    borderRadius: '12px',
    cursor: 'pointer',
    transition: 'background-color 0.15s',
  },
  error: {
    padding: '16px',
    backgroundColor: '#FEE2E2',
    color: '#DC2626',
    borderRadius: '8px',
    marginBottom: '24px',
  },
  results: {
    backgroundColor: 'var(--white)',
    border: '1px solid var(--sand)',
    borderRadius: '16px',
    padding: '24px',
    marginBottom: '48px',
  },
  resultHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: '16px',
    borderBottom: '1px solid var(--sand)',
    marginBottom: '16px',
    fontWeight: 600,
  },
  duration: {
    fontSize: '14px',
    color: 'var(--stone)',
    fontWeight: 400,
  },
  category: {
    marginBottom: '20px',
  },
  categoryTitle: {
    fontSize: '14px',
    fontWeight: 600,
    textTransform: 'capitalize',
    marginBottom: '8px',
    color: 'var(--stone)',
  },
  techList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  tech: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 12px',
    backgroundColor: 'var(--paper)',
    borderRadius: '8px',
  },
  techName: {
    fontWeight: 500,
  },
  confidence: {
    fontSize: '11px',
    fontWeight: 500,
    padding: '2px 6px',
    borderRadius: '4px',
  },
  docs: {
    marginBottom: '48px',
  },
  docsTitle: {
    fontSize: '24px',
    fontWeight: 600,
    marginBottom: '24px',
  },
  docsSubtitle: {
    fontSize: '16px',
    fontWeight: 600,
    margin: '24px 0 12px 0',
  },
  codeBlock: {
    backgroundColor: 'var(--ink)',
    borderRadius: '12px',
    overflow: 'hidden',
  },
  code: {
    padding: '20px',
    margin: 0,
    fontSize: '13px',
    color: '#E5E5E5',
    overflowX: 'auto',
  },
  categoryGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
    gap: '8px',
  },
  categoryCard: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '12px',
    backgroundColor: 'var(--white)',
    border: '1px solid var(--sand)',
    borderRadius: '8px',
    fontSize: '14px',
    textTransform: 'capitalize',
  },
  footer: {
    textAlign: 'center',
    paddingTop: '24px',
    borderTop: '1px solid var(--sand)',
  },
  link: {
    color: 'var(--green)',
    textDecoration: 'none',
    fontWeight: 500,
  },
  footerNote: {
    fontSize: '14px',
    color: 'var(--stone)',
    marginTop: '8px',
  },
};
