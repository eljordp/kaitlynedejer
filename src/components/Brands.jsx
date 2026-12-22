import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { composeBrief } from '../inquiry'
import { Arrow, Play } from './Icons'
import Clip from './Clip'
import EmailContacts from './EmailContacts'
import Viewer from './Viewer'
import { watch } from '../player'
import { useCountUp } from '../motion'
import { services as routesByService } from '../content'
import { brandLists, formatViews } from '../editor-model'
import { Preview, ExternalLink } from '../media'
import { mediaImage, mediaVideo } from '../media-url'

function Inquiry({ dialog, services, selected, setSelected }) {
  const [message, setMessage] = useState('')
  const [routes, setRoutes] = useState({})
  const [state, setState] = useState('editing')
  const form = useRef(null)
  const status = useRef(null)
  const fallback = useRef(null)
  const requestKey = useRef(null)
  const service = services.find(item => item.id === selected)
  const direct = routes.enabled && (service.id !== 'sponsored' || routes.sponsored)
  const sending = state === 'sending'
  const saved = state === 'saved'

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/inquiries', { signal: controller.signal, credentials: 'omit' })
      .then(response => response.ok ? response.json() : null)
      .then(config => { if (config?.enabled && crypto.randomUUID) setRoutes(config) })
      .catch(() => {}) // The email draft still works offline.
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (message) {
      const target = fallback.current.hidden ? status.current : fallback.current
      target.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      if (saved) status.current.focus()
    }
  }, [message, saved])

  function clearFeedback() {
    setMessage('')
    fallback.current.hidden = true
  }

  function draft() {
    return composeBrief(service, Object.fromEntries(new FormData(form.current)))
  }

  async function submit(event) {
    event.preventDefault()
    if (sending || saved) return
    if (!direct) {
      window.location.href = draft().href
      setMessage('Review and send in your email app. If it didn’t open, copy your brief instead.')
      return
    }
    const fields = Object.fromEntries(new FormData(form.current))
    if (requestKey.current?.service !== service.id) {
      requestKey.current = { service: service.id, id: crypto.randomUUID() }
    }
    clearFeedback()
    setState('sending')
    try {
      const response = await fetch('/api/inquiries', {
        method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(30000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, service: service.id, requestKey: requestKey.current.id }),
      })
      const data = await response.json()
      if (!response.ok || !data.saved) {
        setState('editing')
        setMessage(response.status === 429
          ? 'The form is busy. Please copy your brief and email it directly.'
          : data.error || 'Please try again or copy your brief and email it directly.')
        return
      }
      setState('saved')
      setMessage(data.notified
        ? 'Thanks! Your brief is in Kaitlyn’s inbox. You can close this window.'
        : 'Your brief is saved in Kaitlyn’s dashboard. No need to submit it again.')
      form.current.reset()
      requestKey.current = null
    } catch {
      setState('editing')
      setMessage('We couldn’t confirm receipt. Try again with the same details or email your brief directly.')
    }
  }

  async function copy() {
    if (!form.current.reportValidity()) return
    const { text } = draft()
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Brief copied. Paste it into your email app to send.')
    } catch {
      fallback.current.value = text
      fallback.current.hidden = false
      fallback.current.focus()
      fallback.current.select()
      setMessage('Select and copy the brief below to send it in your email app.')
    }
  }

  return <dialog ref={dialog} aria-labelledby="brief-title"
    onCancel={event => { if (sending) event.preventDefault() }}
    onClose={() => {
      setState('editing')
      clearFeedback()
    }} onClick={event => {
      if (event.target === dialog.current && !sending) dialog.current.close()
    }}>
    <form ref={form} onSubmit={submit} onChange={() => {
      requestKey.current = null
      clearFeedback()
    }}>
      <button type="button" className="close" aria-label="Close inquiry" disabled={sending} onClick={() => dialog.current.close()}>×</button>
      <h2 id="brief-title">{saved ? 'Inquiry received' : 'Tell me about your brand'}</h2>
      <fieldset className="brief-fields" hidden={saved} disabled={sending || saved}>
        <label>Service
          <select value={selected} onChange={e => setSelected(e.target.value)}>
            {services.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
        </label>
        <div className="form-row">
          <label>Your name<input name="person" autoComplete="name" maxLength={64} required pattern=".*\S.*" /></label>
          <label>Brand<input name="brand" autoComplete="organization" maxLength={80} required pattern=".*\S.*" /></label>
        </div>
        <label hidden={!direct}>Your email<input name="email" type="email" autoComplete="email" maxLength={254} disabled={!direct} required /></label>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" hidden />
        <label>Project details<textarea name="details" rows="3" placeholder="What do you want to make and where will it run?" maxLength={600} required onInput={e => e.target.setCustomValidity(e.target.value.trim() ? '' : 'Please describe your project.')} /></label>
        <div className="form-row">
          <label>Timeline <span>(optional)</span><input name="timeline" maxLength={70} /></label>
          <label>Budget <span>(optional)</span><input name="budget" maxLength={60} /></label>
        </div>
        <p>{direct
          ? (service.contact ? 'Kaitlyn gets a dashboard copy and her management team gets the email. Prefer email? ' : 'Your brief goes to Kaitlyn’s private inbox. Prefer email? ')
          : 'Review and send your draft in your email app to '}
          <a href={'mailto:' + service.email}>{service.email}</a>
        </p>
        <div className="actions">
          <button type="submit" className="button">{sending ? 'Sending…' : direct ? 'Send inquiry' : 'Open email'} <Arrow /></button>
          <button type="button" className="text-link" onClick={copy}>Copy brief</button>
        </div>
      </fieldset>
      <p ref={status} role="status" tabIndex={-1}>{message}</p>
      <textarea ref={fallback} readOnly hidden rows="4" aria-label="Your email draft" />
      {saved && <button className="button brief-done" type="button" onClick={() => dialog.current.close()}>Done</button>}
    </form>
  </dialog>
}

function Sample({ item, index, sound, setSound, open, note }) {
  const poster = mediaImage(item.image)
  return <figure data-reveal style={{ '--d': (index % 3) * 0.09 + 's' }}>
    <span className="views">{formatViews(item.views)} views</span>
    {item.video
      ? <Clip src={mediaVideo(item.video)} poster={poster} label={item.title + ', ' + item.label}
          sound={sound === item.id} onSound={on => setSound(on ? item.id : null)}
          onOpen={() => open(item.id)} />
      : <ExternalLink className="clip" href={item.url} tabIndex={-1} aria-hidden="true">
          <img src={poster} alt="" loading="lazy" />
        </ExternalLink>}
    <figcaption>
      <ExternalLink href={item.url}><b>{item.title}<Arrow /></b></ExternalLink>
      <small>{item.label}</small>
      {note && <p className="scribble featured">{note}</p>}
    </figcaption>
  </figure>
}

function Count({ value }) {
  const [ref, shown] = useCountUp(value)
  return <dd ref={ref}><span className="final">{value}</span><span className="running" aria-hidden="true">{shown}</span></dd>
}

function Stats({ stats }) {
  if (!stats.items.length) return null
  const wide = stats.items.some(([value]) => value.length > 6)
  return <div className={wide ? 'stats wide' : 'stats'} data-reveal>
    <dl>{stats.items.map(([value, label], index) =>
      <div key={index}><dt>{label}</dt><Count key={value} value={value} /></div>)}</dl>
    <small>{stats.checked}</small>
  </div>
}

export default function Brands({ brand, notes, footer }) {
  const preview = useContext(Preview)
  const [selected, setSelected] = useState(routesByService[0].id)
  const [sound, setSound] = useState(null)
  const [watching, setWatching] = useState(null)
  const dialog = useRef(null)
  const stop = useCallback(() => setWatching(null), [])
  // The editor supplies only the copy. Match each card to its original recipient by ID.
  const services = routesByService.map(route => {
    const { title, text } = brand.services.find(service => service.id === route.id)
    return { ...route, title, text }
  })
  const { selected: samples, mostViewed, feed } = useMemo(() => brandLists(brand), [brand])
  const start = feed.findIndex(post => post.id === watching)
  function open(id) {
    const post = feed.find(item => item.id === id)
    if (!post) return
    setSound(null)
    watch(post)
    setWatching(id)
  }
  const noteAtHeading = notes.most && samples[0]?.id === notes.mostId
  return <section className="brands" id="brands" aria-labelledby="brands-title">
    <div className="frame brand-layout">
      <div className="services" data-reveal>
        <h2 id="brands-title">{brand.heading}</h2>
        <Stats stats={brand.stats} />
        <ul>
          {services.map(({ id, title, text }) => <li key={id}>
            <button type="button" aria-expanded={id === selected} aria-controls={'service-' + id}
              onClick={() => setSelected(id === selected ? null : id)}>
              {title}<span aria-hidden="true">{selected === id ? '−' : '+'}</span>
            </button>
            <p hidden={selected !== id} id={'service-' + id}>{text}</p>
          </li>)}
        </ul>
        <button type="button" className="button" disabled={preview} onClick={() => {
          if (selected === null) setSelected(services[0].id)
          dialog.current.showModal()
        }}>{brand.inquiryLabel} <Arrow /></button>
        <div className="service-contacts"><EmailContacts labels={footer} /></div>
      </div>
      {(samples.length > 0 || mostViewed.length > 0) && <div className="samples">
        {samples.length > 0 && <>
          <div className="samples-head">
            <h3>{brand.selectedHeading}</h3>
            {noteAtHeading && <p className="scribble most">{notes.most}
              <svg viewBox="0 0 70 46" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M62 4C52 26 33 38 8 40"/><path d="M17 31 7 40l11 5"/>
              </svg></p>}
          </div>
          <div className="sample-row">
            {samples.map((item, index) =>
              <Sample key={item.id} item={item} index={index} sound={sound} setSound={setSound} open={open}
                note={!noteAtHeading && item.id === notes.mostId ? notes.most : ''} />)}
          </div>
        </>}
        {mostViewed.length > 0 && <div className="top-posts" data-reveal>
          <div className="list-head">
            <h4>{brand.topHeading}</h4>
            {notes.watch && <p className="scribble" aria-hidden="true">{notes.watch}</p>}
          </div>
          <ol>
            {mostViewed.map(post => <li key={post.id}>
              {post.video
                ? <button type="button" onClick={() => open(post.id)}>
                    <b>{formatViews(post.views)}</b><span>{post.title}<small>{post.platform}</small></span><i className="watch"><Play /></i>
                  </button>
                : <ExternalLink href={post.url}>
                    <b>{formatViews(post.views)}</b><span>{post.title}<small>{post.platform}</small></span><Arrow />
                  </ExternalLink>}
            </li>)}
          </ol>
        </div>}
      </div>}
    </div>
    {!preview && <Inquiry dialog={dialog} services={services} selected={selected ?? services[0].id} setSelected={setSelected} />}
    {start >= 0 && <Viewer key={feed.map(item => item.id).join('/')} feed={feed} start={start} notes={notes} onClose={stop} />}
  </section>
}
