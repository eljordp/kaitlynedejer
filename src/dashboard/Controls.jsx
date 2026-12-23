import { useEffect, useRef } from 'react'
import { Calendar } from '../components/Icons'

const paths = {
  media: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  'brand work': 'M3 7h18v13H3zM8 7V4h8v3M3 12h18M12 11v3',
  'site text': 'M4 8V4h16v4M12 4v16m-4 0h8',
  'colors & layout': 'M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1-.9-1.4-.9-2.3 0-1 .8-1.6 1.7-1.6H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5ZM6.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M9 7.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0M14 7.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  profile: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  links: 'M10 14l4-4m-2-4 2-2a4.25 4.25 0 0 1 6 6l-4 4a4.25 4.25 0 0 1-5 1m1 3-2 2a4.25 4.25 0 0 1-6-6l4-4a4.25 4.25 0 0 1 5-1',
  inquiries: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM3 6l9 7 9-7',
  logout: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  refresh: 'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
  close: 'M5 5l14 14M19 5 5 19',
  add: 'M5 12h14M12 5v14',
  edit: 'M4 15 16 3l5 5L9 20l-6 1Zm9-9 5 5',
  up: 'M12 20V4M5 11l7-7 7 7',
  down: 'M12 4v16M5 13l7 7 7-7',
  check: 'm4 13 5 5L20 6',
  expand: 'm6 9 6 6 6-6',
}

export function Icon({ name }) {
  if (name === 'classes') return <Calendar />
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}

export function Heading({ title, children }) {
  return <div className="db-heading">
    <h1>{title}</h1>
    <p>{children}</p>
  </div>
}

export function Editor({ title, onClose, onApply, onRemove, children, action = 'Apply changes' }) {
  const ref = useRef(null)
  const changed = useRef(false)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const warn = event => {
      if (changed.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      dialog.close()
    }
  }, [])

  function cancel() {
    if (!changed.current || window.confirm('Discard your edits to this item?')) onClose()
  }
  return <dialog ref={ref} aria-labelledby="db-editor-title" onCancel={event => {
    event.preventDefault()
    cancel()
  }}>
    <form onSubmit={event => {
      event.preventDefault()
      onApply(new FormData(event.currentTarget))
    }} onInput={() => { changed.current = true }}>
      <div className="db-between">
        <h2 id="db-editor-title">{title}</h2>
        <button className="db-icon" aria-label="Close editor" type="button" onClick={cancel}><Icon name="close" /></button>
      </div>
      {children}
      <small>Apply your edits, then publish from the dashboard when ready.</small>
      <div className="db-editor-actions">
        {onRemove && <button className="db-remove" type="button" onClick={() => {
          if (window.confirm('Remove this item from your draft?')) onRemove()
        }}>Remove</button>}
        <button type="button" className="db-light" onClick={cancel}>Cancel</button>
        <button className="db-primary" type="submit">{action}</button>
      </div>
    </form>
  </dialog>
}
