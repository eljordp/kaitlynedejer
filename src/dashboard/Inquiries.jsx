import { Heading, Icon } from './Controls'
import { dateTime } from './helpers'

export default function Inquiries({ items }) {
  return <>
    <Heading title="Recent inquiries">Open a brief and tap the sender’s email to reply. Times are Pacific.</Heading>
    <section className="db-card db-inbox" aria-label="Inquiry inbox">
      {!items.length && <p className="db-empty">No inquiries yet. New website requests will appear here.</p>}
      {items.map(item => <details key={item.id}>
        <summary>
          <div className="db-info">
            <h3>{item.brand || item.person}</h3>
            <small>{item.service}</small>
          </div>
          <time dateTime={item.created_at}>{dateTime(item.created_at)}</time>
          <Icon name="expand" />
        </summary>
        <dl>
          <dt>From</dt><dd>{item.person}<br /><a href={'mailto:' + encodeURIComponent(item.email).replace('%40', '@') + '?subject=' + encodeURIComponent('Re: ' + item.service)}>{item.email}</a></dd>
          {item.timeline && <><dt>Timeline</dt><dd>{item.timeline}</dd></>}
          {item.budget && <><dt>Budget</dt><dd>{item.budget}</dd></>}
          <dt>Message</dt><dd>{item.details}</dd>
        </dl>
      </details>)}
    </section>
  </>
}
