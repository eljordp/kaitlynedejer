import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Arrow, Play, Sound } from './Icons'
import { file, player } from '../player'

// Full-screen player for her posts: swipe (or scroll) up for the next one, like her feed.
// Sound is on. Phones only allow sound when a touch starts the video, so the tap that opens
// it (watch() in player.js), the end of each swipe, and the arrow buttons all start the next
// video themselves. If a phone still blocks sound, the next tap anywhere turns it back on.
export default function Viewer({ feed, start, onClose }) {
  const dialog = useRef(null)
  const reel = useRef(null)
  const resume = useRef([])
  const [active, setActive] = useState(start)
  const [sound, setSound] = useState(true)
  const [paused, setPaused] = useState(false)
  const [moved, setMoved] = useState(false)
  const wanted = useRef(true)
  const blocked = useRef(false)
  const touch = useRef(null)

  // Open: show the dialog at the tapped post, pause the page clips, and let Back close it.
  useLayoutEffect(() => {
    const box = dialog.current
    resume.current = [...document.querySelectorAll('.clip video')].filter(v => !v.paused)
    resume.current.forEach(v => v.pause())
    if (!box.open) box.showModal()
    reel.current.scrollTop = start * reel.current.clientHeight
    if (!history.state?.kkViewer) history.pushState({ kkViewer: true }, '')
    const back = () => finish()
    window.addEventListener('popstate', back)
    const video = player()
    const onPlay = () => setPaused(false)
    const onPause = () => setPaused(true)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    function finish() {
      window.removeEventListener('popstate', back)
      video.pause()
      video.removeAttribute('src')
      video.load()
      if (box.open) box.close()
      resume.current.forEach(v => v.play().catch(() => {}))
      onClose()
    }
    box.finish = finish
    return () => {
      window.removeEventListener('popstate', back)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
    }
  }, [start, onClose])

  // The slide that fills the screen is the one that plays.
  useEffect(() => {
    const slides = [...reel.current.children]
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActive(slides.indexOf(entry.target))
      }
    }, { root: reel.current, threshold: 0.6 })
    slides.forEach(slide => observer.observe(slide))
    return () => observer.disconnect()
  }, [])

  // Put the shared video in a slide and play it, with sound unless muted on purpose.
  function load(index) {
    const video = player()
    const stage = reel.current.children[index]?.querySelector('.stage')
    if (!stage) return
    if (video.parentNode !== stage) stage.querySelector('img').after(video) // above the cover, under the text
    const src = file(feed[index])
    if (video.src.endsWith(src) && !video.paused && video.muted === !wanted.current) return // already right
    if (!video.src.endsWith(src)) video.src = src
    video.muted = !wanted.current
    video.play().catch(() => {
      // The phone blocked sound: keep playing silently until the next tap brings it back.
      blocked.current = true
      video.muted = true
      setSound(false)
      video.play().catch(() => setPaused(true))
    })
  }
  useEffect(() => { load(active) }, [active]) // eslint-disable-line react-hooks/exhaustive-deps

  function unblock() {
    if (!blocked.current) return false
    blocked.current = false
    wanted.current = true
    setSound(true)
    const video = player()
    video.muted = false
    video.play().catch(() => {})
    return true
  }

  useEffect(() => { player().muted = !sound }, [sound])
  const setWanted = on => { wanted.current = on; blocked.current = false; setSound(on); if (on) player().play().catch(() => {}) }

  const close = () => (history.state?.kkViewer ? history.back() : dialog.current.finish())
  const go = step => {
    const box = reel.current
    const target = Math.min(feed.length - 1, Math.max(0, active + step))
    box.scrollTo({ top: target * box.clientHeight, behavior: 'smooth' })
    load(target) // inside the click or key press, so sound is allowed
  }
  const toggle = () => {
    if (unblock()) return
    const video = player()
    if (video.paused) video.play().catch(() => {})
    else video.pause()
  }

  return <dialog ref={dialog} className="viewer" aria-label="Her most viewed posts"
    onCancel={event => { event.preventDefault(); close() }}
    onKeyDown={event => {
      if (['ArrowDown', 'PageDown', 'j'].includes(event.key)) { event.preventDefault(); go(1) }
      if (['ArrowUp', 'PageUp', 'k'].includes(event.key)) { event.preventDefault(); go(-1) }
      if (event.key === 'm') setWanted(!sound)
    }}>
    <div className="reel" ref={reel} onScroll={() => { if (!moved && active !== start) setMoved(true) }}
      onTouchStart={event => {
        const box = reel.current
        touch.current = { y: event.touches[0].clientY, from: Math.round(box.scrollTop / box.clientHeight) }
      }}
      onTouchEnd={event => {
        // A swipe that ends here lands on the next post: start it now, while the finger is up.
        // Count from the post the swipe started on: the page may already show the next one.
        const begin = touch.current
        touch.current = null
        if (unblock() || !begin) return
        const distance = begin.y - event.changedTouches[0].clientY
        if (Math.abs(distance) < 30) return
        load(Math.min(feed.length - 1, Math.max(0, begin.from + Math.sign(distance))))
      }}>
      {feed.map((item, index) => <section key={item.video} className="slide" aria-label={item.title}>
        <div className="stage" onClick={toggle}>
          <img src={'/img/' + item.image + '.jpg'} alt="" loading={Math.abs(index - start) < 2 ? 'eager' : 'lazy'} />
          {index === active && paused && <span className="paused" aria-hidden="true"><Play /></span>}
          <div className="info">
            <span className="views">{item.views} views</span>
            <h3>{item.title}</h3>
            <small>{item.label}</small>
            <a href={item.url} target="_blank" rel="noopener noreferrer" onClick={event => {
              event.stopPropagation()
              player().pause()
            }}>Watch on {item.url.includes('instagram') ? 'Instagram' : 'TikTok'} <Arrow /></a>
          </div>
          {index === start && !moved && index < feed.length - 1 &&
            <p className="scribble swipe" aria-hidden="true">
              <svg viewBox="0 0 24 40" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 37C10 26 13 14 12 4"/><path d="M5 11l7-8 7 8"/>
              </svg>
              <span className="touch">swipe up for more</span><span className="mouse">scroll for more</span>
            </p>}
        </div>
      </section>)}
    </div>
    <div className="viewer-bar">
      <span className="count">{active + 1} / {feed.length}</span>
      <button type="button" aria-pressed={sound} aria-label={sound ? 'Mute' : 'Turn on sound'} onClick={() => setWanted(!sound)}>
        <Sound on={sound} />
      </button>
      <button type="button" className="viewer-close" aria-label="Close" onClick={close}>×</button>
    </div>
    <div className="viewer-nav">
      <button type="button" aria-label="Previous post" disabled={active === 0} onClick={() => go(-1)}><Arrow dir="n" /></button>
      <button type="button" aria-label="Next post" disabled={active === feed.length - 1} onClick={() => go(1)}><Arrow dir="s" /></button>
    </div>
  </dialog>
}
