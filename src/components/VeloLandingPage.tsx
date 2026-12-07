'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { VeloLogo, VeloMark } from '@/components/VeloLogo';
import LandingDeckPreview from '@/components/LandingDeckPreview';
import PWAInstallButton from '@/components/PWAInstallButton';
import { getCuratedSpotsForCity } from '@/lib/curated-date-spots';
import { isRunningStandalonePWA } from '@/lib/pwa-install';
import { createClient } from '@/lib/supabase/client';
import brandEmblemImg from '@/assets/images/velo_brand_logo_1796417765112.jpg';
import coffeeDateImg from '@/assets/images/courtyard_coffee_date_1796661402582.jpg';
import dinnerLoungeImg from '@/assets/images/landing_dinner_lounge_1796417770062.jpg';
import closingTwilightImg from '@/assets/images/landing_closing_twilight_1796417770890.jpg';
import storyPortraitOne from '@/assets/images/portrait_lady_cafe_1796396740809.jpg';
import storyCoupleThree from '@/assets/images/kenyan_couple_dinner_1796660533794.jpg';

const SPOT_CITIES = ['Nairobi', 'London', 'New York', 'Tokyo', 'Lagos', 'São Paulo'] as const;

const MEMBER_STORIES = [
  {
    name: 'Wanjiku Kamau',
    meta: 'Product Designer · Nairobi · IRL Coffee Window',
    quote:
      'I toggled Free Saturday afternoon and matched with someone 4 km away who had the same window open. Two taps picked Spring Valley Coffee and skipped three days of small talk.',
    outcome: 'Met within 48 hours of matching; together 8 months.',
    image: storyPortraitOne,
    alt: 'Portrait of Wanjiku smiling over espresso in a sunlit garden cafe in Nairobi',
  },
  {
    name: 'Claire & Mateo',
    meta: 'Gallery Curator & Architect · London · Wingman Vouch',
    quote:
      'A mutual friend’s two-line Wingman Vouch broke the ice faster than any bio. We skipped endless texting with a Thursday 3-minute audio call and met in Soho that Saturday.',
    outcome: 'Confirmed Bar Termini with a 1-tap Trusted Contact check-in.',
    image: dinnerLoungeImg,
    alt: 'Claire and Mateo smiling across an intimate candlelit dinner table in London',
  },
  {
    name: 'Amina & Tariq',
    meta: 'Creative Director & Engineer · Mombasa · Verified-Only Inbox',
    quote:
      'Having the Verified-Only filter free meant I only heard from real people, and sharing our dinner venue link with my sister before heading out kept everything relaxed.',
    outcome: 'Matched through shared intent and coastal weekend dates.',
    image: storyCoupleThree,
    alt: 'Amina and Tariq laughing together over candlelit dinner by the Mombasa coast',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Where does VELO work, and how are prices billed?',
    a: 'VELO serves members worldwide across 140+ countries—from Nairobi, Lagos, and Cape Town to London, New York, Tokyo, and São Paulo. Pricing adapts automatically to your local currency using cards, Apple/Google Pay, and local mobile money wallets such as M-Pesa.',
  },
  {
    q: 'What happens to my camera video after 3D verification?',
    a: 'Your 10-second live movement check verifies real human presence to award your blue tick. Raw video frames are discarded immediately after the check and are never stored or displayed on your profile.',
  },
  {
    q: 'Why is Verified-Only filtering free for everyone?',
    a: 'Safety should never sit behind a paywall. Every member can toggle Verified-Only for $0 so only 3D-verified profiles can view or like their card.',
  },
  {
    q: 'How do Trusted Contact check-ins and 14-day pruning work?',
    a: 'Confirming a curated Date Invite generates a 1-tap WhatsApp or SMS check-in link with the venue and time for a friend you trust. Profiles inactive for 14+ days are paused automatically so your likes never go to abandoned accounts.',
  },
  {
    q: 'Can I earn perks without paying for VELO Gold?',
    a: 'Yes. Verified members who reply thoughtfully and honor confirmed plans earn free weekly Super Likes and Boosts automatically. VELO Gold exists strictly for time-saving power tools like See Who Likes You, Unlimited Rewinds, Incognito, and Passport city switching.',
  },
];

export default function VeloLandingPage() {
  const router = useRouter();
  const [standaloneRedirecting, setStandaloneRedirecting] = useState(false);
  const [unit, setUnit] = useState<'km' | 'mi'>('km');
  const [distance, setDistance] = useState(25);
  const [unlimitedDistance, setUnlimitedDistance] = useState(false);
  const [strictRange, setStrictRange] = useState(true);
  const [ageBand, setAgeBand] = useState<'21–29' | '25–34' | '30–42'>('25–34');
  const [irlWindow, setIrlWindow] = useState<'Tonight' | 'This Week' | 'Anytime'>('This Week');
  const [verifiedOnlyPreview, setVerifiedOnlyPreview] = useState(true);
  const [selectedCity, setSelectedCity] = useState<(typeof SPOT_CITIES)[number]>('Nairobi');
  const [chemistryTab, setChemistryTab] = useState<'speed-date' | 'vouch-double'>('speed-date');
  const [speedDateChoice, setSpeedDateChoice] = useState<'idle' | 'keep' | 'pass'>('idle');
  const [openFaq, setOpenFaq] = useState<number>(0);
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
    if (unlimitedDistance) return;
    setDistance(prev =>
      next === 'mi'
        ? Math.max(5, Math.round(prev / 1.60934))
        : Math.max(5, Math.round(prev * 1.60934))
    );
  }

  const maxSlider = unit === 'km' ? 500 : 310;
  const curatedCity = getCuratedSpotsForCity(selectedCity);
  const citySpots = curatedCity.spots.slice(0, 3);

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
            <a href="#date-spots">Date spots</a>
            <a href="#membership">Fairness &amp; Gold</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className="lp-header-cta">
            <Link href="/auth?mode=signin" className="lp-header-signin">
              Sign in
            </Link>
            <Link href="/auth" className="lp-btn-primary">
              Join free
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Real-Product Split Hero */}
        <section className="lp-hero">
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <p className="lp-kicker">
                <span>London</span>
                <span aria-hidden="true">·</span>
                <span>Nairobi</span>
                <span aria-hidden="true">·</span>
                <span>New York</span>
                <span aria-hidden="true">·</span>
                <span>Tokyo</span>
                <span aria-hidden="true">·</span>
                <span>Lagos</span>
                <span aria-hidden="true">·</span>
                <span>São Paulo</span>
              </p>

              <h1 className="lp-hero-title">
                Real chemistry. Zero match graveyards<span className="lp-accent-dot">.</span>
              </h1>

              <p className="lp-hero-lead">
                Live 3D verification, free Verified-Only inbox protection, Tonight &amp; This Week
                IRL windows, and 1-tap city date spots—built to turn mutual matches into real
                in-person plans instead of dead chats.
              </p>

              <div className="lp-hero-actions">
                <Link href="/auth" className="lp-btn-primary is-lg">
                  Create free profile
                </Link>
                <Link href="/auth?mode=signin" className="lp-btn-signin is-quiet">
                  Sign in
                </Link>
                <PWAInstallButton variant="hero" label="Install app" />
              </div>

              <p className="lp-hero-footnote">
                <span>18+ verified community</span>
                <span aria-hidden="true">·</span>
                <span>$0 Verified-Only filter</span>
                <span aria-hidden="true">·</span>
                <span>Trusted contact safety check-ins</span>
              </p>
            </div>

            <div className="lp-hero-visual">
              <LandingDeckPreview />
            </div>
          </div>

          {/* Full-width 4-column Outcome Fact Strip */}
          <div className="lp-container">
            <dl className="lp-fact-strip">
              <div className="lp-fact-item">
                <dt>Verified-Only filter</dt>
                <dd className="tabular-nums">$0 free</dd>
                <p>Block unverified likes and bots without a paid tier</p>
              </div>
              <div className="lp-fact-item">
                <dt>IRL intent windows</dt>
                <dd className="tabular-nums">Tonight / Week</dd>
                <p>See people actually free to meet up nearby first</p>
              </div>
              <div className="lp-fact-item">
                <dt>Peak-hour chemistry</dt>
                <dd className="tabular-nums">3 min audio</dd>
                <p>8–10 PM opt-in voice speed dates before endless texting</p>
              </div>
              <div className="lp-fact-item">
                <dt>Anti-ghosting focus</dt>
                <dd className="tabular-nums">Active 5 cap</dd>
                <p>48-hour Your Turn prompts &amp; 14-day ghost-card pruning</p>
              </div>
            </dl>
          </div>
        </section>

        {/* Mechanism — Asymmetric Editorial Bento Grid */}
        <section id="how-it-works" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <p className="lp-kicker">Why people switch to VELO</p>
              <h2 className="lp-section-title">Built to get you off the app and onto a real table.</h2>
              <p className="lp-section-lead">
                Every safety tool stays free, inactive ghost profiles are quietly paused after 14
                days, and matches move cleanly from voice or prompt to a vetted local spot.
              </p>
            </div>

            <div className="lp-bento">
              {/* 01 — Free Safety & 3D Liveness + Verified-Only Toggle Preview (7 cols) */}
              <article className="lp-bento-card is-span-7 is-photo-card">
                <div
                  className="lp-bento-media lp-ui-preview-stage"
                  aria-label="Live 3D verification and free Verified-Only toggle preview"
                >
                  <div className="lp-verify-stack">
                    <div className="lp-verify-preview">
                      <div className="lp-verify-preview-frame">
                        <div className="lp-verify-preview-ring" aria-hidden="true">
                          <Image
                            src={storyPortraitOne}
                            alt="Live camera liveness check preview"
                            fill
                            sizes="160px"
                            style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <div className="lp-verify-preview-steps">
                          <strong>10-second 3D camera check</strong>
                          <span>1. Center face · 2. Turn left · 3. Smile</span>
                          <small>Verified tick active · Raw video discarded immediately</small>
                        </div>
                      </div>
                    </div>

                    <div className="lp-safety-controls-preview">
                      <div className="lp-safety-toggle-row">
                        <div>
                          <strong>Verified-Only inbox &amp; deck ($0)</strong>
                          <span>
                            {verifiedOnlyPreview
                              ? 'Active — only 3D-verified members can see or like you'
                              : 'Off — open to all local profiles'}
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={verifiedOnlyPreview}
                          aria-label="Preview free Verified-Only filter"
                          className={`lp-switch${verifiedOnlyPreview ? ' is-on' : ''}`}
                          onClick={() => setVerifiedOnlyPreview(prev => !prev)}
                        >
                          <span className="lp-switch-thumb" />
                        </button>
                      </div>
                      <p className="lp-safety-checkin-note">
                        Trusted contact check-in: Confirming a Date Invite prepares a 1-tap WhatsApp
                        / SMS venue &amp; time link automatically.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="lp-bento-body">
                  <p className="lp-card-index tabular-nums">01. Unpaywalled safety &amp; real people</p>
                  <h3>Verified-Only protection is free for everyone—never locked behind Gold.</h3>
                  <p>
                    Mainstream apps charge extra just to filter out bots and catfishes. On VELO, a
                    quick 3D camera check earns your tick and unlocks free Verified-Only filtering
                    plus automatic trusted-contact check-in links before any date.
                  </p>
                </div>
              </article>

              {/* 02 — Interactive Filter & IRL Window Sandbox (5 cols) */}
              <article className="lp-bento-card is-span-5 is-control-card">
                <div className="lp-bento-body">
                  <p className="lp-card-index tabular-nums">02. IRL windows &amp; exact filters</p>
                  <h3>Meet people who are actually free this week.</h3>
                  <p>
                    Toggle a lightweight Tonight or This Week intent alongside local km/mi radius
                    or worldwide no-limit reach and age controls so active people rise to the top.
                  </p>
                </div>

                <div className="lp-filter-sandbox" aria-label="Interactive preference example">
                  <div className="lp-sandbox-row">
                    <span className="lp-sandbox-label">IRL availability</span>
                    <div className="lp-sandbox-unit" role="group" aria-label="IRL availability window">
                      {(['Tonight', 'This Week', 'Anytime'] as const).map(windowOption => (
                        <button
                          key={windowOption}
                          type="button"
                          className={irlWindow === windowOption ? 'is-active' : ''}
                          onClick={() => setIrlWindow(windowOption)}
                        >
                          {windowOption}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="lp-sandbox-row is-spaced">
                    <span className="lp-sandbox-label">Maximum distance</span>
                    <div className="lp-sandbox-unit" role="group" aria-label="Distance unit and limit">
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
                      <button
                        type="button"
                        className={unlimitedDistance ? 'is-active' : ''}
                        aria-pressed={unlimitedDistance}
                        onClick={() => setUnlimitedDistance(prev => !prev)}
                      >
                        No limit
                      </button>
                    </div>
                  </div>

                  <div className="lp-sandbox-value tabular-nums">
                    {unlimitedDistance ? 'No limit (Worldwide)' : `Within ${distance} ${unit}`}
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={maxSlider}
                    value={unlimitedDistance ? maxSlider : Math.min(distance, maxSlider)}
                    onChange={e => {
                      setUnlimitedDistance(false);
                      setDistance(Number(e.target.value));
                    }}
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
                      aria-checked={!unlimitedDistance && strictRange}
                      disabled={unlimitedDistance}
                      aria-label="Toggle strict distance range"
                      className={`lp-switch${!unlimitedDistance && strictRange ? ' is-on' : ''}`}
                      onClick={() => setStrictRange(prev => !prev)}
                    >
                      <span className="lp-switch-thumb" />
                    </button>
                  </div>

                  <p className="lp-sandbox-summary tabular-nums">
                    {unlimitedDistance
                      ? `Showing active ${irlWindow === 'Anytime' ? '' : `${irlWindow.toLowerCase()} `}profiles aged ${ageBand} worldwide with no distance cap.`
                      : strictRange
                        ? `Showing active ${irlWindow === 'Anytime' ? '' : `${irlWindow.toLowerCase()} `}profiles aged ${ageBand} strictly within ${distance} ${unit}.`
                        : `Prioritizing ${irlWindow.toLowerCase()} availability aged ${ageBand} inside ${distance} ${unit}.`}
                  </p>
                </div>
              </article>

              {/* 03 — 1-Tap Curated City Date Spots (5 cols) */}
              <article id="date-spots" className="lp-bento-card is-span-5 is-photo-card">
                <div className="lp-bento-media is-compact">
                  {!brokenMedia.coffee ? (
                    <Image
                      src={coffeeDateImg}
                      alt="Couple laughing over morning espresso at a sunlit green courtyard cafe"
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
                  <p className="lp-card-index tabular-nums">03. 1-tap curated city date spots</p>
                  <h3>Skip 20 messages of “idk, where do you want to go?”</h3>

                  <div className="lp-city-switcher" role="group" aria-label="Select city date spots">
                    {SPOT_CITIES.map(city => (
                      <button
                        key={city}
                        type="button"
                        className={selectedCity === city ? 'is-active' : ''}
                        onClick={() => setSelectedCity(city)}
                      >
                        {city}
                      </button>
                    ))}
                  </div>

                  <ul className="lp-explore-list">
                    {citySpots.map(spot => (
                      <li key={spot.id}>
                        <div className="lp-spot-main">
                          <strong>{spot.name}</strong>
                          <span>
                            {spot.neighborhood} · {spot.vibe}
                          </span>
                        </div>
                        <span className="lp-explore-count tabular-nums">
                          {spot.activity} · {spot.priceTier}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/auth" className="lp-text-link lp-card-link">
                    Send 1-tap date invites in {curatedCity.cityLabel} ↗
                  </Link>
                </div>
              </article>

              {/* 04 — 3-Min Audio Speed Dates + Wingman Vouches & Double Dates (7 cols) */}
              <article className="lp-bento-card is-span-7 is-photo-card">
                <div
                  className="lp-bento-media lp-ui-preview-stage is-tall"
                  aria-label="Peak-hour audio speed dates and Wingman Vouch preview"
                >
                  <div className="lp-chemistry-stage">
                    <div className="lp-chemistry-tabs" role="tablist" aria-label="Preview chemistry flows">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={chemistryTab === 'speed-date'}
                        className={chemistryTab === 'speed-date' ? 'is-active' : ''}
                        onClick={() => setChemistryTab('speed-date')}
                      >
                        8–10 PM Speed Date
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={chemistryTab === 'vouch-double'}
                        className={chemistryTab === 'vouch-double' ? 'is-active' : ''}
                        onClick={() => setChemistryTab('vouch-double')}
                      >
                        Wingman Vouch &amp; Double Date
                      </button>
                    </div>

                    {chemistryTab === 'speed-date' ? (
                      <div className="lp-chat-preview">
                        <div className="lp-chat-preview-head">
                          <strong>Voice Speed Date · Amara, 26</strong>
                          <span className="tabular-nums">02:18 left</span>
                        </div>
                        <p className="lp-speed-sub">
                          Westlands · Free Sat afternoon · 3D Verified
                        </p>
                        <div className="lp-speed-wave" aria-hidden="true">
                          <span style={{ height: '38%' }} />
                          <span style={{ height: '74%' }} />
                          <span style={{ height: '56%' }} />
                          <span style={{ height: '92%' }} />
                          <span style={{ height: '48%' }} />
                          <span style={{ height: '82%' }} />
                          <span style={{ height: '60%' }} />
                          <span style={{ height: '40%' }} />
                          <span style={{ height: '86%' }} />
                          <span style={{ height: '52%' }} />
                        </div>
                        <div className="lp-speed-actions">
                          <button
                            type="button"
                            className={`lp-speed-btn is-keep${speedDateChoice === 'keep' ? ' is-selected' : ''}`}
                            onClick={() => setSpeedDateChoice('keep')}
                          >
                            Keep match &amp; pick spot
                          </button>
                          <button
                            type="button"
                            className={`lp-speed-btn is-pass${speedDateChoice === 'pass' ? ' is-selected' : ''}`}
                            onClick={() => setSpeedDateChoice('pass')}
                          >
                            Pass politely
                          </button>
                        </div>
                        <p className="lp-speed-foot">
                          {speedDateChoice === 'keep'
                            ? 'Matched — Spring Valley Coffee invite unlocked with 48h Your Turn guard.'
                            : speedDateChoice === 'pass'
                              ? 'Passed kindly — queued up your next verified match.'
                              : 'Both say Keep to open private chat + Active 5 focus protection.'}
                        </p>
                      </div>
                    ) : (
                      <div className="lp-chat-preview">
                        <div className="lp-chat-preview-head">
                          <strong>Friend Wingman Vouch</strong>
                          <span>Verified peer blurb</span>
                        </div>
                        <blockquote className="lp-vouch-quote">
                          “Best playlist curator in town, remembers your coffee order, and zero
                          small talk.”
                          <footer>— Wanjiku, Friend since 2021</footer>
                        </blockquote>
                        <div className="lp-chat-preview-invite">
                          <strong>WhatsApp Double Date Invite · Ready</strong>
                          <span>
                            You + Sam × Claire + Maya · Bar Termini, London · Saturday 6:30 PM
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="lp-bento-body">
                  <p className="lp-card-index tabular-nums">04. Voice chemistry, vouches &amp; Active 5 focus</p>
                  <h3>Hear the spark in 3 minutes. Bring real friends into the loop.</h3>
                  <p>
                    Skip week-long pen-pal threads with nightly 8–10 PM audio speed dates, ask 1–2
                    trusted friends for a Wingman Vouch quote, share a 1-tap WhatsApp Double Date
                    invite, and stay present with an optional Active 5 focus limit.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Obsidian Brand, Fairness & Membership Band */}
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
                <p className="lp-kicker is-dark">Fairness &amp; Membership</p>
                <h2 className="lp-section-title is-dark">
                  Safety stays free. Good behavior earns weekly perks.
                </h2>
                <p className="lp-section-lead is-dark">
                  Verified, responsive members earn free weekly Super Likes and Boosts just by
                  showing up sincerely. VELO Gold exists strictly for time-saving power tools.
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
                  Everything needed for safe, real-world dating—including tools competitors put
                  behind $30/month subscriptions.
                </p>
                <ul className="lp-tier-list">
                  <li>
                    <strong>Free Verified-Only toggle</strong> — only be seen by or match with
                    3D-verified members
                  </li>
                  <li>
                    <strong>IRL windows &amp; curated spots</strong> — Tonight / This Week intent +
                    1-tap local date invites
                  </li>
                  <li>
                    <strong>3-minute Audio Speed Dates</strong> — nightly 8–10 PM voice chemistry
                    calls
                  </li>
                  <li>
                    <strong>Wingman Vouches &amp; Double Dates</strong> — friend quotes + WhatsApp
                    group invite links
                  </li>
                  <li>
                    <strong>Trusted Contact Check-In</strong> — 1-tap safety link shared on every
                    date confirmation
                  </li>
                  <li>
                    <strong>Earnable weekly perks</strong> — verify &amp; reply reliably to earn free
                    Super Likes and Boosts
                  </li>
                </ul>
              </div>

              <div className="lp-tier-col is-gold">
                <div className="lp-tier-head">
                  <h3>VELO Gold</h3>
                  <span className="lp-tier-price is-gold">Optional power tools</span>
                </div>
                <p className="lp-tier-desc">
                  For members who want instant clarity on admirers and travel-ahead control.
                </p>
                <ul className="lp-tier-list">
                  <li>
                    <strong>See Who Likes You</strong> — view every admirer clearly and match back
                    in one tap
                  </li>
                  <li>
                    <strong>Unlimited Rewinds</strong> — bring back an accidental pass anytime
                  </li>
                  <li>
                    <strong>Priority Super Likes &amp; Boosts</strong> — stand out immediately in
                    high-intent local decks
                  </li>
                  <li>
                    <strong>Incognito mode</strong> — appear only to people you explicitly like
                  </li>
                  <li>
                    <strong>Passport city switch</strong> — line up coffee or gallery dates before
                    you land
                  </li>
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

        {/* Proof — Attributable Member Stories */}
        <section id="stories" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <p className="lp-kicker">Member notes</p>
              <h2 className="lp-section-title">Less scrolling. More real Saturday plans.</h2>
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

        {/* Transparent Local Pricing & Safety FAQ */}
        <section id="faq" className="lp-section lp-faq-section">
          <div className="lp-container lp-faq-grid">
            <div className="lp-faq-intro">
              <p className="lp-kicker">Questions &amp; transparency</p>
              <h2 className="lp-section-title">Clear answers before you join.</h2>
              <p className="lp-section-lead">
                Built for 140+ countries with local currencies, strict 3D liveness privacy, and
                real-world safety tooling on every plan.
              </p>
            </div>

            <div className="lp-faq-list" role="region" aria-label="Frequently asked questions">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className={`lp-faq-item${isOpen ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="lp-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(prev => (prev === idx ? -1 : idx))}
                    >
                      <span>{item.q}</span>
                      <span className="lp-faq-icon" aria-hidden="true">
                        {isOpen ? '−' : '+'}
                      </span>
                    </button>
                    {isOpen && <p className="lp-faq-answer">{item.a}</p>}
                  </div>
                );
              })}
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
                <h2>Meet someone worth your week.</h2>
                <p>
                  Build your profile in two minutes, complete a 10-second 3D check, and start with
                  verified people who actually show up.
                </p>
                <div className="lp-closing-actions">
                  <Link href="/auth" className="lp-btn-light">
                    Create profile
                  </Link>
                  <PWAInstallButton variant="closing" label="Install app" />
                  <Link href="/auth?mode=signin" className="lp-text-link is-light">
                    Sign in ↗
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Obsidian Footer */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div className="lp-footer-brand">
              <Link href="/" className="lp-brand-link" aria-label="VELO Home">
                <VeloLogo size="md" tone="light" />
              </Link>
              <p className="lp-footer-tagline">
                Intentional dating worldwide. Live 3D verification, Tonight &amp; This Week IRL
                windows, and curated city date spots built for real plans.
              </p>
              <div className="lp-footer-brand-actions">
                <Link href="/auth" className="lp-footer-cta">
                  Create free profile ↗
                </Link>
                <PWAInstallButton variant="closing" label="Install app" />
              </div>
            </div>

            <div className="lp-footer-col">
              <h2 className="lp-footer-heading">Explore</h2>
              <ul className="lp-footer-list">
                <li>
                  <a href="#how-it-works">How it works</a>
                </li>
                <li>
                  <a href="#date-spots">Curated date spots</a>
                </li>
                <li>
                  <a href="#membership">Fairness &amp; Gold</a>
                </li>
                <li>
                  <a href="#stories">Member notes</a>
                </li>
                <li>
                  <a href="#faq">Questions &amp; FAQ</a>
                </li>
              </ul>
            </div>

            <div className="lp-footer-col">
              <h2 className="lp-footer-heading">Member access</h2>
              <ul className="lp-footer-list">
                <li>
                  <Link href="/auth">Create account</Link>
                </li>
                <li>
                  <Link href="/auth?mode=signin">Sign in</Link>
                </li>
                <li>
                  <Link href="/discover">Discovery deck</Link>
                </li>
                <li>
                  <Link href="/matches">Matches &amp; invites</Link>
                </li>
              </ul>
            </div>

            <div className="lp-footer-col">
              <h2 className="lp-footer-heading">Safety &amp; legal</h2>
              <ul className="lp-footer-list">
                <li>
                  <Link href="/privacy">Privacy Policy</Link>
                </li>
                <li>
                  <Link href="/terms">Terms &amp; Conditions</Link>
                </li>
                <li>
                  <a href="#how-it-works">Live 3D verification</a>
                </li>
                <li>
                  <a href="#how-it-works">Trusted contact check-ins</a>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <p className="lp-footer-meta">
              <span>© 2026 VELO</span>
              <span aria-hidden="true">·</span>
              <span>18+ verified community</span>
              <span aria-hidden="true">·</span>
              <span>Available in 140+ countries</span>
            </p>
            <p className="lp-footer-meta">
              <span>$0 Verified-Only filter</span>
              <span aria-hidden="true">·</span>
              <span>Unlimited worldwide distance</span>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
