import { useId, useRef, useState } from 'react'
import { brandLists, defaultContent, fields, formatViews, limits, mediaOptions, validatePost } from '../editor-model.js'
import { defaultPalette, palettes } from '../palettes.js'
import { mediaImage } from '../media-url.js'
import { Editor, Heading, Icon } from './Controls'
import { isUpload } from '../upload-model.js'
import { Thumbnail, UploadHistory, UploadTools } from './Uploads'
import { useUploads } from './useUploads'
import './content-editor.css'

function Field({ definition, value, change }) {
  const [label, maxLength, type] = definition
  const props = {
    value, maxLength, required: type !== 'optional', onChange: event => change(event.target.value),
  }
  return <label className={'ce-field' + (type === 'paragraph' || type === 'url' ? ' ce-wide' : '')}>
    {label}
    {type === 'optional' && <span>Optional</span>}
    {type !== 'url' && <span className="ce-limit" aria-hidden="true">{value.length} / {maxLength}</span>}
    {type === 'paragraph'
      ? <textarea rows={4} {...props} />
      : <input type={type === 'url' ? 'url' : 'text'} placeholder={type === 'url' ? 'https://' : undefined} {...props} />}
  </label>
}

function Fields({ group, keys = Object.keys(fields[group]), item, change }) {
  return <div className="ce-fields">{keys.map(key => <Field key={key} definition={fields[group][key]}
    value={item[key]} change={value => change({ [key]: value })} />)}</div>
}

function Panel({ title, hint, children }) {
  return <details className="db-card ce-panel">
    <summary>
      <div><h2>{title}</h2>{hint && <p>{hint}</p>}</div><Icon name="expand" />
    </summary>
    <div className="ce-body">{children}</div>
  </details>
}

function move(items, from, to) {
  const copy = [...items]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

function Reorder({ label, items, index, change }) {
  return <>
    <button type="button" className="db-icon" disabled={index === 0}
      onClick={() => change(move(items, index, index - 1))} aria-label={'Move ' + label + ' up'}><Icon name="up" /></button>
    <button type="button" className="db-icon" disabled={index === items.length - 1}
      onClick={() => change(move(items, index, index + 1))} aria-label={'Move ' + label + ' down'}><Icon name="down" /></button>
  </>
}

function Add({ children, onClick, disabled }) {
  return <button type="button" className="db-light" disabled={disabled} onClick={onClick}>
    <Icon name="add" />{children}
  </button>
}

function TextList({ title, items, limit, maxLength, change }) {
  const [adding, setAdding] = useState(false)
  return <>
    <div className="db-between">
      <h3>{items.length} / {limit}</h3>
      <Add disabled={items.length >= limit} onClick={() => setAdding(true)}>Add {title}</Add>
    </div>
    <ol className="ce-strings">
      {items.map((value, index) => <li key={index}>
        <input value={value} maxLength={maxLength} aria-label={title + ' ' + (index + 1)}
          required onChange={e => change(items.with(index, e.target.value))} />
        <div className="db-actions">
          <Reorder label={value || title} items={items} index={index} change={change} />
          <button type="button" className="db-icon" aria-label={'Remove ' + (value || title)} onClick={() => {
            if (window.confirm('Remove this ' + title + ' from your draft?')) change(items.filter((_, i) => i !== index))
          }}><Icon name="close" /></button>
        </div>
      </li>)}
    </ol>
    {adding && <Editor title={'New ' + title} action={'Add ' + title} onClose={() => setAdding(false)} onApply={form => {
      change([...items, form.get('name').trim()])
      setAdding(false)
    }}>
      <label>Name<input name="name" maxLength={maxLength} required pattern=".*\S.*" /></label>
    </Editor>}
  </>
}

const names = {
  'kaitlyn-sculpt': 'Yoga mat',
  'sculpt-class': 'Sculpt class', 'sip-sculpt': 'Sip & Sculpt', 'sculpt-headset': 'Headset',
  'sculpt-weights': 'Weights', 'sf-reel': 'San Francisco', 'jollibee-reel': 'Jollibee',
  'hanes-drawer': 'Hanes · Drawer', 'hanes-socks': 'Hanes · Socks', 'burts-bees': 'Burt’s Bees',
}
function assetName(id, uploads) {
  if (isUpload(id)) return uploads.get(id)?.name || 'Uploaded media'
  return names[id] || id.replaceAll('-', ' ').replace(/\b[a-z]/g, c => c.toUpperCase())
}
function Thumb({ image, alt = '', x = 50, y = 50, full = false }) {
  const style = { objectPosition: x + '% ' + y + '%' }
  if (!full && isUpload(image)) return <Thumbnail id={image} alt={alt} style={style} />
  return <img loading="lazy" src={mediaImage(image)} alt={alt} style={style} />
}

// A finished upload becomes a choice. Only the radio input can replace a slot.
function AssetPicker({ title, media, kind = 'image', value, change, empty, position, video }) {
  const name = useId()
  const [open, setOpen] = useState(false)
  const { uploads } = media
  const choices = media[kind].filter(id => id !== video)
  const uploaded = choices.filter(isUpload)
  const bundled = choices.filter(id => !isUpload(id))
  function option(key, label = assetName(key, uploads)) {
    return <label key={key}>
      <input type="radio" name={name} value={key} checked={key === value} onChange={() => change(key)} />
      {key ? <Thumb image={key} /> : <i><Icon name="close" /></i>}
      <span title={label}>{label}</span>
    </label>
  }
  return <div className="ce-picker">
    <button type="button" aria-expanded={open} aria-controls={name} onClick={() => setOpen(!open)}>
      {value ? <Thumb image={value} x={position?.x} y={position?.y} /> : <i><Icon name="add" /></i>}
      <span><small>{title}</small>{value ? assetName(value, uploads) : empty || 'Choose photo'}</span>
      <Icon name="expand" />
    </button>
    <div id={name} hidden={!open}>
      {open && <>
        <UploadTools key={video} kind={kind} video={video} selected={value} />
        <div className="ce-library" role="radiogroup" aria-label={title}>
          {empty && option('', empty)}
          {video && option(video, 'Video cover')}
          {uploaded.map(id => option(id))}
          {uploaded.length > 0 && <small>Originals</small>}
          {bundled.map(id => option(id))}
        </div>
      </>}
    </div>
  </div>
}

function VideoFields({ item, media, change, imageRequired = false }) {
  return <div className="ce-video">
    <AssetPicker title="Video" media={media} kind="video" value={item.video} empty="No video"
      change={video => change({ video, image: video || item.image })} />
    <AssetPicker title="Cover photo" media={media} value={item.image} video={item.video}
      empty={item.video || imageRequired ? '' : 'No cover'} change={image => change({ image })} />
    {item.video && <small>Choosing a video sets its matching cover. You can change the cover separately.</small>}
  </div>
}

function PhotoEditor({ group, original, media, close, apply, remove }) {
  const [photo, setPhoto] = useState(original || { image: '', caption: '', alt: '', x: 50, y: 50 })
  const [error, setError] = useState('')
  const typed = useRef({})
  const change = patch => setPhoto(current => ({ ...current, ...patch }))
  function describe(patch) {
    Object.assign(typed.current, patch)
    change(patch)
  }
  function replace(image) {
    const match = [...defaultContent.hero.photos, ...defaultContent.about.photos].find(item => item.image === image)
    change({ image, caption: group === 'hero' ? match?.caption || '' : '', alt: match?.alt || '',
      ...typed.current, x: 50, y: 50 })
    setError('')
  }
  return <Editor title={original ? 'Edit photo' : 'New photo'} action={original ? 'Apply changes' : 'Add photo'}
    onClose={close} onRemove={remove} onApply={() => {
      if (!photo.image) return setError('Choose a photo from the library.')
      if (!photo.alt.trim()) return setError('Describe this photo for people using screen readers.')
      apply({ ...photo, id: photo.id || crypto.randomUUID(), alt: photo.alt.trim(), caption: photo.caption.trim() })
    }}>
    <AssetPicker title={original ? 'Replace photo' : 'Photo'} media={media}
      value={photo.image} change={replace} position={photo} />
    {photo.image && <div className="ce-focus">
      <Thumb {...photo} full />
      <div>
        <h3>Focal point</h3>
        {['x', 'y'].map(key => <label key={key}>{key === 'x' ? 'Left to right' : 'Top to bottom'} <span>{photo[key]}%</span>
          <input type="range" min={0} max={100} value={photo[key]}
            onChange={event => change({ [key]: Number(event.target.value) })} />
        </label>)}
      </div>
    </div>}
    {group === 'hero' && <Field definition={['Caption', limits.caption, 'optional']} value={photo.caption}
      change={caption => describe({ caption })} />}
    <Field definition={['Photo description for screen readers', limits.alt]} value={photo.alt} change={alt => describe({ alt })} />
    {error && <p role="alert">{error}</p>}
  </Editor>
}

function Photos({ group, photos, change, media }) {
  const [editing, setEditing] = useState(null)
  const hero = group === 'hero'
  const original = photos.find(photo => photo.id === editing)
  const close = () => setEditing(null)
  return <section className="db-card">
    <div className="db-between">
      <h2>{hero ? 'Cover photos' : 'About photos'}</h2>
      <Add disabled={photos.length >= limits[group]} onClick={() => setEditing('')}>Add photo</Add>
    </div>
    <p>{photos.length} / {limits[group]} · {hero ? 'The first photo opens your page. One photo stays still.' : 'Remove both for a text-only About section.'}</p>
    <ul>{photos.map((photo, index) => <li className="db-row ce-row" key={photo.id}>
      <Thumb {...photo} />
      <div className="db-info">
        <h3>{photo.caption || assetName(photo.image, media.uploads)}</h3>
        <small>{photo.alt}</small>
        {hero && (index === 0 ? <small className="ce-tag">First photo</small>
          : <button type="button" className="db-text" onClick={() => change(move(photos, index, 0))}>Make first</button>)}
      </div>
      <div className="db-actions">
        <Reorder label={photo.caption || assetName(photo.image, media.uploads)} items={photos} index={index} change={change} />
        <button type="button" className="db-light" onClick={() => setEditing(photo.id)}>Edit</button>
      </div>
    </li>)}</ul>
    <button type="button" className="db-text ce-reset" onClick={() => {
      if (window.confirm('Replace this set of photos with the original set?')) change(defaultContent[group].photos)
    }}>Restore original photos</button>
    {editing !== null && <PhotoEditor group={group} original={original} media={media} close={close}
      apply={photo => {
        change(original ? photos.map(item => item.id === editing ? photo : item) : [...photos, photo])
        close()
      }} remove={original && (!hero || photos.length > 1) ? () => {
        change(photos.filter(item => item.id !== editing))
        close()
      } : null} />}
  </section>
}

function Media({ content, patch, media }) {
  return <>
    <Heading title="Photos & video">Choose from your media library. Removing a photo or clip here keeps it available for other sections.</Heading>
    <UploadHistory />
    {['hero', 'about'].map(group => <Photos key={group} group={group} photos={content[group].photos}
      change={photos => patch(group, { photos })} media={media} />)}
    {['sculptMedia', 'eventMedia'].map(key => {
      const item = content.classes[key]
      const change = values => patch('classes', { [key]: { ...item, ...values } })
      return <section key={key} className="db-card">
        <h2>{key === 'sculptMedia' ? 'Sculpt class' : 'Private class loop'}</h2>
        <div className="ce-body">
          <VideoFields item={item} media={media} change={change} />
          {item.image && <Field definition={['Media description', limits.alt]} value={item.alt} change={alt => change({ alt })} />}
          <div className="db-between">
            <button type="button" className="db-remove" disabled={!item.image}
              onClick={() => change({ video: '', image: '' })}>Remove media</button>
            <button type="button" className="db-text" onClick={() => change(defaultContent.classes[key])}>Restore original</button>
          </div>
        </div>
      </section>
    })}
  </>
}

function MostNote({ brand, notes, change }) {
  const { selected } = brandLists(brand)
  const post = selected.find(item => item.id === notes.mostId)
  const higher = post && brand.posts.find(item => item.views > post.views)
  return <>
    <label>Show the featured note on
      <select value={notes.mostId} onChange={e => change({ mostId: e.target.value })}>
        <option value="">No post</option>
        {selected.map((item, index) => <option key={item.id} value={item.id}>
          {index + 1}. {item.title} · {formatViews(item.views)}
        </option>)}
      </select>
    </label>
    {notes.most && higher && <p role="status" className="ce-warning">“{higher.title}” has more views than “{post.title}”. Check your note before publishing.</p>}
    {notes.most && !post && <small>This note stays hidden until you choose a post from Selected work.</small>}
  </>
}

function SiteText({ content, patch }) {
  const { classes, brand, notes } = content
  const controls = (group, keys) => <Fields item={content[group]} group={group} keys={keys} change={changes => patch(group, changes)} />
  return <>
    <Heading title="Site text">Open a section to edit its wording. Your introduction and bio are in Profile.</Heading>
    <Panel title="Top of the page" hint="Name, location and buttons">
      {controls('hero')}
    </Panel>
    <Panel title="Classes" hint="Sculpt introduction, directions, first visits and instructor accounts">
      {controls('classes', ['heading', 'intro'])}
      <h3>Studio directions</h3>
      {controls('classes', ['matLabel', 'matUrl', 'pinkLabel', 'pinkUrl', 'firstVisit', 'policiesUrl'])}
      <h3>Instructor accounts</h3>
      {controls('classes', ['handle', 'sculptIG', 'sculptTT'])}
    </Panel>
    <Panel title="Private classes" hint="Event details, places and the request form">
      {controls('classes', ['privateTitle', 'privateText', 'requestPrefix', 'requestLabel', 'requestUrl'])}
      <small>This request link also opens from the schedule and footer.</small>
      <h3>Where you’ve taught</h3>
      {controls('classes', ['placesIntro'])}
      <TextList title="place" items={classes.places} limit={limits.places} maxLength={limits.place}
        change={places => patch('classes', { places })} />
    </Panel>
    <Panel title="About" hint="Heading and Collective link">
      {controls('about')}
    </Panel>
    <Panel title="Handwritten notes" hint="Leave any note blank to hide it.">
      {controls('notes')}
      <MostNote brand={brand} notes={notes} change={values => patch('notes', values)} />
    </Panel>
    <Panel title="Footer" hint="Headings, contact labels and copyright">
      {controls('footer')}
    </Panel>
  </>
}

const lists = { selected: 'Selected work', mostViewed: 'Most viewed' }

function PostEditor({ brand, editing, media, close, change }) {
  const original = brand.posts.find(item => item.id === editing.id)
  const [item, setItem] = useState(original ? { ...original, views: original.views.toLocaleString('en-US') }
    : { title: '', label: '', platform: 'TikTok', url: '', views: '', video: '', image: '' })
  const [include, setInclude] = useState({
    selected: original ? brand.selected.includes(original.id) : editing.list === 'selected',
    mostViewed: original ? brand.mostViewed.includes(original.id) : editing.list === 'mostViewed',
  })
  const [error, setError] = useState('')
  function patch(values) {
    setItem(current => ({ ...current, ...values }))
    setError('')
  }
  function save(post) {
    const updates = {
      posts: !post ? brand.posts.filter(record => record.id !== original.id)
        : original ? brand.posts.map(record => record.id === post.id ? post : record) : [...brand.posts, post],
    }
    for (const key of Object.keys(lists)) {
      const ids = brand[key]
      updates[key] = post && include[key] ? ids.includes(post.id) ? ids : [...ids, post.id]
        : ids.filter(id => id !== original?.id)
    }
    change(updates)
    close()
  }
  function apply() {
    if (!include.selected && !include.mostViewed) return setError('Choose at least one list for this post.')
    if (include.selected && !item.image) return setError('Choose a cover photo for Selected work.')
    try {
      save(validatePost({ ...item, id: original?.id || crypto.randomUUID() }, media))
    } catch (err) {
      setError(err.message)
    }
  }
  return <Editor title={original ? 'Edit post' : 'New post'} action={original ? 'Apply changes' : 'Add post'}
    onClose={close} onRemove={original ? () => save(null) : null} onApply={apply}>
    <fieldset className="ce-lists">
      <legend>Show in</legend>
      {Object.entries(lists).map(([key, title]) => {
        const full = brand[key].length >= limits[key] && !brand[key].includes(original?.id)
        return <label key={key}>
          <input type="checkbox" checked={include[key]} disabled={full}
            onChange={event => setInclude({ ...include, [key]: event.target.checked })} />
          {title}{full && ' (full)'}
        </label>
      })}
    </fieldset>
    <Fields group="post" item={item} change={patch} />
    <label>Views <span>32.1M or 32,100,000</span>
      <input maxLength={20} required value={item.views} onChange={event => patch({ views: event.target.value })} />
    </label>
    <VideoFields item={item} change={patch} media={media} imageRequired={include.selected} />
    <small>{include.selected ? 'Selected work needs a cover photo. ' : ''}Without a clip, this post opens its original link.</small>
    {original && brand.selected.includes(original.id) && brand.mostViewed.includes(original.id) &&
      <small>Removing this post removes it from both lists. Uncheck one list to keep the other.</small>}
    {error && <p role="alert">{error}</p>}
  </Editor>
}

function Highlights({ stats, change }) {
  function update(index, field, value) {
    change({ ...stats, items: stats.items.with(index, stats.items[index].with(field, value)) })
  }
  return <>
    <p>Enter a whole number or use K, M or B. Update these figures whenever you check your accounts.</p>
    {stats.items.map(([amount, label], index) => <div className="ce-highlight" key={index}>
      <Field definition={['Number ' + (index + 1), 20]} value={amount} change={value => update(index, 0, value)} />
      <Field definition={['Label ' + (index + 1), limits.metric]} value={label} change={value => update(index, 1, value)} />
    </div>)}
    <Field definition={['Counts checked', 100]} value={stats.checked} change={checked => change({ ...stats, checked })} />
  </>
}

function BrandWork({ content, media, patch, updateContent }) {
  const { brand, notes } = content
  const [editing, setEditing] = useState(null)
  const posts = brandLists(brand)
  const change = values => patch('brand', values)
  function savePost(updates) {
    const changed = { ...content, brand: { ...brand, ...updates } }
    if (notes.mostId && !updates.selected.includes(notes.mostId)) changed.notes = { ...notes, mostId: '' }
    updateContent(changed)
  }
  return <>
    <Heading title="Brand work">Use a post in one or both lists. Edits follow it everywhere it appears.</Heading>
    {Object.entries(lists).map(([key, title]) =>
      <section className="db-card" key={key}>
        <div className="db-between">
          <h2>{title}</h2>
          <Add disabled={brand[key].length >= limits[key]} onClick={() => setEditing({ list: key })}>Add post</Add>
        </div>
        <p>{brand[key].length} / {limits[key]} · {key === 'selected'
          ? 'Use the arrows to arrange the cards.' : 'Sorted by views, highest first.'}</p>
        {posts[key].length === 0 ? <p className="db-empty">This list stays hidden until you add a post.</p>
          : <ul>{posts[key].map((item, index) =>
            <li className="db-row ce-row" key={item.id}>
              {item.image ? <Thumb image={item.image} /> : <div className="ce-link"><Icon name="links" /></div>}
              <div className="db-info">
                <h3>{item.title}</h3>
                <small>{formatViews(item.views)} views · {item.platform}{!item.video && ' · Link only'}</small>
                {brand.selected.includes(item.id) && brand.mostViewed.includes(item.id) && <small className="ce-tag">Both lists</small>}
              </div>
              <div className="db-actions">
                {key === 'selected' && <Reorder label={item.title} items={brand.selected} index={index}
                  change={selected => change({ selected })} />}
                <button type="button" className="db-light" aria-label={'Edit ' + item.title}
                  onClick={() => setEditing({ id: item.id, list: key })}>Edit</button>
              </div>
            </li>)}</ul>}
        {key === 'selected' && <div className="ce-body ce-note">
          <Fields group="notes" keys={['most']} item={notes} change={values => patch('notes', values)} />
          <MostNote notes={notes} brand={brand} change={values => patch('notes', values)} />
        </div>}
      </section>)}
    <Panel title="Highlights" hint="Three numbers, their labels and when you checked them">
      <Highlights stats={brand.stats} change={stats => change({ stats })} />
    </Panel>
    <Panel title="Past partners" hint="The names that move across your page">
      <TextList title="partner" items={brand.partners} limit={limits.partners} maxLength={limits.partner}
        change={partners => change({ partners })} />
    </Panel>
    <Panel title="Services" hint="Edit the four cards shown in brand inquiries.">
      {brand.services.map((service, index) => <div key={service.id}>
        <h3>{index + 1} · {defaultContent.brand.services[index].title}</h3>
        {service.id === 'sponsored' && <small>These inquiries always go to Hiller Media Group.</small>}
        <Fields group="service" item={service}
          change={values => change({ services: brand.services.with(index, { ...service, ...values }) })} />
      </div>)}
    </Panel>
    <Panel title="Headings & buttons">
      <Fields group="brand" item={brand} change={change} />
    </Panel>
    {editing && <PostEditor brand={brand} media={media} editing={editing} close={() => setEditing(null)} change={savePost} />}
  </>
}

const sectionNames = { classes: 'Classes', brands: 'Brand work', about: 'About', shop: 'Shop' }
const sectionHints = {
  classes: 'Your classes, studios and private classes',
  brands: 'Selected work, most viewed, highlights and services. The past partners band hides with it.',
  about: 'Your bio and photos',
  shop: 'Your shop links. While Shop is last, it sits in the footer next to your contact links.',
}

function Look({ look, hasShop, change }) {
  const note = useId()
  const shown = look.sections.filter(item => item.show && item.id !== 'shop').length
  const toggle = (id, show) => change({ sections: look.sections.map(item => item.id === id ? { ...item, show } : item) })
  return <>
    <Heading title="Colors & layout">Pick a color theme, then choose which sections show and in what order. The top of the page and your contact links always stay.</Heading>
    <section className="db-card">
      <h2>Color theme</h2>
      <p>Every theme keeps your words easy to read on phones and computers.</p>
      <div className="ce-themes" role="radiogroup" aria-label="Color theme">
        {Object.entries(palettes).map(([id, theme]) => <label key={id}>
          <input type="radio" name="color-theme" value={id} checked={look.palette === id}
            onChange={() => change({ palette: id })} />
          <span className="ce-swatches" aria-hidden="true">
            {['paper', 'pink', 'red', 'wine'].map(key => <i key={key} style={{ background: theme[key] }} />)}
          </span>
          <span>{theme.label}{id === defaultPalette && <small>Original</small>}</span>
        </label>)}
      </div>
    </section>
    <section className="db-card">
      <h2>Sections</h2>
      <p>Use the arrows to change the order. Your menu and the buttons at the top follow it.</p>
      <ul>{look.sections.map((item, index) => {
        const name = sectionNames[item.id]
        const lastOne = item.show && item.id !== 'shop' && shown === 1
        return <li className="db-row ce-section" key={item.id}>
          <div className="db-info">
            <h3>{name}</h3>
            <small>{item.id === 'shop' && !hasShop ? 'Add shop links in Links to show this section.' : sectionHints[item.id]}</small>
          </div>
          <div className="db-actions">
            <label className="ce-show">
              <input type="checkbox" checked={item.show} disabled={lastOne} aria-label={'Show ' + name}
                aria-describedby={lastOne ? note : undefined}
                onChange={event => toggle(item.id, event.target.checked)} />Show
            </label>
            <Reorder label={name} items={look.sections} index={index} change={sections => change({ sections })} />
          </div>
        </li>
      })}</ul>
      {shown === 1 && <p className="ce-note" id={note}>One of Classes, Brand work or About always stays on, so nobody lands on an empty page.</p>}
    </section>
  </>
}

export function ContentEditor({ section, draft, update }) {
  const content = draft.content || defaultContent
  const updateContent = value => update({ content: value })
  const patch = (group, changes) => updateContent({ ...content, [group]: { ...content[group], ...changes } })
  const { items } = useUploads()
  const media = { ...mediaOptions(items), uploads: new Map(items.map(item => [item.id, item])) }
  return <div className="ce">
    {section === 'Media' && <Media content={content} patch={patch} media={media} />}
    {section === 'Brand work' && <BrandWork content={content} patch={patch} media={media} updateContent={updateContent} />}
    {section === 'Site text' && <SiteText content={content} patch={patch} />}
    {section === 'Colors & layout' && <Look look={content.look} hasShop={draft.shops?.length > 0}
      change={values => patch('look', values)} />}
  </div>
}
