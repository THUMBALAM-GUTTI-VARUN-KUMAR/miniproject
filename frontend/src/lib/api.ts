const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api'

export function getStoredToken(): string | null {
  return localStorage.getItem('roadsync_token')
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem('roadsync_token', token)
  } else {
    localStorage.removeItem('roadsync_token')
  }
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  }
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const data = await res.json()
      if (typeof data.detail === 'string') {
        msg = data.detail
      } else if (Array.isArray(data.detail)) {
        msg = data.detail.map((e: { msg?: string }) => e.msg || JSON.stringify(e)).join('; ')
      }
    } catch {
      // ignore JSON parse error
    }
    throw new ApiError(msg, res.status)
  }

  return res.json() as Promise<T>
}

export async function uploadFile(file: File): Promise<{ file_url: string; file_name: string }> {
  const formData = new FormData()
  formData.append('file', file)
  return apiRequest<{ file_url: string; file_name: string }>('/upload', {
    method: 'POST',
    body: formData,
  })
}
