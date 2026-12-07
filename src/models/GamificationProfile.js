import mongoose from 'mongoose'

const gamificationProfileSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true, trim: true },
  totalXP: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  currentStreak: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  bestStreak: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  lastActivityDate: { type: String, default: '' },
  streakStartDate: { type: String, default: '' },
  activityCounts: {
    lessonsCompleted: { type: Number, default: 0, min: 0 },
    coursesCompleted: { type: Number, default: 0, min: 0 },
    quizzesParticipated: { type: Number, default: 0, min: 0 },
    challengesSolved: { type: Number, default: 0, min: 0 }
  },
  achievements: [{
    achievementId: { type: String, required: true },
    unlockedAt: { type: Date, required: true }
  }]
}, { timestamps: true })

gamificationProfileSchema.index({ totalXP: -1, updatedAt: 1 })

export default mongoose.models.GamificationProfile || mongoose.model('GamificationProfile', gamificationProfileSchema)
