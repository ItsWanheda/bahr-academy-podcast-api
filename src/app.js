import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { connectDatabase } from './config/database.js'
import publicRoutes from './routes/public.js'
import listenerRoutes from './routes/listener.js'
import adminRoutes from './routes/admin.js'
import rssRoutes from './routes/rss.js'
import gamificationRoutes from './routes/gamification.js'
import gamificationAdminRoutes from './routes/gamificationAdmin.js'

const app = express()

const allowedOrigins = [
  ...(process.env.FRONTEND_ORIGINS || '').split(','),
  ...(process.env.ADMIN_ORIGINS || '').split(',')
].map(value => value.trim()).filter(Boolean)

app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    return callback(null, !origin || !allowedOrigins.length || allowedOrigins.includes(origin))
  },
  credentials: false,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}))
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: false, limit: '1mb' }))
app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false
}))

app.get('/api/v1/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'bahr-academy-podcast-api',
    status: 'healthy'
  })
})

app.get('/api/v1/ready', async (req, res) => {
  try {
    await connectDatabase()
    res.status(200).json({
      success: true,
      service: 'bahr-academy-podcast-api',
      status: 'ready',
      database: 'connected'
    })
  } catch (error) {
    console.error('[podcast-api] readiness check failed', {
      name: error?.name,
      message: error?.message,
      code: error?.code,
      stack: error?.stack
    })
    res.status(503).json({
      success: false,
      service: 'bahr-academy-podcast-api',
      status: 'not_ready',
      database: 'disconnected'
    })
  }
})

app.use(async (req, res, next) => {
  try {
    await connectDatabase()
    next()
  } catch (error) {
    next(error)
  }
})

app.use('/api/v1', publicRoutes)
app.use('/api/v1/me', listenerRoutes)
app.use('/api/v1/me/gamification', gamificationRoutes)
app.use('/api/v1/admin/rss', rssRoutes)
app.use('/api/v1/admin/gamification', gamificationAdminRoutes)
app.use('/api/v1/admin', adminRoutes)

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'مسیر موردنظر پیدا نشد'
  })
})

app.use((error, req, res, next) => {
  const status = error.statusCode || 500
  console.error('[podcast-api] request failed', {
    method: req.method,
    path: req.originalUrl,
    status,
    name: error?.name,
    message: error?.message,
    code: error?.code,
    stack: error?.stack
  })
  res.status(status).json({
    success: false,
    message: status >= 500 ? 'خطای داخلی سرور' : error.message
  })
})

export default app
