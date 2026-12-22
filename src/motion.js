import { useEffect, useRef, useState } from 'react'
import { countAt } from './numbers'

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Sections ease in once as they scroll into view. Elements opt in with data-reveal.
export function useReveal(profile) {
  useEffect(() => {
    const items = [...document.querySelectorAll('[data-reveal]')]
    if (still() || !('IntersectionObserver' in window)) {
      items.forEach(item => item.classList.add('in'))
      return
    }
    document.documentElement.classList.add('reveal-ready')
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('in')
        observer.unobserve(entry.target)
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0 })
    items.forEach(item => {
      // Anything already on screen (or above it, after an anchor jump) shows at once.
      if (item.getBoundingClientRect().top < window.innerHeight) item.classList.add('in')
      else observer.observe(item)
    })
    return () => {
      observer.disconnect()
      document.documentElement.classList.remove('reveal-ready')
    }
  }, [profile])
}

// Attach only clips that can play now. The play button works even before the
// visibility observer fires, and starts playback directly during the gesture.
function playClip(clip, src, sound, onBlocked) {
  if (clip.getAttribute('src') !== src) clip.src = src
  clip.muted = !sound
  clip.play().catch(error => {
    if (error.name !== 'AbortError') onBlocked()
  })
}

export function useClip(sound, src, onLeave) {
  const video = useRef(null)
  const leave = useRef(onLeave)
  const [paused, setPaused] = useState(true)
  useEffect(() => { leave.current = onLeave })
  useEffect(() => {
    const clip = video.current
    if (!clip) return
    if (clip.hasAttribute('src') && clip.getAttribute('src') !== src) {
      clip.removeAttribute('src')
      clip.load()
      leave.current?.()
    }
    if (!('IntersectionObserver' in window)) return
    // Start at 40% visibility, stop on leaving, even after a manual play.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.38) {
        if (clip.paused && !still() && !document.querySelector('dialog.viewer[open]')) {
          playClip(clip, src, false, () => setPaused(true))
        }
      } else {
        clip.pause()
        leave.current?.()
      }
    }, { threshold: [0, 0.4] })
    observer.observe(clip)
    return () => {
      observer.disconnect()
      clip.pause()
    }
  }, [src])
  useEffect(() => {
    if (video.current) video.current.muted = !sound
  }, [sound])
  const events = {
    onPlay: () => setPaused(false),
    onPause: () => setPaused(true),
    onError: () => setPaused(true),
  }
  const play = audible => playClip(video.current, src, audible, () => {
    setPaused(true)
    leave.current?.()
  })
  return { video, paused, events, play }
}

// A number that counts up from zero the first time it scrolls into view.
export function useCountUp(text) {
  const ref = useRef(null)
  const [shown, setShown] = useState(() =>
    typeof window !== 'undefined' && 'IntersectionObserver' in window && !still() ? countAt(text, 0) : text)
  useEffect(() => {
    const el = ref.current
    if (!el || still() || !('IntersectionObserver' in window)) return
    let frame = 0
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      const begin = performance.now()
      const step = now => {
        const progress = Math.min(1, (now - begin) / 1600)
        setShown(countAt(text, progress))
        if (progress < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }, { threshold: 0.6 })
    observer.observe(el)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [text])
  return [ref, shown]
}
