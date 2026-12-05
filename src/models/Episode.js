import mongoose from 'mongoose'

const chapterSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, default: '', maxlength: 1000 },
  startTime: { type: Number, required: true, min: 0 }
}, { _id: true })

const transcriptSegmentSchema = new mongoose.Schema({
  startTime: { type: Number, required: true, min: 0 },
  endTime: { type: Number, min: 0, default: null },
  text: { type: String, required: true, maxlength: 5000 }
}, { _id: false })

const episodeSchema = new mongoose.Schema({
  podcastId: { type: mongoose.Schema.Types.ObjectId, ref: 'Podcast', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  slug: { type: String, required: true, trim: true, lowercase: true },
  description: { type: String, default: '', maxlength: 10000 },
  coverImageUrl: { type: String, default: '' },
  audioSource: { type: String, enum: ['external', 'supabase'], required: true },
  mediaType: { type: String, enum: ['audio', 'video'], default: 'audio' },
  audioUrl: { type: String, required: true },
  storagePath: { type: String, default: '' },
  durationSeconds: { type: Number, default: 0, min: 0 },
  playCount: { type: Number, default: 0, min: 0 },
  fileSizeBytes: { type: Number, default: 0, min: 0 },
  mimeType: { type: String, default: '' },
  chapters: { type: [chapterSchema], default: [] },
  transcript: { type: [transcriptSegmentSchema], default: [] },
  transcriptAvailable: { type: Boolean, default: false },
  waveformPeaks: { type: [Number], default: [] },
  episodeNumber: { type: Number, default: null, min: 0 },
  seasonNumber: { type: Number, default: null, min: 0 },
  publishedAt: { type: Date, default: null },
  isPublished: { type: Boolean, default: false },
  isExplicit: { type: Boolean, default: false },
  externalGuid: { type: String, default: '' },
  createdBy: { type: String, default: '' },
  updatedBy: { type: String, default: '' }
}, { timestamps: true })

episodeSchema.index({ podcastId: 1, isPublished: 1, publishedAt: -1 })
episodeSchema.index({ podcastId: 1, slug: 1 }, { unique: true, partialFilterExpression: { slug: { $type: 'string' } } })
episodeSchema.index({ title: 'text', description: 'text' })

export default mongoose.models.Episode || mongoose.model('Episode', episodeSchema)