import { Router } from 'express'
import mongoose from 'mongoose'
import { verifyIdentity } from '../middleware/identity.js'
import Episode from '../models/Episode.js'
import ListeningProgress from '../models/ListeningProgress.js'
import PlaybackState from '../models/PlaybackState.js'
import Bookmark from '../models/Bookmark.js'

const router = Router()
router.use(verifyIdentity)

router.get('/identity', (req, res) => {
  res.json({ success: true, data: { userId: req.identity.userId } })
})

router.get('/playback', async (req, res, next) => {
  try {
    const item = await PlaybackState.findOne({ userId: req.identity.userId }).populate({ path: 'episodeId', populate: { path: 'podcastId' } }).lean()
    res.json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.put('/playback', async (req, res, next) => {
  try {
    const { episodeId, positionSeconds = 0, playbackRate = 1 } = req.body || {}
    if (!mongoose.isValidObjectId(episodeId)) return res.status(400).json({ success: false, message: 'شناسه اپیزود معتبر نیست' })
    const episode = await Episode.findOne({ _id: episodeId, isPublished: true }).select('podcastId durationSeconds').lean()
    if (!episode) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    const position = Math.max(0, Math.min(Number(positionSeconds) || 0, episode.durationSeconds || Number.MAX_SAFE_INTEGER))
    const rate = Math.max(0.5, Math.min(3, Number(playbackRate) || 1))
    const [state] = await Promise.all([
      PlaybackState.findOneAndUpdate(
        { userId: req.identity.userId },
        { episodeId, positionSeconds: position, playbackRate: rate, updatedAt: new Date() },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ),
      ListeningProgress.findOneAndUpdate(
        { userId: req.identity.userId, episodeId },
        {
          podcastId: episode.podcastId,
          positionSeconds: position,
          durationSeconds: episode.durationSeconds || 0,
          playbackRate: rate,
          completed: episode.durationSeconds > 0 && position >= episode.durationSeconds * 0.95,
          lastListenedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      )
    ])
    res.json({ success: true, data: state })
  } catch (error) {
    next(error)
  }
})

router.get('/progress', async (req, res, next) => {
  try {
    const items = await ListeningProgress.find({ userId: req.identity.userId }).populate('episodeId').populate('podcastId').sort({ lastListenedAt: -1 }).limit(100).lean()
    res.json({ success: true, data: { items } })
  } catch (error) {
    next(error)
  }
})

router.get('/bookmarks', async (req, res, next) => {
  try {
    const items = await Bookmark.find({ userId: req.identity.userId }).populate({ path: 'episodeId', populate: { path: 'podcastId' } }).sort({ createdAt: -1 }).lean()
    res.json({ success: true, data: { items } })
  } catch (error) {
    next(error)
  }
})

router.put('/bookmarks/:episodeId', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.episodeId)) return res.status(400).json({ success: false, message: 'شناسه اپیزود معتبر نیست' })
    const episode = await Episode.findOne({ _id: req.params.episodeId, isPublished: true }).select('_id').lean()
    if (!episode) return res.status(404).json({ success: false, message: 'اپیزود پیدا نشد' })
    const item = await Bookmark.findOneAndUpdate(
      { userId: req.identity.userId, episodeId: episode._id },
      { userId: req.identity.userId, episodeId: episode._id },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )
    res.json({ success: true, data: item })
  } catch (error) {
    next(error)
  }
})

router.delete('/bookmarks/:episodeId', async (req, res, next) => {
  try {
    await Bookmark.deleteOne({ userId: req.identity.userId, episodeId: req.params.episodeId })
    res.json({ success: true })
  } catch (error) {
    next(error)
  }
})

export default router