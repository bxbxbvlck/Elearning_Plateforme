const express = require('express')
const router = express.Router()
const { supabaseAdmin } = require('../config/supabase')
const { authMiddleware } = require('../middleware/auth')
const { v4: uuidv4 } = require('uuid')

// POST /api/payments - Effectuer un paiement simule
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { course_id, amount, payment_method, card_last4 } = req.body

    if (!course_id) {
      return res.status(400).json({ error: 'Cours requis' })
    }

    // Verifier que le cours existe
    const { data: course } = await supabaseAdmin
      .from('courses')
      .select('id, price, title')
      .eq('id', course_id)
      .single()

    if (!course) {
      return res.status(404).json({ error: 'Cours introuvable' })
    }

    // Verifier si deja inscrit
    const { data: existingEnrollment } = await supabaseAdmin
      .from('enrollments')
      .select('id')
      .eq('student_id', req.user.user_id)
      .eq('course_id', course_id)
      .single()

    if (existingEnrollment) {
      return res.status(400).json({ error: 'Vous etes deja inscrit a ce cours' })
    }

    // Simuler le paiement (toujours reussi)
    const transactionId = `TXN-${uuidv4().slice(0, 8).toUpperCase()}`

    // Enregistrer le paiement
    const { data: payment, error: paymentError } = await supabaseAdmin
      .from('payments')
      .insert({
        student_id: req.user.user_id,
        course_id,
        amount: course.price,
        status: 'completed',
        payment_method: payment_method || 'card',
        transaction_id: transactionId,
      })
      .select()
      .single()

    if (paymentError) throw paymentError

    // Inscrire l'etudiant au cours automatiquement
    const { error: enrollError } = await supabaseAdmin
      .from('enrollments')
      .insert({
        student_id: req.user.user_id,
        course_id,
        progress: 0,
      })

    if (enrollError) throw enrollError

    res.status(201).json({
      message: 'Paiement effectue avec succes',
      payment: {
        ...payment,
        transaction_id: transactionId,
      },
    })
  } catch (err) {
    console.error('Payment error:', err)
    res.status(500).json({ error: 'Erreur lors du paiement' })
  }
})

// GET /api/payments/me - Historique des paiements
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('payments')
      .select(`
        *,
        courses(title)
      `)
      .eq('student_id', req.user.user_id)
      .order('created_at', { ascending: false })

    if (error) throw error
    res.json(data)
  } catch (err) {
    console.error('Get payments error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement des paiements' })
  }
})

module.exports = router
