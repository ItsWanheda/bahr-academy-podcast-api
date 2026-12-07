import mongoose from 'mongoose'

const levelSchema = new mongoose.Schema({
  number: { type: Number, required: true, min: 1 },
  title: { type: String, required: true, trim: true, maxlength: 80 },
  requiredXP: { type: Number, required: true, min: 0 }
}, { _id: false })

const achievementSchema = new mongoose.Schema({
  id: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
  activityCount: { type: String, required: true },
  threshold: { type: Number, required: true, min: 1 }
}, { _id: false })

const gamificationConfigSchema = new mongoose.Schema({
  configKey: { type: String, required: true, unique: true, default: 'default' },
  rewards: { type: mongoose.Schema.Types.Mixed, required: true },
  activitiesEnabled: { type: mongoose.Schema.Types.Mixed, required: true },
  levels: { type: [levelSchema], required: true },
  achievements: { type: [achievementSchema], required: true }
}, { timestamps: true })

export default mongoose.models.GamificationConfig || mongoose.model('GamificationConfig', gamificationConfigSchema)
