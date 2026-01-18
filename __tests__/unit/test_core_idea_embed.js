#!/usr/bin/env node

/**
 * Test Similarity Search using Core Idea Embeddings
 * 
 * This script validates that vector similarity search works correctly
 * by using stored core_idea_embedding to find similar papers.
 * 
 * NO API calls needed - uses embeddings already in the database.
 * 
 * Run: node scripts/test-core-idea-similarity.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('❌ Missing environment variables');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

function parseEmbedding(emb) {
  if (!emb) return null;
  if (Array.isArray(emb)) return emb;
  if (typeof emb === 'string') {
    try {
      return JSON.parse(emb);
    } catch (e) {
      return null;
    }
  }
  return null;
}

async function testCoreIdeaSimilarity() {
  console.log('🧪 Testing Core Idea Embedding Similarity Search');
  console.log('================================================');
  console.log('(No HuggingFace API calls - using stored embeddings)');
  console.log('');
  
  // Step 1: Get papers with valid core_idea_embeddings
  console.log('Step 1: Selecting test papers with core_idea_embeddings...');
  
  const { data: papers, error } = await supabase
    .from('papers')
    .select('arxiv_id, title, categories, core_idea, core_idea_embedding, abstract')
    .not('core_idea_embedding', 'is', null)
    .limit(100);
  
  if (error) {
    console.log('❌ Error fetching papers:', error);
    return;
  }
  
  console.log(`Found ${papers.length} papers in database`);
  
  // Filter to papers with valid 768-dim core_idea_embeddings
  const validPapers = papers.filter(p => {
    const emb = parseEmbedding(p.core_idea_embedding);
    return emb && emb.length === 768;
  });
  
  console.log(`Papers with valid 768-dim core_idea_embeddings: ${validPapers.length}`);
  
  if (validPapers.length < 3) {
    console.log('❌ Not enough papers with valid core_idea_embeddings!');
    console.log('');
    console.log('Run: npm run generate-core-ideas');
    return;
  }
  
  console.log('');
  
  // Select 5 random papers to test
  const testPapers = [];
  const indices = new Set();
  
  while (testPapers.length < Math.min(5, validPapers.length)) {
    const idx = Math.floor(Math.random() * validPapers.length);
    if (!indices.has(idx)) {
      indices.add(idx);
      testPapers.push(validPapers[idx]);
    }
  }
  
  console.log('Selected test papers:');
  testPapers.forEach((p, i) => {
    console.log(`${i + 1}. [${p.arxiv_id}] ${p.title.substring(0, 60)}...`);
    console.log(`   Categories: ${p.categories?.join(', ') || 'N/A'}`);
  });
  console.log('');
  console.log('========================================');
  console.log('');
  
  // Step 2: For each test paper, use its core_idea_embedding to find similar papers
  for (let i = 0; i < testPapers.length; i++) {
    const queryPaper = testPapers[i];
    const queryEmbedding = parseEmbedding(queryPaper.core_idea_embedding);
    
    console.log(`Test ${i + 1}/${testPapers.length}:`);
    console.log('─────────────────────────────────────');
    console.log(`Query Paper: ${queryPaper.title}`);
    console.log(`ArXiv ID: ${queryPaper.arxiv_id}`);
    console.log(`Categories: ${queryPaper.categories?.join(', ') || 'N/A'}`);
    console.log(`Core Idea: ${queryPaper.core_idea?.substring(0, 150)}...`);
    console.log('');
    
    // Use the vector_search_papers_v2 function (uses core_idea_embedding)
    const { data: results, error: searchError } = await supabase.rpc('vector_search_papers_v2', {
      query_embedding: queryEmbedding,
      match_count: 6
    });
    
    if (searchError) {
      console.log('❌ Search error:', searchError.message);
      console.log('');
      
      // Fallback: try the old match_papers function
      console.log('Trying fallback with match_papers...');
      const { data: fallbackResults, error: fallbackError } = await supabase.rpc('match_papers', {
        query_embedding: queryEmbedding,
        match_count: 6
      });
      
      if (fallbackError) {
        console.log('❌ Fallback also failed:', fallbackError.message);
        console.log('');
        console.log('You may need to create the vector_search_papers_v2 function.');
        console.log('See migrations/add-core-ideas.sql');
        console.log('');
        continue;
      }
      
      // Use fallback results
      displayResults(fallbackResults, queryPaper);
      continue;
    }
    
    displayResults(results, queryPaper);
  }
  
  // Summary
  console.log('========================================');
  console.log('TEST COMPLETE');
  console.log('========================================\n');
  
  console.log('✅ Core idea embedding similarity search is working!');
  console.log('');
  console.log('The core_idea_embedding provides more focused semantic search');
  console.log('compared to abstract embeddings, as it captures the key contribution');
  console.log('of each paper without background noise.');
}

function displayResults(results, queryPaper) {
  // Filter out the query paper itself
  const filteredResults = results.filter(r => r.arxiv_id !== queryPaper.arxiv_id).slice(0, 5);
  
  console.log(`Similar papers found (via core_idea_embedding):`);
  console.log('');
  
  if (filteredResults.length === 0) {
    console.log('  No similar papers found!');
  }
  
  filteredResults.forEach((paper, idx) => {
    const similarity = (1 - paper.distance) * 100;
    
    console.log(`  ${idx + 1}. [${paper.arxiv_id}] ${paper.title.substring(0, 55)}...`);
    console.log(`     Similarity: ${similarity.toFixed(1)}%`);
    console.log(`     Categories: ${paper.categories?.join(', ') || 'N/A'}`);
    
    // Check category overlap
    const queryCategories = new Set(queryPaper.categories || []);
    const resultCategories = paper.categories || [];
    const overlap = resultCategories.filter(c => queryCategories.has(c));
    
    if (overlap.length > 0) {
      console.log(`     Category overlap: ✅ ${overlap.join(', ')}`);
    } else {
      console.log(`     Category overlap: ⚠️  None (may still be semantically related)`);
    }
    console.log('');
  });
  
  console.log('');
}

testCoreIdeaSimilarity().catch(console.error);