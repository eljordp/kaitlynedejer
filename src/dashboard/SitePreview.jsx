import { useEffect, useRef, useState } from 'react'
import { publicProfile } from '../site-profile'
import { publicClasses } from '../merge-classes'
import { Icon } from './Controls'

export default function SitePreview({ settings, account, onClose }) {
  const ref = useRef(null)
  const [phone, setPhone] = useState(() => window.innerWidth < 750)
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight - 72 })
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const observer = new ResizeObserver(([{ contentRect }]) => setSize(contentRect))
    observer.observe(dialog.lastElementChild)
    return () => {
      observer.disconnect()
      dialog.close()
    }
  }, [])

  function load(event) {
    event.target.contentWindow.postMessage({
      type: 'kaitlyn-preview',
      profile: publicProfile(settings),
      schedule: { classes: publicClasses(account.classes, settings), missing: account.missing },
    }, location.origin)
  }

  const width = phone ? Math.min(390, size.width) : Math.max(1200, size.width)
  const scale = Math.min(1, size.width / width) || 1
  return <dialog ref={ref} className="db-preview" aria-label="Website preview" onCancel={onClose}>
    <div className="db-between">
      <div className="db-actions">
        <button className="db-light" aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button>
        <button className="db-light" aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button>
      </div>
      <small>Preview only · Links and sending are off</small>
      <button className="db-text" onClick={onClose}><Icon name="close" />Close</button>
    </div>
    <div className="db-canvas">
      <iframe title="Website preview" src="/?editor-preview" onLoad={load}
        style={{ width, height: size.height / scale, transform: 'scale(' + scale + ')' }} />
    </div>
  </dialog>
}
