import { useState } from 'react'
import { Arrow } from '../components/Icons'
import { links, studios } from '../content'
import { Editor, Heading, Icon } from './Controls'
import { dateTime, isHttps, pacificInput, pacificStart, setOverride } from './helpers'

const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short' })

function EventEditor({ item, onClose, onApply, onRemove }) {
  const [error, setError] = useState('')
  function apply(form) {
    const name = form.get('name').trim()
    const start = pacificStart(form.get('start'), item.start)
    const bookingUrl = form.get('bookingUrl').trim()
    if (!name) return setError('Give your class or event a name.')
    if (!start) return setError('That time doesn’t exist in California. Choose a different start time.')
    if (Date.parse(start) <= Date.now()) return setError('Choose a future start time to list this event.')
    if (!isHttps(bookingUrl)) return setError('Enter a booking link that starts with https://')
    onApply({
      id: item.id || crypto.randomUUID(), name, start,
      minutes: Number(form.get('minutes')), bookingUrl, location: form.get('location').trim(),
    })
  }

  return <Editor title={item.id ? 'Edit event' : 'New event'} onApply={apply} onClose={onClose}
    onRemove={item.id ? onRemove : null} action={item.id ? 'Apply changes' : 'Add event'}>
    <label>Class or event name
      <input name="name" defaultValue={item.name} maxLength={100} required />
    </label>
    <div className="db-times">
      <label>Starts in Pacific time
        <input type="datetime-local" name="start" required defaultValue={item.start && pacificInput(item.start)} />
      </label>
      <label>Minutes
        <input type="number" name="minutes" inputMode="numeric" min={5} max={480} required defaultValue={item.minutes ?? 60} />
      </label>
    </div>
    <label>Location <span>Optional</span>
      <input name="location" maxLength={120} defaultValue={item.location} />
    </label>
    <label>Booking link
      <input type="url" name="bookingUrl" maxLength={1000} required placeholder="https://" defaultValue={item.bookingUrl} />
    </label>
    {error && <p role="alert">{error}</p>}
  </Editor>
}

function ClassDate({ start }) {
  return <time dateTime={start} className="db-day" aria-hidden="true">
    {day.format(new Date(start))}<b>{Number(pacificInput(start).slice(8, 10))}</b>
  </time>
}

function availability({ status, bookingOpens }) {
  if (status === 'waitlist') return 'Waitlist'
  if (status === 'full') return 'Full'
  if (status === 'upcoming') return bookingOpens ? 'Booking opens ' + dateTime(bookingOpens) : 'Booking opens soon'
  return 'Scheduled'
}

export default function Schedule({ account, draft, update }) {
  const { events, overrides } = draft
  const [editing, setEditing] = useState(null)
  const [noting, setNoting] = useState(null)
  const [openedAt] = useState(Date.now)
  const past = item => Date.parse(item.start) <= openedAt
  const sorted = [...events].sort((a, b) => past(a) - past(b) || Date.parse(a.start) - Date.parse(b.start))
  const close = () => setEditing(null)
  const changeClass = (id, patch) => update({ overrides: setOverride(overrides, id, patch) })
  const remove = () => {
    update({ events: events.filter(item => item.id !== editing.id) })
    close()
  }
  const apply = event => {
    update({ events: editing.id ? events.map(item => item.id === event.id ? event : item) : [...events, event] })
    close()
  }

  return <>
    <Heading title="Classes & events">Your website shows the next eight classes and events, with a button for the rest. All times are Pacific.</Heading>
    <section className="db-card">
      <div className="db-between">
        <h2>Studio classes</h2>
        <span>
          <a className="db-text" href={links.studio} target="_blank" rel="noopener noreferrer">The Mat <Arrow /></a>{' '}
          <a className="db-text" href={links.pinkRoom} target="_blank" rel="noopener noreferrer">The Pink Room <Arrow /></a>
        </span>
      </div>
      <p>These classes update automatically. Hiding one here only changes your website.</p>
      {!account.studioAvailable ? <p className="db-empty">The studio schedule is unavailable. Refresh to try again.</p>
        : !account.classes.length ? <p className="db-empty">No upcoming classes at The Mat or The Pink Room.</p>
          : <ul>{account.classes.map(item => {
            const { note, hidden } = overrides[item.id] || {}
            return <li className="db-row" key={item.id}>
              <ClassDate start={item.start} />
              <div className="db-info">
                <h3>{item.name} {hidden && <span className="db-hidden">Hidden</span>}</h3>
                <small>{(studios[item.studio] ?? studios.mat).name} · <time dateTime={item.start}>{dateTime(item.start)}</time> · {item.minutes} min</small>
                <small>{availability(item)}</small>
                {note && <p>{note}</p>}
              </div>
              <div className="db-actions">
                <button className="db-text" onClick={() => setNoting(item)}>{note ? 'Edit note' : 'Add note'}</button>
                <button className="db-light" onClick={() => changeClass(item.id, { hidden: !hidden })}>
                  {hidden ? 'Restore' : 'Hide'}
                </button>
              </div>
            </li>
          })}</ul>}
    </section>
    <section className="db-card">
      <div className="db-between">
        <h2>Your events</h2>
        <button className="db-light" disabled={events.length >= 50} onClick={() => setEditing({})}><Icon name="add" /> Add event</button>
      </div>
      <p>Add Hot Spot classes, pop-ups or workshops here. Keep these dates and booking links up to date.</p>
      {events.length >= 50 && <p>Remove an event before adding another. You can keep up to 50.</p>}
      {!events.length ? <p className="db-empty">No events added yet.</p>
        : <ul>{sorted.map(item =>
          <li key={item.id} className="db-row">
            <ClassDate start={item.start} />
            <div className="db-info">
              <h3>{item.name} {past(item) && <span className="db-hidden">Past event</span>}</h3>
              <small><time dateTime={item.start}>{dateTime(item.start)}</time> · {item.minutes} min</small>
              {item.location && <small>{item.location}</small>}
              {isHttps(item.bookingUrl) && <a className="db-text" href={item.bookingUrl} target="_blank" rel="noopener noreferrer">Booking link <Arrow /></a>}
            </div>
            <button className="db-light" onClick={() => setEditing(item)}><Icon name="edit" />Edit</button>
          </li>
        )}</ul>}
    </section>
    {editing && <EventEditor item={editing} onApply={apply} onRemove={remove} onClose={close} />}
    {noting && <Editor title="Class note" onClose={() => setNoting(null)} onApply={form => {
      changeClass(noting.id, { note: form.get('note').trim() })
      setNoting(null)
    }}>
      <p>{noting.name} · {dateTime(noting.start)} PT</p>
      <label>Public note <span>Up to 180 characters</span>
        <textarea name="note" rows={3} maxLength={180} defaultValue={overrides[noting.id]?.note} />
      </label>
      <p>Leave the note blank to remove it.</p>
    </Editor>}
  </>
}
