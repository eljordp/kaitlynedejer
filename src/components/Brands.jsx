import { useEffect, useRef, useState } from 'react'
import { composeBrief } from '../inquiry'
import { Arrow } from './Icons'
import { services, samples } from '../content'

function Inquiry({ dialog, selected, setSelected }) {
  const [copied, setCopied] = useState('')
  const form = useRef(null)
  const status = useRef(null)
  const fallback = useRef(null)
  const service = services[selected]

  useEffect(() => {
    if (copied) {
      const target = fallback.current.hidden ? status.current : fallback.current
      target.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
  }, [copied])

  function request() {
    return composeBrief(service, Object.fromEntries(new FormData(form.current)))
  }

  function compose(event) {
    event.preventDefault()
    window.location.href = request().href
    setCopied('Review and send in your email app. If it didn’t open, copy your brief instead.')
  }

  async function copy() {
    if (!form.current.reportValidity()) return
    const { text } = request()
    try {
      await navigator.clipboard.writeText(text)
      setCopied('Brief copied. Paste it into your email app to send.')
    } catch {
      fallback.current.value = text
      fallback.current.hidden = false
      fallback.current.focus()
      fallback.current.select()
      setCopied('Select and copy the brief below to send it in your email app.')
    }
  }

  return <dialog ref={dialog} aria-labelledby="brief-title" onClose={() => {
    setCopied('')
    fallback.current.hidden = true
  }} onClick={event => {
    if (event.target === dialog.current) dialog.current.close()
  }}>
    <form ref={form} onSubmit={compose} onChange={() => {
      setCopied('')
      fallback.current.hidden = true
    }}>
      <button type="button" className="close" aria-label="Close inquiry" onClick={() => dialog.current.close()}>×</button>
      <h2 id="brief-title">Tell me about your brand</h2>
      <label>Service
        <select value={selected} onChange={e => setSelected(Number(e.target.value))}>
          {services.map(({title}, index) => <option key={title} value={index}>{title}</option>)}
        </select>
      </label>
      <div className="form-row">
        <label>Your name<input name="person" autoComplete="name" maxLength={64} required pattern=".*\S.*" /></label>
        <label>Brand<input name="brand" autoComplete="organization" maxLength={80} required pattern=".*\S.*" /></label>
      </div>
      <label>Project details<textarea name="details" rows="3" placeholder="What do you want to make and where will it run?" maxLength={600} required onInput={e => e.target.setCustomValidity(e.target.value.trim() ? '' : 'Please describe your project.')} /></label>
      <div className="form-row">
        <label>Timeline <span>(optional)</span><input name="timeline" maxLength={70} /></label>
        <label>Budget <span>(optional)</span><input name="budget" maxLength={60} /></label>
      </div>
      <p>Review and send your draft to <a href={'mailto:' + service.email}>{service.email}</a> in your email app.</p>
      <div className="actions">
        <button type="submit" className="button">Open email <Arrow /></button>
        <button type="button" className="text-link" onClick={copy}>Copy brief</button>
      </div>
      <p ref={status} role="status">{copied}</p>
      <textarea ref={fallback} readOnly hidden rows="4" aria-label="Your email draft" />
    </form>
  </dialog>
}

export default function Brands() {
  const [selected, setSelected] = useState(0)
  const dialog = useRef(null)
  return <section className="brands" id="brands" aria-labelledby="brands-title">
    <div className="frame brand-layout">
      <div className="services">
        <h2 id="brands-title">Work with me</h2>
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
        <a className="direct" href={'mailto:' + services[selected ?? 0].email}>{services[selected ?? 0].email}</a>
      </div>
      <div className="samples">
        <h3>Selected work</h3>
        <div className="sample-row">
          {samples.map(([title, label, image, url]) =>
            <a key={title} href={url} target="_blank" rel="noopener noreferrer">
              <div><img src={'/img/' + image + '.jpg'} alt="" loading="lazy" /></div>
              <b>{title}<Arrow /></b><small>{label}</small>
            </a>)}
        </div>
      </div>
    </div>
    <Inquiry dialog={dialog} selected={selected ?? 0} setSelected={setSelected} />
  </section>
}
