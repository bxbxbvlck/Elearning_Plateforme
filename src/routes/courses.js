const express = require('express')
const router = express.Router()
const { supabaseAdmin } = require('../config/supabase')
const { authMiddleware, requireRole } = require('../middleware/auth')

// GET /api/courses - Liste des cours publies
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('courses')
      .select(`
        *,
        profiles!courses_professor_id_fkey(full_name)
      `)
      .eq('is_published', true)
      .order('created_at', { ascending: false })

    if (error) throw error

    const courses = data.map(c => ({
      ...c,
      professor_name: c.profiles?.full_name,
      profiles: undefined,
    }))

    res.json(courses)
  } catch (err) {
    console.error('Get courses error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement des cours' })
  }
})

// GET /api/courses/enrolled/me - Cours de l'etudiant connecte
router.get('/enrolled/me', authMiddleware, async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('enrollments')
      .select(`
        *,
        courses(*)
      `)
      .eq('student_id', req.user.user_id)

    if (error) throw error

    const courses = data.map(e => ({
      ...e.courses,
      progress: e.progress || 0,
      enrolled_at: e.enrolled_at,
    }))

    res.json(courses)
  } catch (err) {
    console.error('Get enrolled courses error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement' })
  }
})

// GET /api/courses/professor/me - Cours du professeur connecte
router.get('/professor/me', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { data: courses, error } = await supabaseAdmin
      .from('courses')
      .select('*')
      .eq('professor_id', req.user.user_id)
      .order('created_at', { ascending: false })

    if (error) throw error

    // Compter les inscriptions pour chaque cours
    const coursesWithCount = await Promise.all(
      courses.map(async (course) => {
        const { count } = await supabaseAdmin
          .from('enrollments')
          .select('*', { count: 'exact', head: true })
          .eq('course_id', course.id)

        return { ...course, enrollment_count: count || 0 }
      })
    )

    res.json(coursesWithCount)
  } catch (err) {
    console.error('Get professor courses error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement' })
  }
})

// GET /api/courses/:id - Detail d'un cours
router.get('/:id', async (req, res) => {
  try {
    const { data: course, error } = await supabaseAdmin
      .from('courses')
      .select(`
        *,
        profiles!courses_professor_id_fkey(full_name)
      `)
      .eq('id', req.params.id)
      .single()

    if (error || !course) {
      return res.status(404).json({ error: 'Cours introuvable' })
    }

    const { data: lessons } = await supabaseAdmin
      .from('lessons')
      .select('*')
      .eq('course_id', req.params.id)
      .order('order_index', { ascending: true })

    // Verifier si l'utilisateur est inscrit (si authentifie)
    let enrolled = false
    const authHeader = req.headers.authorization
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1]
      try {
        const { data: { user } } = await supabaseAdmin.auth.getUser(token)
        if (user) {
          const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('user_id')
            .eq('user_id', user.id)
            .single()

          if (profile) {
            const { data: enrollment } = await supabaseAdmin
              .from('enrollments')
              .select('id')
              .eq('student_id', profile.user_id)
              .eq('course_id', req.params.id)
              .single()

            enrolled = !!enrollment
          }
        }
      } catch {
        // pas authentifie, on continue
      }
    }

    res.json({
      course: {
        ...course,
        professor_name: course.profiles?.full_name,
        profiles: undefined,
      },
      lessons: lessons || [],
      enrolled,
    })
  } catch (err) {
    console.error('Get course detail error:', err)
    res.status(500).json({ error: 'Erreur lors du chargement du cours' })
  }
})

// POST /api/courses - Creer un cours
router.post('/', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { title, description, category, price, is_published } = req.body

    if (!title || !description) {
      return res.status(400).json({ error: 'Titre et description requis' })
    }

    const { data, error } = await supabaseAdmin
      .from('courses')
      .insert({
        professor_id: req.user.user_id,
        title,
        description,
        category: category || null,
        price: price || 0,
        is_published: is_published || false,
      })
      .select()
      .single()

    if (error) throw error
    res.status(201).json(data)
  } catch (err) {
    console.error('Create course error:', err)
    res.status(500).json({ error: 'Erreur lors de la creation du cours' })
  }
})

// PUT /api/courses/:id - Modifier un cours
router.put('/:id', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    // Verifier que le cours appartient au professeur
    const { data: existing } = await supabaseAdmin
      .from('courses')
      .select('professor_id')
      .eq('id', req.params.id)
      .single()

    if (!existing || existing.professor_id !== req.user.user_id) {
      return res.status(403).json({ error: 'Acces refuse' })
    }

    const { title, description, category, price, is_published } = req.body

    const { data, error } = await supabaseAdmin
      .from('courses')
      .update({ title, description, category, price, is_published })
      .eq('id', req.params.id)
      .select()
      .single()

    if (error) throw error
    res.json(data)
  } catch (err) {
    console.error('Update course error:', err)
    res.status(500).json({ error: 'Erreur lors de la mise a jour' })
  }
})

// DELETE /api/courses/:id - Supprimer un cours
router.delete('/:id', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { data: existing } = await supabaseAdmin
      .from('courses')
      .select('professor_id')
      .eq('id', req.params.id)
      .single()

    if (!existing || existing.professor_id !== req.user.user_id) {
      return res.status(403).json({ error: 'Acces refuse' })
    }

    const { error } = await supabaseAdmin
      .from('courses')
      .delete()
      .eq('id', req.params.id)

    if (error) throw error
    res.json({ message: 'Cours supprime' })
  } catch (err) {
    console.error('Delete course error:', err)
    res.status(500).json({ error: 'Erreur lors de la suppression' })
  }
})

// POST /api/courses/:id/enroll - S'inscrire a un cours
router.post('/:id/enroll', authMiddleware, async (req, res) => {
  try {
    // Verifier si deja inscrit
    const { data: existing } = await supabaseAdmin
      .from('enrollments')
      .select('id')
      .eq('student_id', req.user.user_id)
      .eq('course_id', req.params.id)
      .single()

    if (existing) {
      return res.status(400).json({ error: 'Deja inscrit a ce cours' })
    }

    const { data, error } = await supabaseAdmin
      .from('enrollments')
      .insert({
        student_id: req.user.user_id,
        course_id: req.params.id,
        progress: 0,
      })
      .select()
      .single()

    if (error) throw error
    res.status(201).json(data)
  } catch (err) {
    console.error('Enroll error:', err)
    res.status(500).json({ error: 'Erreur lors de l\'inscription' })
  }
})

// POST /api/courses/:id/lessons - Ajouter une lecon
router.post('/:id/lessons', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { data: course } = await supabaseAdmin
      .from('courses')
      .select('professor_id')
      .eq('id', req.params.id)
      .single()

    if (!course || course.professor_id !== req.user.user_id) {
      return res.status(403).json({ error: 'Acces refuse' })
    }

    const { title, content, video_url, order_index } = req.body

    const { data, error } = await supabaseAdmin
      .from('lessons')
      .insert({
        course_id: req.params.id,
        title,
        content,
        video_url: video_url || null,
        order_index: order_index || 0,
      })
      .select()
      .single()

    if (error) throw error
    res.status(201).json(data)
  } catch (err) {
    console.error('Add lesson error:', err)
    res.status(500).json({ error: 'Erreur lors de l\'ajout de la lecon' })
  }
})

// GET /api/courses/:id/lessons - Lecons d'un cours
router.get('/:id/lessons', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('lessons')
      .select('*')
      .eq('course_id', req.params.id)
      .order('order_index', { ascending: true })

    if (error) throw error
    res.json(data)
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors du chargement des lecons' })
  }
})

// PUT /api/courses/:courseId/lessons/:lessonId
router.put('/:courseId/lessons/:lessonId', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { title, content, video_url, order_index } = req.body
    const { data, error } = await supabaseAdmin
      .from('lessons')
      .update({ title, content, video_url, order_index })
      .eq('id', req.params.lessonId)
      .eq('course_id', req.params.courseId)
      .select()
      .single()

    if (error) throw error
    res.json(data)
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la mise a jour' })
  }
})

// DELETE /api/courses/:courseId/lessons/:lessonId
router.delete('/:courseId/lessons/:lessonId', authMiddleware, requireRole('professor'), async (req, res) => {
  try {
    const { error } = await supabaseAdmin
      .from('lessons')
      .delete()
      .eq('id', req.params.lessonId)
      .eq('course_id', req.params.courseId)

    if (error) throw error
    res.json({ message: 'Lecon supprimee' })
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors de la suppression' })
  }
})

module.exports = router
