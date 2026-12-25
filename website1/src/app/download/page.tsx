'use client';
import { useEffect, useState } from 'react';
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
const beta = repo + '/releases/download/desktop-3.0.0-beta.1/';
const stable = repo + '/releases/download/v2.0.0/';
const platforms = [
  { name: 'macOS', detail: 'Apple silicon · DMG', file: 'INTEND-3.0.0-beta.1-mac-arm64.dmg',
    legacy: ['Intend-2.0.0.dmg'] },
  { name: 'Windows', detail: '64-bit · EXE', file: 'INTEND-3.0.0-beta.1-windows-x64.exe',
    legacy: ['Intend-2.0.0.msi', 'Intend-2.0.0.exe'] },
  { name: 'Linux', detail: 'Debian / Ubuntu · AMD64', file: 'INTEND-3.0.0-beta.1-linux-amd64.deb',
    legacy: ['intend_2.0.0-1_amd64.deb', 'intend-2.0.0-1.x86_64.rpm'] },
];
export default function DownloadPage() {
  const { theme, toggleTheme } = useTheme();
  const [platform, setPlatform] = useState('');
  useEffect(() => {
    const os = navigator.platform;
    if (navigator.maxTouchPoints > 1 && /Mac/.test(os)) return;
    if (/Android|iPhone|iPad/.test(navigator.userAgent)) return;
    setPlatform(/Mac/.test(os) ? 'macOS' : /Win/.test(os) ? 'Windows' : /Linux/.test(os) ? 'Linux' : '');
  }, []);
  return (
    <div className="intend-site direction-two download-site" data-theme={theme}>
      <nav className="site-nav" aria-label="Download navigation">
        <Link href="/" className="brand" aria-label="INTEND home">
          <img src="/intend-symbol.png" alt="" />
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
        <header className="download-header">
          <div className="hero-kicker">
            <span>DESKTOP BETA</span>
            <span>3.0.0-BETA.1</span>
          </div>
          <h1>Download INTEND</h1>
          <p>Try the new local workspace. The runtime is included and you can start without an account.</p>
        </header>
        <div className="release-notice">
          <span>BEFORE INSTALLING</span>
          <p>Back up your workspace first. The beta has no publisher signature or Apple notarization. Your system may block installation. Keep security protections enabled.</p>
        </div>
        <section className="platform-grid" aria-label="Platform downloads">
          {platforms.map((p, i) => (
            <article className="platform-card" data-current={platform === p.name} key={p.name}>
              <div className="platform-top">
                <span>
                  {platform === p.name ? 'YOUR OPERATING SYSTEM' : '0' + (i + 1)}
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
                <a href={beta + p.file}>
                  <span>Download for {p.name}</span><b aria-hidden="true">↓</b>
                </a>
              </div>
              <details>
                <summary>Stable v2 downloads</summary>
                {p.legacy.map(file => <a key={file} href={stable + file}>{file}</a>)}
              </details>
            </article>
          ))}
        </section>
        <div className="verification">
          <a href={beta + 'SHA256SUMS.txt'}>SHA-256 checksums ↓</a>
          <a href={repo + '/releases/tag/desktop-3.0.0-beta.1'}>Release notes ↗</a>
        </div>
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
              <h3>Install and open INTEND</h3>
              <p>
                On macOS, open the disk image and drag INTEND to Applications. On Windows, run the
                installer. On Linux, install the downloaded DEB package.
              </p>
              <Link href="/docs/getting-started/download">Read the download guide ↗</Link>
            </article>
            <article>
              <span>03</span>
              <h3>Send your first request</h3>
              <p>Choose Send a sample request, review the URL and select Send. Open Body to inspect the JSON, then save your changes.</p>
              <Link href="/docs/api-client/sending-requests">Read the request guide ↗</Link>
            </article>
          </div>
        </section>
      </main>
      <footer className="download-footer">
        <Link href="/" className="brand">
          <img src="/intend-symbol.png" alt="" />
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
