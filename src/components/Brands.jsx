import { useCallback, useEffect, useRef, useState } from 'react'
import { composeBrief } from '../inquiry'
import { Arrow, Play } from './Icons'
import Clip from './Clip'
import EmailContacts from './EmailContacts'
import Viewer from './Viewer'
import { watch } from '../player'
import { useCountUp } from '../motion'
import { parseCount } from '../numbers'
import { services, samples, stats, topPosts } from '../content'

// Every post with a clip, biggest first: what the full-screen viewer swipes through.
const feed = [...samples, ...topPosts.map(post => ({ ...post, label: post.where, image: post.video }))]
  .filter(post => post.video)
  .sort((a, b) => parseCount(b.views).total - parseCount(a.views).total)

function Inquiry({ dialog, selected, setSelected }) {
  const [message, setMessage] = useState('')
  const [routes, setRoutes] = useState({})
  const [state, setState] = useState('editing')
  const form = useRef(null)
  const status = useRef(null)
  const fallback = useRef(null)
  const requestKey = useRef(null)
  const service = services[selected]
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
          <select value={selected} onChange={e => setSelected(Number(e.target.value))}>
            {services.map(({title}, index) => <option key={title} value={index}>{title}</option>)}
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

function Sample({ item, index, sound, setSound, open }) {
  const poster = '/img/' + item.image + '.jpg'
  return <figure data-reveal style={{ '--d': (index % 3) * 0.09 + 's' }}>
    {item.views && <span className="views">{item.views} views</span>}
    {item.video
      ? <Clip src={'/video/' + item.video + '.mp4'} poster={poster} label={item.title + ', ' + item.label}
          sound={sound === index} onSound={item.sound === false ? null : on => setSound(on ? index : null)}
          onOpen={() => open(item.video)} />
      : <a className="clip" href={item.url} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true">
          <img src={poster} alt="" loading="lazy" />
        </a>}
    <figcaption>
      {item.url
        ? <a href={item.url} target="_blank" rel="noopener noreferrer"><b>{item.title}<Arrow /></b></a>
        : <b>{item.title}</b>}
      <small>{item.label}</small>
    </figcaption>
  </figure>
}

function Count({ value }) {
  const [ref, shown] = useCountUp(value)
  return <dd ref={ref}><span className="final">{value}</span><span className="running" aria-hidden="true">{shown}</span></dd>
}

function Stats() {
  if (!stats.items.length) return null
  return <div className="stats" data-reveal>
    <dl>{stats.items.map(([value, label]) => <div key={label}><dt>{label}</dt><Count value={value} /></div>)}</dl>
    <small>{stats.checked}</small>
  </div>
}

export default function Brands() {
  const [selected, setSelected] = useState(0)
  const [sound, setSound] = useState(null)
  const [watching, setWatching] = useState(null)
  const dialog = useRef(null)
  const stop = useCallback(() => setWatching(null), [])
  function open(video) {
    const index = feed.findIndex(post => post.video === video)
    setSound(null)
    watch(feed[index])
    setWatching(index)
  }
  return <section className="brands" id="brands" aria-labelledby="brands-title">
    <div className="frame brand-layout">
      <div className="services" data-reveal>
        <h2 id="brands-title">Work with me</h2>
        <Stats />
        <ul>
          {services.map(({title, text}, i) => <li key={title}>
            <button type="button" aria-expanded={i === selected} aria-controls={'service-' + i}
              onClick={() => setSelected(i === selected ? null : i)}>
              {title}<span aria-hidden="true">{selected === i ? '−' : '+'}</span>
            </button>
            <p hidden={selected !== i} id={'service-' + i}>{text}</p>
          </li>)}
        </ul>
        <button className="button" onClick={() => {
          if (selected === null) setSelected(0)
          dialog.current.showModal()
        }}>Start a brand inquiry <Arrow /></button>
        <div className="service-contacts"><EmailContacts /></div>
      </div>
      <div className="samples">
        <div className="samples-head">
          <h3>Selected work</h3>
          <p className="scribble most" aria-hidden="true">my most viewed ever!
            <svg viewBox="0 0 70 46" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M62 4C52 26 33 38 8 40"/><path d="M17 31 7 40l11 5"/>
            </svg></p>
        </div>
        <div className="sample-row">
          {samples.map((item, index) =>
            <Sample key={item.title} item={item} index={index} sound={sound} setSound={setSound} open={open} />)}
        </div>
        <div className="top-posts" data-reveal>
          <div className="list-head">
            <h4>More of my most viewed</h4>
            <p className="scribble" aria-hidden="true">tap any to watch</p>
          </div>
          <ol>
            {topPosts.map(post => <li key={post.url}>
              {post.video
                ? <button type="button" onClick={() => open(post.video)}>
                    <b>{post.views}</b><span>{post.title}<small>{post.where}</small></span><i className="watch"><Play /></i>
                  </button>
                : <a href={post.url} target="_blank" rel="noopener noreferrer">
                    <b>{post.views}</b><span>{post.title}<small>{post.where}</small></span><Arrow />
                  </a>}
            </li>)}
          </ol>
        </div>
      </div>
    </div>
    <Inquiry dialog={dialog} selected={selected ?? 0} setSelected={setSelected} />
    {watching !== null && <Viewer feed={feed} start={watching} onClose={stop} />}
  </section>
}
