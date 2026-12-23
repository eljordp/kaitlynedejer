import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Arrow, Calendar, Heart, Pin, SocialIcon } from './components/Icons'
import Classes from './components/Classes'
import EmailContacts from './components/EmailContacts'
import Brands from './components/Brands'
import { socials as originalSocials } from './content'
import { useReveal } from './motion'
import { ExternalLink, Preview } from './media'
import { mediaImage } from './media-url'
import { applyPalette } from './palettes'
import { jumpTo, pageSections } from './page-sections'
import { defaultContent } from './editor-model'
import './site-public.css'

function Signature({ name }) {
  return <a className="signature" href="#top" aria-label={name + ' home'}>{name}<Heart /></a>
}

function Header({ name, linksLabel, nav }) {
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
      <Signature name={name} />
      <button ref={toggle} aria-expanded={expanded} aria-controls="sections" className="menu-toggle"
        onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Close menu' : 'Open menu'}><span/><span/></button>
      <nav className={expanded ? 'open' : ''} id="sections" aria-label="Main">
        {nav.map(({ id, label, anchor }) => <a key={id} href={anchor}>{label}<Arrow dir="down" /></a>)}
      </nav>
      <a className="header-link" href="#links">{linksLabel} <Arrow dir="down" /></a>
    </div>
  </header>
}

const socialIcons = new Map(originalSocials.map(([name, , icon]) => [name.toLowerCase(), icon]))

function Socials({ socials, labels = false }) {
  if (!socials.length) return null
  return <div className={labels ? 'link-list' : 'socials'}>
    {socials.map(({ label, url }, index) =>
      <ExternalLink key={index} title={label} aria-label={label} href={url}>
        <SocialIcon type={socialIcons.get(label.toLowerCase())}/>{labels && <>{label}<Arrow /></>}
      </ExternalLink>)}
  </div>
}

function Photo({ photo, decorative, ...props }) {
  return <img src={mediaImage(photo.image)} alt={decorative ? '' : photo.alt}
    style={{ objectPosition: photo.x + '% ' + photo.y + '%' }} {...props} />
}

// Only show real layers. The first item in the saved order starts on top.
function Portraits({ photos, hint }) {
  const [index, setIndex] = useState(0)
  const [tossing, setTossing] = useState(false)
  const [tapped, setTapped] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const at = step => photos[(index + step) % photos.length]
  const main = at(0)
  const small = photos.length > 1 && at(1)
  function next() {
    if (tossing) return
    setTapped(true)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setIndex((index + 1) % photos.length)
    setTossing(true)
    timer.current = setTimeout(() => { setIndex(i => (i + 1) % photos.length); setTossing(false) }, 340)
  }
  return <div className="portraits">
    {small
      ? <button type="button" className="main-photo" aria-live="polite" aria-label={main.alt + '. Next photo'} onClick={next}>
          <Photo key={main.id} photo={main} fetchPriority="high" />
        </button>
      : <div className="main-photo"><Photo photo={main} fetchPriority="high" /></div>}
    <svg className="rays" viewBox="0 0 80 80" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M57 42Q47 17 48 4M38 52Q19 29 10 28M30 71Q17 66 3 67" strokeWidth="5.5"/>
    </svg>
    {photos.length > 2 && <div className="stack" aria-hidden="true">
      {[3, 2].map(step => step < photos.length && <span key={at(step).id} className={'behind b' + step}>
        <Photo photo={at(step)} decorative loading="lazy" />
      </span>)}
    </div>}
    {small && <button key={small.id} className={'instant' + (tossing ? ' toss' : '')}
      aria-label={'Next photo, ' + (small.caption || small.alt)} title="Next photo" onClick={next}>
      <Photo photo={small} decorative />
      <span>{small.caption} <Arrow dir="right" /></span>
    </button>}
    {small && hint && !tapped && <p className="scribble tap-hint" aria-hidden="true">{hint}
      <svg viewBox="0 0 60 40" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 30C17 36 37 33 52 14"/><path d="M41 15l11-2 1 11"/>
      </svg></p>}
  </div>
}

function HeroActions({ hero, page }) {
  const label = { classes: hero.classLabel, brands: hero.brandLabel }
  const [first, second] = page.heroActions
  if (!first) return <div className="actions"><a className="button" href="#links">{hero.linksLabel} <Arrow dir="down"/></a></div>
  return <div className="actions">
    <a className="button" href={first.anchor}>{first.id === 'classes'
      ? <><Calendar/> {label.classes}</> : <>{label.brands} <Arrow dir="down"/></>}</a>
    {second && <a className="text-link" href={second.anchor}>{label[second.id]} <Arrow dir="down"/></a>}
  </div>
}

function Hero({ intro, socials, content, page }) {
  const { hero, notes } = content
  const partners = page.showsBrands ? content.brand.partners : []
  return <>
    <section className="hero frame" aria-label="Introduction">
      <div className="intro">
        <p className="location"><Pin /> {hero.location}</p>
        <h1>{hero.firstName} <span>{hero.lastName}<Heart /></span></h1>
        <p className="lead">{intro}</p>
        <HeroActions hero={hero} page={page} />
        <Socials socials={socials} />
      </div>
      {hero.photos.length > 0 && <Portraits key={hero.photos.map(photo => photo.id).join('/')} photos={hero.photos} hint={notes.tap} />}
    </section>
    {partners.length > 0 && <div className="partners">
      <div className="frame" data-reveal>
        <span>{hero.partnersLabel}</span>
        <div className={'wordmarks' + (partners.length < 6 ? ' short' : '')}>
          <div className="track">
            {partners.map((name, i) => <span key={i}>{name}</span>)}
            {partners.length >= 6 && partners.map((name, i) => <span key={'repeat-' + i} aria-hidden="true">{name}</span>)}
          </div>
        </div>
      </div>
    </div>}
  </>
}

function About({ bio, about }) {
  return <section id="about" className="frame about" aria-labelledby="about-title">
    {about.photos.length > 0 && <figure data-reveal>
      {about.photos.map(photo => <Photo key={photo.id} photo={photo} loading="lazy" />)}
    </figure>}
    <div data-reveal style={{ '--d': '.12s' }}>
      <h2 id="about-title">{about.heading}<Heart /></h2>
      {bio.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      <p>{about.collectiveText}</p>
      <ExternalLink className="text-link" href={about.collectiveUrl}>{about.collectiveLabel} <Arrow /></ExternalLink>
    </div>
  </section>
}

function ShopLinks({ shops }) {
  return <div className="link-list">
    {shops.map(({ label, url }, index) => <ExternalLink key={index} href={url} sponsored>{label}<Arrow /></ExternalLink>)}
  </div>
}

// Shop sits in the footer while it is last, as it always has. Moved up, it becomes its own section.
function Shop({ shops, label }) {
  return <section id="shop" className="frame shop-section" aria-labelledby="shop-title">
    <h2 id="shop-title" data-reveal>{label}</h2>
    <div data-reveal style={{ '--d': '.08s' }}><ShopLinks shops={shops} /></div>
  </section>
}

function Footer({ name, socials, shops, content: { classes, footer } }) {
  return <footer id="links">
    <div className="frame">
      <div className="directory">
        <div id="contact" data-reveal>
          <h2>{footer.contactLabel}</h2>
          <div className="link-list">
            <EmailContacts labels={footer} />
            <ExternalLink href={classes.requestUrl}>{footer.privateLabel} <Arrow /></ExternalLink>
            <ExternalLink href={classes.sculptIG}>{footer.instagramLabel} <Arrow /></ExternalLink>
            <ExternalLink href={classes.sculptTT}>{footer.tiktokLabel} <Arrow /></ExternalLink>
          </div>
        </div>
        {socials.length > 0 && <div data-reveal style={{ '--d': '.08s' }}>
          <h2>{footer.socialLabel}</h2>
          <Socials socials={socials} labels />
        </div>}
        {shops.length > 0 && <div id="shop" data-reveal style={{ '--d': '.16s' }}>
          <h2>{footer.shopLabel}</h2>
          <ShopLinks shops={shops} />
        </div>}
      </div>
      <div className="colophon">
        <Signature name={name} />
        <span>© {new Date().getFullYear()} {footer.copyright}</span>
      </div>
    </div>
  </footer>
}

// Keep in-page navigation functional in the preview without changing browser history.
function previewNavigation(event) {
  const anchor = event.target.closest('a')
  if (!anchor) return
  event.preventDefault()
  const target = anchor.getAttribute('href')
  if (target?.startsWith('#')) jumpTo(target.slice(1))
}


export default function App({ profile, preview = false, schedule }) {
  const { intro, bio, socials, shops, content } = profile
  const name = content.hero.firstName + ' ' + content.hero.lastName
  // A dashboard tab opened before themes existed sends previews without a look.
  const look = content.look ?? defaultContent.look
  const page = pageSections(look, shops.length > 0)
  useLayoutEffect(() => applyPalette(look.palette), [look.palette])
  useReveal(profile)
  useEffect(() => {
    if (preview) return
    jumpTo(window.location.hash.slice(1), 'instant')
    const follow = () => {
      const id = window.location.hash.slice(1)
      if (id && !document.getElementById(id)) jumpTo(id)
    }
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [preview])
  const sections = {
    classes: () => <Classes key="classes" copy={content.classes} schedule={schedule} />,
    brands: () => <Brands key="brands" brand={content.brand} notes={content.notes} footer={content.footer} />,
    about: () => <About key="about" bio={bio} about={content.about} />,
    shop: () => <Shop key="shop" shops={shops} label={content.footer.shopLabel} />,
  }
  return <Preview.Provider value={preview}>
    <div id="top" onClickCapture={preview ? previewNavigation : undefined}>
      <a className="skip" href={page.skip.anchor}>{page.skip.label}</a>
      <Header name={name} linksLabel={content.hero.linksLabel} nav={page.nav} />
      <main>
        <Hero intro={intro} socials={socials} content={content} page={page} />
        {page.main.map(id => sections[id]())}
      </main>
      <Footer name={name} socials={socials} shops={page.footerShop ? shops : []} content={content} />
    </div>
  </Preview.Provider>
}
