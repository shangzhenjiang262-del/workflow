/** 开发环境：未配置 VITE_WEBSITE_URL 时，用当前页面的 hostname（支持局域网 IP 访问） */
export function devWebsiteUrl() {
  const env = import.meta.env.VITE_WEBSITE_URL
  if (env) return env
  if (typeof window !== 'undefined' && window.location.hostname) {
    return `http://${window.location.hostname}:4000`
  }
  return 'http://127.0.0.1:4000'
}
