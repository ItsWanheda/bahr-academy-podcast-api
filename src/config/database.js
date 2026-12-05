import mongoose from 'mongoose'
import Podcast from '../models/Podcast.js'

let connectionPromise
let indexesPromise

export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return mongoose.connection
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured')
  if (mongoose.connection.readyState === 2 && connectionPromise) return connectionPromise
  if (mongoose.connection.readyState === 0) connectionPromise = null

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      minPoolSize: 0,
      bufferCommands: false
    }).catch(error => {
      connectionPromise = null
      throw error
    })
  }

  await connectionPromise
  if (!indexesPromise) {
    indexesPromise = (async () => {
      const hasPodcastCollection = await mongoose.connection.db
        .listCollections({ name: Podcast.collection.collectionName }, { nameOnly: true })
        .hasNext()
      if (hasPodcastCollection) {
        const existingIndexes = await Podcast.collection.listIndexes().toArray()
        const legacyTextIndex = existingIndexes.find(index =>
          index.name === 'title_text_description_text' &&
          index.key?.title === 'text' &&
          index.key?.description === 'text' &&
          index.language_override !== 'textLanguage'
        )
        if (legacyTextIndex) await Podcast.collection.dropIndex(legacyTextIndex.name)
      }
      await Promise.all(Object.values(mongoose.models).map(model => model.createIndexes()))
    })().catch(error => {
      indexesPromise = null
      throw error
    })
  }
  await indexesPromise
  return mongoose.connection
}