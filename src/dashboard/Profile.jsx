import { ExternalLink } from '../media'
import { useState } from 'react'
import { Arrow } from '../components/Icons'
import { Editor, Heading, Icon } from './Controls'
import { isHttps } from './helpers'

export function Profile({ draft, update }) {
  return <>
    <Heading title="Your profile">Introduce yourself to people visiting your website.</Heading>
    <section className="db-card">
      <h2>Introduction</h2>
      <p>This appears just below your name on the homepage.</p>
      <label>Intro <span>{draft.intro.length} / 260</span>
        <textarea rows={3} maxLength={260} value={draft.intro} required onChange={e => update({ intro: e.target.value })} />
      </label>
    </section>
    <section className="db-card">
      <h2>About you</h2>
      <p>Leave a blank line between paragraphs.</p>
      <label>Bio <span>{draft.bio.length} / 1,500</span>
        <textarea rows={9} maxLength={1500} value={draft.bio} required onChange={e => update({ bio: e.target.value })} />
      </label>
    </section>
  </>
}

function LinkGroup({ title, items, onChange }) {
  const [index, setIndex] = useState(null)
  const [error, setError] = useState('')
  const item = items[index]
  function move(from, to) {
    const next = items.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }
  function close() {
    setIndex(null)
    setError('')
  }
  function apply(form) {
    const label = form.get('label').trim()
    const url = form.get('url').trim()
    if (!label) return setError('Add a name for the link.')
    if (!isHttps(url)) return setError('Enter a link that starts with https://')
    const next = items.slice()
    next[index] = { label, url }
    onChange(next)
    close()
  }
  function remove() {
    onChange(items.filter((_, i) => i !== index))
    close()
  }

  return <section className="db-card">
    <div className="db-between">
      <h2>{title}</h2>
      <button className="db-light" disabled={items.length >= 15} onClick={() => setIndex(items.length)}>
        <Icon name="add" />Add link
      </button>
    </div>
    {items.length >= 15 && <p>Remove a link before adding another. You can keep up to 15 here.</p>}
    {!items.length ? <p className="db-empty">No links here yet.</p>
      : <ul>{items.map(({ label, url }, i) => <li key={i} className="db-row db-link">
        <div className="db-info">
          <h3>{label}</h3>
          {isHttps(url) && <ExternalLink href={url}>
            <span>{url}</span><Arrow />
          </ExternalLink>}
        </div>
        <div className="db-actions">
          <button className="db-icon" disabled={!i} aria-label={'Move ' + label + ' up'} onClick={() => move(i, i - 1)}><Icon name="up" /></button>
          <button className="db-icon" disabled={i === items.length - 1} aria-label={'Move ' + label + ' down'} onClick={() => move(i, i + 1)}><Icon name="down" /></button>
          <button className="db-light" onClick={() => setIndex(i)}>Edit</button>
        </div>
      </li>)}</ul>}
    {index !== null && <Editor title={item ? 'Edit link' : 'New link'} onApply={apply} onClose={close}
      onRemove={item ? remove : null} action={item ? 'Apply changes' : 'Add link'}>
      <label>Link name<input name="label" maxLength={60} defaultValue={item?.label} required /></label>
      <label>Website address<input type="url" name="url" required maxLength={1000} defaultValue={item?.url} placeholder="https://" /></label>
      {error && <p role="alert">{error}</p>}
    </Editor>}
  </section>
}

export function Links({ draft, update }) {
  return <>
    <Heading title="Your links">Use the arrows to change the order people see on your site.</Heading>
    <LinkGroup title="Social links" items={draft.socials} onChange={socials => update({ socials })} />
    <LinkGroup title="Shop links" items={draft.shops} onChange={shops => update({ shops })} />
  </>
}
