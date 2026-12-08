import '@/styles/landing.css';
import Link from 'next/link';
import type { Metadata } from 'next';
import { VeloLogo } from '@/components/VeloLogo';

export const metadata: Metadata = {
  title: 'Privacy Policy — VELO',
  description:
    'Learn how VELO collects, uses, protects, and deletes your personal data, including location preferences and live video verification.',
};

const SECTIONS = [
  { id: 'overview', title: '1. Overview' },
  { id: 'data-collected', title: '2. Information We Collect' },
  { id: 'video-verification', title: '3. Live Video Verification' },
  { id: 'location', title: '4. Location & Distance Preferences' },
  { id: 'how-we-use', title: '5. How We Use Your Data' },
  { id: 'sharing', title: '6. Sharing & Visibility Controls' },
  { id: 'retention', title: '7. Storage, Security & Retention' },
  { id: 'rights', title: '8. Your Privacy Rights' },
  { id: 'children', title: '9. Adults Only (18+)' },
  { id: 'contact', title: '10. Contact & Updates' },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="lp-page">
      <header className="lp-header">
        <div className="lp-header-inner">
          <Link href="/" className="lp-brand-link" aria-label="VELO Home">
            <VeloLogo size="md" tone="dark" />
          </Link>

          <nav className="lp-nav" aria-label="Legal navigation">
            <Link href="/">Home</Link>
            <Link href="/privacy" aria-current="page">
              Privacy Policy
            </Link>
            <Link href="/terms">Terms &amp; Conditions</Link>
          </nav>

          <div className="lp-header-cta">
            <Link href="/auth" className="lp-btn-primary">
              Create account
            </Link>
          </div>
        </div>
      </header>

      <main className="lp-legal-main">
        <div className="lp-container lp-legal-grid">
          <aside className="lp-legal-toc" aria-label="On this page">
            <p className="lp-legal-toc-title">Contents</p>
            <ul>
              {SECTIONS.map(section => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.title}</a>
                </li>
              ))}
            </ul>
          </aside>

          <article className="lp-legal-article">
            <p className="lp-kicker">
              <span>Legal</span>
              <span aria-hidden="true">·</span>
              <span>Effective December 4, 2026</span>
            </p>
            <h1 className="lp-legal-title">Privacy Policy</h1>
            <p className="lp-legal-lead">
              VELO is built for private, intentional introductions. This policy explains clearly
              what information we collect, how we handle live video verification and location
              preferences, and the controls you hold over your data.
            </p>

            <section id="overview" className="lp-legal-section">
              <h2>1. Overview</h2>
              <p>
                This Privacy Policy describes how VELO (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or
                &ldquo;us&rdquo;) handles personal information when you visit our website, install
                our Progressive Web App (PWA), create an account, verify your profile, or message
                mutual matches. By creating a VELO account or using our services, you agree to the
                practices outlined below alongside our{' '}
                <Link href="/terms">Terms &amp; Conditions</Link>.
              </p>
            </section>

            <section id="data-collected" className="lp-legal-section">
              <h2>2. Information We Collect</h2>
              <ul>
                <li>
                  <strong>Account details:</strong> Email address, authentication credentials
                  (hashed and managed securely through Supabase Auth), date of birth to confirm 18+
                  eligibility, and account timestamps.
                </li>
                <li>
                  <strong>Profile information:</strong> Display name, gender identity, dating
                  preferences (&ldquo;interested in&rdquo;), city, bio, photos you upload, written
                  prompts, interests, languages, and optional lifestyle fields (such as height, role,
                  education, family plans, zodiac, pets, workout, and listening habits).
                </li>
                <li>
                  <strong>Discovery preferences &amp; settings:</strong> Maximum distance radius,
                  preferred unit (km or mi), age range, strict-range toggles, visibility mode
                  (standard or incognito), active status visibility, notification settings, and
                  membership tier (such as VELO Free or VELO Gold).
                </li>
                <li>
                  <strong>Connections &amp; private messages:</strong> Likes, Super Likes, passes,
                  mutual matches, optional first impressions, and private chat messages exchanged
                  between matched members.
                </li>
                <li>
                  <strong>Safety &amp; moderation records:</strong> Block lists, user-submitted
                  safety reports, support tickets, and moderation review status.
                </li>
                <li>
                  <strong>Essential storage &amp; push subscriptions:</strong> Session cookies and
                  local cache entries used to keep you signed in and load your preferences smoothly,
                  plus optional Web Push endpoints if you explicitly opt in to browser notifications.
                </li>
              </ul>
            </section>

            <section id="video-verification" className="lp-legal-section">
              <h2>3. Live Video Verification</h2>
              <p>
                To display a blue verified tick on your profile, VELO offers an automated live video
                liveness check using your device&apos;s front-facing camera. We design this check to
                minimize personal data:
              </p>
              <ul>
                <li>
                  <strong>On-device live processing:</strong> Your browser requests temporary camera
                  access solely when you start verification. Short frame samples are analyzed live in
                  memory to confirm lighting, clarity, face presence, and natural movement across
                  guided head-turn and smile prompts.
                </li>
                <li>
                  <strong>No raw video storage:</strong> VELO does not upload, publish, sell, or
                  retain your raw webcam video or selfie clip. Camera tracks stop immediately when
                  the check finishes, fails, or is closed.
                </li>
                <li>
                  <strong>Verification audit record:</strong> To prevent replay abuse and keep your
                  verified badge accurate across devices, we store only your resulting status
                  (<code>is_verified</code>), verification timestamp, numeric quality/liveness score,
                  challenge completion flags, and a non-reversible SHA-256 hash of the session check.
                </li>
              </ul>
            </section>

            <section id="location" className="lp-legal-section">
              <h2>4. Location &amp; Distance Preferences</h2>
              <p>
                You control whether to share approximate GPS coordinates with VELO. When you grant
                browser geolocation permission or tap &ldquo;Use GPS&rdquo; in Preferences, we store
                your coordinates strictly to calculate approximate distance in kilometers or miles
                and enforce your chosen discovery radius (for example, within 50 km). We never show
                your exact street address or live map pin to other members.
              </p>
            </section>

            <section id="how-we-use" className="lp-legal-section">
              <h2>5. How We Use Your Data</h2>
              <ul>
                <li>Deliver your discovery feed, Explore categories, and saved filter preferences.</li>
                <li>Verify 18+ eligibility and profile completeness before showing you in discovery.</li>
                <li>Automatically grant or update your video-verified badge after a live check.</li>
                <li>Enable mutual matching, Super Likes, Rewinds (VELO Gold), and private chat.</li>
                <li>Detect spam, duplicate replays, harassment, impersonation, and policy abuse.</li>
                <li>Send essential account notifications and opt-in match or message alerts.</li>
              </ul>
              <p>We do not sell your personal data to third-party data brokers or advertisers.</p>
            </section>

            <section id="sharing" className="lp-legal-section">
              <h2>6. Sharing &amp; Visibility Controls</h2>
              <ul>
                <li>
                  <strong>Other VELO members:</strong> Only eligible, non-blocked members see your
                  public profile fields, approximate distance, and verified tick. If you enable
                  Incognito visibility (VELO Gold), only members you have already liked can view your
                  profile. If you pause discovery, your card is hidden from new decks.
                </li>
                <li>
                  <strong>Infrastructure providers:</strong> We rely on secure cloud hosting and
                  database infrastructure (Supabase and Cloudflare) under strict access controls to
                  store account records, photos, and encrypted connections.
                </li>
                <li>
                  <strong>Legal &amp; safety obligations:</strong> We may preserve or disclose
                  information when required by applicable law or to prevent imminent harm, fraud, or
                  illegal activity.
                </li>
              </ul>
            </section>

            <section id="retention" className="lp-legal-section">
              <h2>7. Storage, Security &amp; Retention</h2>
              <p>
                All traffic between your device and VELO is encrypted in transit via HTTPS/TLS.
                Database tables use Row Level Security (RLS) so members can access only their own
                private settings, likes, and mutual conversations. We retain your account data while
                your profile remains active. Safety reports and minimal abuse-prevention logs may be
                kept for a limited period to protect the community against repeat violations.
              </p>
            </section>

            <section id="rights" className="lp-legal-section">
              <h2>8. Your Privacy Rights</h2>
              <p>Depending on your region, you have the right to:</p>
              <ul>
                <li>Access and update your profile details, photos, and preferences at any time.</li>
                <li>Hide your active status, pause discovery, block contacts, or switch to incognito.</li>
                <li>Revoke camera, location, or push notification permissions in your browser.</li>
                <li>Request a copy of your personal data or permanent deletion of your account.</li>
              </ul>
            </section>

            <section id="children" className="lp-legal-section">
              <h2>9. Adults Only (18+)</h2>
              <p>
                VELO is strictly restricted to adults aged 18 years and older. We enforce birth-date
                checks at the database level and immediately remove any account found to belong to a
                minor. If you believe someone under 18 is using VELO, please report their profile
                immediately using the in-app Report tool or email us.
              </p>
            </section>

            <section id="contact" className="lp-legal-section">
              <h2>10. Contact &amp; Updates</h2>
              <p>
                We may update this Privacy Policy as VELO introduces new features or reflects legal
                changes. When material updates occur, we update the effective date at the top of this
                page. Questions, data requests, or privacy concerns can be sent to{' '}
                <a href="mailto:privacy@velo.app">privacy@velo.app</a>.
              </p>
            </section>
          </article>
        </div>
      </main>

      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <Link href="/" className="lp-brand-link" aria-label="VELO Home">
            <VeloLogo size="sm" tone="dark" />
          </Link>
          <nav className="lp-footer-links" aria-label="Footer">
            <Link href="/">Home</Link>
            <Link href="/terms">Terms &amp; Conditions</Link>
            <Link href="/auth?mode=signin">Sign in</Link>
            <Link href="/auth">Create account</Link>
          </nav>
          <p className="lp-footer-meta">
            <span>© 2026 VELO</span>
            <span aria-hidden="true">·</span>
            <span>18+ community</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
