import test from 'node:test'
import assert from 'node:assert/strict'
import { buildQuizAttemptQuestions, calculateLevel, defaultGamificationConfig, evaluateChallengeCode } from '../src/services/gamification.js'
import { findQuiz, quizCatalog } from '../src/services/quizCatalog.js'

test('server quiz catalog preserves all three fifteen-question exams and valid answer indexes', () => {
  assert.equal(quizCatalog.length, 3)
  for (const quiz of quizCatalog) {
    assert.ok(quiz.id)
    assert.equal(quiz.questions.length, 15)
    for (const question of quiz.questions) {
      assert.ok(question.text)
      assert.equal(question.options.length, 4)
      assert.ok(Number.isInteger(question.correctIndex))
      assert.ok(question.correctIndex >= 0 && question.correctIndex < question.options.length)
      assert.equal(question.correctIndex, 0)
    }
    assert.equal(findQuiz(quiz.id), quiz)
  }
  assert.equal(findQuiz('unknown'), null)
})

test('quiz attempt options keep the configured correct answer first and preserve other option order', () => {
  const quiz = {
    questions: [
      {
        text: 'Example question',
        options: ['First', 'Second', 'Third', 'Fourth'],
        correctIndex: 2
      }
    ]
  }
  const [question] = buildQuizAttemptQuestions(quiz)
  assert.deepEqual(question.options.map(option => option.text), ['Third', 'First', 'Second', 'Fourth'])
  assert.equal(question.correctOptionId, question.options[0].id)
})

test('default configuration contains the agreed ten levels, reward rules and achievements', () => {
  const config = defaultGamificationConfig()
  assert.equal(config.levels.length, 10)
  assert.deepEqual(config.levels.map(level => level.requiredXP), [0, 150, 350, 600, 900, 1300, 1800, 2400, 3200, 4200])
  assert.equal(Object.keys(config.rewards).length, 8)
  assert.equal(config.achievements.length, 5)
})

test('level thresholds are inclusive and XP never moves a user below Beginner', () => {
  assert.equal(calculateLevel(-50).number, 1)
  assert.equal(calculateLevel(0).number, 1)
  assert.equal(calculateLevel(149).number, 1)
  assert.equal(calculateLevel(150).number, 2)
  assert.equal(calculateLevel(349).number, 2)
  assert.equal(calculateLevel(350).number, 3)
  assert.equal(calculateLevel(4200).number, 10)
})

test('level progress reports the remaining XP to the next level', () => {
  const level = calculateLevel(75)
  assert.equal(level.number, 1)
  assert.equal(level.progress, 50)
  assert.equal(level.xpToNextLevel, 75)
  assert.equal(level.nextLevel.number, 2)
  const grandmaster = calculateLevel(5000)
  assert.equal(grandmaster.number, 10)
  assert.equal(grandmaster.progress, 100)
  assert.equal(grandmaster.xpToNextLevel, 0)
})

test('server challenge validator accepts a corrected average function', () => {
  const solution = `function calculateAverage(scores) {
  if (!scores.length) return null
  let total = 0
  for (let i = 0; i < scores.length; i++) {
    total += scores[i]
  }
  return total / scores.length
}`
  assert.deepEqual(evaluateChallengeCode('local-js-debug-001', solution), [])
})

test('server challenge validator rejects an incomplete or empty implementation', () => {
  const incomplete = `function calculateAverage(scores) {
  if (scores.length === 0) {
    return null;
  }
}`
  const issues = evaluateChallengeCode('local-js-debug-001', incomplete)
  assert.ok(issues.some(issue => issue.id === 'loop-boundary'))
  assert.ok(issues.some(issue => issue.id === 'denominator'))
  assert.ok(issues.some(issue => issue.id === 'accumulation'))
})

test('server challenge validator identifies the three seeded defects', () => {
  const broken = `function calculateAverage(scores) {
  let total = 0
  for (let i = 0; i <= scores.length; i++) {
    total += scores[i]
  }
  return total / (scores.length - 1)
}`
  const issues = evaluateChallengeCode('local-js-debug-001', broken)
  assert.deepEqual(issues.map(issue => issue.id).sort(), ['denominator', 'empty-input', 'loop-boundary'])
})

test('validator ignores strings, comments and regular expressions when reading code structure', () => {
  const spoofedString = `const fake = "function calculateAverage(scores) { if (scores.length === 0) { return null; } let total = 0; for (let i = 0; i < scores.length; i++) { total += scores[i]; } return total / scores.length; }"`
  const spoofedComment = `// function calculateAverage(scores) { if (scores.length === 0) { return null; } let total = 0; for (let i = 0; i < scores.length; i++) { total += scores[i]; } return total / scores.length; }`
  const spoofedRegex = `const fake = /function calculateAverage\\(scores\\) \\{ if \\(scores\\.length === 0\\) \\{ return null; \\} let total = 0; for \\(let i = 0; i < scores\\.length; i\\+\\+\\) \\{ total \\+= scores\\[i\\]; \\} return total \\/ scores\\.length; \\}/`
  for (const code of [spoofedString, spoofedComment, spoofedRegex]) {
    assert.ok(evaluateChallengeCode('local-js-debug-001', code).some(issue => issue.id === 'function'))
  }
})

test('unknown challenges are rejected', () => {
  assert.throws(() => evaluateChallengeCode('untrusted-challenge', 'return true'), { statusCode: 404 })
})
