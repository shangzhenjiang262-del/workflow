export default defineNuxtPlugin(async () => {
  const auth = usePmAuth()
  await auth.validateAndLoad()
})
