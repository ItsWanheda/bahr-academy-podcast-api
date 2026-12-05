import app from '../src/app.js'

const server = app.listen(0)
await new Promise((resolve, reject) => {
  server.once('listening', resolve)
  server.once('error', reject)
})

try {
  const address = server.address()
  const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/health`)
  const payload = await response.json()
  if (!response.ok || payload.success !== true || payload.status !== 'healthy') {
    throw new Error('Podcast API health check failed')
  }
  process.stdout.write('Podcast API health check passed\n')
} finally {
  await new Promise(resolve => server.close(resolve))
}
