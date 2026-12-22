import { createContext, createElement, useContext } from 'react'

// A preview is rendered in its own document. Omit external destinations entirely,
// including mail and booking links, so middle-clicks and long presses are safe too.
export const Preview = createContext(false)

export function ExternalLink({ href, sponsored, ...props }) {
  const preview = useContext(Preview)
  return createElement('a', {
    ...props,
    href: preview ? undefined : href,
    rel: sponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer',
    target: preview || href.startsWith('mailto:') ? undefined : '_blank',
    'aria-disabled': preview || undefined,
  })
}
