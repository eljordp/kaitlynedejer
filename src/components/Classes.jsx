import { useEffect, useState } from 'react'
import { Arrow, Calendar, Pin } from './Icons'
import { eventMedia, links, sculptMedia, studios } from '../content'
import Clip from './Clip'
import { useClip } from '../motion'
import { watchSchedule } from '../site-schedule'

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
  const place = studios[item.studio] ?? studios.mat
  const target = upcoming || full
    ? '/schedule/daily/48541?activeDate=' + day.format(start) + '&instructors=' + place.instructor + '&locations=48717'
    : '/classes/' + (item.classId ?? item.id) + '/reserve'
  const href = item.bookingUrl || place.site + '?_mt=' + encodeURIComponent(target)
  const label = item.bookingUrl ? 'View event' : full ? 'Full' : upcoming ? 'View class' : item.status === 'waitlist' ? 'Join waitlist' : 'Reserve'
  const name = !item.bookingUrl && item.name === item.name.toUpperCase()
    ? item.name.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : item.name
  return <li>
    <a className="session" href={href}
      target="_blank" rel="noopener noreferrer">
      <time dateTime={item.start}>{date.format(start)}<small>{time.format(start)}</small></time>
      <span>{name}<small>{item.minutes} min</small></span>
      <span className="reserve">{label} <Arrow /></span>
      {item.bookingUrl ? item.location && <small className="opens">{item.location}</small>
        : <small className="opens">{place.name} · {place.city}</small>}
      {item.note && <small className="opens">{item.note}</small>}
      {upcoming && opens && <small className="opens">Booking opens {shortDate.format(opens)} at {time.format(opens)} PT</small>}
    </a>
  </li>
}

// The list starts with the next eight; the button shows the rest.
const preview = 8

function Schedule() {
  const [{ classes, missing }, setSchedule] = useState({ classes: null, missing: [] })
  const [showAll, setShowAll] = useState(false)
  useEffect(() => watchSchedule((classes, missing = []) => setSchedule({ classes, missing })), [])
  const shown = classes && !showAll ? classes.slice(0, preview) : classes

  return <div className="schedule">
    <div className="schedule-head"><h3>Upcoming classes</h3><span>Pacific time</span></div>
    <div className="listings" aria-live="polite" aria-busy={classes === null}>
      {classes === null ? <p className="status">Checking the studio schedules…</p>
        : classes.length ? <>
          <ul>{shown.map(item => <ClassRow key={item.id} item={item} />)}</ul>
          {classes.length > preview && <button type="button" className="more-dates" aria-expanded={showAll}
            onClick={() => setShowAll(open => !open)}>{showAll ? 'Show fewer dates' : 'Show all ' + classes.length + ' dates'}</button>}
        </>
        : <p className="status">Look for <strong>KK Edejer</strong> on The Mat’s schedule and <strong>Kaitlyn Edejer</strong> on The Pink Room’s for the latest dates.</p>}
      {classes !== null && missing.map(key => studios[key] && <p className="status" key={key}>
        {studios[key].name}’s classes didn’t load just now. <a href={studios[key].site} target="_blank" rel="noopener noreferrer">See {studios[key].name}’s calendar <Arrow /></a>
      </p>)}
    </div>
    <div className="schedule-links">
      <span className="studio-links">
        <a href={links.studio} target="_blank" rel="noopener noreferrer">The Mat <Arrow /></a>
        <a href={links.pinkRoom} target="_blank" rel="noopener noreferrer">The Pink Room <Arrow /></a>
      </span>
      <details>
        <summary>First visit?</summary>
        <p>Create your studio account before class and arrive 10–15 minutes early. Bring water and a towel to cover your mat. Your first mat rental at The Mat is free. <a href={links.policies} target="_blank" rel="noopener noreferrer">The Mat’s policies <Arrow/></a></p>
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
      <p>From taking to teaching! My Yoga Sculpt classes bring sweaty movement you’ll love, feel-good energy &amp; a little healing. Find me at The Mat in Vallejo as <strong>KK Edejer</strong> and at The Pink Room in Vacaville. For a slower pace, I also teach Restorative Yoga at The Pink Room.</p>
      <div className="studios">
        <a className="studio" href={links.directions} target="_blank" rel="noopener noreferrer"><Pin/> The Mat · 8332 Bennington Ct, Vallejo, CA <Arrow /></a>
        <a className="studio" href={links.pinkDirections} target="_blank" rel="noopener noreferrer"><Pin/> The Pink Room · 104 Browns Valley Pkwy, Vacaville, CA <Arrow /></a>
        <a className="studio" href={links.events} target="_blank" rel="noopener noreferrer"><Calendar/> Private class? Request a date <Arrow /></a>
      </div>
      <Schedule />
    </div>
    <a className="event" data-reveal href={links.events} target="_blank" rel="noopener noreferrer">
      <Loop media={eventMedia} />
      <span>Private Sculpt classes</span>
      <span>Customizable to your event, and perfect for groups, celebrations and wellness events. I’ve taught Sculpt at Six Flags Discovery Kingdom, Erosion in St. Helena (twice!), The Hot Spot, Ninth Street Park and PhotoEuphoria in Benicia, One Lake in Fairfield, Pink Door in Vacaville, Sweetheart Sips in Napa, and parks in San Francisco and Walnut Creek.</span>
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
