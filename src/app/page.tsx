const people = [
  { name: 'Amara', age: 26, city: 'Nairobi', initials: 'A', tone: 'rose', detail: 'Art, slow mornings & new places' },
  { name: 'Ethan', age: 29, city: 'Mombasa', initials: 'E', tone: 'violet', detail: 'Ocean air and meaningful talks' },
  { name: 'Zuri', age: 25, city: 'Kisumu', initials: 'Z', tone: 'amber', detail: 'Books, live music & good food' },
];

export default function Home() {
  return <main>
    <nav className="nav wrap"><a className="brand" href="#home">VELO<span>.</span></a><div className="navlinks"><a href="#how">How it works</a><a href="#values">Our values</a></div><a className="nav-cta" href="/auth">Sign in <span>↗</span></a></nav>
    <section className="hero wrap" id="home"><div className="hero-copy"><div className="eyebrow"><i /> DATING, WITH INTENTION</div><h1>Make room for<br/><em>something</em> real.</h1><p className="hero-text">Less swiping. More substance. Meet people who are ready for the kind of connection that means something.</p><div className="hero-actions"><a className="button button-primary" href="/auth">Find your person <span>↗</span></a><a className="text-link" href="#how">Discover the VELO way ↓</a></div><div className="social-proof"><div className="avatar-stack"><b>A</b><b>M</b><b>J</b></div><span>A more intentional way to meet.</span></div></div>
    <div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-glow"/><div className="hero-monogram">V</div><div className="floating-note note-top"><span>✦</span> Chemistry starts here</div><div className="floating-note note-bottom"><span>♡</span> Make it meaningful</div></div></section>
    <section className="intro wrap" id="how"><div><div className="eyebrow">A DIFFERENT KIND OF SPARK</div><h2>Connection over<br/><em>competition.</em></h2></div><p>VELO is a space for people who know what they want: genuine conversation, shared values, and the possibility of something lasting.</p></section>
    <section className="people-section"><div className="wrap"><div className="section-heading"><div><div className="eyebrow">A GLIMPSE OF VELO</div><h2>People, not <em>profiles.</em></h2></div><span className="muted">Illustrative profiles</span></div><div className="people-grid">{people.map((p) => <article className="person-card" key={p.name}><div className={`person-art ${p.tone}`}><span>{p.initials}</span><small>✦</small></div><div className="person-info"><div><h3>{p.name}, {p.age}</h3><span>{p.city}</span></div><p>{p.detail}</p></div></article>)}</div></div></section>
    <section className="values wrap" id="values"><div className="eyebrow">THE VELO STANDARD</div><h2>Good things take<br/><em>more than a swipe.</em></h2><div className="value-grid"><div><span>01</span><h3>Be intentional</h3><p>Show up as yourself and be clear about what you&apos;re looking for.</p></div><div><span>02</span><h3>Stay curious</h3><p>Start with a conversation. Let the little things reveal the bigger picture.</p></div><div><span>03</span><h3>Choose respect</h3><p>Build a community where honesty, kindness, and boundaries matter.</p></div></div></section>
    <section className="closing"><div className="wrap closing-inner"><div className="eyebrow">YOUR NEXT CHAPTER COULD START HERE</div><h2>Ready for a real<br/><em>connection?</em></h2><a className="button button-light" href="/auth">Join VELO <span>↗</span></a></div></section>
    <footer className="footer wrap"><a className="brand" href="#home">VELO<span>.</span></a><span>Meet with intention.</span><span>© {new Date().getFullYear()} VELO</span></footer>
  </main>;
}
