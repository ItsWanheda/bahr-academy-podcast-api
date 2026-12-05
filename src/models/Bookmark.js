import mongoose from 'mongoose'

const bookmarkSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  episodeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Episode', required: true }
}, { timestamps: true })

bookmarkSchema.index({ userId: 1, episodeId: 1 }, { unique: true })

export default mongoose.models.Bookmark || mongoose.model('Bookmark', bookmarkSchema)