import mongoose from 'mongoose'

const podcastSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  description: { type: String, default: '', maxlength: 10000 },
  coverImageUrl: { type: String, default: '' },
  sourceType: { type: String, enum: ['academy', 'external'], required: true },
  contentMode: { type: String, enum: ['series', 'single'], default: 'series' },
  rssFeedUrl: { type: String, default: '' },
  publisherName: { type: String, default: '' },
  language: { type: String, default: 'fa' },
  categoryIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'PodcastCategory' }],
  isPublished: { type: Boolean, default: false },
  isFeatured: { type: Boolean, default: false },
  publishedAt: { type: Date, default: null },
  createdBy: { type: String, default: '' },
  updatedBy: { type: String, default: '' }
}, { timestamps: true })

podcastSchema.index({ isPublished: 1, publishedAt: -1 })
podcastSchema.index(
  { title: 'text', description: 'text' },
  { name: 'title_text_description_text', default_language: 'none', language_override: 'textLanguage' }
)

export default mongoose.models.Podcast || mongoose.model('Podcast', podcastSchema)