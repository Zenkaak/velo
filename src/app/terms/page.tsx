import '@/styles/landing.css';
import Link from 'next/link';
import type { Metadata } from 'next';
import { VeloLogo } from '@/components/VeloLogo';

export const metadata: Metadata = {
  title: 'Terms & Conditions — VELO',
  description:
    'Read the VELO Terms & Conditions covering 18+ eligibility, video verification, community safety rules, and VELO Gold membership.',
};

const SECTIONS = [
  { id: 'acceptance', title: '1. Acceptance of Terms' },
  { id: 'eligibility', title: '2. Eligibility (18+)' },
  { id: 'accounts', title: '3. Accounts & Accuracy' },
  { id: 'verification', title: '4. Video Verification Rules' },
  { id: 'conduct', title: '5. Community Conduct' },
  { id: 'membership', title: '6. VELO Free & VELO Gold' },
  { id: 'content', title: '7. Your Content & License' },
  { id: 'safety', title: '8. Moderation & Offline Safety' },
  { id: 'termination', title: '9. Suspension & Termination' },
  { id: 'disclaimers', title: '10. Disclaimers & Liability' },
  { id: 'contact', title: '11. Changes & Contact' },
];

export default function TermsPage() {
  return (
    <div className="lp-page">
      <header className="lp-header">
        <div className="lp-header-inner">
          <Link href="/" className="lp-brand-link" aria-label="VELO Home">
            <VeloLogo size="md" tone="dark" />
          </Link>

          <nav className="lp-nav" aria-label="Legal navigation">
            <Link href="/">Home</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms" aria-current="page">
              Terms &amp; Conditions
            </Link>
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
            <h1 className="lp-legal-title">Terms &amp; Conditions</h1>
            <p className="lp-legal-lead">
              These Terms &amp; Conditions govern your access to VELO. By creating an account or
              using the platform, you agree to treat every member with honesty, consent, and
              respect.
            </p>

            <section id="acceptance" className="lp-legal-section">
              <h2>1. Acceptance of Terms</h2>
              <p>
                These Terms form a binding agreement between you and VELO (&ldquo;we&rdquo;,
                &ldquo;our&rdquo;, or &ldquo;us&rdquo;). If you do not agree to these Terms or our{' '}
                <Link href="/privacy">Privacy Policy</Link>, please do not access or use VELO.
              </p>
            </section>

            <section id="eligibility" className="lp-legal-section">
              <h2>2. Eligibility (18+)</h2>
              <p>To create an account and use VELO, you confirm that:</p>
              <ul>
                <li>You are at least 18 years old and legally able to enter this agreement.</li>
                <li>You are not barred from using dating or social services under applicable law.</li>
                <li>You have not previously been permanently removed from VELO for safety abuse.</li>
                <li>You do not have a history of violent, abusive, or non-consensual offenses.</li>
              </ul>
            </section>

            <section id="accounts" className="lp-legal-section">
              <h2>3. Accounts &amp; Accuracy</h2>
              <p>
                You are responsible for safeguarding your sign-in credentials and for all activity
                under your account. Your profile photos, age, city, and bio must accurately represent
                you—no impersonation, catfish accounts, shared profiles without consent, or
                misleading personal details. You may maintain only one active personal account at a
                time.
              </p>
            </section>

            <section id="verification" className="lp-legal-section">
              <h2>4. Video Verification Rules</h2>
              <p>
                Earning the blue verified tick requires completing VELO&apos;s live automated video
                verification check yourself in real time. You must not attempt to bypass verification
                using recorded video, printed photographs, deepfakes, screens, another person&apos;s
                likeness, or tampered API requests. VELO reserves the right to revoke verified status
                or suspend accounts suspected of manipulating verification checks or replacing all
                profile photos after verification.
              </p>
            </section>

            <section id="conduct" className="lp-legal-section">
              <h2>5. Community Conduct</h2>
              <p>VELO is a consent-first dating community. You agree not to:</p>
              <ul>
                <li>Harass, stalk, intimidate, threaten, or send unsolicited explicit content.</li>
                <li>Post hate speech, discriminatory remarks, violence, or illegal material.</li>
                <li>Solicit money, run scams, promote commercial services, or send bulk spam.</li>
                <li>Screenshot, publish, or share another member&apos;s private chat without consent.</li>
                <li>Scrape, reverse-engineer, automate swipes, or disrupt VELO infrastructure.</li>
              </ul>
            </section>

            <section id="membership" className="lp-legal-section">
              <h2>6. VELO Free &amp; VELO Gold</h2>
              <p>
                Core dating features—including creating a profile, live video verification, setting
                distance/age/lifestyle preferences, swiping left and right, browsing Explore, and
                messaging mutual matches—are available on <strong>VELO Free</strong>.
              </p>
              <p>
                <strong>VELO Gold</strong> bundles premium features together in one package,
                including <strong>See Who Likes You</strong>, <strong>Unlimited Rewinds</strong>,
                and <strong>Super Likes (Priority Likes)</strong>, plus optional incognito browsing.
                Feature availability and pricing may be updated with clear notice inside the app.
              </p>
            </section>

            <section id="content" className="lp-legal-section">
              <h2>7. Your Content &amp; License</h2>
              <p>
                You retain ownership of the photos, prompts, bio text, and messages you share on
                VELO. You grant VELO a limited, non-exclusive, revocable license to host, format,
                resize, and display your profile content solely to operate, moderate, and deliver
                the service to eligible members in accordance with your visibility settings. You
                warrant that you have all rights needed to upload your content.
              </p>
            </section>

            <section id="safety" className="lp-legal-section">
              <h2>8. Moderation &amp; Offline Safety</h2>
              <p>
                Members can block or report any profile at any time. Reports are reviewed by VELO
                moderation. While video verification confirms live camera presence during the check,
                VELO does not conduct criminal background checks. When meeting anyone in person,
                choose a public venue, tell a trusted friend where you are going, arrange your own
                transportation, and never send money to someone you met online.
              </p>
            </section>

            <section id="termination" className="lp-legal-section">
              <h2>9. Suspension &amp; Termination</h2>
              <p>
                You may pause discovery or close your account at any time. We may restrict, suspend,
                or permanently terminate accounts without prior notice if we believe a member has
                violated these Terms, misrepresented their age, attempted to spoof video
                verification, or endangered other members.
              </p>
            </section>

            <section id="disclaimers" className="lp-legal-section">
              <h2>10. Disclaimers &amp; Liability</h2>
              <p>
                VELO is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without
                guarantees of specific matches, compatibility outcomes, or uninterrupted service. To
                the fullest extent permitted by law, VELO is not liable for indirect, incidental, or
                consequential damages arising from your use of the platform or interactions with
                other members on or offline.
              </p>
            </section>

            <section id="contact" className="lp-legal-section">
              <h2>11. Changes &amp; Contact</h2>
              <p>
                We may revise these Terms periodically. Continued use of VELO after updated Terms
                take effect constitutes acceptance of the changes. For legal inquiries or safety
                escalations, contact <a href="mailto:legal@velo.app">legal@velo.app</a>.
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
            <Link href="/privacy">Privacy Policy</Link>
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
