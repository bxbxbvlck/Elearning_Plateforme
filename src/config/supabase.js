require('dotenv').config()
const { createClient } = require('@supabase/supabase-js')

const supabaseUrl = process.env.SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY

// Client admin (service role) pour les operations backend
const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

// Client public (anon key) pour verifier les tokens
const supabasePublic = createClient(supabaseUrl, supabaseAnonKey)

module.exports = { supabaseAdmin, supabasePublic, supabaseUrl, supabaseAnonKey }
