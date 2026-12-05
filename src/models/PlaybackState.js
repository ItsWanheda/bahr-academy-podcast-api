import mongoose from 'mongoose'

const playbackStateSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  episodeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Episode', default: null },
  positionSeconds: { type: Number, default: 0, min: 0 },
  playbackRate: { type: Number, default: 1, min: 0.5, max: 3 },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true })

export default mongoose.models.PlaybackState || mongoose.model('PlaybackState', playbackStateSchema)