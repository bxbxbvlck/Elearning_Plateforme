const express = require('express')
const router = express.Router()
const { supabaseAdmin } = require('../config/supabase')
const { authMiddleware } = require('../middleware/auth')

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { email, password, full_name, role } = req.body

    if (!email || !password || !full_name || !role) {
      return res.status(400).json({ error: 'Tous les champs sont requis' })
    }

    if (!['student', 'professor'].includes(role)) {
      return res.status(400).json({ error: 'Role invalide' })
    }

    // Creer l'utilisateur dans Supabase Auth
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (authError) {
      return res.status(400).json({ error: authError.message })
    }

    // Creer le profil
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .insert({
        user_id: authData.user.id,
        full_name,
        role,
      })

    if (profileError) {
      return res.status(400).json({ error: profileError.message })
    }

    // Generer un token de session
    const { data: sessionData, error: sessionError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    })

    // Se connecter pour obtenir un token
    const { data: signInData, error: signInError } = await supabaseAdmin.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError) {
      return res.status(400).json({ error: signInError.message })
    }

    res.status(201).json({
      access_token: signInData.session.access_token,
      user: {
        id: authData.user.id,
        email,
        full_name,
        role,
      },
    })
  } catch (err) {
    console.error('Register error:', err)
    res.status(500).json({ error: 'Erreur lors de l\'inscription' })
  }
})

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      return res.status(400).json({ error: 'Email et mot de passe requis' })
    }

    const { data, error } = await supabaseAdmin.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      return res.status(401).json({ error: 'Email ou mot de passe incorrect' })
    }

    // Recuperer le profil
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('user_id', data.user.id)
      .single()

    res.json({
      access_token: data.session.access_token,
      user: {
        id: data.user.id,
        email: data.user.email,
        full_name: profile?.full_name,
        role: profile?.role,
      },
    })
  } catch (err) {
    console.error('Login error:', err)
    res.status(500).json({ error: 'Erreur lors de la connexion' })
  }
})

// GET /api/auth/profile
router.get('/profile', authMiddleware, async (req, res) => {
  res.json({ user: req.user })
})

module.exports = router
