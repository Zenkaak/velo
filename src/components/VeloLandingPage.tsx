'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { VeloLogo, VeloMark } from '@/components/VeloLogo';
import PWAInstallButton from '@/components/PWAInstallButton';
import { isRunningStandalonePWA } from '@/lib/pwa-install';
import { createClient } from '@/lib/supabase/client';
import brandEmblemImg from '@/assets/images/velo_brand_logo_1796417765112.jpg';
import heroEditorialImg from '@/assets/images/landing_hero_rooftop_1796417767769.jpg';
import gesturePortraitImg from '@/assets/images/hero_editorial_portrait_1796375634119.jpg';
import coffeeDateImg from '@/assets/images/landing_coffee_date_1796417768725.jpg';
import dinnerLoungeImg from '@/assets/images/landing_dinner_lounge_1796417770062.jpg';
import closingTwilightImg from '@/assets/images/landing_closing_twilight_1796417770890.jpg';
import storyPortraitOne from '@/assets/images/portrait_lady_park_1796396740673.jpg';
import storyPortraitTwo from '@/assets/images/portrait_lady_studio_1796396741995.jpg';
import storyPortraitThree from '@/assets/images/member_ethan_portrait_1796375633938.jpg';

const EXPLORE_MODES = [
  { label: 'Coffee Date', count: '471 nearby' },
  { label: 'Long-term partner', count: '663 nearby' },
  { label: 'Date Night', count: '703 nearby' },
  { label: 'Serious commitment', count: '1.0K nearby' },
  { label: 'Travel & Coast', count: '520 nearby' },
  { label: 'Video Verified', count: 'Real checks' },
];

const MEMBER_STORIES = [
  {
    name: 'Wanjiku Kamau',
    meta: 'Product Designer · Nairobi · Matched via Coffee Date',
    quote:
      'Other apps kept showing people three cities away. Setting a strict 25 km radius meant every match was someone I could actually meet for morning espresso before work.',
    outcome: 'Together 8 months after their first Saturday coffee in Westlands.',
    image: storyPortraitOne,
    alt: 'Portrait of Wanjiku smiling outdoors in soft afternoon light',
  },
  {
    name: 'Amina Osei',
    meta: 'Creative Director · Mombasa · Matched via Long-term',
    quote:
      'Knowing every blue tick passed a live video check gave me real peace of mind. Filtering by relationship intent and languages cut straight to people wanting the same pace.',
    outcome: 'Turned her third mutual match into an unhurried dinner by the coast.',
    image: storyPortraitTwo,
    alt: 'Editorial studio portrait of Amina in neutral attire',
  },
  {
    name: 'Daniel Mutua',
    meta: 'Coastal Architect · Kilifi · VELO Gold Member',
    quote:
      'I accidentally swiped left on a profile with the exact same taste in jazz and architecture. Rewind saved the introduction, and we talked for four hours the same night.',
    outcome: 'Used Rewind and Super Like to send the message that started their story.',
    image: storyPortraitThree,
    alt: 'Portrait of Daniel on a coastal terrace at twilight',
  },
];

export default function VeloLandingPage() {
  const router = useRouter();
  const [standaloneRedirecting, setStandaloneRedirecting] = useState(false);
  const [unit, setUnit] = useState<'km' | 'mi'>('km');
  const [distance, setDistance] = useState(50);
  const [strictRange, setStrictRange] = useState(true);
  const [ageBand, setAgeBand] = useState<'21–29' | '25–34' | '30–42'>('25–34');
  const [brokenMedia, setBrokenMedia] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isRunningStandalonePWA()) return;
    setStandaloneRedirecting(true);
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!active) return;
        router.replace(session?.user ? '/discover' : '/auth?source=pwa');
      } catch {
        if (active) router.replace('/auth?source=pwa');
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  function switchUnit(next: 'km' | 'mi') {
    if (next === unit) return;
    setUnit(next);
    setDistance(prev =>
      next === 'mi'
        ? Math.max(5, Math.min(125, Math.round(prev / 1.60934)))
        : Math.max(5, Math.min(200, Math.round(prev * 1.60934)))
    );
  }

  const maxSlider = unit === 'km' ? 200 : 125;

  if (standaloneRedirecting) {
    return (
      <div className="pwa-splash-guard" aria-label="Loading VELO">
        <VeloMark size={52} boxed />
      </div>
    );
  }

  return (
    <div className="lp-page">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="lp-header">
        <div className="lp-header-inner">
          <Link href="/" className="lp-brand-link" aria-label="VELO Home">
            <VeloLogo size="md" tone="dark" />
          </Link>

          <nav className="lp-nav" aria-label="Primary">
            <a href="#how-it-works">How it works</a>
            <a href="#explore">Explore</a>
            <a href="#membership">Membership</a>
            <a href="#stories">Stories</a>
          </nav>

          <div className="lp-header-cta">
            <PWAInstallButton variant="header" label="Install app" />
            <Link href="/auth" className="lp-btn-primary">
              Create account
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Clean Editorial Split Hero (no sample swipe card, no app preview) */}
        <section className="lp-hero">
          <div className="lp-container lp-hero-grid is-editorial">
            <div className="lp-hero-copy">
              <p className="lp-kicker">
                <span>Nairobi</span>
                <span aria-hidden="true">·</span>
                <span>Mombasa</span>
                <span aria-hidden="true">·</span>
                <span>Kisumu</span>
                <span aria-hidden="true">·</span>
                <span>London</span>
              </p>

              <h1 className="lp-hero-title">
                Meet people worth the evening<span className="lp-accent-dot">.</span>
              </h1>

              <p className="lp-hero-lead">
                Thoughtful introductions shaped by your exact distance, age range, and relationship
                goals. Complete a quick live video check to earn your verified tick, swipe naturally,
                and talk privately once the interest is mutual.
              </p>

              <div className="lp-hero-actions">
                <Link href="/auth" className="lp-btn-primary is-lg">
                  Join VELO free
                </Link>
                <PWAInstallButton variant="hero" label="Install app" />
                <Link href="/auth?mode=signin" className="lp-btn-signin is-lg">
                  Sign in
                </Link>
              </div>

              <p className="lp-hero-footnote">
                <span>18+ community</span>
                <span aria-hidden="true">·</span>
                <span>Live video verification</span>
                <span aria-hidden="true">·</span>
                <span>Private mutual chat</span>
              </p>
            </div>

            <div className="lp-hero-photo-frame">
              {!brokenMedia.hero ? (
                <Image
                  src={heroEditorialImg}
                  alt="A smiling couple sharing a quiet golden-hour moment on a city rooftop terrace"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 560px"
                  style={{ objectFit: 'cover', objectPosition: 'center 24%' }}
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenMedia(prev => ({ ...prev, hero: true }))}
                />
              ) : (
                <div className="lp-media-fallback" />
              )}
            </div>
          </div>

          {/* Full-width 4-column Fact Strip below Hero Split */}
          <div className="lp-container">
            <dl className="lp-fact-strip">
              <div className="lp-fact-item">
                <dt>Distance control</dt>
                <dd className="tabular-nums">1–200 km</dd>
                <p>Exact radius enforcement in km or miles</p>
              </div>
              <div className="lp-fact-item">
                <dt>Messaging gate</dt>
                <dd className="tabular-nums">Mutual only</dd>
                <p>Zero unsolicited inbox clutter</p>
              </div>
              <div className="lp-fact-item">
                <dt>Verified tick</dt>
                <dd className="tabular-nums">Live video</dd>
                <p>Automated camera liveness check in seconds</p>
              </div>
              <div className="lp-fact-item">
                <dt>Discovery modes</dt>
                <dd className="tabular-nums">5 feeds</dd>
                <p>For You, Double Date, Explore, Music, Recent</p>
              </div>
            </dl>
          </div>
        </section>

        {/* Mechanism — Asymmetric Editorial Bento Grid */}
        <section id="how-it-works" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <p className="lp-kicker">How VELO works</p>
              <h2 className="lp-section-title">Designed for unhurried chemistry.</h2>
              <p className="lp-section-lead">
                Every gesture, verification check, and preference translates directly into who
                appears on your deck—no cluttered feeds, no ignored sliders.
              </p>
            </div>

            <div className="lp-bento">
              {/* 01 — Wide Media Card (7 cols) */}
              <article className="lp-bento-card is-span-7 is-photo-card">
                <div className="lp-bento-media">
                  {!brokenMedia.gesture ? (
                    <Image
                      src={gesturePortraitImg}
                      alt="Warm editorial portrait of a VELO member in natural window light"
                      fill
                      sizes="(max-width: 960px) 100vw, 680px"
                      style={{ objectFit: 'cover', objectPosition: 'center 22%' }}
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenMedia(prev => ({ ...prev, gesture: true }))}
                    />
                  ) : (
                    <div className="lp-media-fallback" />
                  )}
                </div>
                <div className="lp-bento-body">
                  <p className="lp-card-index tabular-nums">01. Real people &amp; natural gestures</p>
                  <h3>Automated video verification paired with effortless left/right swiping.</h3>
                  <p>
                    The blue verified tick is earned through a live three-step camera check that
                    verifies real movement and discards video immediately. Browse profiles by
                    swiping left or right, tapping through photos, or using quick actions.
                  </p>
                </div>
              </article>

              {/* 02 — Interactive Filter Demo Card (5 cols) */}
              <article className="lp-bento-card is-span-5 is-control-card">
                <div className="lp-bento-body">
                  <p className="lp-card-index tabular-nums">02. Real database filters</p>
                  <h3>Preferences that actually take effect.</h3>
                  <p>
                    Choose your distance limit, age range, languages, lifestyle habits, and minimum
                    photo count. Every change saves straight to your account and reshapes your live
                    suggestions.
                  </p>
                </div>

                <div className="lp-filter-sandbox" aria-label="Interactive preference example">
                  <div className="lp-sandbox-row">
                    <span className="lp-sandbox-label">Maximum distance</span>
                    <div className="lp-sandbox-unit" role="group" aria-label="Distance unit">
                      <button
                        type="button"
                        className={unit === 'km' ? 'is-active' : ''}
                        onClick={() => switchUnit('km')}
                      >
                        km
                      </button>
                      <button
                        type="button"
                        className={unit === 'mi' ? 'is-active' : ''}
                        onClick={() => switchUnit('mi')}
                      >
                        mi
                      </button>
                    </div>
                  </div>

                  <div className="lp-sandbox-value tabular-nums">
                    Within {distance} {unit}
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={maxSlider}
                    value={Math.min(distance, maxSlider)}
                    onChange={e => setDistance(Number(e.target.value))}
                    className="lp-sandbox-range"
                    aria-label="Maximum distance slider"
                  />

                  <div className="lp-sandbox-row is-spaced">
                    <span className="lp-sandbox-label">Age band</span>
                    <div className="lp-sandbox-unit" role="group" aria-label="Preferred age range">
                      {(['21–29', '25–34', '30–42'] as const).map(band => (
                        <button
                          key={band}
                          type="button"
                          className={`tabular-nums${ageBand === band ? ' is-active' : ''}`}
                          onClick={() => setAgeBand(band)}
                        >
                          {band}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="lp-sandbox-row is-spaced">
                    <span className="lp-sandbox-label">Strict range only</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={strictRange}
                      className={`lp-switch${strictRange ? ' is-on' : ''}`}
                      onClick={() => setStrictRange(prev => !prev)}
                    >
                      <span className="lp-switch-thumb" />
                    </button>
                  </div>

                  <p className="lp-sandbox-summary tabular-nums">
                    {strictRange
                      ? `Only showing profiles aged ${ageBand} inside ${distance} ${unit}.`
                      : `Prioritizing profiles aged ${ageBand} inside ${distance} ${unit} first.`}
                  </p>
                </div>
              </article>

              {/* 03 — Explore Moods Card (5 cols) */}
              <article id="explore" className="lp-bento-card is-span-5 is-photo-card">
                <div className="lp-bento-media is-compact">
                  {!brokenMedia.coffee ? (
                    <Image
                      src={coffeeDateImg}
                      alt="Two people smiling over morning espresso by a sunlit cafe window"
                      fill
                      sizes="(max-width: 960px) 100vw, 480px"
                      style={{ objectFit: 'cover', objectPosition: 'center 25%' }}
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenMedia(prev => ({ ...prev, coffee: true }))}
                    />
                  ) : (
                    <div className="lp-media-fallback" />
                  )}
                </div>
                <div className="lp-bento-body">
                  <p className="lp-card-index tabular-nums">03. Explore by mood</p>
                  <h3>Start where you already share intent.</h3>
                  <ul className="lp-explore-list">
                    {EXPLORE_MODES.map(item => (
                      <li key={item.label}>
                        <span>{item.label}</span>
                        <span className="lp-explore-count tabular-nums">{item.count}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/auth" className="lp-text-link lp-card-link">
                    Join to explore categories ↗
                  </Link>
                </div>
              </article>

              {/* 04 — Private Mutual Chat Card (7 cols) */}
              <article className="lp-bento-card is-span-7 is-photo-card">
                <div className="lp-bento-media">
                  {!brokenMedia.dinner ? (
                    <Image
                      src={dinnerLoungeImg}
                      alt="Couple laughing across a candlelit evening bistro table"
                      fill
                      sizes="(max-width: 960px) 100vw, 680px"
                      style={{ objectFit: 'cover', objectPosition: 'center 30%' }}
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenMedia(prev => ({ ...prev, dinner: true }))}
                    />
                  ) : (
                    <div className="lp-media-fallback" />
                  )}
                </div>
                <div className="lp-bento-body">
                  <p className="lp-card-index tabular-nums">04. Quiet inbox</p>
                  <h3>Conversations open only when both people say yes.</h3>
                  <p>
                    See new matches in a dedicated top rail, attach an optional first impression
                    when you like someone, and rely on built-in blocking, reporting, and active
                    moderation tools whenever you need them.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Obsidian Brand & Membership Band */}
        <section id="membership" className="lp-dark-band">
          <div className="lp-container">
            <div className="lp-brand-showcase">
              <div className="lp-emblem-frame">
                {!brokenMedia.emblem ? (
                  <Image
                    src={brandEmblemImg}
                    alt="Sculptural crimson VELO app icon mark on matte obsidian"
                    fill
                    sizes="180px"
                    className="lp-emblem-img"
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenMedia(prev => ({ ...prev, emblem: true }))}
                  />
                ) : (
                  <div className="lp-emblem-fallback">V</div>
                )}
              </div>

              <div className="lp-brand-showcase-copy">
                <p className="lp-kicker is-dark">Membership</p>
                <h2 className="lp-section-title is-dark">
                  Everything essential is free. Extra control lives in VELO Gold.
                </h2>
                <p className="lp-section-lead is-dark">
                  No hidden micro-tiers or split add-ons. See Who Likes You, Unlimited Rewinds, and
                  Super Likes sit together inside one straightforward package.
                </p>
              </div>
            </div>

            <div className="lp-tier-grid">
              <div className="lp-tier-col">
                <div className="lp-tier-head">
                  <h3>VELO Free</h3>
                  <span className="lp-tier-price tabular-nums">$0 / month</span>
                </div>
                <p className="lp-tier-desc">
                  Join, verify your profile, match, and talk privately without paying to start a
                  conversation.
                </p>
                <ul className="lp-tier-list">
                  <li>Swipe left and right across your daily discovery deck</li>
                  <li>Free live video verification for your blue verified tick</li>
                  <li>Full km/mi distance, age, language, and lifestyle filters</li>
                  <li>Access to Explore mood boards and Double Date view</li>
                  <li>Unlimited private chat with every mutual match</li>
                  <li>Profile privacy controls, block, and safety reporting</li>
                </ul>
              </div>

              <div className="lp-tier-col is-gold">
                <div className="lp-tier-head">
                  <h3>VELO Gold</h3>
                  <span className="lp-tier-price is-gold">All-in-one perks</span>
                </div>
                <p className="lp-tier-desc">
                  Built for members who want to save time and never miss a great introduction.
                </p>
                <ul className="lp-tier-list">
                  <li>
                    <strong>See Who Likes You</strong> — view every admirer clearly and match back
                    instantly
                  </li>
                  <li>
                    <strong>Unlimited Rewinds</strong> — bring back your last left swipe anytime
                  </li>
                  <li>
                    <strong>Super Likes</strong> — place your like at the very top of their queue
                  </li>
                  <li>Incognito visibility so only people you like can see your profile</li>
                  <li>Live preference sync across web and mobile PWA</li>
                </ul>
                <div className="lp-tier-action">
                  <Link href="/auth" className="lp-btn-gold">
                    Start free &amp; explore Gold
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Proof — Member Stories */}
        <section id="stories" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <p className="lp-kicker">Member notes</p>
              <h2 className="lp-section-title">Less scrolling. Better first dates.</h2>
            </div>

            <div className="lp-stories-grid">
              {MEMBER_STORIES.map(story => (
                <figure key={story.name} className="lp-story">
                  <div className="lp-story-portrait">
                    {!brokenMedia[story.name] ? (
                      <Image
                        src={story.image}
                        alt={story.alt}
                        fill
                        sizes="(max-width: 960px) 100vw, 380px"
                        style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                        referrerPolicy="no-referrer"
                        onError={() => setBrokenMedia(prev => ({ ...prev, [story.name]: true }))}
                      />
                    ) : (
                      <div className="lp-media-fallback" />
                    )}
                  </div>
                  <blockquote className="lp-story-quote">“{story.quote}”</blockquote>
                  <p className="lp-story-outcome">{story.outcome}</p>
                  <figcaption className="lp-story-author">
                    <strong>{story.name}</strong>
                    <span>{story.meta}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* Closing Wide Editorial CTA */}
        <section className="lp-closing-wrap">
          <div className="lp-container">
            <div className="lp-closing-banner">
              {!brokenMedia.closing ? (
                <Image
                  src={closingTwilightImg}
                  alt="Couple walking together along a warm twilight city promenade"
                  fill
                  sizes="(max-width: 1280px) 100vw, 1220px"
                  style={{ objectFit: 'cover', objectPosition: 'center 42%' }}
                  referrerPolicy="no-referrer"
                  onError={() => setBrokenMedia(prev => ({ ...prev, closing: true }))}
                />
              ) : (
                <div className="lp-media-fallback is-dark" />
              )}
              <div className="lp-closing-scrim" aria-hidden="true" />
              <div className="lp-closing-copy">
                <p className="lp-kicker is-dark">Ready when you are</p>
                <h2>Make room for someone real.</h2>
                <p>
                  Set up your profile in two minutes, verify with a quick video check, and meet
                  people who match your intent.
                </p>
                <div className="lp-closing-actions">
                  <Link href="/auth" className="lp-btn-light">
                    Create your profile
                  </Link>
                  <PWAInstallButton variant="closing" label="Install app" />
                  <Link href="/auth?mode=signin" className="lp-btn-signin is-closing">
                    Sign in ↗
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <Link href="/" className="lp-brand-link" aria-label="VELO Home">
            <VeloLogo size="sm" tone="dark" />
          </Link>

          <nav className="lp-footer-links" aria-label="Footer">
            <Link href="/discover">Discover</Link>
            <Link href="/auth?mode=signin">Sign in</Link>
            <Link href="/auth">Create account</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms &amp; Conditions</Link>
          </nav>

          <p className="lp-footer-meta">
            <span>© 2026 VELO</span>
            <span aria-hidden="true">·</span>
            <span>18+ community</span>
            <span aria-hidden="true">·</span>
            <span>Block &amp; report protected</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
