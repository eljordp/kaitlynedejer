// Keep the copied version and the email draft in sync. No details leave the browser on edit.
export function composeBrief(service, values) {
  const brand = values.brand.trim()
  const subject = brand + ' — ' + service.title + ' with Kaitlyn Edejer'
  const body = [
    'Hi ' + (service.contact ?? 'Kaitlyn') + ',',
    '',
    'I’m ' + values.person.trim() + ' from ' + brand + '.',
    'We’re interested in ' + service.title + '.',
    '',
    values.details.trim(),
    ...(values.email?.trim() ? ['Reply to: ' + values.email.trim()] : []),
    '',
    'Timeline: ' + (values.timeline.trim() || 'Flexible'),
    'Budget: ' + (values.budget.trim() || 'To discuss'),
  ].join('\r\n')
  return {
    href: 'mailto:' + service.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body),
    text: ['To: ' + service.email, 'Subject: ' + subject, '', body].join('\r\n'),
  }
}
