import mongoose from 'mongoose'
import { randomInt, randomUUID } from 'node:crypto'
import GamificationProfile from '../models/GamificationProfile.js'
import XPTransaction from '../models/XPTransaction.js'
import GamificationReceipt from '../models/GamificationReceipt.js'
import GamificationConfig from '../models/GamificationConfig.js'
import QuizAttempt from '../models/QuizAttempt.js'
import AdminAuditLog from '../models/AdminAuditLog.js'
import { findQuiz } from './quizCatalog.js'
import { assertTransactionsSupported } from '../config/database.js'

const defaultLevels = [
  { number: 1, title: 'Beginner', requiredXP: 0 },
  { number: 2, title: 'Explorer', requiredXP: 150 },
  { number: 3, title: 'Learner', requiredXP: 350 },
  { number: 4, title: 'Apprentice', requiredXP: 600 },
  { number: 5, title: 'Intermediate', requiredXP: 900 },
  { number: 6, title: 'Skilled', requiredXP: 1300 },
  { number: 7, title: 'Advanced', requiredXP: 1800 },
  { number: 8, title: 'Expert', requiredXP: 2400 },
  { number: 9, title: 'Master', requiredXP: 3200 },
  { number: 10, title: 'Grandmaster', requiredXP: 4200 }
]

const defaultRewards = {
  lessonCompleted: 20,
  courseCompleted: 150,
  quizParticipated: 20,
  quizPassed: 10,
  challengeSolved: 40,
  dailyActivity: 5,
  streak7: 25,
  streak30: 100
}

const defaultAchievements = [
  { id: 'first-step', title: 'First Step', description: 'Complete your first lesson.', activityCount: 'lessonsCompleted', threshold: 1 },
  { id: 'dedicated-learner', title: 'Dedicated Learner', description: 'Complete 10 lessons.', activityCount: 'lessonsCompleted', threshold: 10 },
  { id: 'knowledge-seeker', title: 'Knowledge Seeker', description: 'Participate in 5 quizzes.', activityCount: 'quizzesParticipated', threshold: 5 },
  { id: 'problem-solver', title: 'Problem Solver', description: 'Solve 10 challenges.', activityCount: 'challengesSolved', threshold: 10 },
  { id: 'course-master', title: 'Course Master', description: 'Complete your first course.', activityCount: 'coursesCompleted', threshold: 1 }
]

const defaultEnabled = {
  lessonCompleted: true,
  courseCompleted: true,
  quizParticipated: true,
  quizPassed: true,
  challengeSolved: true,
  dailyActivity: true,
  streak7: true,
  streak30: true
}

const countFields = {
  lesson_completed: 'lessonsCompleted',
  course_completed: 'coursesCompleted',
  quiz_participated: 'quizzesParticipated',
  challenge_solved: 'challengesSolved'
}

const rewardFields = {
  lesson_completed: 'lessonCompleted',
  course_completed: 'courseCompleted',
  quiz_participated: 'quizParticipated',
  challenge_solved: 'challengeSolved'
}

function httpError(message, statusCode = 400) {
  const error = new Error(message)
  error.statusCode = statusCode
  return error
}

export function defaultGamificationConfig() {
  return {
    configKey: 'default',
    rewards: { ...defaultRewards },
    activitiesEnabled: { ...defaultEnabled },
    levels: defaultLevels.map(level => ({ ...level })),
    achievements: defaultAchievements.map(item => ({ ...item }))
  }
}

export async function getGamificationConfig(session) {
  const options = { upsert: true, new: true, setDefaultsOnInsert: true }
  if (session) options.session = session
  return GamificationConfig.findOneAndUpdate(
    { configKey: 'default' },
    { $setOnInsert: defaultGamificationConfig() },
    options
  )
}

export function calculateLevel(totalXP, configuredLevels = defaultLevels) {
  const xp = Math.max(0, Math.floor(Number(totalXP) || 0))
  const levels = [...configuredLevels].sort((a, b) => a.number - b.number)
  let current = levels[0] || defaultLevels[0]
  for (const level of levels) {
    if (xp >= level.requiredXP) current = level
    else break
  }
  const next = levels.find(level => level.number > current.number) || null
  const previousXP = current.requiredXP
  const nextXP = next?.requiredXP ?? current.requiredXP
  const span = nextXP - previousXP
  const progress = next && span > 0 ? Math.max(0, Math.min(100, Math.floor(((xp - previousXP) / span) * 100))) : 100
  return {
    number: current.number,
    title: current.title,
    requiredXP: current.requiredXP,
    nextLevel: next ? { number: next.number, title: next.title, requiredXP: next.requiredXP } : null,
    xpToNextLevel: next ? Math.max(0, next.requiredXP - xp) : 0,
    progress
  }
}

async function ensureProfile(session, userId) {
  return GamificationProfile.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId } },
    { upsert: true, new: true, setDefaultsOnInsert: true, session }
  )
}

async function grantXPInTransaction(session, profile, {
  amount,
  type,
  idempotencyKey,
  sourceType = '',
  sourceId = '',
  sourceTitle = '',
  reason = '',
  actorId = '',
  metadata = {}
}) {
  if (!Number.isSafeInteger(amount) || amount === 0) return false
  const existing = await XPTransaction.findOne({ userId: profile.userId, idempotencyKey }).session(session)
  if (existing) return false
  const nextBalance = profile.totalXP + amount
  if (nextBalance < 0) throw httpError('XP balance cannot be lower than zero.', 409)
  if (!Number.isSafeInteger(nextBalance)) throw httpError('XP balance exceeds the supported range.', 400)
  profile.totalXP = nextBalance
  await XPTransaction.create([{
    userId: profile.userId,
    amount,
    balanceAfter: nextBalance,
    type,
    sourceType,
    sourceId: String(sourceId || ''),
    sourceTitle: String(sourceTitle || ''),
    idempotencyKey,
    reason: String(reason || ''),
    actorId: String(actorId || ''),
    metadata
  }], { session })
  return true
}

function unlockAchievements(profile, achievements) {
  const unlocked = new Set((profile.achievements || []).map(item => item.achievementId))
  for (const achievement of achievements || []) {
    if (unlocked.has(achievement.id)) continue
    const count = profile.activityCounts?.[achievement.activityCount] || 0
    if (count >= achievement.threshold) {
      profile.achievements.push({ achievementId: achievement.id, unlockedAt: new Date() })
      unlocked.add(achievement.id)
    }
  }
}

async function processLearningActivity(session, {
  userId,
  eventKey,
  activityType,
  sourceId,
  sourceTitle = '',
  countEventId = '',
  coreIdempotencyKey,
  extraRewards = [],
  actorId = '',
  reason = '',
  metadata = {}
}) {
  const existingReceipt = await GamificationReceipt.findOne({ userId, eventKey }).session(session)
  if (existingReceipt) return { duplicate: true, awardedXP: 0, totalXP: null }

  await GamificationReceipt.create([{
    userId,
    eventKey,
    activityType,
    sourceId: String(sourceId || ''),
    sourceTitle: String(sourceTitle || ''),
    actorId,
    reason,
    metadata
  }], { session })

  const profile = await ensureProfile(session, userId)
  const config = await getGamificationConfig(session)
  const rewardField = rewardFields[activityType]
  const countField = countFields[activityType]
  let awardedXP = 0

  if (countField) {
    const countEventKey = 'activity-count:' + activityType + ':' + String(countEventId || sourceId || eventKey)
    const counted = await GamificationReceipt.findOne({ userId, eventKey: countEventKey }).session(session)
    if (!counted) {
      await GamificationReceipt.create([{
        userId,
        eventKey: countEventKey,
        activityType,
        sourceId: String(sourceId || ''),
        sourceTitle: String(sourceTitle || ''),
        actorId,
        reason,
        metadata: { countOnly: true }
      }], { session })
      profile.activityCounts[countField] = (profile.activityCounts[countField] || 0) + 1
    }
  }

  if (rewardField && config.activitiesEnabled?.[rewardField] !== false) {
    const amount = Number(config.rewards?.[rewardField] || 0)
    const granted = await grantXPInTransaction(session, profile, {
      amount,
      type: activityType,
      idempotencyKey: coreIdempotencyKey,
      sourceType: activityType,
      sourceId,
      sourceTitle,
      actorId,
      reason,
      metadata
    })
    if (granted) awardedXP += amount
  }

  for (const reward of extraRewards) {
    if (config.activitiesEnabled?.[reward.enabledKey] === false) continue
    const amount = Number(config.rewards?.[reward.rewardKey] || 0)
    const granted = await grantXPInTransaction(session, profile, {
      amount,
      type: reward.type,
      idempotencyKey: reward.idempotencyKey,
      sourceType: reward.sourceType || activityType,
      sourceId,
      sourceTitle,
      actorId,
      reason,
      metadata
    })
    if (granted) awardedXP += amount
  }

  const today = new Date().toISOString().slice(0, 10)
  if (profile.lastActivityDate !== today) {
    const yesterday = new Date(Date.parse(today + 'T00:00:00.000Z') - 86400000).toISOString().slice(0, 10)
    if (!profile.lastActivityDate) {
      profile.currentStreak = 1
      profile.streakStartDate = today
    } else if (profile.lastActivityDate === yesterday) {
      profile.currentStreak += 1
    } else {
      profile.currentStreak = 1
      profile.streakStartDate = today
    }
    profile.bestStreak = Math.max(profile.bestStreak, profile.currentStreak)
    profile.lastActivityDate = today

    if (config.activitiesEnabled?.dailyActivity !== false) {
      const dailyAmount = Number(config.rewards?.dailyActivity || 0)
      if (await grantXPInTransaction(session, profile, {
        amount: dailyAmount,
        type: 'daily_activity',
        idempotencyKey: 'daily:' + today,
        sourceType: 'engagement',
        sourceId: today,
        sourceTitle: 'Daily learning activity',
        metadata: { activityType }
      })) awardedXP += dailyAmount
    }

    if (profile.currentStreak === 7 && config.activitiesEnabled?.streak7 !== false) {
      const streakAmount = Number(config.rewards?.streak7 || 0)
      if (await grantXPInTransaction(session, profile, {
        amount: streakAmount,
        type: 'streak_7',
        idempotencyKey: 'streak7:' + profile.streakStartDate,
        sourceType: 'streak',
        sourceId: profile.streakStartDate,
        sourceTitle: '7-day learning streak'
      })) awardedXP += streakAmount
    }

    if (profile.currentStreak === 30 && config.activitiesEnabled?.streak30 !== false) {
      const streakAmount = Number(config.rewards?.streak30 || 0)
      if (await grantXPInTransaction(session, profile, {
        amount: streakAmount,
        type: 'streak_30',
        idempotencyKey: 'streak30:' + profile.streakStartDate,
        sourceType: 'streak',
        sourceId: profile.streakStartDate,
        sourceTitle: '30-day learning streak'
      })) awardedXP += streakAmount
    }
  }

  unlockAchievements(profile, config.achievements)
  await profile.save({ session })
  return { duplicate: false, awardedXP, totalXP: profile.totalXP, profile }
}

export async function getGamificationSummary(userId) {
  const [profileDoc, config] = await Promise.all([
    GamificationProfile.findOne({ userId }).lean(),
    getGamificationConfig()
  ])
  const profile = profileDoc || {
    userId,
    totalXP: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastActivityDate: '',
    activityCounts: { lessonsCompleted: 0, coursesCompleted: 0, quizzesParticipated: 0, challengesSolved: 0 },
    achievements: []
  }
  const level = calculateLevel(profile.totalXP, config.levels)
  const achievements = config.achievements.map(item => ({
    ...item,
    unlockedAt: profile.achievements?.find(entry => entry.achievementId === item.id)?.unlockedAt || null
  }))
  return {
    userId,
    totalXP: profile.totalXP,
    level,
    currentStreak: profile.currentStreak,
    bestStreak: profile.bestStreak,
    lastActivityDate: profile.lastActivityDate,
    activityCounts: profile.activityCounts,
    achievements,
    updatedAt: profile.updatedAt || null
  }
}

export async function getXpHistory(userId, { page = 1, limit = 20 } = {}) {
  const safePage = Math.max(1, Number(page) || 1)
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20))
  const filter = { userId }
  const [items, total] = await Promise.all([
    XPTransaction.find(filter).sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).lean(),
    XPTransaction.countDocuments(filter)
  ])
  return { items, total, page: safePage, limit: safeLimit }
}

export async function getGamificationLeaderboard(limit = 20) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20))
  const config = await getGamificationConfig()
  const items = await GamificationProfile.find({ totalXP: { $gt: 0 } })
    .sort({ totalXP: -1, updatedAt: 1, _id: 1 })
    .limit(safeLimit)
    .select('userId totalXP currentStreak bestStreak')
    .lean()
  return items.map((item, index) => ({
    rank: index + 1,
    userId: item.userId,
    totalXP: item.totalXP,
    level: calculateLevel(item.totalXP, config.levels),
    currentStreak: item.currentStreak,
    bestStreak: item.bestStreak
  }))
}

function shuffled(items) {
  const values = [...items]
  for (let index = values.length - 1; index > 0; index -= 1) {
    const next = randomInt(index + 1)
    ;[values[index], values[next]] = [values[next], values[index]]
  }
  return values
}

export async function startQuizAttempt(userId, quizId) {
  const quiz = findQuiz(quizId)
  if (!quiz) throw httpError('آزمون موردنظر پیدا نشد.', 404)
  const recentAttempts = await QuizAttempt.countDocuments({ userId, createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) } })
  if (recentAttempts >= 20) throw httpError('تعداد شروع آزمون در این ساعت بیش از حد مجاز است.', 429)
  const attemptQuestions = quiz.questions.map((question, index) => {
    const correctId = randomUUID()
    const options = shuffled(question.options.map((text, optionIndex) => ({
      id: optionIndex === question.correctIndex ? correctId : randomUUID(),
      text
    })))
    return { id: 'question-' + (index + 1), text: question.text, options, correctOptionId: correctId }
  })
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000)
  const [attempt] = await QuizAttempt.create([{
    userId,
    quizId: quiz.id,
    quizTitle: quiz.title,
    questions: attemptQuestions,
    expiresAt
  }])
  return {
    attemptId: String(attempt._id),
    quizId: quiz.id,
    quizTitle: quiz.title,
    expiresAt,
    questions: attempt.questions.map(question => ({
      id: question.id,
      text: question.text,
      options: question.options.map(option => ({ id: option.id, text: option.text }))
    }))
  }
}

export async function submitQuizAttempt(userId, quizId, attemptId, answers) {
  if (!mongoose.isValidObjectId(attemptId)) throw httpError('شناسه آزمون معتبر نیست.')
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw httpError('پاسخ‌های آزمون معتبر نیستند.')
  await assertTransactionsSupported()
  const session = await mongoose.startSession()
  let result
  try {
    await session.withTransaction(async () => {
      const attempt = await QuizAttempt.findOne({ _id: attemptId, userId, quizId: String(quizId) }).session(session)
      if (!attempt) throw httpError('آزمون پیدا نشد.', 404)
      if (attempt.submittedAt) {
        const profile = await GamificationProfile.findOne({ userId }).session(session)
        result = {
          quizId: String(quizId),
          quizTitle: attempt.quizTitle,
          score: attempt.score,
          totalQuestions: attempt.questions.length,
          passed: attempt.passed,
          awardedXP: attempt.awardedXP || 0,
          totalXP: profile?.totalXP || 0,
          duplicate: true
        }
        return
      }
      if (attempt.expiresAt <= new Date()) throw httpError('زمان آزمون به پایان رسیده است.', 410)
      const score = attempt.questions.reduce((total, question) =>
        total + (answers[question.id] === question.correctOptionId ? 1 : 0), 0)
      const passed = score >= 10

      const extraRewards = passed ? [{
        rewardKey: 'quizPassed',
        enabledKey: 'quizPassed',
        idempotencyKey: 'quiz:' + quizId + ':passed',
        type: 'quiz_passed'
      }] : []
      const activity = await processLearningActivity(session, {
        userId,
        eventKey: 'quiz-attempt:' + attemptId,
        activityType: 'quiz_participated',
        sourceId: quizId,
        sourceTitle: attempt.quizTitle,
        countEventId: 'attempt:' + String(attempt._id),
        coreIdempotencyKey: 'quiz:' + quizId + ':participation',
        extraRewards,
        metadata: { score, passed, attemptId: String(attempt._id) }
      })
      attempt.submittedAt = new Date()
      attempt.score = score
      attempt.passed = passed
      attempt.awardedXP = activity.awardedXP
      await attempt.save({ session })
      result = {
        quizId: String(quizId),
        quizTitle: attempt.quizTitle,
        score,
        totalQuestions: attempt.questions.length,
        passed,
        awardedXP: activity.awardedXP,
        totalXP: activity.totalXP,
        duplicate: activity.duplicate
      }
    })
  } finally {
    await session.endSession()
  }
  return result
}

function removeNonCodeJavaScript(source) {
  let output = ''
  let state = 'code'
  let escaped = false
  let regexClass = false
  let lastToken = ''

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    const following = source[index + 1]

    if (state === 'line-comment') {
      output += character === '\n' ? '\n' : ' '
      if (character === '\n') state = 'code'
      continue
    }

    if (state === 'block-comment') {
      output += character === '\n' ? '\n' : ' '
      if (character === '*' && following === '/') {
        output += ' '
        index += 1
        state = 'code'
      }
      continue
    }

    if (state === 'single' || state === 'double' || state === 'template') {
      output += character === '\n' ? '\n' : ' '
      if (escaped) {
        escaped = false
        continue
      }
      if (character === '\\') {
        escaped = true
        continue
      }
      if ((state === 'single' && character === "'") ||
          (state === 'double' && character === '"') ||
          (state === 'template' && character === String.fromCharCode(96))) {
        state = 'code'
        lastToken = 'literal'
      }
      continue
    }

    if (state === 'regex') {
      output += character === '\n' ? '\n' : ' '
      if (escaped) {
        escaped = false
        continue
      }
      if (character === '\\') {
        escaped = true
        continue
      }
      if (character === '[') regexClass = true
      else if (character === ']') regexClass = false
      else if (character === '/' && !regexClass) state = 'regex-flags'
      continue
    }

    if (state === 'regex-flags') {
      if (/[a-z]/i.test(character)) {
        output += ' '
        continue
      }
      state = 'code'
      index -= 1
      continue
    }

    if (character === '/' && following === '/') {
      output += '  '
      index += 1
      state = 'line-comment'
      continue
    }
    if (character === '/' && following === '*') {
      output += '  '
      index += 1
      state = 'block-comment'
      continue
    }
    if (character === "'" || character === '"' || character === String.fromCharCode(96)) {
      output += ' '
      state = character === "'" ? 'single' : character === '"' ? 'double' : 'template'
      escaped = false
      continue
    }

    if (character === '/') {
      const regexCanStart = !lastToken ||
        ['=', '(', '[', '{', ':', ',', ';', '!', '?', '&', '|', '+', '-', '*', '%', '^', '~', '<', '>'].includes(lastToken) ||
        ['return', 'case', 'throw', 'else', 'do', 'typeof', 'void', 'new', 'in', 'of', 'yield', 'await', 'instanceof'].includes(lastToken)
      if (regexCanStart) {
        output += ' '
        state = 'regex'
        regexClass = false
        escaped = false
        continue
      }
    }

    if (/\s/.test(character)) {
      output += character
      continue
    }

    if (/[a-z_$]/i.test(character)) {
      const word = source.slice(index).match(/^[a-z_$][a-z0-9_$]*/i)?.[0]
      if (word) {
        output += word
        index += word.length - 1
        lastToken = word
        continue
      }
    }

    output += character
    lastToken = character
  }

  return output
}

function matchingBraceEnd(source, openIndex) {
  let depth = 0
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

export function evaluateChallengeCode(challengeId, code) {
  if (challengeId !== 'local-js-debug-001') throw httpError('چالش موردنظر پیدا نشد.', 404)
  const source = String(code || '').slice(0, 30000)
  const normalized = removeNonCodeJavaScript(source)
  const issues = []
  const functionMatches = [...normalized.matchAll(/function\s+calculateAverage\s*\(\s*scores\s*\)\s*\{/g)]

  if (functionMatches.length !== 1) {
    issues.push({ id: 'function', title: 'تابع محاسبه میانگین پیدا نشد', location: 'تعریف تابع', explanation: 'تابع باید دقیقاً یک بار با نام calculateAverage و ورودی scores تعریف شود.', correction: 'تابع calculateAverage(scores) را تعریف کنید.' })
    return issues
  }

  const functionStart = functionMatches[0].index
  const openBrace = functionStart + functionMatches[0][0].lastIndexOf('{')
  const closeBrace = matchingBraceEnd(normalized, openBrace)
  if (closeBrace < 0) {
    issues.push({ id: 'function', title: 'بدنه تابع کامل نیست', location: 'تعریف تابع', explanation: 'بدنه تابع باید با آکولاد بسته شود.', correction: 'آکولاد پایانی تابع را اضافه کنید.' })
    return issues
  }

  const body = normalized.slice(openBrace + 1, closeBrace)
  const emptyGuard = /^\s*if\s*\(\s*(?:scores\.length\s*===?\s*0|!\s*scores\.length)\s*\)\s*(?:\{\s*return\s+null\s*;?\s*\}|return\s+null\s*;?)/.exec(body)
  if (!emptyGuard) {
    issues.push({ id: 'empty-input', title: 'آرایه خالی مدیریت نشده است', location: 'ابتدای تابع', explanation: 'برای آرایه خالی باید پیش از محاسبه مقدار بازگشتی مشخص شود.', correction: 'در ابتدای تابع، خالی بودن آرایه را بررسی کنید و null برگردانید.' })
  }

  const afterGuard = emptyGuard ? body.slice(emptyGuard[0].length) : body
  const totalInitializer = /^\s*(?:let|var|const)\s+total\s*=\s*0\s*;?/.exec(afterGuard)
  const afterInitializer = totalInitializer ? afterGuard.slice(totalInitializer[0].length) : afterGuard
  const loopHeader = /^\s*for\s*\(\s*(?:let|var|const)\s+i\s*=\s*0\s*;\s*i\s*<\s*scores\.length\s*;\s*i\s*(?:\+\+|\+=\s*1)\s*\)\s*\{/.exec(afterInitializer)

  if (!totalInitializer || !loopHeader) {
    issues.push({ id: 'loop-boundary', title: 'حلقه پیمایش نمرات کامل نیست', location: 'حلقه for', explanation: 'همه خانه‌های آرایه باید از اندیس صفر تا آخرین خانه پیمایش شوند.', correction: 'مجموع را از صفر آغاز کنید و از حلقه for با شرط i < scores.length استفاده کنید.' })
  }

  if (loopHeader) {
    const loopOpenBrace = afterInitializer.indexOf('{', loopHeader.index)
    const loopCloseBrace = matchingBraceEnd(afterInitializer, loopOpenBrace)
    if (loopCloseBrace < 0) {
      issues.push({ id: 'accumulation', title: 'بدنه حلقه کامل نیست', location: 'بدنه حلقه for', explanation: 'بدنه حلقه باید کامل و بسته باشد.', correction: 'آکولاد پایانی حلقه را اضافه کنید.' })
    } else {
      const loopBody = afterInitializer.slice(loopOpenBrace + 1, loopCloseBrace)
      if (!/^\s*total\s*\+=\s*scores\s*\[\s*i\s*\]\s*;?\s*$/.test(loopBody)) {
        issues.push({ id: 'accumulation', title: 'مجموع نمرات به‌درستی محاسبه نمی‌شود', location: 'بدنه تابع', explanation: 'در هر تکرار باید نمره جاری به مجموع اضافه شود.', correction: 'در حلقه از total += scores[i] استفاده کنید.' })
      }
      const afterLoop = afterInitializer.slice(loopCloseBrace + 1)
      if (!/^\s*return\s+total\s*\/\s*scores\.length\s*;?\s*$/.test(afterLoop)) {
        issues.push({ id: 'denominator', title: 'فرمول میانگین کامل نیست', location: 'عبارت return', explanation: 'تابع باید مجموع نمرات را بر تعداد نمرات تقسیم کند.', correction: 'پس از پایان حلقه، عبارت return total / scores.length را استفاده کنید.' })
      }
    }
  } else {
    if (!/total\s*\+=\s*scores\s*\[\s*i\s*\]\s*;?/.test(body)) {
      issues.push({ id: 'accumulation', title: 'مجموع نمرات به‌درستی محاسبه نمی‌شود', location: 'بدنه تابع', explanation: 'باید متغیر total از صفر آغاز شود و در حلقه نمرات به آن افزوده شوند.', correction: 'متغیر total را با صفر مقداردهی و در حلقه از total += scores[i] استفاده کنید.' })
    }
    if (!/return\s+total\s*\/\s*scores\.length\s*;?/.test(body)) {
      issues.push({ id: 'denominator', title: 'فرمول میانگین کامل نیست', location: 'عبارت return', explanation: 'تابع باید مجموع نمرات را بر تعداد نمرات تقسیم کند.', correction: 'عبارت return total / scores.length را استفاده کنید.' })
    }
  }

  return issues
}

export async function submitChallengeSolution(userId, challengeId, code) {
  const issues = evaluateChallengeCode(challengeId, code)
  if (issues.length) return { passed: false, issues, awardedXP: 0, duplicate: false }
  await assertTransactionsSupported()
  const session = await mongoose.startSession()
  let activity
  try {
    await session.withTransaction(async () => {
      activity = await processLearningActivity(session, {
        userId,
        eventKey: 'challenge:' + challengeId,
        activityType: 'challenge_solved',
        sourceId: challengeId,
        sourceTitle: 'رفع اشکال محاسبه میانگین نمرات',
        coreIdempotencyKey: 'challenge:' + challengeId + ':solved',
        metadata: { validation: 'server' }
      })
    })
  } finally {
    await session.endSession()
  }
  return {
    passed: true,
    issues: [],
    awardedXP: activity.awardedXP,
    totalXP: activity.totalXP,
    duplicate: activity.duplicate
  }
}

export async function verifyLearningActivity({
  userId,
  actorId,
  activityType,
  sourceId,
  sourceTitle,
  reason,
  ipAddress
}) {
  if (!['lesson_completed', 'course_completed'].includes(activityType)) throw httpError('نوع فعالیت قابل تأیید نیست.')
  const normalizedSourceId = String(sourceId || '').trim()
  const normalizedTitle = String(sourceTitle || '').trim()
  const normalizedReason = String(reason || '').trim()
  if (!userId || userId.length > 160) throw httpError('شناسه کاربر معتبر نیست.')
  if (!normalizedSourceId || normalizedSourceId.length > 160) throw httpError('شناسه منبع آموزشی الزامی است.')
  if (!normalizedTitle || normalizedTitle.length > 240) throw httpError('عنوان فعالیت آموزشی الزامی است.')
  if (normalizedReason.length < 5 || normalizedReason.length > 500) throw httpError('دلیل تأیید باید بین ۵ تا ۵۰۰ نویسه باشد.')

  await assertTransactionsSupported()
  const session = await mongoose.startSession()
  let activity
  try {
    await session.withTransaction(async () => {
      const coreRewardKey = activityType === 'lesson_completed' ? 'lessonCompleted' : 'courseCompleted'
      activity = await processLearningActivity(session, {
        userId,
        eventKey: 'verified:' + activityType + ':' + normalizedSourceId,
        activityType,
        sourceId: normalizedSourceId,
        sourceTitle: normalizedTitle,
        coreIdempotencyKey: 'verified:' + activityType + ':' + normalizedSourceId,
        actorId,
        reason: normalizedReason,
        metadata: { verification: 'admin', ipAddress: String(ipAddress || '') }
      })
      await AdminAuditLog.create([{
        actorId,
        action: 'gamification.activity.verify',
        resourceType: activityType,
        resourceId: normalizedSourceId,
        summary: normalizedTitle,
        metadata: { userId, reason: normalizedReason, awardedXP: activity.awardedXP },
        ipAddress: String(ipAddress || '')
      }], { session })
    })
  } finally {
    await session.endSession()
  }
  return {
    ...activity,
    activityType,
    sourceId: normalizedSourceId,
    sourceTitle: normalizedTitle,
    duplicate: activity.duplicate
  }
}

export async function adjustUserXP({
  userId,
  actorId,
  amount,
  reason,
  requestId,
  ipAddress
}) {
  const normalizedUserId = String(userId || '').trim()
  const normalizedReason = String(reason || '').trim()
  const normalizedRequestId = String(requestId || '').trim()
  if (!normalizedUserId || normalizedUserId.length > 160) throw httpError('شناسه کاربر معتبر نیست.')
  if (!Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 1000000) throw httpError('مقدار XP باید یک عدد صحیح غیرصفر باشد.')
  if (normalizedReason.length < 5 || normalizedReason.length > 500) throw httpError('دلیل تغییر XP باید بین ۵ تا ۵۰۰ نویسه باشد.')
  if (!/^[a-zA-Z0-9._:-]{8,100}$/.test(normalizedRequestId)) throw httpError('شناسه درخواست معتبر نیست.')

  await assertTransactionsSupported()
  const session = await mongoose.startSession()
  let result
  try {
    await session.withTransaction(async () => {
      const profile = await ensureProfile(session, normalizedUserId)
      const granted = await grantXPInTransaction(session, profile, {
        amount,
        type: amount > 0 ? 'admin_adjustment_increase' : 'admin_adjustment_decrease',
        idempotencyKey: 'admin:' + actorId + ':' + normalizedRequestId,
        sourceType: 'admin',
        sourceId: normalizedRequestId,
        sourceTitle: 'Manual XP adjustment',
        reason: normalizedReason,
        actorId,
        metadata: { ipAddress: String(ipAddress || '') }
      })
      if (granted) {
        await profile.save({ session })
        await AdminAuditLog.create([{
          actorId,
          action: 'gamification.xp.adjust',
          resourceType: 'user',
          resourceId: normalizedUserId,
          summary: normalizedReason,
          metadata: { amount, balanceAfter: profile.totalXP, requestId: normalizedRequestId },
          ipAddress: String(ipAddress || '')
        }], { session })
      }
      result = { duplicate: !granted, amount: granted ? amount : 0, totalXP: profile.totalXP }
    })
  } finally {
    await session.endSession()
  }
  return result
}

export async function saveGamificationConfig({ payload, actorId, ipAddress }) {
  const body = payload && typeof payload === 'object' ? payload : {}
  await assertTransactionsSupported()
  const session = await mongoose.startSession()
  let saved
  try {
    await session.withTransaction(async () => {
      const config = await getGamificationConfig(session)
      if (body.rewards !== undefined) {
        if (!body.rewards || typeof body.rewards !== 'object' || Array.isArray(body.rewards)) throw httpError('قوانین XP معتبر نیستند.')
        for (const key of Object.keys(defaultRewards)) {
          if (body.rewards[key] === undefined) continue
          const value = Number(body.rewards[key])
          if (!Number.isSafeInteger(value) || value < 0 || value > 100000) throw httpError('مقدار هر قانون XP باید عدد صحیحی بین صفر تا ۱۰۰۰۰۰ باشد.')
          config.rewards[key] = value
        }
        config.markModified('rewards')
      }
      if (body.activitiesEnabled !== undefined) {
        if (!body.activitiesEnabled || typeof body.activitiesEnabled !== 'object' || Array.isArray(body.activitiesEnabled)) throw httpError('وضعیت قوانین فعالیت معتبر نیست.')
        for (const key of Object.keys(defaultEnabled)) {
          if (body.activitiesEnabled[key] !== undefined) {
            if (typeof body.activitiesEnabled[key] !== 'boolean') throw httpError('وضعیت هر قانون باید روشن یا خاموش باشد.')
            config.activitiesEnabled[key] = body.activitiesEnabled[key]
          }
        }
        config.markModified('activitiesEnabled')
      }
      if (body.levels !== undefined) {
        if (!Array.isArray(body.levels) || body.levels.length !== 10) throw httpError('سیستم باید دقیقاً ۱۰ سطح داشته باشد.')
        const levels = body.levels.map(item => ({
          number: Number(item.number),
          title: String(item.title || '').trim(),
          requiredXP: Number(item.requiredXP)
        })).sort((a, b) => a.number - b.number)
        for (let index = 0; index < levels.length; index += 1) {
          const item = levels[index]
          if (item.number !== index + 1 || !item.title || item.title.length > 80 || !Number.isSafeInteger(item.requiredXP) || item.requiredXP < 0) {
            throw httpError('تعریف سطح‌ها معتبر نیست.')
          }
          if (index === 0 && item.requiredXP !== 0) throw httpError('حداقل XP سطح اول باید صفر باشد.')
          if (index > 0 && item.requiredXP <= levels[index - 1].requiredXP) throw httpError('حد آستانه XP سطح‌ها باید افزایشی باشد.')
        }
        config.levels = levels
      }
      await config.save({ session })
      await AdminAuditLog.create([{
        actorId,
        action: 'gamification.config.update',
        resourceType: 'configuration',
        resourceId: 'default',
        summary: 'Updated XP rules or level thresholds',
        metadata: { rewards: body.rewards || null, activitiesEnabled: body.activitiesEnabled || null, levelsChanged: body.levels !== undefined },
        ipAddress: String(ipAddress || '')
      }], { session })
      saved = config.toObject()
    })
  } finally {
    await session.endSession()
  }
  return saved
}

export async function getAdminGamificationUser(userId) {
  const [summary, history] = await Promise.all([
    getGamificationSummary(userId),
    getXpHistory(userId, { page: 1, limit: 20 })
  ])
  return { ...summary, recentTransactions: history.items }
}

export async function getGamificationAdminOverview() {
  const [userCount, transactionCount, totals, recentTransactions, topUsers] = await Promise.all([
    GamificationProfile.countDocuments(),
    XPTransaction.countDocuments(),
    GamificationProfile.aggregate([{ $group: { _id: null, totalXP: { $sum: '$totalXP' }, activeUsers: { $sum: { $cond: [{ $gt: ['$totalXP', 0] }, 1, 0] } } } }]),
    XPTransaction.find().sort({ createdAt: -1 }).limit(10).lean(),
    getGamificationLeaderboard(10)
  ])
  return {
    userCount,
    activeUsers: totals[0]?.activeUsers || 0,
    totalXP: totals[0]?.totalXP || 0,
    transactionCount,
    recentTransactions,
    topUsers
  }
}
