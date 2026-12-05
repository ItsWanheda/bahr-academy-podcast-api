import { Router } from 'express'
import mongoose from 'mongoose'
import { verifyIdentity, requireAdmin } from '../middleware/identity.js'
import Podcast from '../models/Podcast.js'
import Episode from '../models/Episode.js'
import PodcastCategory from '../models/PodcastCategory.js'
import AdminAuditLog from '../models/AdminAuditLog.js'
import { createAudioUpload, deleteAudio } from '../services/supabaseStorage.js'

const router = Router()
router.use(verifyIdentity, requireAdmin)

async function audit(req, action, resourceType, resourceId = '', summary = '', metadata = {}) {
  await AdminAuditLog.create({
    actorId: req.identity.userId,
    action,
    resourceType,
    resourceId: String(resourceId || ''),
    summary,
    metadata,
    ipAddress: req.ip || ''
  })
}

function safeSlug(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '')
}

async function uniqueCategorySlug(title, excludeId) {
  const base = safeSlug(title) || 'category'
  let candidate = base
  let suffix = 2
  const filter = excludeId ? { _id: { $ne: excludeId } } : {}
  while (await PodcastCategory.exists({ ...filter, slug: candidate })) candidate = `${base}-${suffix++}`
  return candidate
}

router.get('/session', (req, res) => res.json({ success: true, data: { userId: req.identity.userId } }))

router.get('/podcasts', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10))
    const filter = {}
    if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) }
    if (req.query.status === 'published') filter.isPublished = true
    if (req.query.status === 'draft') filter.isPublished = false
    const [items, total] = await Promise.all([
      Podcast.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Podcast.countDocuments(filter)
    ])
    const counts = await Episode.aggregate([{ $match: { podcastId: { $in: items.map(item => item._id) } } }, { $group: { _id: '$podcastId', count: { $sum: 1 } } }])
    const countMap = new Map(counts.map(item => [String(item._id), item.count]))
    res.json({ success: true, data: { items: items.map(item => ({ ...item, episodeCount: countMap.get(String(item._id)) || 0 })), total, page, limit } })
  } catch (error) {
    next(error)
  }
})

router.post('/podcasts', async (req, res, next) => {
  try {
    const payload = req.body || {}
    if (!String(payload.title || '').trim() || !String(payload.slug || '').trim()) return res.status(400).json({ success: false, message: 'عنوان و شناسه یکتا الزامی است' })
    if (payload.contentMode !== 'single' && payload.sourceType === 'external' && !payload.rssFeedUrl) return res.status(400).json({ success: false, message: 'آدرس RSS الزامی است' })
    const item = await Podcast.create({
      ...payload,
      title: String(payload.title).trim(),
      slug: safeSlug(payload.slug),
      contentMode: payload.contentMode === 'single' ? 'single' : 'series',
      sourceType: payload.contentMode === 'single' ? 'academy' : payload.sourceType,
      createdBy: req.identity.userId,
      updatedBy: req.identity.userId,
      publishedAt: payload.isPublished ? new Date() : null
    })
    await audit(req, 'podcast.create', 'podcast', item._id, item.title)
    res.status(201).json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.get('/podcasts/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const item = await Podcast.findById(req.params.id).lean()
    if (!item) return res.status(404).json({ success: false, message: 'مجموعه پیدا نشد' })
    res.json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.patch('/podcasts/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const payload = { ...req.body, updatedBy: req.identity.userId }
    if (payload.slug) payload.slug = safeSlug(payload.slug)
    if (payload.isPublished && !payload.publishedAt) payload.publishedAt = new Date()
    const item = await Podcast.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true })
    if (!item) return res.status(404).json({ success: false, message: 'مجموعه پیدا نشد' })
    await audit(req, 'podcast.update', 'podcast', item._id, item.title)
    res.json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.delete('/podcasts/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const item = await Podcast.findById(req.params.id)
    if (!item) return res.status(404).json({ success: false, message: 'مجموعه پیدا نشد' })
    const episodes = await Episode.find({ podcastId: item._id }).select('storagePath').lean()
    await Promise.all(episodes.map(episode => episode.storagePath ? deleteAudio(episode.storagePath) : Promise.resolve()))
    await Episode.deleteMany({ podcastId: item._id })
    await item.deleteOne()
    await audit(req, 'podcast.delete', 'podcast', item._id, item.title)
    res.json({ success: true })
  } catch (error) {
    next(error)
  }
})

router.get('/podcasts/:podcastId/episodes', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.podcastId)) return res.status(400).json({ success: false, message: 'شناسه مجموعه معتبر نیست' })
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
    const filter = { podcastId: req.params.podcastId }
    const [items, total] = await Promise.all([
      Episode.find(filter).sort({ publishedAt: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Episode.countDocuments(filter)
    ])
    res.json({ success: true, data: { items, total, page, limit } })
  } catch (error) {
    next(error)
  }
})

router.post('/podcasts/:podcastId/episodes', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.podcastId)) return res.status(400).json({ success: false, message: 'شناسه مجموعه معتبر نیست' })
    const podcast = await Podcast.findById(req.params.podcastId)
    if (!podcast) return res.status(404).json({ success: false, message: 'مجموعه پیدا نشد' })
    const payload = req.body || {}
    if (!String(payload.title || '').trim() || !String(payload.audioUrl || '').trim()) return res.status(400).json({ success: false, message: 'عنوان و آدرس فایل رسانه‌ای الزامی است' })
    if (podcast.contentMode === 'single' && await Episode.exists({ podcastId: podcast._id })) return res.status(409).json({ success: false, message: 'برای این پادکست تک‌رسانه‌ای قبلاً یک فایل ثبت شده است' })
    const item = await Episode.create({
      ...payload,
      podcastId: podcast._id,
      slug: safeSlug(payload.slug || payload.title),
      mediaType: payload.mediaType === 'video' || String(payload.mimeType || '').startsWith('video/') ? 'video' : 'audio',
      createdBy: req.identity.userId,
      updatedBy: req.identity.userId,
      publishedAt: payload.isPublished ? new Date(payload.publishedAt || Date.now()) : null
    })
    await audit(req, 'episode.create', 'episode', item._id, item.title)
    res.status(201).json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.get('/episodes/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const item = await Episode.findById(req.params.id).lean()
    if (!item) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    res.json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.patch('/episodes/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const payload = { ...req.body, updatedBy: req.identity.userId }
    if (payload.slug) payload.slug = safeSlug(payload.slug)
    if (payload.isPublished && !payload.publishedAt) payload.publishedAt = new Date()
    const item = await Episode.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true })
    if (!item) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    await audit(req, 'episode.update', 'episode', item._id, item.title)
    res.json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.delete('/episodes/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const item = await Episode.findById(req.params.id)
    if (!item) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    if (item.storagePath) await deleteAudio(item.storagePath)
    await item.deleteOne()
    await audit(req, 'episode.delete', 'episode', item._id, item.title)
    res.json({ success: true })
  } catch (error) {
    next(error)
  }
})

router.post('/uploads/sign', async (req, res, next) => {
  try {
    const { fileName, mimeType, fileSize } = req.body || {}
    const allowedTypes = ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/x-m4a', 'video/mp4']
    if (!fileName || !allowedTypes.includes(mimeType)) return res.status(400).json({ success: false, message: 'نوع فایل صوتی یا ویدئویی پشتیبانی نمی‌شود' })
    if (!Number.isFinite(Number(fileSize)) || Number(fileSize) <= 0 || Number(fileSize) > 52428800) return res.status(400).json({ success: false, message: 'حجم فایل باید حداکثر ۵۰ مگابایت باشد' })
    const safeName = String(fileName).normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100)
    const path = `episodes/${new mongoose.Types.ObjectId()}/${safeName}`
    const upload = await createAudioUpload(path)
    res.status(201).json({ success: true, data: upload })
  } catch (error) {
    next(error)
  }
})

router.get('/categories', async (req, res, next) => {
  try {
    const items = await PodcastCategory.find().sort({ sortOrder: 1, title: 1 }).lean()
    res.json({ success: true, data: { items } })
  } catch (error) {
    next(error)
  }
})

router.post('/categories', async (req, res, next) => {
  try {
    const payload = req.body || {}
    const title = String(payload.title || '').trim()
    if (!title) return res.status(400).json({ success: false, message: 'عنوان دسته‌بندی الزامی است' })
    const slug = await uniqueCategorySlug(title)
    const item = await PodcastCategory.create({ title, slug, isActive: payload.isActive !== false })
    await audit(req, 'category.create', 'category', item._id, item.title)
    res.status(201).json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.patch('/categories/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const payload = { ...req.body }
    const current = await PodcastCategory.findById(req.params.id)
    if (!current) return res.status(404).json({ success: false, message: 'دسته‌بندی پیدا نشد' })
    if (payload.title !== undefined) {
      payload.title = String(payload.title || '').trim()
      if (!payload.title) return res.status(400).json({ success: false, message: 'عنوان دسته‌بندی الزامی است' })
      payload.slug = await uniqueCategorySlug(payload.title, current._id)
    }
    delete payload.description
    delete payload.icon
    delete payload.sortOrder
    const item = await PodcastCategory.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true })
    await audit(req, 'category.update', 'category', item._id, item.title)
    res.json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.delete('/categories/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه معتبر نیست' })
    const item = await PodcastCategory.findByIdAndDelete(req.params.id)
    if (!item) return res.status(404).json({ success: false, message: 'دسته‌بندی پیدا نشد' })
    await Podcast.updateMany({ categoryIds: item._id }, { $pull: { categoryIds: item._id } })
    await audit(req, 'category.delete', 'category', item._id, item.title)
    res.json({ success: true })
  } catch (error) {
    next(error)
  }
})

router.get('/analytics', async (req, res, next) => {
  try {
    const [
      podcastCount,
      publishedPodcastCount,
      episodeCount,
      publishedEpisodeCount,
      categoryCount,
      playSummary,
      topEpisodes,
      recentEpisodes
    ] = await Promise.all([
      Podcast.countDocuments(),
      Podcast.countDocuments({ isPublished: true }),
      Episode.countDocuments(),
      Episode.countDocuments({ isPublished: true }),
      PodcastCategory.countDocuments({ isActive: true }),
      Episode.aggregate([{ $group: { _id: null, totalPlays: { $sum: '$playCount' } } }]),
      Episode.aggregate([
        { $match: { isPublished: true } },
        { $sort: { playCount: -1, publishedAt: -1 } },
        { $limit: 10 },
        { $lookup: { from: 'podcasts', localField: 'podcastId', foreignField: '_id', as: 'podcast' } },
        { $unwind: { path: '$podcast', preserveNullAndEmptyArrays: true } },
        { $project: { title: 1, playCount: 1, durationSeconds: 1, publishedAt: 1, podcastTitle: '$podcast.title' } }
      ]),
      Episode.find().sort({ createdAt: -1 }).limit(8).populate('podcastId', 'title').lean()
    ])
    res.json({
      success: true,
      data: {
        podcastCount,
        publishedPodcastCount,
        episodeCount,
        publishedEpisodeCount,
        categoryCount,
        totalPlays: playSummary[0]?.totalPlays || 0,
        topEpisodes,
        recentEpisodes
      }
    })
  } catch (error) {
    next(error)
  }
})

router.get('/audit-logs', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
    const [items, total] = await Promise.all([
      AdminAuditLog.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      AdminAuditLog.countDocuments()
    ])
    res.json({ success: true, data: { items, total, page, limit } })
  } catch (error) {
    next(error)
  }
})

export default router