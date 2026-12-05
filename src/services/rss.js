import dns from 'node:dns/promises'
import net from 'node:net'
import Parser from 'rss-parser'
import Episode from '../models/Episode.js'

const parser = new Parser({
  timeout: 10000,
  headers: { 'User-Agent': process.env.PODCAST_RSS_USER_AGENT || 'BahrAcademyPodcast/1.0' }
})

function isPrivateIpv4(address) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return true
  const [a, b] = parts
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
}

function isPrivateAddress(address) {
  const version = net.isIP(address)
  if (version === 4) return isPrivateIpv4(address)
  if (version === 6) {
    const normalized = address.toLowerCase()
    return normalized === '::1' || normalized === '::' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:') || normalized.startsWith('::ffff:') || normalized.startsWith('2001:db8:')
  }
  return true
}

async function assertPublicUrl(value) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('آدرس RSS معتبر نیست')
  const hostname = url.hostname.toLowerCase()
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) throw new Error('آدرس داخلی برای RSS مجاز نیست')
  const addresses = net.isIP(hostname) ? [{ address: hostname }] : await dns.lookup(hostname, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) throw new Error('مقصد RSS باید یک میزبان عمومی باشد')
  return url
}

async function fetchFeed(urlValue) {
  let current = await assertPublicUrl(urlValue)
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(current, {
      headers: { 'User-Agent': process.env.PODCAST_RSS_USER_AGENT || 'BahrAcademyPodcast/1.0', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
      redirect: 'manual',
      signal: AbortSignal.timeout(12000)
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location) throw new Error('مسیر انتقال RSS معتبر نیست')
      current = await assertPublicUrl(new URL(location, current).toString())
      continue
    }
    if (!response.ok) throw new Error(`دریافت RSS با وضعیت ${response.status} ناموفق بود`)
    const contentLength = Number(response.headers.get('content-length') || 0)
    if (contentLength > 3 * 1024 * 1024) throw new Error('حجم RSS بیش از حد مجاز است')
    const xml = await response.text()
    if (xml.length > 3 * 1024 * 1024) throw new Error('حجم RSS بیش از حد مجاز است')
    return parser.parseString(xml)
  }
  throw new Error('تعداد انتقال‌های RSS بیش از حد مجاز است')
}

function parseDuration(value) {
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value))
  const parts = String(value || '').split(':').map(Number)
  if (!parts.length || parts.some(part => !Number.isFinite(part))) return 0
  return parts.reduce((total, part) => total * 60 + part, 0)
}

function slugify(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '')
}

export async function syncRssFeed(podcast) {
  const feed = await fetchFeed(podcast.rssFeedUrl)
  const items = (feed.items || []).slice(0, 200)
  const operations = []

  for (const [index, item] of items.entries()) {
    const audioUrl = item.enclosure?.url || item.enclosure?.url?.href || ''
    if (!audioUrl || !/^https?:\/\//i.test(audioUrl)) continue
    const title = String(item.title || `اپیزود ${index + 1}`).slice(0, 180)
    const externalGuid = String(item.guid || item.id || item.link || audioUrl).slice(0, 500)
    const slug = slugify(title) || `episode-${index + 1}`
    const image = item.itunes?.image || item.image?.url || feed.image?.url || podcast.coverImageUrl
    const publishedAt = item.isoDate || item.pubDate ? new Date(item.isoDate || item.pubDate) : null
    const durationSeconds = parseDuration(item.itunes?.duration || item.duration)
    const mimeType = String(item.enclosure?.type || '').toLowerCase()
    const mediaType = mimeType.startsWith('video/') || /\\.mp4(?:$|[?#])/i.test(audioUrl) ? 'video' : 'audio'
    const episodeNumber = Number(item.itunes?.episode || item.episode || 0) || null
    const seasonNumber = Number(item.itunes?.season || item.season || 0) || null

    operations.push({
      updateOne: {
        filter: { podcastId: podcast._id, externalGuid },
        update: {
          $set: {
            podcastId: podcast._id,
            title,
            slug: `${slug}-${Buffer.from(externalGuid).toString('base64url').slice(0, 8).toLowerCase()}`,
            description: String(item.contentSnippet || item.content || item.summary || '').slice(0, 10000),
            coverImageUrl: image || '',
            audioSource: 'external',
            mediaType,
            mimeType: mimeType || (mediaType === 'video' ? 'video/mp4' : ''),
            audioUrl,
            storagePath: '',
            durationSeconds,
            episodeNumber,
            seasonNumber,
            publishedAt: publishedAt && !Number.isNaN(publishedAt.getTime()) ? publishedAt : null,
            isPublished: true,
            externalGuid
          }
        },
        upsert: true
      }
    })
  }

  if (operations.length) await Episode.bulkWrite(operations, { ordered: false })
  return {
    title: feed.title || podcast.title,
    synced: operations.length,
    itemCount: (feed.items || []).length,
    truncated: (feed.items || []).length > 200
  }
}
