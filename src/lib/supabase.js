import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Database schema for papers table:
// CREATE TABLE papers (
//   id BIGSERIAL PRIMARY KEY,
//   arxiv_id TEXT UNIQUE NOT NULL,
//   title TEXT NOT NULL,
//   authors TEXT[] NOT NULL,
//   abstract TEXT NOT NULL,
//   url TEXT NOT NULL,
//   published_date TIMESTAMP NOT NULL,
//   categories TEXT[] NOT NULL,
//   embedding VECTOR(768) -- embeddinggemma-300m produces 768-dim vectors
// );
//
// CREATE INDEX ON papers USING ivfflat (embedding vector_cosine_ops)
// WITH (lists = 100);