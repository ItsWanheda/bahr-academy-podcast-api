import app from './src/app.js'

const port = Number(process.env.PORT) || 4000

app.listen(port, () => {
  process.stdout.write(`Podcast API listening on ${port}\n`)
})
