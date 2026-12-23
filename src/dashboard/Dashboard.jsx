import { useEffect, useState } from 'react'
import { Arrow, Heart } from '../components/Icons'
import { Icon } from './Controls'
import SignIn from './SignIn'
import Schedule from './Schedule'
import { Profile, Links } from './Profile'
import Inquiries from './Inquiries'
import { UploadContext, useUploadLibrary } from './useUploads'
import { uploadReferences, assertReadyUploads } from '../upload-model'
import { manage } from './helpers'
import { ContentEditor } from './ContentEditor'
import { schemaVersion, validateSettings } from '../settings-history'
import SitePreview from './SitePreview'
import './dashboard.css'

const sections = ['Classes', 'Profile', 'Media', 'Brand work', 'Site text', 'Colors & layout', 'Links', 'Inquiries']
const review = import.meta.env.EDITOR_REHEARSAL
const messages = {
  draft: 'Private draft saved', discard: 'Draft discarded', publish: review ? 'Published in this browser' : 'Website published',
  restore: 'Previous version restored',
}

export default function Dashboard() {
  const [account, setAccount] = useState(null)
  const [draft, setDraft] = useState(null)
  const [screen, setScreen] = useState('loading')
  const [section, setSection] = useState('Classes')
  const [pending, setPending] = useState('')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const [preview, setPreview] = useState(null)
  const uploads = useUploadLibrary(screen === 'ready')
  // A restored draft can render before the private library finishes loading.
  // Wait for that first read before checking its references in rehearsal.
  const waitingForUploads = review && uploads.loading && draft && uploadReferences(draft.content).size > 0
  const dirty = account && JSON.stringify(account.settings) !== JSON.stringify(draft)

  useEffect(() => {
    const controller = new AbortController()
    manage('GET', null, controller.signal).then(data => {
      if (controller.signal.aborted) return
      setAccount(data)
      setDraft(data.settings)
      setScreen('ready')
    }).catch(err => {
      if (controller.signal.aborted) return
      setScreen(err.status === 401 ? 'signin' : 'failure')
      setError(err)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!dirty) return
    const warn = event => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4500)
    return () => clearTimeout(timer)
  }, [notice])

  function selectSection(name) {
    setSection(name)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function update(patch) {
    setDraft(current => ({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) }))
    setNotice('')
    if (error?.status !== 409) setError(null)
  }

  function handleError(err) {
    if (err.status === 401) setScreen('signin')
    setError(err)
  }

  // A refresh can update the inbox and class feed without changing a draft
  // or promoting its revision past edits made on another device.
  async function refresh(discard = false) {
    if (discard && dirty && !window.confirm('Discard your unsaved changes and load the latest version?')) return
    setPending('refresh')
    setNotice('')
    try {
      const data = await manage('GET')
      const keep = !discard && dirty && data.email === account.email
      if (keep) {
        setAccount({ ...data, settings: account.settings, revision: account.revision, hasDraft: account.hasDraft, canRestore: account.canRestore })
      } else {
        setAccount(data)
        setDraft(data.settings)
      }
      setScreen('ready')
      if (keep && data.revision !== account.revision) {
        setError({ status: 409 })
      } else {
        setError(null)
        if (screen === 'ready') setNotice('Dashboard refreshed')
      }
    } catch (err) {
      // A verified code is single use. Retry just this read on a service outage.
      if (screen !== 'ready') setScreen('failure')
      handleError(err)
    } finally {
      setPending('')
    }
  }

  async function change(action) {
    if (pending) return
    setNotice('')
    try {
      const settings = ['restore', 'discard'].includes(action) ? undefined : validateSettings(draft)
      if (settings && review) assertReadyUploads(uploadReferences(settings.content), uploads.items)
      if (action === 'preview') {
        setPreview(settings)
        return
      }
      const where = review ? 'in this browser only' : 'on your live website'
      if (action === 'publish' && !window.confirm('Publish all changes ' + where + '?')) return
      if (action === 'restore' && !window.confirm('Restore the previous version ' + where + '?')) return
      if (action === 'discard' && !window.confirm('Discard your saved draft and any unsaved edits?')) return
      setPending(action)
      const state = await manage('PUT', { action, settings, revision: account.revision, schemaVersion })
      setAccount({ ...account, ...state })
      setDraft(state.settings)
      setError(null)
      setNotice(messages[action])
    } catch (err) {
      handleError(err)
    } finally {
      setPending('')
    }
  }

  function discard() {
    if (!dirty) return change('discard')
    if (!window.confirm('Discard unsaved edits and return to the last saved version?')) return
    setDraft(account.settings)
    setError(null)
    setNotice(account.hasDraft ? 'Saved draft reopened' : 'Unsaved edits discarded')
  }

  async function logout() {
    if (dirty && !window.confirm('Discard your unsaved changes and sign out?')) return
    setPending('logout')
    try {
      await manage('POST', { action: 'logout' })
      setAccount(null)
      setDraft(null)
      setError(null)
      setNotice('')
      setSection('Classes')
      setScreen('signin')
    } catch (err) {
      handleError(err)
    } finally {
      setPending('')
    }
  }

  const conflict = error?.status === 409
  return <div className="db">
    <header className="db-top">
      <div className="db-wrap db-between">
        <div className="signature">Kaitlyn Edejer<Heart /></div>
        <a href="/" className="db-text" target="_blank" rel="noopener noreferrer">View website <Arrow /></a>
      </div>
      {review && <p className="db-review">Rehearsal · Changes stay here{uploads.available && ' · Private uploads expire after 7 days'}</p>}
    </header>
    {screen === 'loading' && <p role="status" className="db-center">Opening your dashboard…</p>}
    {screen === 'failure' && <main className="db-center">
      <h1>Dashboard unavailable</h1>
      <p role="alert">{error.message}</p>
      <button className="db-primary" disabled={!!pending} onClick={() => refresh()}>
        {pending ? 'Retrying…' : 'Try again'}
      </button>
    </main>}
    {screen === 'signin' && <SignIn expired={!!account} onSignedIn={() => refresh()} />}
    {screen === 'ready' && <UploadContext.Provider value={uploads}>
      <div className="db-wrap db-layout" aria-busy={!!pending} inert={!!pending}>
        <aside>
          <div className="db-greeting">
            <img src="/img/kaitlyn-sculpt.jpg" alt="" />
            <div><b>Hi, Kaitlyn</b><small title={account.email}>{account.email}</small></div>
          </div>
          <nav aria-label="Dashboard">
            {sections.map(name => <button key={name} aria-current={section === name ? 'page' : undefined}
              onClick={() => selectSection(name)}><Icon name={name.toLowerCase()} />{name}</button>)}
          </nav>
          <div className="db-tools">
            <button className="db-text" onClick={() => refresh()}><Icon name="refresh" />{pending === 'refresh' ? 'Refreshing…' : 'Refresh'}</button>
            {!review && <button className="db-text" onClick={logout}><Icon name="logout" />{pending === 'logout' ? 'Signing out…' : 'Sign out'}</button>}
          </div>
        </aside>
        <main>
          {section === 'Classes' && <Schedule account={account} draft={draft} update={update} />}
          {section === 'Profile' && <Profile draft={draft} update={update} />}
          {['Media', 'Brand work', 'Site text', 'Colors & layout'].includes(section) &&
            <ContentEditor key={section} section={section} draft={draft} update={update} />}
          {section === 'Links' && <Links draft={draft} update={update} />}
          {section === 'Inquiries' && <Inquiries items={account.inquiries} />}
        </main>
      </div>
      <div className="db-tray">
        <div className="db-wrap db-between">
          <div className="db-state">
            {error ? <span role="alert">{conflict ? 'Someone saved a new version. Copy any edits you want to keep before reloading.' : error.message}</span>
              : <span role="status">{waitingForUploads ? 'Checking uploads…' : dirty ? 'Unsaved edits' : notice || (account.hasDraft ? 'Private draft saved' : 'Published version')}</span>}
            {!conflict && !dirty && !account.hasDraft && account.canRestore &&
              <button className="db-text" disabled={!!pending} onClick={() => change('restore')}>Restore previous version</button>}
            {!conflict && (dirty || account.hasDraft) &&
              <button className="db-text" disabled={!!pending} onClick={discard}>{dirty ? 'Discard edits' : 'Discard draft'}</button>}
          </div>
          {conflict ? <button className="db-primary" disabled={!!pending} onClick={() => refresh(true)}>Reload latest</button>
            : <div className="db-actions">
              <button className="db-light" disabled={!!pending || !!waitingForUploads} onClick={() => change('preview')}>Preview</button>
              {dirty && <button className="db-light" disabled={!!pending || !!waitingForUploads} onClick={() => change('draft')}>
                {pending === 'draft' ? 'Saving…' : 'Save draft'}</button>}
              {(dirty || account.hasDraft) && <button className="db-primary" disabled={!!pending || !!waitingForUploads} onClick={() => change('publish')}>
                {pending === 'publish' ? 'Publishing…' : 'Publish'}</button>}
            </div>}
        </div>
      </div>
      {preview && <SitePreview settings={preview} account={account} onClose={() => setPreview(null)} />}
    </UploadContext.Provider>}
  </div>
}
