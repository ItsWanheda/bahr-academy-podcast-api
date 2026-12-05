import { Router } from 'express'
import mongoose from 'mongoose'
import Podcast from '../models/Podcast.js'
import Episode from '../models/Episode.js'
import PodcastCategory from '../models/PodcastCategory.js'

const router = Router()

router.get('/categories', async (req, res, next) => {
  try {
    const items = await PodcastCategory.find({ isActive: true }).sort({ sortOrder: 1, title: 1 }).lean()
    res.json({ success: true, data: { items } })
  } catch (error) {
    next(error)
  }
})

router.get('/podcasts', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20))
    const filter = { isPublished: true }
    if (req.query.featured === 'true') filter.isFeatured = true
    if (req.query.category) filter.categoryIds = req.query.category
    if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) }
    const [items, total] = await Promise.all([
      Podcast.find(filter).populate('categoryIds').sort({ isFeatured: -1, publishedAt: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Podcast.countDocuments(filter)
    ])
    const podcastIds = items.map(item => item._id)
    const [episodes, episodeCounts] = await Promise.all([
      Episode.find({ podcastId: { $in: podcastIds }, isPublished: true }).sort({ publishedAt: -1 }).lean(),
      Episode.aggregate([
        { $match: { podcastId: { $in: podcastIds }, isPublished: true } },
        { $group: { _id: '$podcastId', count: { $sum: 1 } } }
      ])
    ])
    const countMap = new Map(episodeCounts.map(item => [String(item._id), item.count]))
    const grouped = new Map()
    for (const episode of episodes) {
      const key = String(episode.podcastId)
      const list = grouped.get(key) || []
      if (list.length < 6) list.push(episode)
      grouped.set(key, list)
    }
    res.json({
      success: true,
      data: {
        items: items.map(item => ({
          ...item,
          episodes: grouped.get(String(item._id)) || [],
          episodeCount: countMap.get(String(item._id)) || 0
        })),
        total,
        page,
        limit
      }
    })
  } catch (error) {
    next(error)
  }
})

router.get('/podcasts/:slug', async (req, res, next) => {
  try {
    const podcast = await Podcast.findOne({ slug: req.params.slug, isPublished: true }).populate('categoryIds').lean()
    if (!podcast) return res.status(404).json({ success: false, message: 'پادکست پیدا نشد' })
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20))
    const filter = { podcastId: podcast._id, isPublished: true }
    const [items, total] = await Promise.all([
      Episode.find(filter).sort({ publishedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Episode.countDocuments(filter)
    ])
    res.json({ success: true, data: { ...podcast, items, total, page, limit } })
  } catch (error) {
    next(error)
  }
})

router.get('/episodes', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 18))
    const filter = { isPublished: true }
    if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) }
    if (req.query.category) {
      const podcasts = await Podcast.find({ isPublished: true, categoryIds: req.query.category }).select('_id').lean()
      filter.podcastId = { $in: podcasts.map(item => item._id) }
    }
    const sort = req.query.sort === 'popular' ? { playCount: -1, publishedAt: -1 } : { publishedAt: -1, createdAt: -1 }
    const [items, total] = await Promise.all([
      Episode.find(filter).populate('podcastId', 'title slug coverImageUrl categoryIds').sort(sort).skip((page - 1) * limit).limit(limit).lean(),
      Episode.countDocuments(filter)
    ])
    res.json({ success: true, data: { items, total, page, limit, hasMore: page * limit < total } })
  } catch (error) {
    next(error)
  }
})

router.get('/episodes/popular', async (req, res, next) => {
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 30))
    const filter = { isPublished: true }
    if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) }
    if (req.query.category) {
      const podcasts = await Podcast.find({ isPublished: true, categoryIds: req.query.category }).select('_id').lean()
      filter.podcastId = { $in: podcasts.map(item => item._id) }
    }
    const [items, total] = await Promise.all([
      Episode.find(filter).populate('podcastId', 'title slug coverImageUrl categoryIds').sort({ playCount: -1, publishedAt: -1 }).limit(limit).lean(),
      Episode.countDocuments(filter)
    ])
    res.json({ success: true, data: { items, total, limit } })
  } catch (error) {
    next(error)
  }
})

router.get('/episodes/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه اپیزود معتبر نیست' })
    const episode = await Episode.findOne({ _id: req.params.id, isPublished: true }).populate('podcastId').lean()
    if (!episode) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    res.json({ success: true, data: episode })
  } catch (error) {
    next(error)
  }
})

router.post('/episodes/:id/play', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه اپیزود معتبر نیست' })
    const item = await Episode.findOneAndUpdate(
      { _id: req.params.id, isPublished: true },
      { $inc: { playCount: 1 } },
      { new: true, projection: { playCount: 1 } }
    ).lean()
    if (!item) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    res.json({ success: true, data: { playCount: item.playCount } })
  } catch (error) {
    next(error)
  }
})

router.get('/episodes/:id/stream', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'شناسه اپیزود معتبر نیست' })
    const episode = await Episode.findOne({ _id: req.params.id, isPublished: true }).select('audioUrl').lean()
    if (!episode) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    res.json({ success: true, data: { url: episode.audioUrl } })
  } catch (error) {
    next(error)
  }
})

export default router