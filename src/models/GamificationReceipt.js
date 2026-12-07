import mongoose from 'mongoose'

const gamificationReceiptSchema = new mongoose.Schema({
  userId: { type: String, required: true, trim: true },
  eventKey: { type: String, required: true, maxlength: 220 },
  activityType: { type: String, required: true, maxlength: 80 },
  sourceId: { type: String, default: '', maxlength: 160 },
  sourceTitle: { type: String, default: '', maxlength: 240 },
  actorId: { type: String, default: '' },
  reason: { type: String, default: '', maxlength: 500 },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, versionKey: false })

gamificationReceiptSchema.index({ userId: 1, eventKey: 1 }, { unique: true })
gamificationReceiptSchema.index({ activityType: 1, createdAt: -1 })

export default mongoose.models.GamificationReceipt || mongoose.model('GamificationReceipt', gamificationReceiptSchema)
