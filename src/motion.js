import { useEffect, useRef, useState } from 'react'

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Sections ease in once as they scroll into view. Elements opt in with data-reveal.
export function useReveal() {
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
    return () => observer.disconnect()
  }, [])
}

// A silent looping clip that plays only while it is on screen. Sound only after a tap.
export function useClip(sound, onLeave) {
  const video = useRef(null)
  const leave = useRef(onLeave)
  const [paused, setPaused] = useState(true)
  useEffect(() => { leave.current = onLeave })
  useEffect(() => {
    const clip = video.current
    if (!clip) return
    clip.muted = true
    // Watch both edges: 40% in view starts it, and leaving the screen always stops it,
    // even if a sound tap started it while it was only partly in view.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.38) {
        if (!still()) clip.play().catch(() => setPaused(true))
      } else {
        clip.pause()
        leave.current?.() // sound goes off once the clip is scrolled away
      }
    }, { threshold: [0, 0.4] })
    observer.observe(clip)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const clip = video.current
    if (!clip) return
    clip.muted = !sound
    if (sound) clip.play().catch(() => {})
  }, [sound])
  const events = {
    onPlay: () => setPaused(false),
    onPause: () => setPaused(true),
  }
  return { video, paused, events }
}
