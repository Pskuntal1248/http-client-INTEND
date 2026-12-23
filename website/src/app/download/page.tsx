'use client';
import Link from 'next/link';
import { Github } from 'lucide-react';
import { OsIcon } from '@/components/landing/PlatformIcons';
import { useTheme } from '@/components/theme-provider';
import '@/components/landing/style.css';
import '@/components/landing/resource-motion.css';
import '@/components/landing/source-adaptations.css';
import '@/components/landing/distinct-composition.css';
import '@/components/landing/website-buttons.css';
import './download.css';
const repo = 'https://github.com/pskuntal1248/http-client-intend';
const platforms = [
  {
    name: 'macOS',
    symbol: '⌘',
    detail: 'Existing v2 disk image',
    files: [
      {
        label: 'Intend-2.0.0.dmg',
        url: 'https://github.com/Pskuntal1248/http-client-INTEND/releases/download/v2.0.0/Intend-2.0.0.dmg',
      },
    ],
  },
  {
    name: 'Windows',
    symbol: '⊞',
    detail: 'Existing v2 installers',
    files: [
      {
        label: 'Intend-2.0.0.msi',
        url: 'https://github.com/Pskuntal1248/http-client-INTEND/releases/download/v2.0.0/Intend-2.0.0.msi',
      },
      {
        label: 'Intend-2.0.0.exe',
        url: 'https://github.com/Pskuntal1248/http-client-INTEND/releases/download/v2.0.0/Intend-2.0.0.exe',
      },
    ],
  },
  {
    name: 'Linux',
    symbol: '>_',
    detail: 'Existing v2 Debian and RPM packages',
    files: [
      {
        label: 'intend_2.0.0-1_amd64.deb',
        url: 'https://github.com/Pskuntal1248/http-client-INTEND/releases/download/v2.0.0/intend_2.0.0-1_amd64.deb',
      },
      {
        label: 'intend-2.0.0-1.x86_64.rpm',
        url: 'https://github.com/Pskuntal1248/http-client-INTEND/releases/download/v2.0.0/intend-2.0.0-1.x86_64.rpm',
      },
    ],
  },
];
export default function DownloadPage() {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="intend-site direction-two download-site" data-theme={theme}>
      <nav className="site-nav" aria-label="Download navigation">
        <Link href="/" className="brand" aria-label="INTEND home">
          <img src="/logo.png" alt="" />
          <b>INTEND</b>
        </Link>
        <div className="download-nav">
          <Link href="/">Home</Link>
          <Link href="/docs">Docs</Link>
          <a href={repo} target="_blank" rel="noopener noreferrer">
            <Github size={15} aria-hidden="true" /> GitHub ↗
          </a>
          <button
            className="theme-toggle"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </nav>
      <main className="download-main">
        <Link href="/" className="download-back">
          ← Back to INTEND
        </Link>
        <header className="download-header">
          <div className="hero-kicker">
            <span>DOWNLOAD / INTEND</span>
            <span>EXISTING RELEASE · V2.0.0</span>
          </div>
          <h1>Download INTEND</h1>
          <p>
            Choose the v2 installer for your operating system, then open INTEND to make your first
            request.
          </p>
        </header>
        <div className="release-notice">
          <span>RELEASE NOTE</span>
          <p>
            The downloads below install INTEND v2, a local API client with no account setup. INTEND
            v3 adds Google and GitHub sign-in alongside local access when an account service is
            configured. The v3 workspace is still in development.
          </p>
        </div>
        <section className="platform-grid" aria-label="Platform downloads">
          {platforms.map((p, i) => (
            <article className="platform-card" key={p.name}>
              <div className="platform-top">
                <span>
                  0{i + 1} / {p.name.toUpperCase()}
                </span>
                <span className="platform-logo" aria-hidden="true">
                  <OsIcon
                    slot={p.name === 'macOS' ? 'macos' : p.name === 'Windows' ? 'windows' : 'linux'}
                  />
                </span>
              </div>
              <h2>{p.name}</h2>
              <p>{p.detail}</p>
              <div className="platform-files">
                {p.files.map((f) => (
                  <a key={f.label} href={f.url}>
                    <span>{f.label}</span>
                    <b aria-hidden="true">↓</b>
                  </a>
                ))}
              </div>
              <small>Download from GitHub Releases</small>
            </article>
          ))}
        </section>
        <section className="install-notes">
          <div>
            <h2>From download to first request</h2>
          </div>
          <div>
            <article>
              <span>01</span>
              <h3>Download your installer</h3>
              <p>
                Choose the macOS disk image, a Windows installer, or the Linux package for your
                distribution.
              </p>
            </article>
            <article>
              <span>02</span>
              <h3>Install and open v2</h3>
              <p>
                On macOS, open the disk image and drag INTEND to Applications. On Windows, run the
                installer. On Linux, install the downloaded DEB or RPM package.
              </p>
              <Link href="/docs/getting-started/download">Read the download guide ↗</Link>
            </article>
            <article>
              <span>03</span>
              <h3>Send your first request</h3>
              <p>Choose a method, enter an API URL, then select Send to see the response.</p>
              <Link href="/docs/api-client/sending-requests">Read the request guide ↗</Link>
            </article>
          </div>
        </section>
      </main>
      <footer className="download-footer">
        <Link href="/" className="brand">
          <img src="/logo.png" alt="" />
          <b>INTEND</b>
        </Link>
        <div>
          <Link href="/">Home</Link>
          <Link href="/docs">Docs</Link>
          <a href={repo} target="_blank" rel="noopener noreferrer">
            <Github size={15} aria-hidden="true" /> GitHub ↗
          </a>
        </div>
        <span>INDEPENDENT API TOOLING.</span>
      </footer>
    </div>
  );
}
