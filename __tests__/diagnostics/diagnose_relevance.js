#!/usr/bin/env node

// Diagnose Search Relevance Issues
// Run with: node scripts/diagnose-relevance.js

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const HF_TOKEN = process.env.HUGGINGFACE_API_TOKEN;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

console.log('🔍 Search Relevance Diagnosis');
console.log('=============================\n');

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

async function diagnose() {
  const testQuery = "reinforcement learning in finance";
  
  console.log(`Query: "${testQuery}"`);
  console.log('');
  
  // Step 1: What papers are in the database?
  console.log('Step 1: Checking database content...');
  const { data: allPapers, error: allError } = await supabase
    .from('papers')
    .select('title, categories, abstract')
    .limit(20);
  
  if (allError) {
    console.log('❌ Error:', allError);
    return;
  }
  
  console.log(`Sample of papers in database (first 20):`);
  allPapers.forEach((p, i) => {
    console.log(`${i + 1}. ${p.title.substring(0, 70)}...`);
    console.log(`   Categories: ${p.categories.join(', ')}`);
  });
  console.log('');
  
  // Check categories
  const { data: categoryData } = await supabase
    .from('papers')
    .select('categories');
  
  const categoryCount = {};
  categoryData.forEach(p => {
    p.categories.forEach(cat => {
      categoryCount[cat] = (categoryCount[cat] || 0) + 1;
    });
  });
  
  console.log('Categories in database:');
  Object.entries(categoryCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([cat, count]) => {
      console.log(`  ${cat}: ${count} papers`);
    });
  console.log('');
  
  // Check for finance/RL papers
  const hasFinance = Object.keys(categoryCount).some(c => c.startsWith('q-fin'));
  const hasML = Object.keys(categoryCount).some(c => c.includes('cs.LG') || c.includes('cs.AI'));
  
  if (!hasFinance) {
    console.log('⚠️  NO FINANCE PAPERS in database!');
    console.log('   Your query is about finance, but database has no q-fin.* papers');
    console.log('');
  }
  
  if (!hasML) {
    console.log('⚠️  NO ML PAPERS in database!');
    console.log('');
  }
  
  // Step 2: Generate query embedding
  console.log('Step 2: Generating query embedding...');
  const queryEmbedding = await generateEmbedding(testQuery);
  console.log(`✅ Query embedding: ${queryEmbedding.length} dimensions`);
  console.log(`   Sample: ${queryEmbedding.slice(0, 5).map(v => v.toFixed(4)).join(', ')}...`);
  console.log('');
  
  // Step 3: Search
  console.log('Step 3: Running search...');
  const { data: results, error: searchError } = await supabase.rpc('match_papers', {
    query_embedding: queryEmbedding,
    match_count: 10
  });
  
  if (searchError) {
    console.log('❌ Search error:', searchError);
    return;
  }
  
  console.log(`Found ${results.length} results:`);
  console.log('');
  
  // Step 4: Analyze each result
  for (let i = 0; i < results.length; i++) {
    const paper = results[i];
    const similarity = (1 - paper.distance) * 100;
    
    console.log(`Result ${i + 1}:`);
    console.log(`  Title: ${paper.title}`);
    console.log(`  ArXiv: ${paper.arxiv_id}`);
    console.log(`  Categories: ${paper.categories.join(', ')}`);
    console.log(`  Similarity: ${similarity.toFixed(2)}%`);
    console.log(`  Distance: ${paper.distance.toFixed(4)}`);
    
    // Check for keyword matches
    const queryWords = testQuery.toLowerCase().split(' ');
    const titleWords = paper.title.toLowerCase();
    const abstractWords = paper.abstract.toLowerCase();
    
    const titleMatches = queryWords.filter(w => titleWords.includes(w));
    const abstractMatches = queryWords.filter(w => abstractWords.includes(w));
    
    console.log(`  Keyword matches in title: ${titleMatches.join(', ') || 'none'}`);
    console.log(`  Keyword matches in abstract: ${abstractMatches.join(', ') || 'none'}`);
    
    // Show abstract snippet
    console.log(`  Abstract: ${paper.abstract.substring(0, 150)}...`);
    console.log('');
  }
  
  // Step 5: Test if embeddings are actually different
  console.log('Step 5: Testing embedding consistency...');
  console.log('');
  
  // Generate embedding for the same text twice
  const test1 = await generateEmbedding(testQuery);
  await new Promise(resolve => setTimeout(resolve, 1000));
  const test2 = await generateEmbedding(testQuery);
  
  // Calculate cosine similarity between two identical queries
  let dotProduct = 0;
  let norm1 = 0;
  let norm2 = 0;
  
  for (let i = 0; i < test1.length; i++) {
    dotProduct += test1[i] * test2[i];
    norm1 += test1[i] * test1[i];
    norm2 += test2[i] * test2[i];
  }
  
  const cosineSim = dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  
  console.log('Same query embedded twice:');
  console.log(`  Cosine similarity: ${cosineSim.toFixed(6)}`);
  
  if (cosineSim < 0.99) {
    console.log('  ⚠️  WARNING: Embeddings not consistent!');
    console.log('  The model is giving different embeddings for same text.');
  } else {
    console.log('  ✅ Embeddings are consistent');
  }
  console.log('');
  
  // Step 6: Test with a paper from database
  if (results.length > 0) {
    console.log('Step 6: Testing embedding similarity...');
    const testPaper = results[0];
    
    // Generate fresh embedding for the paper's abstract
    const freshEmbedding = await generateEmbedding(testPaper.abstract);
    
    // Get stored embedding
    const { data: storedData } = await supabase
      .from('papers')
      .select('embedding, abstract')
      .eq('arxiv_id', testPaper.arxiv_id)
      .single();
    
    if (storedData) {
      // Calculate similarity between fresh and stored
      let dotProd = 0;
      let normFresh = 0;
      let normStored = 0;
      
      for (let i = 0; i < freshEmbedding.length; i++) {
        dotProd += freshEmbedding[i] * storedData.embedding[i];
        normFresh += freshEmbedding[i] * freshEmbedding[i];
        normStored += storedData.embedding[i] * storedData.embedding[i];
      }
      
      const similarity = dotProd / (Math.sqrt(normFresh) * Math.sqrt(normStored));
      
      console.log('');
      console.log('Testing paper: ' + testPaper.title.substring(0, 60) + '...');
      console.log(`  Fresh embedding vs Stored embedding similarity: ${similarity.toFixed(6)}`);
      
      if (similarity < 0.95) {
        console.log('  ❌ PROBLEM: Fresh embedding differs from stored!');
        console.log('  This means papers were indexed with a DIFFERENT model/endpoint');
        console.log('  than what you\'re using for queries now.');
        console.log('');
        console.log('  FIX: Delete all papers and re-run populate-db.js');
      } else {
        console.log('  ✅ Embeddings match - model is consistent');
      }
    }
    console.log('');
  }
  
  // Final diagnosis
  console.log('=============================');
  console.log('DIAGNOSIS:');
  console.log('=============================');
  console.log('');
  
  const avgSimilarity = results.reduce((sum, r) => sum + (1 - r.distance), 0) / results.length;
  
  if (!hasFinance && !hasML) {
    console.log('❌ PROBLEM: Wrong dataset');
    console.log('');
    console.log('Your database has NO finance or ML papers.');
    console.log('You\'re searching for "reinforcement learning in finance"');
    console.log('but your papers are in unrelated fields.');
    console.log('');
    console.log('SOLUTION:');
    console.log('Edit scripts/populate-db.js and add these categories:');
    console.log('  const CATEGORIES = [');
    console.log('    "cs.AI",');
    console.log('    "cs.LG",');
    console.log('    "q-fin.CP",  // Computational Finance');
    console.log('    "q-fin.TR",  // Trading & Market Microstructure');
    console.log('    "q-fin.PM",  // Portfolio Management');
    console.log('  ];');
    console.log('');
    console.log('Then run: npm run populate');
  } else if (avgSimilarity < 0.3) {
    console.log('❌ PROBLEM: Very low similarity scores');
    console.log('');
    console.log('Even the "best" matches have low similarity.');
    console.log('This suggests embedding mismatch between indexing and querying.');
    console.log('');
    console.log('SOLUTION:');
    console.log('1. DROP TABLE papers CASCADE;');
    console.log('2. Re-create table with SQL schema');
    console.log('3. npm run populate (regenerate ALL embeddings)');
  } else if (avgSimilarity < 0.5) {
    console.log('⚠️  ISSUE: Moderate similarity but wrong content');
    console.log('');
    console.log('Possible causes:');
    console.log('1. Limited relevant papers in database');
    console.log('2. Model not great at domain-specific search');
    console.log('3. Need more papers in your target categories');
  } else {
    console.log('✅ Similarity scores look reasonable');
    console.log('');
    console.log('The search mechanism seems to be working.');
    console.log('If results still seem irrelevant, it\'s likely:');
    console.log('1. Not enough relevant papers in the database');
    console.log('2. Papers are tangentially related but not exact matches');
    console.log('');
    console.log('Try adding more papers in specific categories.');
  }
}

diagnose().catch(console.error);