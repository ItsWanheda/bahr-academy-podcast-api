import mongoose from 'mongoose'

const adminAuditLogSchema = new mongoose.Schema({
  actorId: { type: String, required: true },
  action: { type: String, required: true, maxlength: 100 },
  resourceType: { type: String, required: true, maxlength: 80 },
  resourceId: { type: String, default: '' },
  summary: { type: String, default: '', maxlength: 500 },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  ipAddress: { type: String, default: '' }
}, { timestamps: true })

adminAuditLogSchema.index({ createdAt: -1 })
adminAuditLogSchema.index({ actorId: 1, createdAt: -1 })

export default mongoose.models.AdminAuditLog || mongoose.model('AdminAuditLog', adminAuditLogSchema)