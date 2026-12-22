// Use one build-time and server-side rule. A preview never connects to the
// owner's accounts, even if a project-level environment variable is inherited.
export function isRehearsal(env) {
  return env.VERCEL_ENV === 'preview' ||
    (env.VERCEL_ENV !== 'production' && env.EDITOR_REHEARSAL === '1')
}
