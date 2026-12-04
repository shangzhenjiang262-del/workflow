/** 开发环境 API / 控制台地址：优先环境变量，否则按当前页 hostname（局域网可访问） */
export function usePmDevOrigin() {
  const config = useRuntimeConfig()

  function apiBase(): string {
    if (import.meta.client && typeof window !== 'undefined' && window.location.hostname) {
      return `http://${window.location.hostname}:3765/api/`
    }
    return (config.public.apiBase as string) || 'http://127.0.0.1:3765/api/'
  }

  function consoleUrl(): string {
    if (import.meta.client && typeof window !== 'undefined' && window.location.hostname) {
      return `http://${window.location.hostname}:5173`
    }
    return (config.public.consoleUrl as string) || 'http://127.0.0.1:5173'
  }

  return { apiBase, consoleUrl }
}
