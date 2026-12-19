import { useEffect, useRef, useState } from 'react'

export const API = '/api/seller'

export async function request(path, options = {}) {
  const { signal, method = 'GET', data, idempotencyKey } = options
  const headers = data === undefined ? undefined : { 'Content-Type': 'application/json' }
  if (method === 'POST') headers['Idempotency-Key'] = idempotencyKey ?? crypto.randomUUID()
  const response = await fetch(`${API}${path}`, { method, signal, headers, body: data === undefined ? undefined : JSON.stringify(data) })
  const value = await response.json()
  if (!response.ok) throw Object.assign(new Error(value.error || 'Could not complete this request.'), { status: response.status })
  return value
}

export function usePost() {
  const pending = useRef(null)
  return async (path, data) => {
    const fingerprint = JSON.stringify([path, data])
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, key: crypto.randomUUID() }
    const result = await request(path, { method: 'POST', data, idempotencyKey: pending.current.key })
    pending.current = null
    return result
  }
}

export function useResource(path, revision = 0) {
  const [result, setResult] = useState({ path: null, data: null, error: '' })
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    request(path, { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) setResult({ path, revision, data, error: '' })
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ path, revision, data: null, error: error.message })
      })
    return () => controller.abort()
  }, [path, revision])
  if (!path) return { data: null, error: '', loading: false }
  if (result.path !== path) return { data: null, error: '', loading: true }
  return { ...result, loading: false, refreshing: result.revision !== revision }
}

export function useQuery() {
  const [text, setText] = useState('')
  const [value, setValue] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setValue(text.trim()), 180)
    return () => window.clearTimeout(timer)
  }, [text])
  return { text, setText, value, pending: text.trim() !== value }
}
