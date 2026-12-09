const configuredUrl = import.meta.env.VITE_API_URL?.trim()

function getApiUrl() {
  if (!configuredUrl) return null
  try {
    const url = new URL(configuredUrl)
    if (!['https:', 'http:'].includes(url.protocol) || url.hostname.toLowerCase() === 'your-ngrok-url') return null
    if (url.username || url.password || url.search || url.hash) return null
    return url.href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

export const apiUrl = getApiUrl()
export const connectionError = 'Не удалось подключиться к базе знаний. Проверьте подключение и попробуйте снова'

async function request(path: string, options: RequestInit, signal: AbortSignal, timeout: number) {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: { 'ngrok-skip-browser-warning': 'true', ...options.headers },
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
  })
  if (!response.ok) throw new Error('HTTP error')
  return response.json()
}

export async function checkHealth(signal: AbortSignal) {
  const result = await request('/health', { cache: 'no-store' }, signal, 10_000)
  return result?.status === 'ok' && result.knowledge_base_loaded === true
}

export async function askQuestion(question: string, signal: AbortSignal): Promise<string> {
  const result = await request('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  }, signal, 120_000)
  if (result?.status !== 'success' || typeof result.answer !== 'string' || !result.answer.trim()) {
    throw new Error('Invalid answer')
  }
  return result.answer
}
