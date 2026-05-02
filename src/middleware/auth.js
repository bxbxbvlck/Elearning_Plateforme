const { supabaseAdmin } = require('../config/supabase')

async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token manquant' })
  }

  const token = authHeader.split(' ')[1]

  try {
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !user) {
      return res.status(401).json({ error: 'Token invalide' })
    }

    // Recuperer le profil
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .single()

    req.user = {
      id: user.id,
      email: user.email,
      ...profile,
    }
    next()
  } catch (err) {
    return res.status(401).json({ error: 'Erreur d\'authentification' })
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return res.status(403).json({ error: 'Acces refuse' })
    }
    next()
  }
}

module.exports = { authMiddleware, requireRole }
