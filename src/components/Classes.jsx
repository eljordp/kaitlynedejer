import { useEffect, useState } from 'react'
import { Arrow, Pin } from './Icons'
import { eventMedia, links, sculptMedia } from '../content'
import Clip from './Clip'
import { useClip } from '../motion'

const pacific = { timeZone: 'America/Los_Angeles' }
const date = new Intl.DateTimeFormat('en-US', { ...pacific, weekday: 'short', day: 'numeric', month: 'short' })
const time = new Intl.DateTimeFormat('en-US', { ...pacific, hour: 'numeric', minute: '2-digit' })
const shortDate = new Intl.DateTimeFormat('en-US', { ...pacific, month: 'short', day: 'numeric' })
const day = new Intl.DateTimeFormat('en-CA', pacific)

function ClassRow({ item }) {
  const start = new Date(item.start)
  const opens = item.bookingOpens && new Date(item.bookingOpens)
  const upcoming = item.status === 'upcoming'
  const full = item.status === 'full'
  const target = upcoming || full
    ? '/schedule/daily/48541?activeDate=' + day.format(start) + '&instructors=6139&locations=48717'
    : '/classes/' + item.id + '/reserve'
  const label = full ? 'Full' : upcoming ? 'View class' : item.status === 'waitlist' ? 'Join waitlist' : 'Reserve'
  const name = item.name === item.name.toUpperCase()
    ? item.name.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : item.name
  return <li>
    <a className="session" href={links.studio + '?_mt=' + encodeURIComponent(target)}
      target="_blank" rel="noopener noreferrer">
      <time dateTime={item.start}>{date.format(start)}<small>{time.format(start)}</small></time>
      <span>{name}<small>{item.minutes} min</small></span>
      <span className="reserve">{label} <Arrow /></span>
      {upcoming && opens && <small className="opens">Booking opens {shortDate.format(opens)} at {time.format(opens)} PT</small>}
    </a>
  </li>
}

function Schedule() {
  const [classes, setClasses] = useState(null)
  useEffect(() => {
    let controller
    let checkedAt = 0
    async function refresh() {
      if (document.hidden || Date.now() - checkedAt < 60000) return
      controller?.abort()
      const active = new AbortController()
      controller = active
      try {
        const response = await fetch('/api/classes', { signal: active.signal })
        if (!response.ok) throw new Error('Schedule unavailable')
        const data = await response.json()
        if (!active.signal.aborted) {
          setClasses(data.classes.filter(item => Date.parse(item.start) > Date.now()))
          checkedAt = Date.now()
        }
      } catch {
        if (!active.signal.aborted) setClasses([])
      }
    }
    refresh()
    const timer = setInterval(refresh, 600000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return <div className="schedule">
    <div className="schedule-head"><h3>Upcoming classes</h3><span>Pacific time</span></div>
    <div className="listings" aria-live="polite" aria-busy={classes === null}>
      {classes === null ? <p className="status">Checking The Mat’s schedule…</p>
        : classes.length ? <ul>{classes.map(item => <ClassRow key={item.id} item={item} />)}</ul>
        : <p className="status">Look for <strong>KK Edejer</strong> on The Mat’s Vallejo schedule for the latest dates and availability.</p>}
    </div>
    <div className="schedule-links">
      <a href={links.studio} target="_blank" rel="noopener noreferrer">Full studio schedule <Arrow /></a>
      <details>
        <summary>First visit?</summary>
        <p>Create your studio account before class and arrive 10–15 minutes early. Bring water and a towel to cover your mat. Your first mat rental is free. <a href={links.policies} target="_blank" rel="noopener noreferrer">Studio policies <Arrow/></a></p>
      </details>
    </div>
  </div>
}

// A small silent loop with no buttons, for inside a link.
function Loop({ media }) {
  const { video, events } = useClip(false)
  return <video ref={video} className="event-clip" src={"/video/" + media.video + '.mp4'}
    poster={"/img/" + media.image + '.jpg'} loop playsInline muted preload="metadata" aria-hidden="true" {...events} />
}

export default function Classes() {
  const [sound, setSound] = useState(false)
  const poster = '/img/' + sculptMedia.image + '.jpg'
  return <section id="sculpt" aria-labelledby="classes-title" className="class-section frame">
    <div className="class-text" data-reveal>
      <h2 id="classes-title">Sculpt with me</h2>
      <p>I took my first Yoga Sculpt class as a student and never stopped going. Now I teach it: yoga poses and strength training in a heated room. You’ll find me on The Mat’s schedule as <strong>KK Edejer</strong>.</p>
      <a className="studio" href={links.directions} target="_blank" rel="noopener noreferrer"><Pin/> The Mat · 8332 Bennington Ct, Vallejo, CA <Arrow /></a>
      <Schedule />
    </div>
    <a className="event" data-reveal href={links.events} target="_blank" rel="noopener noreferrer">
      <Loop media={eventMedia} />
      <span>Private Sculpt classes</span>
      <span>Customizable to your event, and perfect for groups, celebrations and wellness events. I’ve hosted Sculpt at Six Flags Discovery Kingdom and a Sip &amp; Sculpt in St. Helena.</span>
      <span>Request a date <Arrow /></span>
    </a>
    <div className="class-image" data-reveal>
      {sculptMedia.video
        ? <Clip src={'/video/' + sculptMedia.video + '.mp4'} poster={poster} label={sculptMedia.alt}
            sound={sound} onSound={setSound} />
        : <img loading="lazy" src={poster} alt={sculptMedia.alt} />}
      <a href={links.sculptIG} target="_blank" rel="noopener noreferrer">@sculptwithkaitlyn <Arrow /></a>
    </div>
  </section>
}
