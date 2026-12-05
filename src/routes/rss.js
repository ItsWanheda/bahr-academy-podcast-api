import { Router } from 'express'
import mongoose from 'mongoose'
import { verifyIdentity, requireAdmin } from '../middleware/identity.js'
import Podcast from '../models/Podcast.js'
import AdminAuditLog from '../models/AdminAuditLog.js'
import { syncRssFeed } from '../services/rss.js'

const router = Router()
router.use(verifyIdentity, requireAdmin)

router.post('/sync/:podcastId', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.podcastId)) return res.status(400).json({ success: false, message: 'شناسه مجموعه معتبر نیست' })
    const podcast = await Podcast.findById(req.params.podcastId)
    if (!podcast) return res.status(404).json({ success: false, message: 'مجموعه پیدا نشد' })
    if (podcast.sourceType !== 'external' || !podcast.rssFeedUrl) return res.status(400).json({ success: false, message: 'برای این مجموعه RSS تعریف نشده است' })
    const result = await syncRssFeed(podcast)
    await AdminAuditLog.create({
      actorId: req.identity.userId,
      action: 'rss.sync',
      resourceType: 'podcast',
      resourceId: String(podcast._id),
      summary: `همگام‌سازی RSS: ${result.synced} اپیزود`,
      metadata: result,
      ipAddress: req.ip || ''
    })
    res.json({ success: true, data: result })
  } catch (error) {
    next(error)
  }
})

export default router