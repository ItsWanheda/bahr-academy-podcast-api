import mongoose from 'mongoose'

const xpTransactionSchema = new mongoose.Schema({
  userId: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, validate: value => Number.isSafeInteger(value) && value !== 0 },
  balanceAfter: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  type: { type: String, required: true, maxlength: 80 },
  sourceType: { type: String, default: '', maxlength: 80 },
  sourceId: { type: String, default: '', maxlength: 160 },
  sourceTitle: { type: String, default: '', maxlength: 240 },
  idempotencyKey: { type: String, required: true, maxlength: 220 },
  reason: { type: String, default: '', maxlength: 500 },
  actorId: { type: String, default: '' },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, versionKey: false })

xpTransactionSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
xpTransactionSchema.index({ userId: 1, createdAt: -1 })
xpTransactionSchema.index({ createdAt: -1 })
xpTransactionSchema.index({ type: 1, createdAt: -1 })

export default mongoose.models.XPTransaction || mongoose.model('XPTransaction', xpTransactionSchema)
