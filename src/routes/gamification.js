import { Router } from 'express'
import { verifyIdentity } from '../middleware/identity.js'
import GamificationProfile from '../models/GamificationProfile.js'
import {
  getGamificationSummary,
  getXpHistory,
  getGamificationLeaderboard,
  startQuizAttempt,
  submitQuizAttempt,
  submitChallengeSolution
} from '../services/gamification.js'

const router = Router()
router.use(verifyIdentity)

router.get('/summary', async (req, res, next) => {
  try {
    const data = await getGamificationSummary(req.identity.userId)
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.get('/history', async (req, res, next) => {
  try {
    const data = await getXpHistory(req.identity.userId, req.query)
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.get('/leaderboard', async (req, res, next) => {
  try {
    const items = await getGamificationLeaderboard(20)
    const profile = await GamificationProfile.findOne({ userId: req.identity.userId }).select('totalXP').lean()
    const rank = profile?.totalXP > 0
      ? await GamificationProfile.countDocuments({ totalXP: { $gt: profile.totalXP } }) + 1
      : null
    res.json({ success: true, data: { items, ownRank: rank, ownXP: profile?.totalXP || 0 } })
  } catch (error) {
    next(error)
  }
})

router.post('/quizzes/:quizId/start', async (req, res, next) => {
  try {
    const data = await startQuizAttempt(req.identity.userId, req.params.quizId)
    res.status(201).json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.post('/quizzes/:quizId/submit', async (req, res, next) => {
  try {
    const { attemptId, answers } = req.body || {}
    const data = await submitQuizAttempt(req.identity.userId, req.params.quizId, attemptId, answers)
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

router.post('/challenges/:challengeId/submit', async (req, res, next) => {
  try {
    const data = await submitChallengeSolution(req.identity.userId, req.params.challengeId, req.body?.code)
    res.json({ success: true, data })
  } catch (error) {
    next(error)
  }
})

export default router
