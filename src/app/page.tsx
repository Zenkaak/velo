import Image from 'next/image';
import Link from 'next/link';
import LandingDeckPreview from '@/components/LandingDeckPreview';
import amaraPortrait from '@/assets/images/member_amara_portrait_1796375633273.jpg';
import ethanPortrait from '@/assets/images/member_ethan_portrait_1796375633938.jpg';
import zuriPortrait from '@/assets/images/member_zuri_portrait_1796375634573.jpg';

const people = [
  {
    name: 'Amara',
    age: 26,
    city: 'Nairobi',
    image: amaraPortrait,
    alt: 'Amara seated in a sunlit gallery cafe in Nairobi',
    prompt: 'My ideal Sunday: Quiet gallery mornings & pour-over coffee.',
    detail: 'Contemporary art curator who values warmth, curiosity, and real conversation.',
  },
  {
    name: 'Ethan',
    age: 29,
    city: 'Mombasa',
    image: ethanPortrait,
    alt: 'Ethan on a coastal stone terrace at twilight in Mombasa',
    prompt: 'Known for: Cooking coastal seafood from scratch.',
    detail: 'Coastal architect who prefers meaningful chemistry over endless small talk.',
  },
  {
    name: 'Zuri',
    age: 25,
    city: 'Kisumu',
    image: zuriPortrait,
    alt: 'Zuri inside a warm vinyl listening lounge in Kisumu',
    prompt: 'Looking for: Spontaneous road trips & acoustic nights.',
    detail: 'Vinyl collector and foodie ready to meet someone genuine.',
  },
];

export default function Home() {
  return (
    <main>
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="brand" href="/">
            VELO<span>.</span>
          </Link>
          <nav className="site-nav" aria-label="Primary">
            <a href="#why-velo">Why VELO</a>
            <a href="#community">Profiles</a>
            <a href="#values">Safety</a>
          </nav>
          <Link className="site-cta" href="/auth">
            Join free <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </header>

      <section className="landing-hero-band">
        <div className="hero wrap" id="home">
          <div className="hero-copy-main">
            <span className="eyebrow-line">Zero paywalls · Real profiles only</span>
            <h1>
              Dating without the <em>burnout.</em>
            </h1>
            <p className="hero-text">
              Every profile is complete before it enters discovery. Rewind accidental passes for
              free, filter by city, and chat in real time the instant interest is mutual.
            </p>
            <div className="hero-actions">
              <Link className="btn-primary" href="/auth">
                Join VELO free <span aria-hidden="true">↗</span>
              </Link>
              <a className="btn-secondary" href="#why-velo">
                Why people switch
              </a>
            </div>
          </div>

          <LandingDeckPreview />

          <div className="hero-proof">
            <div className="hero-proof-item">
              <strong>Free Rewind</strong>
              <span>No paywalled undos</span>
            </div>
            <div className="hero-proof-item">
              <strong>100% Complete</strong>
              <span>No blank ghost cards</span>
            </div>
            <div className="hero-proof-item">
              <strong>Mutual Chat</strong>
              <span>Zero spam messages</span>
            </div>
          </div>
        </div>
      </section>

      <section className="intro-section wrap" id="why-velo">
        <div className="section-heading">
          <div>
            <span className="eyebrow-line">Why people leave other apps for VELO</span>
            <h2>
              Built for <em>connections,</em> not subscriptions.
            </h2>
          </div>
          <p className="section-note">
            Everything other dating apps lock behind expensive tiers is included on VELO from day
            one.
          </p>
        </div>
        <div className="intro-steps">
          <article className="feature-step-card">
            <span className="feature-step-num tabular-nums">01 · Real People</span>
            <h3>Zero empty profiles</h3>
            <p>
              Members must upload a photo, share their city, write a bio, and set preferences before
              appearing in discovery.
            </p>
          </article>
          <article className="feature-step-card">
            <span className="feature-step-num tabular-nums">02 · Free Rewind &amp; Grid</span>
            <h3>Browse your way</h3>
            <p>
              Swipe through the interactive stack with free rewind, or switch to Grid view and filter
              by city anytime.
            </p>
          </article>
          <article className="feature-step-card">
            <span className="feature-step-num tabular-nums">03 · Instant Icebreakers</span>
            <h3>Never freeze on “Hey”</h3>
            <p>
              Real-time private threads open immediately on mutual match with one-tap conversation
              starters and live push alerts.
            </p>
          </article>
        </div>
      </section>

      <section className="community-section" id="community">
        <div className="wrap">
          <div className="section-heading">
            <div>
              <span className="eyebrow-line">Featured profiles</span>
              <h2>
                Personality first, <em>every</em> time.
              </h2>
            </div>
            <Link className="text-anchor" href="/auth">
              Create your card ↗
            </Link>
          </div>
          <div className="community-grid">
            {people.map(person => (
              <article className="community-card" key={person.name}>
                <div className="community-photo">
                  <Image
                    src={person.image}
                    alt={person.alt}
                    sizes="(max-width: 720px) 92vw, (max-width: 960px) 46vw, 380px"
                  />
                </div>
                <div className="community-info">
                  <div className="community-header">
                    <h3 className="tabular-nums">
                      {person.name}, {person.age}
                    </h3>
                    <span>{person.city}</span>
                  </div>
                  <p className="community-prompt">{person.prompt}</p>
                  <p>{person.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="values-section wrap" id="values">
        <div className="section-heading">
          <div>
            <span className="eyebrow-line">Trust &amp; Safety</span>
            <h2>
              Designed for <em>peace of mind.</em>
            </h2>
          </div>
          <p className="section-note">
            Respectful standards and 1-tap controls stay built into every screen.
          </p>
        </div>
        <div className="values-grid">
          <article className="feature-step-card">
            <span className="feature-step-num tabular-nums">01 · Adults 18+</span>
            <h3>Age &amp; profile checks</h3>
            <p>
              Every account verifies 18+ eligibility and mutual preference alignment before matching
              begins.
            </p>
          </article>
          <article className="feature-step-card">
            <span className="feature-step-num tabular-nums">02 · Consent First</span>
            <h3>Two-way interest only</h3>
            <p>
              Nobody can message you until you both like each other—ending unwanted DMs for good.
            </p>
          </article>
          <article className="feature-step-card">
            <span className="feature-step-num tabular-nums">03 · Moderation</span>
            <h3>1-tap block &amp; report</h3>
            <p>
              Remove anyone instantly or submit a private safety report directly from discovery or
              matches.
            </p>
          </article>
        </div>
      </section>

      <section className="closing-section">
        <div className="wrap closing-inner">
          <span className="eyebrow-line">Better matches start here</span>
          <h2>Leave swipe fatigue behind.</h2>
          <Link className="btn-light" href="/auth">
            Create free account <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <Link className="brand" href="/">
            VELO<span>.</span>
          </Link>
          <span>Dating built for real chemistry.</span>
          <span>© {new Date().getFullYear()} VELO</span>
        </div>
      </footer>
    </main>
  );
}
