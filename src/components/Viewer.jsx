import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Arrow, Play, Sound } from './Icons'
import { file, player } from '../player'
import { ExternalLink, Preview } from '../media'
import { mediaImage } from '../media-url'
import { formatViews } from '../editor-model'

// Full-screen player for her posts: swipe (or scroll) up for the next one, like her feed.
// Sound is on. Phones only allow sound when a touch starts the video, so the tap that opens
// it (watch() in player.js), the end of each swipe, and the arrow buttons all start the next
// video themselves. If a phone still blocks sound, the next tap anywhere turns it back on.
export default function Viewer({ feed, start, notes, onClose }) {
  const preview = useContext(Preview)
  const dialog = useRef(null)
  const reel = useRef(null)
  const resume = useRef([])
  const [active, setActive] = useState(start)
  const [sound, setSound] = useState(true)
  const [paused, setPaused] = useState(false)
  const [moved, setMoved] = useState(false)
  const [failed, setFailed] = useState(null)
  const wanted = useRef(true)
  const blocked = useRef(false)
  const touch = useRef(null)
  const settle = useRef(null)

  // Open: show the dialog at the tapped post, pause the page clips, and let Back close it.
  useLayoutEffect(() => {
    const box = dialog.current
    if (!box.open) {
      resume.current = [...document.querySelectorAll('.clip video, video.event-clip')].filter(v => !v.paused)
      resume.current.forEach(v => v.pause())
      box.showModal()
    }
    reel.current.scrollTop = start * reel.current.clientHeight
    if (!preview && !history.state?.kkViewer) history.pushState({ kkViewer: true }, '')
    const back = () => finish()
    if (!preview) window.addEventListener('popstate', back)
    const video = player()
    const onPlay = () => {
      setFailed(null)
      setPaused(false)
    }
    const onError = () => setFailed(video.getAttribute('src'))
    video.addEventListener('error', onError)
    const onPause = () => setPaused(true)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    let closed = false
    function finish() {
      if (closed) return
      closed = true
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
      video.removeEventListener('error', onError)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      // A new preview may remove this post while it is playing. Do not leave
      // a detached player running, or stop a new viewer that reused the video.
      if (!closed) queueMicrotask(() => {
        if (box.isConnected || !box.contains(video)) return
        video.pause()
        video.removeAttribute('src')
        video.load()
        resume.current.filter(v => v.isConnected).forEach(v => v.play().catch(() => {}))
      })
    }
  }, [start, onClose, preview])

  // An arrow key can move away from the focused slide. Keep subsequent keys
  // in the modal without scrolling back to the old control.
  useLayoutEffect(() => {
    if (document.activeElement === document.body) {
      reel.current.children[active]?.querySelector('.viewer-toggle')?.focus({ preventScroll: true })
    }
  }, [active])

  // The slide that fills the screen is the one that plays.
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const slides = [...reel.current.children]
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) setActive(slides.indexOf(entry.target))
      }
    }, { root: reel.current, threshold: 0.6 })
    slides.forEach(slide => observer.observe(slide))
    return () => observer.disconnect()
  }, [])

  // Put the shared video in a slide and play it, with sound unless muted on purpose.
  const load = useCallback(index => {
    const video = player()
    const stage = reel.current.children[index]?.querySelector('.stage')
    if (!stage) return
    const src = file(feed[index])
    if (video.parentNode !== stage) {
      // Two separate posts may intentionally reuse the same clip.
      if (video.isConnected && video.getAttribute('src') === src && video.readyState) video.currentTime = 0
      stage.querySelector('img').after(video) // above the cover, under the text
    }
    if (video.getAttribute('src') === src && !video.paused && video.muted === !wanted.current) return
    if (video.getAttribute('src') !== src || video.error) video.src = src
    video.muted = !wanted.current
    video.play().catch(error => {
      if (video.getAttribute('src') !== src || error.name === 'AbortError') return
      if (video.error || error.name === 'NotSupportedError') {
        setFailed(src)
        return
      }
      // The phone blocked sound: keep playing silently until the next tap brings it back.
      if (!wanted.current) {
        setPaused(true)
        return
      }
      blocked.current = true
      wanted.current = false
      video.muted = true
      setSound(false)
      video.play().catch(() => {
        if (video.getAttribute('src') === src) setPaused(true)
      })
    })
  }, [feed])
  useEffect(() => { load(active) }, [active, load])

  // A short swipe can snap back to its starting slide. If our touch-end
  // prediction was wrong, return the player to the actual visible post.
  useEffect(() => () => clearTimeout(settle.current), [])
  function reconcile() {
    clearTimeout(settle.current)
    settle.current = setTimeout(() => {
      const box = reel.current
      if (!box?.clientHeight || touch.current) return
      const index = Math.min(feed.length - 1, Math.max(0, Math.round(box.scrollTop / box.clientHeight)))
      setActive(index)
      if (index !== start) setMoved(true)
      if (!box.children[index].contains(player())) load(index)
    }, 180)
  }

  const setWanted = on => {
    wanted.current = on
    blocked.current = false
    setSound(on)
    if (on) load(active)
    else player().muted = true
  }

  const close = () => (!preview && history.state?.kkViewer ? history.back() : dialog.current.finish())
  const go = step => {
    const box = reel.current
    const target = Math.min(feed.length - 1, Math.max(0, active + step))
    box.scrollTo({ top: target * box.clientHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    load(target) // inside the click or key press, so sound is allowed
  }
  const toggle = () => {
    if (blocked.current) return setWanted(true)
    if (player().paused || player().error) load(active)
    else player().pause()
  }

  return <dialog ref={dialog} className="viewer" aria-label="Her most viewed posts"
    onCancel={event => { event.preventDefault(); close() }}
    onKeyDown={event => {
      if (['ArrowDown', 'PageDown', 'j'].includes(event.key)) { event.preventDefault(); go(1) }
      if (['ArrowUp', 'PageUp', 'k'].includes(event.key)) { event.preventDefault(); go(-1) }
      if (event.key === ' ' && event.target === event.currentTarget) { event.preventDefault(); toggle() }
      if (event.key === 'm') setWanted(!sound)
    }}>
    <div className="reel" ref={reel} onScroll={reconcile}
      onTouchCancel={() => { touch.current = null; reconcile() }}
      onTouchStart={event => {
        const box = reel.current
        touch.current = { y: event.touches[0].clientY, from: Math.round(box.scrollTop / box.clientHeight) }
      }}
      onTouchEnd={event => {
        // A swipe that ends here lands on the next post: start it now, while the finger is up.
        // Count from the post the swipe started on: the page may already show the next one.
        const begin = touch.current
        touch.current = null
        if (!begin) return
        const distance = begin.y - event.changedTouches[0].clientY
        if (Math.abs(distance) < 30) return
        if (blocked.current) {
          blocked.current = false
          wanted.current = true
          setSound(true)
        }
        reconcile()
        load(Math.min(feed.length - 1, Math.max(0, begin.from + Math.sign(distance))))
      }}>
      {feed.map((item, index) => <section key={item.id} className="slide" aria-label={item.title} inert={index !== active}>
        <div className={'stage' + (failed === file(item) ? ' failed' : '')}>
          <img src={mediaImage(item.image)} alt="" loading={Math.abs(index - start) < 2 ? 'eager' : 'lazy'} />
          {index === active && <button className="viewer-toggle" type="button" onClick={toggle}
            aria-label={failed === file(item) ? 'Retry video' : paused ? 'Play video' : 'Pause video'}>
            {paused && failed !== file(item) && <span className="paused" aria-hidden="true"><Play /></span>}
          </button>}
          <div className="info">
            {index === start && !moved && !paused && failed !== file(item) && index < feed.length - 1 && (notes.swipe || notes.scroll) &&
              <p className="scribble swipe" aria-hidden="true">
                <svg viewBox="0 0 24 40" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 37C10 26 13 14 12 4"/><path d="M5 11l7-8 7 8"/>
                </svg>
                <span className="touch">{notes.swipe}</span><span className="mouse">{notes.scroll}</span>
              </p>}
            <span className="views">{formatViews(item.views)} views</span>
            <h3>{item.title}</h3>
            <small>{item.label}</small>
            {failed === file(item) && <small role="status">This video couldn’t play here.</small>}
            <ExternalLink href={item.url} onClick={() => { if (!preview) player().pause() }}>Watch on {item.platform} <Arrow /></ExternalLink>
          </div>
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
    {feed.length > 1 && <div className="viewer-nav">
      <button type="button" aria-label="Previous post" disabled={active === 0} onClick={() => go(-1)}><Arrow dir="n" /></button>
      <button type="button" aria-label="Next post" disabled={active === feed.length - 1} onClick={() => go(1)}><Arrow dir="s" /></button>
    </div>}
  </dialog>
}
