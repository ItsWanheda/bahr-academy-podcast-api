import mongoose from 'mongoose'

const podcastCategorySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 80 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  description: { type: String, default: '', maxlength: 500 },
  icon: { type: String, default: '' },
  sortOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true }
}, { timestamps: true })

podcastCategorySchema.index({ isActive: 1, sortOrder: 1 })

export default mongoose.models.PodcastCategory || mongoose.model('PodcastCategory', podcastCategorySchema)