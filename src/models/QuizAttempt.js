import mongoose from 'mongoose'

const optionSchema = new mongoose.Schema({
  id: { type: String, required: true },
  text: { type: String, required: true }
}, { _id: false })

const questionSchema = new mongoose.Schema({
  id: { type: String, required: true },
  text: { type: String, required: true },
  options: { type: [optionSchema], required: true },
  correctOptionId: { type: String, required: true }
}, { _id: false })

const quizAttemptSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  quizId: { type: String, required: true },
  quizTitle: { type: String, required: true },
  questions: { type: [questionSchema], required: true },
  expiresAt: { type: Date, required: true },
  submittedAt: { type: Date, default: null },
  score: { type: Number, default: null },
  passed: { type: Boolean, default: null },
  awardedXP: { type: Number, default: 0 }
}, { timestamps: true })

quizAttemptSchema.index({ userId: 1, quizId: 1, createdAt: -1 })

export default mongoose.models.QuizAttempt || mongoose.model('QuizAttempt', quizAttemptSchema)
