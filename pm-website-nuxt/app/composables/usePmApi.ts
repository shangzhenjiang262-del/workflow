export function usePmApi() {
  const { apiBase } = usePmDevOrigin()
  const base = apiBase()

  async function post<T>(path: string, body: unknown): Promise<T> {
    const res = await $fetch<{ code: number, message: string, data: T }>(`${base}${path}`, {
      method: 'POST',
      body,
    })
    if (res.code !== 0) {
      throw new Error(res.message || '请求失败')
    }
    return res.data
  }

  async function get<T>(path: string): Promise<T> {
    const res = await $fetch<{ code: number, message: string, data: T }>(`${base}${path}`, {
      method: 'GET',
    })
    if (res.code !== 0) {
      throw new Error(res.message || '请求失败')
    }
    return res.data
  }

  return { post, get }
}
