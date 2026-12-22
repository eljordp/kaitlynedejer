import { useEffect, useRef, useState } from 'react'
import { Arrow, Calendar, Heart, Pin, SocialIcon } from './components/Icons'
import Classes from './components/Classes'
import EmailContacts from './components/EmailContacts'
import Brands from './components/Brands'
import { brands, links, socials as originalSocials } from './content'
import { useReveal } from './motion'
import { useSiteSettings } from './site-profile'
import './site-public.css'

const sections = [
  ['Classes', '#sculpt'], ['Brand work', '#brands'], ['About', '#about'], ['Shop', '#shop'],
]

function Signature() {
  return <a className="signature" href="#top" aria-label="Kaitlyn Edejer home">Kaitlyn Edejer<Heart /></a>
}

function Header({ hasShop }) {
  const [expanded, setExpanded] = useState(false)
  const toggle = useRef(null)
  return <header className="mast" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false)
  }} onKeyDown={event => {
    if (event.key === 'Escape') {
      setExpanded(false)
      toggle.current.focus()
    }
  }}>
    <div className="frame bar" onClick={e => { if (e.target.closest('a')) setExpanded(false) }}>
      <Signature />
      <button ref={toggle} aria-expanded={expanded} aria-controls="sections" className="menu-toggle"
        onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Close menu' : 'Open menu'}><span/><span/></button>
      <nav className={expanded ? 'open' : ''} id="sections" aria-label="Main">
        {sections.map(([label, id]) => (id !== '#shop' || hasShop) && <a key={id} href={id}>{label}<Arrow dir="down" /></a>)}
      </nav>
      <a className="header-link" href="#links">All links <Arrow dir="down" /></a>
    </div>
  </header>
}

const socialIcons = new Map(originalSocials.map(([name, , icon]) => [name.toLowerCase(), icon]))

function Socials({ socials, labels = false }) {
  if (!socials.length) return null
  return <div className={labels ? 'link-list' : 'socials'}>
    {socials.map(({ label, url }, index) =>
      <a key={index} title={label} aria-label={label} target="_blank" rel="noopener noreferrer" href={url}>
        <SocialIcon type={socialIcons.get(label.toLowerCase())}/>{labels && <>{label}<Arrow /></>}
      </a>)}
  </div>
}

const photos = [
  ['kaitlyn-sculpt', 'Kaitlyn holding her rolled-up yoga mat', 'studio days'],
  ['gallery-1', 'Kaitlyn in pink by the Golden Gate Bridge', 'my city'],
  ['sculpt-headset', 'Kaitlyn teaching class with a headset mic', 'teaching mode'],
  ['gallery-3', 'Kaitlyn in a pink shirt and sunglasses', 'off duty'],
  ['gallery-2', 'Kaitlyn in a red sweatshirt with a green drink', 'weekend fit'],
  ['gallery-7', 'Kaitlyn at a sidewalk café', 'matcha break'],
]

// A stack of instant photos: tap the top one (or the big photo) and it becomes the big photo.
function Portraits() {
  const [index, setIndex] = useState(0)
  const [tossing, setTossing] = useState(false)
  const [tapped, setTapped] = useState(false)
  const at = step => photos[(index + step) % photos.length]
  const [file, alt] = at(0)
  const [small, , caption] = at(1)
  function next() {
    if (tossing) return
    setTapped(true)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setIndex((index + 1) % photos.length)
    setTossing(true)
    setTimeout(() => { setIndex(i => (i + 1) % photos.length); setTossing(false) }, 340)
  }
  return <div className="portraits">
    <button type="button" className="main-photo" aria-live="polite" aria-label={alt + '. Next photo'} onClick={next}>
      <img key={file} src={'/img/' + file + '.jpg'} alt={alt} fetchPriority="high" />
    </button>
    <svg className="rays" viewBox="0 0 80 80" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M57 42Q47 17 48 4M38 52Q19 29 10 28M30 71Q17 66 3 67" strokeWidth="5.5"/>
    </svg>
    <div className="stack" aria-hidden="true">
      {[3, 2].map(step => <span key={at(step)[0]} className={'behind b' + step}><img src={'/img/' + at(step)[0] + '.jpg'} alt="" loading="lazy" /></span>)}
    </div>
    <button key={small} className={'instant' + (tossing ? ' toss' : '')} aria-label={'Next photo, ' + caption} title="Next photo" onClick={next}>
      <img src={'/img/' + small + '.jpg'} alt="" />
      <span>{caption} <Arrow dir="right" /></span>
    </button>
    {!tapped && <p className="scribble tap-hint" aria-hidden="true">tap me!
      <svg viewBox="0 0 60 40" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 30C17 36 37 33 52 14"/><path d="M41 15l11-2 1 11"/>
      </svg></p>}
  </div>
}

function Hero({ intro, socials }) {
  return <>
    <section className="hero frame" aria-label="Introduction">
      <div className="intro">
        <p className="location"><Pin /> San Francisco Bay Area</p>
        <h1>Kaitlyn <span>Edejer<Heart /></span></h1>
        <p className="lead">{intro}</p>
        <div className="actions">
          <a className="button" href="#sculpt"><Calendar/> Book a class</a>
          <a className="text-link" href="#brands">Work with me <Arrow dir="down"/></a>
        </div>
        <Socials socials={socials} />
      </div>
      <Portraits />
    </section>
    <div className="partners">
      <div className="frame" data-reveal>
        <span>Past partners</span>
        <div className="wordmarks">
          <div className="track">
            {brands.map(name => <span key={name}>{name}</span>)}
            {brands.map(name => <span key={name + '2'} aria-hidden="true">{name}</span>)}
          </div>
        </div>
      </div>
    </div>
  </>
}

function About({ bio }) {
  return <section id="about" className="frame about" aria-labelledby="about-title">
    <figure data-reveal>
      <img loading="lazy" src="/img/gallery-5.jpg" alt="Kaitlyn on a neighborhood street in San Francisco" />
      <img loading="lazy" src="/img/gallery-8.jpg" alt="Morning matcha at home" />
    </figure>
    <div data-reveal style={{ '--d': '.12s' }}>
      <h2 id="about-title">Hi, I’m KK.<Heart /></h2>
      {bio.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      <p>I also run Kaitlyn Edejer Collective, where I help brands plan their social content and create videos and photos for their own channels.</p>
      <a className="text-link" href={links.collective} target="_blank" rel="noopener noreferrer">Visit the Collective <Arrow /></a>
    </div>
  </section>
}

function Footer({ socials, shops }) {
  return <footer id="links">
    <div className="frame">
      <div className="directory" id={shops.length ? undefined : 'shop'}>
        <div id="contact" data-reveal>
          <h2>Get in touch</h2>
          <div className="link-list">
            <EmailContacts />
            <a href={links.events} target="_blank" rel="noopener noreferrer">Private events <Arrow /></a>
            <a href={links.sculptIG} target="_blank" rel="noopener noreferrer">Sculpt Instagram <Arrow /></a>
            <a href={links.sculptTT} target="_blank" rel="noopener noreferrer">Sculpt TikTok <Arrow /></a>
          </div>
        </div>
        {socials.length > 0 && <div data-reveal style={{ '--d': '.08s' }}>
          <h2>Find me</h2>
          <Socials socials={socials} labels />
        </div>}
        {shops.length > 0 && <div id="shop" data-reveal style={{ '--d': '.16s' }}>
          <h2>Shop my picks</h2>
          <div className="link-list">
            {shops.map(({ label, url }, index) => <a key={index} href={url} rel="noopener noreferrer sponsored" target="_blank">{label}<Arrow /></a>)}
          </div>
        </div>}
      </div>
      <div className="colophon">
        <Signature />
        <span>© {new Date().getFullYear()} Kaitlyn Edejer</span>
      </div>
    </div>
  </footer>
}

export default function App() {
  const { intro, bio, socials, shops } = useSiteSettings()
  useReveal()
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1))
    target?.scrollIntoView({ behavior: 'instant' })
  }, [])
  return <div id="top">
    <a className="skip" href="#sculpt">Skip to class bookings</a>
    <Header hasShop={shops.length > 0} />
    <main>
      <Hero intro={intro} socials={socials} />
      <Classes />
      <Brands />
      <About bio={bio} />
    </main>
    <Footer socials={socials} shops={shops} />
  </div>
}
