import { useState } from 'react'
import logos from '../partner-logos.webp'

// Each row of the transparent sprite is 200 × 64 at 3x. Use the actual ink
// width to space wide wordmarks and compact symbols evenly in any saved order.
const marks = new Map([
  ['burtsbees', 152], ['clorox', 84], ['herbalessences', 58], ['hanes', 60],
  ['walmart', 142], ['wayfair', 138], ['kipling', 106], ['jcpenney', 128],
  ['dutchbros', 150], ['theraflu', 105], ['potterybarn', 192], ['nike', 100],
  ['lululemon', 48], ['skims', 118], ['keurig', 120], ['jollibee', 140],
  ['vitaminwater', 160], ['sixflags', 122],
].map(([key, width], row) => [key, { width: (width + 4) / 32 + 'em', '--row': row }]))

function Partner({ name, repeat, fallback }) {
  const mark = marks.get(name.toLowerCase().replace(/[\s.'’‘-]/g, ''))
  if (!mark || fallback) return <span aria-hidden={repeat}>{name}</span>
  return <span className="partner-logo" style={mark} role="img" aria-label={name} aria-hidden={repeat} />
}

export default function PartnerStrip({ names, label }) {
  const [fallback, setFallback] = useState(false)
  const scrolls = names.length >= 6
  return <div className="partners">
    <div className="frame" data-reveal>
      <span>{label}</span>
      <div className={'wordmarks' + (scrolls ? '' : ' short')}>
        {/* Match the mask's CORS mode so this error fallback reuses its request. */}
        <img hidden alt="" crossOrigin="anonymous" src={logos} onError={() => setFallback(true)} />
        <div className="track">
          {names.map((name, i) => <Partner key={i} name={name} fallback={fallback} />)}
          {scrolls && names.map((name, i) => <Partner key={'repeat-' + i} name={name} fallback={fallback} repeat />)}
        </div>
      </div>
    </div>
  </div>
}
