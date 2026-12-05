import mongoose from 'mongoose'

const listeningProgressSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  episodeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Episode', required: true },
  podcastId: { type: mongoose.Schema.Types.ObjectId, ref: 'Podcast', required: true },
  positionSeconds: { type: Number, default: 0, min: 0 },
  durationSeconds: { type: Number, default: 0, min: 0 },
  playbackRate: { type: Number, default: 1, min: 0.5, max: 3 },
  completed: { type: Boolean, default: false },
  lastListenedAt: { type: Date, default: Date.now }
}, { timestamps: true })

listeningProgressSchema.index({ userId: 1, episodeId: 1 }, { unique: true })
listeningProgressSchema.index({ userId: 1, lastListenedAt: -1 })

export default mongoose.models.ListeningProgress || mongoose.model('ListeningProgress', listeningProgressSchema)