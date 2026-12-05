import mongoose from 'mongoose'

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
    indexesPromise = Promise.all(Object.values(mongoose.models).map(model => model.createIndexes())).catch(error => {
      indexesPromise = null
      throw error
    })
  }
  await indexesPromise
  return mongoose.connection
}