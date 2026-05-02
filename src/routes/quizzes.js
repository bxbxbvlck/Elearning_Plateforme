const express = require('express')
const router = express.Router()
const { supabaseAdmin } = require('../config/supabase')
const { authMiddleware, requireRole } = require('../middleware/auth')

// GET /api/quizzes/course/:courseId - Quiz d'un cours
router.get('/course/:courseId', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('quizzes')
      .select('*')
      .eq('course_id', req.params.courseId)
      .order('created_at', { ascending: false })

    if (error) throw error
    res.json(data)
  } catch (err) {
    console.error('Get quizzes error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement des quiz' })
  }
})

// GET /api/quizzes/results/me - Resultats de l'etudiant
router.get('/results/me', authMiddleware, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('quiz_attempts')
      .select(`
        *,
        quizzes(title)
      `)
      .eq('student_id', req.user.user_id)
      .order('submitted_at', { ascending: false })

    if (error) throw error

    const results = data.map(r => ({
      ...r,
      quiz_title: r.quizzes?.title,
      quizzes: undefined,
    }))

    res.json(results)
  } catch (err) {
    console.error('Get my results error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement des resultats' })
  }
})

// GET /api/quizzes/:id - Detail d'un quiz avec questions
router.get('/:id', async (req, res) => {
  try {
    const { data: quiz, error } = await supabaseAdmin
      .from('quizzes')
      .select('*')
      .eq('id', req.params.id)
      .single()

    if (error || !quiz) {
      return res.status(404).json({ error: 'Quiz introuvable' })
    }

    const { data: questions } = await supabaseAdmin
      .from('questions')
      .select('id, question_text, options, points')
      .eq('quiz_id', req.params.id)

    res.json({ quiz, questions: questions || [] })
  } catch (err) {
    console.error('Get quiz error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement du quiz' })
  }
})

// POST /api/quizzes - Creer un quiz
router.post('/', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { course_id, title, description, time_limit } = req.body

    if (!course_id || !title) {
      return res.status(400).json({ error: 'Cours et titre requis' })
    }

    // Verifier que le cours appartient au professeur
    const { data: course } = await supabaseAdmin
      .from('courses')
      .select('professor_id')
      .eq('id', course_id)
      .single()

    if (!course || course.professor_id !== req.user.user_id) {
      return res.status(403).json({ error: 'Acces refuse' })
    }

    const { data, error } = await supabaseAdmin
      .from('quizzes')
      .insert({
        course_id,
        title,
        description: description || '',
        time_limit: time_limit || null,
      })
      .select()
      .single()

    if (error) throw error
    res.status(201).json(data)
  } catch (err) {
    console.error('Create quiz error:', err)
    res.status(500).json({ error: 'Erreur lors de la creation du quiz' })
  }
})

// POST /api/quizzes/:id/questions - Ajouter une question
router.post('/:id/questions', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { question_text, options, correct_answer, points } = req.body

    if (!question_text || !options || !correct_answer) {
      return res.status(400).json({ error: 'Question, options et bonne reponse requis' })
    }

    const { data, error } = await supabaseAdmin
      .from('questions')
      .insert({
        quiz_id: req.params.id,
        question_text,
        options,
        correct_answer,
        points: points || 1,
      })
      .select()
      .single()

    if (error) throw error
    res.status(201).json(data)
  } catch (err) {
    console.error('Add question error:', err)
    res.status(500).json({ error: 'Erreur lors de l\'ajout de la question' })
  }
})

// POST /api/quizzes/:id/submit - Soumettre un quiz
router.post('/:id/submit', authMiddleware, async (req, res) => {
  try {
    const { answers } = req.body // { questionId: selectedAnswer }

    // Recuperer les questions avec les bonnes reponses
    const { data: questions, error } = await supabaseAdmin
      .from('questions')
      .select('id, correct_answer, points')
      .eq('quiz_id', req.params.id)

    if (error) throw error

    // Calculer le score
    let score = 0
    let totalPoints = 0

    questions.forEach(q => {
      totalPoints += q.points
      if (answers[q.id] === q.correct_answer) {
        score += q.points
      }
    })

    // Sauvegarder la tentative
    const { data: attempt, error: attemptError } = await supabaseAdmin
      .from('quiz_attempts')
      .insert({
        student_id: req.user.user_id,
        quiz_id: req.params.id,
        score,
        total_points: totalPoints,
        answers,
      })
      .select()
      .single()

    if (attemptError) throw attemptError

    res.json({
      id: attempt.id,
      score,
      total_points: totalPoints,
      percentage: totalPoints > 0 ? Math.round((score / totalPoints) * 100) : 0,
    })
  } catch (err) {
    console.error('Submit quiz error:', err)
    res.status(500).json({ error: 'Erreur lors de la soumission du quiz' })
  }
})

// GET /api/quizzes/:id/results - Resultats d'un quiz (pour le prof)
router.get('/:id/results', authMiddleware, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('quiz_attempts')
      .select(`
        *,
        profiles!quiz_attempts_student_id_fkey(full_name)
      `)
      .eq('quiz_id', req.params.id)
      .order('submitted_at', { ascending: false })

    if (error) throw error
    res.json(data)
  } catch (err) {
    console.error('Get quiz results error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement des resultats' })
  }
})

module.exports = router
