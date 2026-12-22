import { useClip } from '../motion'
import { Play, Sound } from './Icons'

// One clip: silent loop while on screen, tap the button for sound.
// If the phone blocks autoplay (low power mode, reduced motion), a play button shows instead.
export default function Clip({ src, poster, label, sound, onSound, onOpen, className = '' }) {
  const { video, paused, events, play } = useClip(sound, src, () => { if (sound) onSound?.(false) })
  return <div className={'clip ' + className}>
    <video ref={video} poster={poster} loop playsInline muted preload="none"
      aria-label={label} {...events} />
    {onOpen && <button type="button" className="clip-open" aria-label={'Watch full screen: ' + label} onClick={onOpen} />}
    {paused && <button type="button" className="clip-play" aria-label={'Play ' + label}
      onClick={() => play(sound)}><Play /></button>}
    {onSound && <button type="button" className="clip-sound" aria-pressed={sound}
      aria-label={(sound ? 'Mute ' : 'Turn on sound: ') + label}
      onClick={() => {
        if (!sound) play(true)
        onSound(!sound)
      }}><Sound on={sound} /></button>}
  </div>
}
