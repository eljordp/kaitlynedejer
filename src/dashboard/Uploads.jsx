import { useEffect, useId, useRef, useState } from 'react'
import { mediaImage, mediaVideo } from '../media-url.js'
import { formats } from '../upload-model.js'
import { Icon } from './Controls'
import { useUploads } from './useUploads'
import './uploads.css'

function accept(kind) {
  const types = formats[kind]
  return [...new Set(Object.values(types)), ...Object.keys(types).map(ext => '.' + ext)].join(',')
}
const hints = {
  image: 'JPG, PNG, WebP, HEIC/HEIF · ≤ 30 MB',
  video: 'MOV or MP4 · 90 sec · 250 MB max',
}

function UploadButton({ kind, onStart }) {
  const input = useRef(null)
  const { add } = useUploads()
  return <>
    <input type="file" ref={input} hidden accept={accept(kind)}
      onInput={event => event.stopPropagation()} onChange={event => {
        const file = event.target.files[0]
        event.target.value = ''
        if (!file) return
        const id = add(file, kind)
        onStart?.(id)
      }} />
    <button type="button" className="db-light" title={hints[kind]} onClick={() => input.current.click()}>
      <Icon name="add" />Upload {kind === 'image' ? 'photo' : 'video'}
    </button>
  </>
}

function pending(item) {
  return ['uploading', 'processing', 'queued'].includes(item.status)
}

function statusText(item, inHistory) {
  switch (item.status) {
    case 'uploading': return 'Uploading'
    case 'queued': return 'Waiting to process'
    case 'processing': return 'Processing ' + (item.kind === 'video' ? 'video' : 'photo') + '…'
    case 'failed': return 'Upload failed'
    case 'cancelled': return 'Cancelled'
    case 'ready':
      if (!inHistory) return 'Ready · Select below'
      return item.kind === 'video' ? 'Ready · Video' : 'Ready · Photo'
  }
}

// Native img requests cannot attach the session-bound library grant. Load
// only nearby rows, sharing their JPEGs between the library and pickers.
export function Thumbnail({ id, alt = '', style }) {
  const ref = useRef(null)
  const { thumbnail, items } = useUploads()
  const ready = items.some(item => item.id === id && item.status === 'ready')
  useEffect(() => {
    if (!ready) return
    const image = ref.current
    let observer, url, disposed = false
    async function load() {
      observer?.disconnect()
      const blob = await thumbnail(id)
      if (!disposed && blob) {
        url = URL.createObjectURL(blob)
        image.src = url
      }
    }
    if (typeof IntersectionObserver === 'undefined') void load()
    else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) void load()
      }, { rootMargin: '250px' })
      observer.observe(image)
    }
    return () => {
      disposed = true
      observer?.disconnect()
      image.removeAttribute('src')
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, ready, thumbnail])
  return <img ref={ref} alt={alt} style={style} />
}

function UploadRow({ item, preview }) {
  const { cancel, retry } = useUploads()
  const ready = item.status === 'ready'
  const busy = pending(item)
  const transferring = item.status === 'uploading'
  return <li className="ce-upload-row">
    {ready ? <Thumbnail id={item.id} /> :
      <div className="ce-upload-icon"><Icon name={busy ? 'up' : 'close'} /></div>}
    <div className="ce-upload-info">
      <strong title={item.name}>{item.name}</strong>
      <small className={ready ? 'ce-upload-ready' : ''}>
        <span aria-live="polite">{statusText(item, !!preview)}</span>
        {transferring && ' · ' + Math.round(item.progress || 0) + '%'}
      </small>
      {busy && <progress max="100" value={transferring ? item.progress || 0 : undefined}
        aria-label={statusText(item) + ' ' + item.name} />}
    </div>
    {busy && <button type="button" className="db-text ce-cancel-upload" aria-label={'Cancel upload ' + item.name}
      onClick={() => cancel(item.id)}>Cancel upload</button>}
    {!busy && !ready && item.canRetry &&
      <button type="button" className="db-text" aria-label={'Retry ' + item.name} onClick={() => retry(item.id)}>Retry</button>}
    {ready && preview &&
      <button type="button" className="db-text" aria-label={'Preview ' + item.name} onClick={() => preview(item)}>Preview</button>}
    {item.error && <small role="alert">{item.error}</small>}
  </li>
}

function LibraryState() {
  const { loading, error, refresh } = useUploads()
  if (error) return <div className="db-between">
    <small role="alert">{error}</small>
    <button className="db-text" type="button" disabled={loading} onClick={() => refresh()}>Reload uploads</button>
  </div>
  if (loading) return <small role="status">Loading uploads…</small>
  return null
}

function Preview({ item, close }) {
  const ref = useRef(null)
  const title = useId()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="ce-upload-preview" ref={ref} aria-labelledby={title} onCancel={close}>
    <div className="db-between">
      <h3 id={title}>{item.name}</h3>
      <button className="db-icon" type="button" aria-label="Close preview" onClick={close}><Icon name="close" /></button>
    </div>
    {failed ? <small role="alert">Couldn’t open this preview. Refresh your uploads and try again.</small>
      : item.kind === 'video'
        ? <video playsInline controls src={mediaVideo(item.id)} poster={mediaImage(item.id)}
          aria-label={item.name} onError={() => setFailed(true)} />
        : <img src={mediaImage(item.id)} alt={item.name} onError={() => setFailed(true)} />}
    {item.width && item.height && <small>{item.width} × {item.height} px
      {item.duration > 0 && ' · ' + Math.round(item.duration) + ' seconds'}</small>}
  </dialog>
}

export function UploadHistory() {
  const { available, items, error, loading, refresh } = useUploads()
  const [all, setAll] = useState(false)
  const [preview, setPreview] = useState(null)
  if (!available && !loading && !error) return null
  const visible = all ? items : items.filter((item, i) => i < 3 || pending(item))
  return <section className="db-card ce-uploads" aria-label="Your uploads">
    <div className="db-between">
      <h2>Your uploads</h2>
      <button type="button" className="db-icon" aria-label="Refresh uploads" disabled={loading}
        onClick={() => refresh()}><Icon name="refresh" /></button>
    </div>
    <p>Upload once, then choose the file anywhere. Only published selections appear on your site.</p>
    {available && <div className="ce-upload-actions">
      <UploadButton kind="image" />
      <UploadButton kind="video" />
    </div>}
    <LibraryState />
    {visible.length > 0 && <ul aria-label="Upload history">{visible.map(item =>
      <UploadRow key={item.localId || item.id} item={item} preview={setPreview} />)}</ul>}
    {(all || visible.length < items.length) &&
      <button type="button" className="db-text" onClick={() => setAll(!all)}>
        {all ? 'Show fewer' : 'Show all ' + items.length + ' uploads'}
      </button>}
    {preview && <Preview item={preview} close={() => setPreview(null)} />}
  </section>
}

// Only load the full clip on request. The video and its generated cover remain
// usable even when Safari can't extract a frame from the current source.
function FramePicker({ video, onStart }) {
  const element = useRef(null)
  const { add } = useUploads()
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  function capture() {
    const clip = element.current
    const fail = () => {
      setSaving(false)
      setError('Couldn’t save that frame. Try another frame, use the video cover or upload a photo.')
    }
    clip.pause()
    if (clip.seeking || clip.readyState < 2) return fail()
    setSaving(true)
    setError('')
    try {
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 1600 / Math.max(clip.videoWidth, clip.videoHeight))
      canvas.width = Math.round(clip.videoWidth * scale)
      canvas.height = Math.round(clip.videoHeight * scale)
      canvas.getContext('2d').drawImage(clip, 0, 0, canvas.width, canvas.height)
      const name = 'Frame at ' + clip.currentTime.toFixed(2) + 's.jpg'
      canvas.toBlob(blob => {
        if (element.current !== clip) return
        if (!blob) return fail()
        setSaving(false)
        onStart(add(new File([blob], name, { type: 'image/jpeg' }), 'image'))
      }, 'image/jpeg', 0.92)
    } catch {
      fail()
    }
  }
  return <div className="ce-frame">
    <small>Play or scrub to the frame you want. Save it, then select the new photo below.</small>
    <video ref={element} src={mediaVideo(video)} poster={mediaImage(video)} controls playsInline muted
      preload="metadata" aria-label="Choose a frame"
      onLoadedData={() => setLoaded(true)} onSeeking={() => setLoaded(false)} onSeeked={() => setLoaded(true)}
      onError={() => {
        setLoaded(false)
        setError('Couldn’t open this clip. Use the video cover or upload a photo instead.')
      }} />
    <button className="db-primary" type="button" disabled={!loaded || saving} onClick={capture}>
      {saving ? 'Saving…' : 'Save frame'}
    </button>
    {error && <small role="alert">{error}</small>}
  </div>
}

export function UploadTools({ kind, video, selected }) {
  const { available, items } = useUploads()
  const [latest, setLatest] = useState(null)
  const [frame, setFrame] = useState(false)
  const frameId = useId()
  const activity = items.filter(item => item.kind === kind && item.id !== selected &&
    (pending(item) || (latest && item.localId === latest)))
  function started(id) {
    setLatest(id)
    setFrame(false)
  }
  return <>
    {available && <>
      <div className="ce-upload-actions">
        <UploadButton kind={kind} onStart={started} />
        {video && <button type="button" className="db-text" aria-expanded={frame} aria-controls={frameId}
          onClick={() => setFrame(!frame)}>{frame ? 'Close video' : 'Pick a frame'}</button>}
      </div>
      <small>{hints[kind]}</small>
      {video && <div id={frameId} hidden={!frame}>
        {frame && <FramePicker key={selected} video={video} onStart={started} />}
      </div>}
    </>}
    <LibraryState />
    <ul className="ce-upload-activity">
      {activity.map(item => <UploadRow key={item.localId || item.id} item={item} />)}
    </ul>
  </>
}
