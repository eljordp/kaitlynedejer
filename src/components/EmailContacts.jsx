import { inbox, services } from '../content'
import { Arrow } from './Icons'

const contacts = [
  ['Personal & UGC', inbox],
  ['Sponsored posts', services.find(service => service.id === 'sponsored').email],
]

export default function EmailContacts() {
  return contacts.map(([label, email]) => (
    <a className="email-contact" key={label} href={'mailto:' + email}>
      <span><strong>{label}</strong>{email}</span>
      <Arrow />
    </a>
  ))
}
