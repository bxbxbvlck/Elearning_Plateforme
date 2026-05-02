const express = require('express')
const router = express.Router()
const { supabaseAdmin } = require('../config/supabase')
const { authMiddleware, requireRole } = require('../middleware/auth')

// GET /api/dashboard/student
router.get('/student', authMiddleware, requireRole('student'), async (req, res) => {
  try {
    const userId = req.user.user_id

    // Cours inscrits
    const { data: enrollments } = await supabaseAdmin
      .from('enrollments')
      .select(`
        *,
        courses(id, title, category, description)
      `)
      .eq('student_id', userId)

    const enrolledCourses = (enrollments || []).map(e => ({
      ...e.courses,
      progress: e.progress || 0,
    }))

    // Quiz completes
    const { data: attempts } = await supabaseAdmin
      .from('quiz_attempts')
      .select(`
        *,
        quizzes(title)
      `)
      .eq('student_id', userId)
      .order('submitted_at', { ascending: false })

    // Calculer le score moyen
    let avgScore = 0
    if (attempts && attempts.length > 0) {
      const totalPercentage = attempts.reduce((sum, a) => {
        return sum + (a.total_points > 0 ? (a.score / a.total_points) * 100 : 0)
      }, 0)
      avgScore = Math.round(totalPercentage / attempts.length)
    }

    const recentResults = (attempts || []).slice(0, 5).map(a => ({
      id: a.id,
      quiz_title: a.quizzes?.title,
      score: a.score,
      total_points: a.total_points,
      submitted_at: a.submitted_at,
    }))

    res.json({
      enrolled_count: enrolledCourses.length,
      quiz_count: (attempts || []).length,
      avg_score: avgScore,
      enrolled_courses: enrolledCourses,
      recent_results: recentResults,
    })
  } catch (err) {
    console.error('Student dashboard error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement du dashboard' })
  }
})

// GET /api/dashboard/professor
router.get('/professor', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const userId = req.user.user_id

    // Nombre de cours
    const { count: courseCount } = await supabaseAdmin
      .from('courses')
      .select('*', { count: 'exact', head: true })
      .eq('professor_id', userId)

    // Cours du professeur
    const { data: courses } = await supabaseAdmin
      .from('courses')
      .select('id')
      .eq('professor_id', userId)

    const courseIds = (courses || []).map(c => c.id)

    // Nombre total d'etudiants inscrits
    let studentCount = 0
    if (courseIds.length > 0) {
      const { count } = await supabaseAdmin
        .from('enrollments')
        .select('*', { count: 'exact', head: true })
        .in('course_id', courseIds)

      studentCount = count || 0
    }

    // Nombre de quiz
    let quizCount = 0
    if (courseIds.length > 0) {
      const { count } = await supabaseAdmin
        .from('quizzes')
        .select('*', { count: 'exact', head: true })
        .in('course_id', courseIds)

      quizCount = count || 0
    }

    res.json({
      course_count: courseCount || 0,
      student_count: studentCount,
      quiz_count: quizCount,
    })
  } catch (err) {
    console.error('Professor dashboard error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement du dashboard' })
  }
})

module.exports = router
