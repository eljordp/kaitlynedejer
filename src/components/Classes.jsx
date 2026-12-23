import { useContext, useEffect, useState } from 'react'
import { Arrow, Calendar, Pin } from './Icons'
import { links, studios } from '../content'
import { Preview, ExternalLink } from '../media'
import { mediaImage, mediaVideo } from '../media-url'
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
    <ExternalLink className="session" href={href}>
      <time dateTime={item.start}>{date.format(start)}<small>{time.format(start)}</small></time>
      <span>{name}<small>{item.minutes} min</small></span>
      <span className="reserve">{label} <Arrow /></span>
      {item.bookingUrl ? item.location && <small className="opens">{item.location}</small>
        : <small className="opens">{place.name} · {place.city}</small>}
      {item.note && <small className="opens">{item.note}</small>}
      {upcoming && opens && <small className="opens">Booking opens {shortDate.format(opens)} at {time.format(opens)} PT</small>}
    </ExternalLink>
  </li>
}

// The list starts with the next eight; the button shows the rest.
const initialRows = 8

function Schedule({ schedule, copy }) {
  const preview = useContext(Preview)
  const [live, setSchedule] = useState({ classes: null, missing: [] })
  const { classes = [], missing = [] } = preview ? (schedule ?? {}) : live
  const [showAll, setShowAll] = useState(false)
  useEffect(() => {
    if (!preview) return watchSchedule((classes, missing = []) => setSchedule({ classes, missing }))
  }, [preview])
  const shown = classes && !showAll ? classes.slice(0, initialRows) : classes

  return <div className="schedule">
    <div className="schedule-head"><h3>Upcoming classes</h3><span>Pacific time</span></div>
    <div className="listings" aria-live="polite" aria-busy={classes === null}>
      {classes === null ? <p className="status">Checking the studio schedules…</p>
        : classes.length ? <>
          <ul>{shown.map(item => <ClassRow key={item.id} item={item} />)}</ul>
          {classes.length > initialRows && <button type="button" className="more-dates" aria-expanded={showAll}
            onClick={() => setShowAll(open => !open)}>{showAll ? 'Show fewer dates' : 'Show all ' + classes.length + ' dates'}</button>}
        </>
        : <p className="status">Look for <strong>KK Edejer</strong> on The Mat’s schedule and <strong>Kaitlyn Edejer</strong> on The Pink Room’s for the latest dates.</p>}
      {classes !== null && missing.map(key => studios[key] && <p className="status" key={key}>
        {studios[key].name}’s classes didn’t load just now. <ExternalLink href={studios[key].site}>See {studios[key].name}’s calendar <Arrow /></ExternalLink>
      </p>)}
    </div>
    <div className="schedule-links">
      <span className="studio-links">
        <ExternalLink href={links.studio}>The Mat <Arrow /></ExternalLink>
        <ExternalLink href={links.pinkRoom}>The Pink Room <Arrow /></ExternalLink>
      </span>
      <details>
        <summary>First visit?</summary>
        <p>{copy.firstVisit} <ExternalLink href={copy.policiesUrl}>The Mat’s policies <Arrow/></ExternalLink></p>
      </details>
    </div>
  </div>
}

// A small silent loop with no buttons, for inside a link.
function Loop({ media }) {
  const { video, events } = useClip(false, mediaVideo(media.video, true))
  return <video ref={video} className="event-clip" poster={media.image ? mediaImage(media.image) : undefined}
    loop playsInline muted preload="none" aria-label={media.alt || undefined} aria-hidden={!media.alt} {...events} />
}

const placesList = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' })

export default function Classes({ copy, schedule }) {
  const [sound, setSound] = useState(false)
  const { eventMedia, sculptMedia } = copy
  const poster = sculptMedia.image ? mediaImage(sculptMedia.image) : undefined
  const places = placesList.format(copy.places)
  return <section id="sculpt" aria-labelledby="classes-title" className="class-section frame">
    <div className="class-text" data-reveal>
      <h2 id="classes-title">{copy.heading}</h2>
      <p>{copy.intro}</p>
      <div className="studios">
        <ExternalLink className="studio" href={copy.matUrl}><Pin/> {copy.matLabel} <Arrow /></ExternalLink>
        <ExternalLink className="studio" href={copy.pinkUrl}><Pin/> {copy.pinkLabel} <Arrow /></ExternalLink>
        <ExternalLink className="studio" href={copy.requestUrl}><Calendar/> {copy.requestPrefix} {copy.requestLabel} <Arrow /></ExternalLink>
      </div>
      <Schedule copy={copy} schedule={schedule} />
    </div>
    <ExternalLink className="event" data-reveal href={copy.requestUrl}>
      {eventMedia.video ? <Loop media={eventMedia} /> : eventMedia.image &&
        <img className="event-clip" src={mediaImage(eventMedia.image)} alt={eventMedia.alt} loading="lazy" />}
      <span>{copy.privateTitle}</span>
      <span>{copy.privateText}{places && <> {copy.placesIntro} {places}{!/[.!?]$/.test(places) && '.'}</>}</span>
      <span>{copy.requestLabel} <Arrow /></span>
    </ExternalLink>
    {(sculptMedia.video || poster) && <div className="class-image" data-reveal>
      {sculptMedia.video
        ? <Clip src={mediaVideo(sculptMedia.video)} poster={poster} label={sculptMedia.alt}
            sound={sound} onSound={setSound} />
        : <img loading="lazy" src={poster} alt={sculptMedia.alt} />}
      <ExternalLink href={copy.sculptIG}>{copy.handle} <Arrow /></ExternalLink>
    </div>}
  </section>
}
