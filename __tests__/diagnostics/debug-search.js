#!/usr/bin/env node

// Debug RAG Search Issues
// Run with: node scripts/debug-search.js

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const HF_TOKEN = process.env.HUGGINGFACE_API_TOKEN;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

console.log('🔍 RAG Search Debugging Tool');
console.log('============================\n');

async function generateEmbedding(text) {
  const response = await fetch(
    'https://router.huggingface.co/hf-inference/models/google/embeddinggemma-300m/pipeline/feature-extraction',
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${HF_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: text
      })
    }
  );

  if (!response.ok) {
    throw new Error(`HuggingFace API error: ${response.status}`);
  }

  const result = await response.json();
  
  if (Array.isArray(result)) {
    if (Array.isArray(result[0])) {
      return result[0];
    }
    return result;
  }
  
  throw new Error('Unexpected embedding format');
}

async function debugSearch() {
  // Test query
  const testQuery = "reinforcement learning in finance";
  
  console.log(`Test Query: "${testQuery}"`);
  console.log('');
  
  // Step 1: Check database has papers
  console.log('Step 1: Checking database...');
  const { count, error: countError } = await supabase
    .from('papers')
    .select('*', { count: 'exact', head: true });
  
  if (countError) {
    console.log('❌ Error checking database:', countError);
    return;
  }
  
  console.log(`✅ Found ${count} papers in database`);
  console.log('');
  
  if (count === 0) {
    console.log('⚠️  Database is empty! Run: npm run populate');
    return;
  }
  
  // Step 2: Check a sample paper
  console.log('Step 2: Checking sample paper...');
  const { data: samplePapers, error: sampleError } = await supabase
    .from('papers')
    .select('arxiv_id, title, embedding')
    .limit(1);
  
  if (sampleError) {
    console.log('❌ Error fetching sample:', sampleError);
    return;
  }
  
  if (samplePapers && samplePapers.length > 0) {
    const sample = samplePapers[0];
    console.log(`Sample paper: ${sample.title.substring(0, 60)}...`);
    
    if (!sample.embedding) {
      console.log('❌ Paper has NO embedding!');
      return;
    }
    
    console.log(`✅ Embedding exists`);
    console.log(`   Dimension: ${sample.embedding.length}`);
    
    if (sample.embedding.length !== 768) {
      console.log(`   ⚠️  WARNING: Expected 768 dimensions, got ${sample.embedding.length}`);
      console.log('   Your embeddings are wrong! Need to regenerate.');
      return;
    }
    
    console.log('   ✅ Correct dimension (768)');
  }
  console.log('');
  
  // Step 3: Generate query embedding
  console.log('Step 3: Generating query embedding...');
  const queryEmbedding = await generateEmbedding(testQuery);
  console.log(`✅ Query embedding generated`);
  console.log(`   Dimension: ${queryEmbedding.length}`);
  console.log(`   Sample values: ${queryEmbedding.slice(0, 3).map(v => v.toFixed(4)).join(', ')}...`);
  console.log('');
  
  // Step 4: Test raw SQL search
  console.log('Step 4: Testing vector search...');
  const { data: searchResults, error: searchError } = await supabase.rpc('match_papers', {
    query_embedding: queryEmbedding,
    match_count: 5
  });
  
  if (searchError) {
    console.log('❌ Search error:', searchError);
    console.log('');
    console.log('Common causes:');
    console.log('1. match_papers function not created in Supabase');
    console.log('2. Dimension mismatch (function expects different dimension)');
    console.log('3. Index not created');
    return;
  }
  
  console.log(`✅ Search returned ${searchResults.length} results`);
  console.log('');
  
  // Step 5: Analyze results
  console.log('Step 5: Analyzing results...');
  console.log('');
  
  searchResults.forEach((paper, idx) => {
    const similarity = 1 - paper.distance;
    console.log(`Result ${idx + 1}:`);
    console.log(`  Title: ${paper.title.substring(0, 80)}...`);
    console.log(`  ArXiv: ${paper.arxiv_id}`);
    console.log(`  Distance: ${paper.distance.toFixed(4)}`);
    console.log(`  Similarity: ${(similarity * 100).toFixed(2)}%`);
    console.log(`  Categories: ${paper.categories.join(', ')}`);
    
    // Check if abstract contains query terms
    const abstract = paper.abstract.toLowerCase();
    const queryTerms = testQuery.toLowerCase().split(' ');
    const matchedTerms = queryTerms.filter(term => abstract.includes(term));
    
    console.log(`  Matched terms: ${matchedTerms.length}/${queryTerms.length} (${matchedTerms.join(', ') || 'none'})`);
    
    if (similarity < 0.3) {
      console.log(`  ⚠️  Very low similarity - likely irrelevant`);
    } else if (similarity < 0.5) {
      console.log(`  ⚠️  Low similarity - may be tangentially related`);
    } else if (similarity < 0.7) {
      console.log(`  ✓  Moderate similarity - somewhat relevant`);
    } else {
      console.log(`  ✅ High similarity - very relevant`);
    }
    
    console.log('');
  });
  
  // Step 6: Diagnosis
  console.log('============================');
  console.log('Diagnosis:');
  console.log('============================');
  
  const avgSimilarity = searchResults.reduce((sum, p) => sum + (1 - p.distance), 0) / searchResults.length;
  
  if (avgSimilarity < 0.3) {
    console.log('❌ PROBLEM: Very low similarity scores across all results');
    console.log('');
    console.log('Possible causes:');
    console.log('1. Embeddings generated with DIFFERENT model than queries');
    console.log('   → Re-run populate-db.js to regenerate ALL embeddings');
    console.log('');
    console.log('2. Wrong embedding dimension');
    console.log('   → Check database has VECTOR(768)');
    console.log('   → Check embeddings are actually 768-dim');
    console.log('');
    console.log('3. Embeddings not normalized');
    console.log('   → Router API should handle this automatically');
    console.log('');
    console.log('Recommended fix:');
    console.log('  1. DROP TABLE papers CASCADE;');
    console.log('  2. Re-create with VECTOR(768) schema');
    console.log('  3. npm run populate (regenerate all embeddings)');
  } else if (avgSimilarity < 0.5) {
    console.log('⚠️  ISSUE: Moderate similarity but wrong results');
    console.log('');
    console.log('Possible causes:');
    console.log('1. Limited dataset - not enough relevant papers');
    console.log('   → Add more papers in relevant categories');
    console.log('');
    console.log('2. Model not specialized for your domain');
    console.log('   → Try different embedding model');
    console.log('');
    console.log('3. Query phrasing mismatch');
    console.log('   → Try: "reinforcement learning trading strategies"');
  } else {
    console.log('✅ Similarity scores look reasonable');
    console.log('');
    console.log('If results still seem wrong:');
    console.log('1. Check what papers are actually in your database');
    console.log('   → SELECT title, categories FROM papers LIMIT 20;');
    console.log('');
    console.log('2. Add more papers in finance/ML categories');
    console.log('   → Edit populate-db.js CATEGORIES array');
    console.log('   → Add: q-fin.CP, q-fin.TR, cs.LG, cs.AI');
  }
  
  console.log('');
  console.log('============================');
}

debugSearch().catch(console.error);