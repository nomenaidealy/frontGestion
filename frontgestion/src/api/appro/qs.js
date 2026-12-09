// Construit "?a=1&b=x" en ignorant les valeurs vides (null, undefined, '').
export function qs(params = {}) {
  const p = Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== '')
  return p.length ? '?' + p.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&') : ''
}
