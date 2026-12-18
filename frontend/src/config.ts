const configuredApiBase = import.meta.env.VITE_API_BASE_URL?.trim()

const apiOrigin = (configuredApiBase || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')).replace(/\/+$/, '')

export const API_ROOT = `${apiOrigin}/api/v1`
export const API_URL = `${API_ROOT}/catalog`
