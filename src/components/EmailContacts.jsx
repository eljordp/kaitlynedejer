import { inbox, services } from '../content'
import { defaultContent } from '../editor-model'
import { ExternalLink } from '../media'
import { Arrow } from './Icons'

const contacts = [
  ['personalLabel', inbox],
  ['sponsoredLabel', services.find(service => service.id === 'sponsored').email],
]

export default function EmailContacts({ labels = defaultContent.footer }) {
  return contacts.map(([label, email]) => (
    <ExternalLink className="email-contact" key={label} href={'mailto:' + email}>
      <span><strong>{labels[label]}</strong>{email}</span>
      <Arrow />
    </ExternalLink>
  ))
}
