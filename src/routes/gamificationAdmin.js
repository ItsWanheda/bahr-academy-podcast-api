import { Router } from 'express'
import { verifyIdentity, requireAdmin } from '../middleware/identity.js'
import GamificationProfile from '../models/GamificationProfile.js'
import XPTransaction from '../models/XPTransaction.js'
import {
  getGamificationConfig,
  getGamificationAdminOverview,
  getGamificationLeaderboard,
  getAdminGamificationUser,
  getXpHistory,
  adjustUserXP,
  verifyLearningActivity,
  saveGamificationConfig,
  calculateLevel
} from '../services/gamification.js'

const router = Router()
router.use(verifyIdentity, requireAdmin)

router.get('/overview', async (req, res, next) => {
  try {
    const data = await getGamificationAdminOverview()
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.get('/config', async (req, res, next) => {
  try {
    const config = await getGamificationConfig()
    res.json({ success: true, data: config })
  } catch (error) {
    next(error)
  }
})

router.put('/config', async (req, res, next) => {
  try {
    const data = await saveGamificationConfig({
      payload: req.body,
      actorId: req.identity.userId,
      ipAddress: req.ip
    })
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.get('/leaderboard', async (req, res, next) => {
  try {
    const items = await getGamificationLeaderboard(req.query.limit)
    res.json({ success: true, data: { items } })
  } catch (error) {
    next(error)
  }
})

router.get('/transactions', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
    const filter = {}
    if (req.query.userId) filter.userId = String(req.query.userId).slice(0, 160)
    if (req.query.type) filter.type = String(req.query.type).slice(0, 80)
    if (req.query.from || req.query.to) {
      filter.createdAt = {}
      if (req.query.from && !Number.isNaN(Date.parse(req.query.from))) filter.createdAt.$gte = new Date(req.query.from)
      if (req.query.to && !Number.isNaN(Date.parse(req.query.to))) filter.createdAt.$lte = new Date(req.query.to)
    }
    const [items, total] = await Promise.all([
      XPTransaction.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      XPTransaction.countDocuments(filter)
    ])
    res.json({ success: true, data: { items, total, page, limit } })
  } catch (error) {
    next(error)
  }
})

router.get('/users/:userId', async (req, res, next) => {
  try {
    const userId = String(req.params.userId || '').trim()
    if (!userId || userId.length > 160) return res.status(400).json({ success: false, message: 'شناسه کاربر معتبر نیست.' })
    const data = await getAdminGamificationUser(userId)
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.get('/users/:userId/transactions', async (req, res, next) => {
  try {
    const userId = String(req.params.userId || '').trim()
    if (!userId || userId.length > 160) return res.status(400).json({ success: false, message: 'شناسه کاربر معتبر نیست.' })
    const data = await getXpHistory(userId, req.query)
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.post('/users/:userId/adjustments', async (req, res, next) => {
  try {
    const data = await adjustUserXP({
      userId: req.params.userId,
      actorId: req.identity.userId,
      amount: Number(req.body?.amount),
      reason: req.body?.reason,
      requestId: req.body?.requestId,
      ipAddress: req.ip
    })
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.post('/users/:userId/verified-activities', async (req, res, next) => {
  try {
    const data = await verifyLearningActivity({
      userId: req.params.userId,
      actorId: req.identity.userId,
      activityType: req.body?.activityType,
      sourceId: req.body?.sourceId,
      sourceTitle: req.body?.sourceTitle,
      reason: req.body?.reason,
      ipAddress: req.ip
    })
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.get('/users/:userId/rank', async (req, res, next) => {
  try {
    const profile = await GamificationProfile.findOne({ userId: req.params.userId }).select('totalXP').lean()
    if (!profile) return res.json({ success: true, data: { rank: null, totalXP: 0 } })
    const rank = await GamificationProfile.countDocuments({ totalXP: { $gt: profile.totalXP } }) + 1
    res.json({ success: true, data: { rank, totalXP: profile.totalXP } })
  } catch (error) {
    next(error)
  }
})

export default router
