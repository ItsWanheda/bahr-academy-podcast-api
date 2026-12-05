function decodeToken(token) {
  try {
    const encoded = token.split('.')[1]
    if (!encoded) return {}
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  } catch {
    return {}
  }
}

function findIdentity(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 5) return ''
  const candidates = [
    value.userId,
    value.UserId,
    value.id,
    value.Id,
    value.sub,
    value.subject,
    value.accountId,
    value.AccountId
  ]
  const found = candidates.find(item => item !== undefined && item !== null && String(item).trim())
  if (found) return String(found)
  for (const key of ['data', 'Data', 'user', 'User', 'profile', 'Profile', 'result', 'Result', 'accounts', 'Accounts']) {
    const nested = value[key]
    if (Array.isArray(nested)) {
      for (const item of nested) {
        const id = findIdentity(item, depth + 1)
        if (id) return id
      }
    } else {
      const id = findIdentity(nested, depth + 1)
      if (id) return id
    }
  }
  return ''
}

export async function verifyIdentity(req, res, next) {
  const authorization = req.headers.authorization || ''
  const token = authorization.replace(/^Bearer\s+/i, '').trim()
  if (!token) return res.status(401).json({ success: false, message: 'احراز هویت الزامی است' })

  const baseUrl = (process.env.LEGACY_API_BASE_URL || '').replace(/\/+$/, '')
  const profilePath = process.env.LEGACY_USER_PROFILE_PATH || '/SharePanel/GetProfileInfo'
  if (!baseUrl) return res.status(503).json({ success: false, message: 'سرویس احراز هویت تنظیم نشده است' })

  try {
    const response = await fetch(new URL(profilePath, `${baseUrl}/`), {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000)
    })
    if (!response.ok) return res.status(401).json({ success: false, message: 'نشست کاربری معتبر نیست' })
    const profile = await response.json().catch(() => ({}))
    const claims = decodeToken(token)
    const userId = findIdentity(profile) || findIdentity(claims)
    if (!userId) return res.status(401).json({ success: false, message: 'شناسه کاربر قابل تأیید نیست' })
    req.identity = { userId, profile }
    next()
  } catch {
    res.status(503).json({ success: false, message: 'بررسی نشست کاربری انجام نشد' })
  }
}

export function requireAdmin(req, res, next) {
  const allowedIds = (process.env.PODCAST_ADMIN_IDS || '').split(',').map(value => value.trim()).filter(Boolean)
  if (!allowedIds.length) return res.status(503).json({ success: false, message: 'فهرست مدیران پادکست تنظیم نشده است' })
  if (!allowedIds.includes(req.identity?.userId)) return res.status(403).json({ success: false, message: 'دسترسی مدیر لازم است' })
  next()
}