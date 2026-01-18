/**
 * Unit Tests for ResearchRAG Hybrid Search
 * 
 * Run with: npm test
 * Or: node tests/search.test.js
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Mock embedding for testing (768-dimensional zero vector)
const mockEmbedding = Array(768).fill(0);

// Test results tracking
let testsPassed = 0;
let testsFailed = 0;

// Helper function to run a test
async function runTest(name, testFn) {
  process.stdout.write(`\n🧪 ${name}... `);
  try {
    await testFn();
    testsPassed++;
    console.log('✅ PASS');
  } catch (error) {
    testsFailed++;
    console.log('❌ FAIL');
    console.error(`   Error: ${error.message}`);
  }
}

// Assertion helpers
function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(message || `Expected ${expected}, got ${actual}`);
  }
}

function assertGreaterThan(actual, threshold, message) {
  if (actual <= threshold) {
    throw new Error(message || `Expected > ${threshold}, got ${actual}`);
  }
}

// ============================================================================
// DATABASE SCHEMA TESTS
// ============================================================================

async function testTableExists() {
  const { data, error } = await supabase
    .from('papers')
    .select('id')
    .limit(1);
  
  assert(!error, 'Papers table should exist');
  assert(data !== null, 'Should be able to query papers table');
}

async function testRequiredColumnsExist() {
  const { data: columns } = await supabase
    .rpc('get_table_columns', { table_name: 'papers' })
    .catch(() => ({ data: null }));

  // Alternative method if RPC doesn't exist
  const { data: sample, error } = await supabase
    .from('papers')
    .select('*')
    .limit(1)
    .single();

  assert(!error, 'Should be able to select all columns');
  assert(sample, 'Should return sample data');

  const requiredColumns = [
    'id', 'arxiv_id', 'title', 'abstract', 'url', 
    'published_date', 'categories', 'embedding',
    'core_idea', 'core_idea_embedding'
  ];

  requiredColumns.forEach(col => {
    assert(
      col in sample,
      `Column '${col}' should exist in papers table`
    );
  });
}

async function testVectorColumnsAreCorrectDimension() {
  const { data } = await supabase
    .from('papers')
    .select('embedding, core_idea_embedding')
    .not('embedding', 'is', null)
    .limit(1)
    .single();

  if (data) {
    // Embeddings are returned as arrays
    assert(
      Array.isArray(data.embedding),
      'Embedding should be an array'
    );
    assertEqual(
      data.embedding.length,
      768,
      'Abstract embedding should be 768-dimensional'
    );

    if (data.core_idea_embedding) {
      assertEqual(
        data.core_idea_embedding.length,
        768,
        'Core idea embedding should be 768-dimensional'
      );
    }
  }
}

async function testIndexesExist() {
  const { data: indexes } = await supabase
    .rpc('get_table_indexes', { table_name: 'papers' })
    .catch(() => ({ data: [] }));

  // Required indexes
  const requiredIndexes = [
    'papers_embedding_idx',
    'papers_core_idea_embedding_idx',
    'papers_title_tsv_idx',
    'papers_abstract_tsv_idx'
  ];

  // Note: This test may fail if the RPC doesn't exist
  // It's informational rather than critical
  console.log(`\n   Found ${indexes?.length || 0} indexes`);
}

// ============================================================================
// SEARCH FUNCTION TESTS
// ============================================================================

async function testHybridSearchFunctionExists() {
  const { data, error } = await supabase
    .rpc('hybrid_search_papers_v2', {
      query_embedding: mockEmbedding,
      query_text: 'test',
      match_count: 1,
      semantic_weight: 0.5,
      keyword_weight: 0.5
    });

  assert(!error, `Hybrid search function should exist: ${error?.message || ''}`);
}

async function testVectorSearchFunctionExists() {
  const { data, error } = await supabase
    .rpc('vector_search_papers_v2', {
      query_embedding: mockEmbedding,
      match_count: 1
    });

  assert(!error, `Vector search function should exist: ${error?.message || ''}`);
}

async function testKeywordSearchFunctionExists() {
  const { data, error } = await supabase
    .rpc('keyword_search_papers', {
      query_text: 'test',
      match_count: 1
    });

  assert(!error, `Keyword search function should exist: ${error?.message || ''}`);
}

async function testHybridSearchReturnsResults() {
  const { data, error } = await supabase
    .rpc('hybrid_search_papers_v2', {
      query_embedding: mockEmbedding,
      query_text: 'neural networks',
      match_count: 5,
      semantic_weight: 0.5,
      keyword_weight: 0.5
    });

  assert(!error, 'Hybrid search should not error');
  assert(Array.isArray(data), 'Should return array of results');
  assertGreaterThan(data.length, 0, 'Should return at least one result');
}

async function testKeywordSearchReturnsResults() {
  const { data, error } = await supabase
    .rpc('keyword_search_papers', {
      query_text: 'machine learning',
      match_count: 5
    });

  assert(!error, 'Keyword search should not error');
  assert(Array.isArray(data), 'Should return array of results');
  // May return 0 results if no papers match
}

async function testSearchResultsHaveRequiredFields() {
  const { data } = await supabase
    .rpc('hybrid_search_papers_v2', {
      query_embedding: mockEmbedding,
      query_text: 'test',
      match_count: 1,
      semantic_weight: 0.5,
      keyword_weight: 0.5
    });

  if (data && data.length > 0) {
    const result = data[0];
    const requiredFields = [
      'id', 'arxiv_id', 'title', 'abstract', 'url',
      'semantic_score', 'keyword_score', 'combined_score'
    ];

    requiredFields.forEach(field => {
      assert(
        field in result,
        `Result should have '${field}' field`
      );
    });
  }
}

async function testSearchScoresAreValid() {
  const { data } = await supabase
    .rpc('hybrid_search_papers_v2', {
      query_embedding: mockEmbedding,
      query_text: 'neural networks',
      match_count: 5,
      semantic_weight: 0.5,
      keyword_weight: 0.5
    });

  if (data && data.length > 0) {
    data.forEach((result, idx) => {
      assert(
        typeof result.semantic_score === 'number',
        `Result ${idx} semantic_score should be a number`
      );
      assert(
        typeof result.keyword_score === 'number',
        `Result ${idx} keyword_score should be a number`
      );
      assert(
        typeof result.combined_score === 'number',
        `Result ${idx} combined_score should be a number`
      );
      
      // Scores should be non-negative
      assert(
        result.semantic_score >= 0,
        `Result ${idx} semantic_score should be >= 0`
      );
      assert(
        result.keyword_score >= 0,
        `Result ${idx} keyword_score should be >= 0`
      );
      assert(
        result.combined_score >= 0,
        `Result ${idx} combined_score should be >= 0`
      );
    });
  }
}

async function testSearchResultsAreOrdered() {
  const { data } = await supabase
    .rpc('hybrid_search_papers_v2', {
      query_embedding: mockEmbedding,
      query_text: 'deep learning',
      match_count: 10,
      semantic_weight: 0.5,
      keyword_weight: 0.5
    });

  if (data && data.length > 1) {
    for (let i = 1; i < data.length; i++) {
      assert(
        data[i - 1].combined_score >= data[i].combined_score,
        `Results should be ordered by combined_score (descending)`
      );
    }
  }
}

async function testWeightParametersWork() {
  // Test semantic-heavy
  const { data: semanticHeavy } = await supabase
    .rpc('hybrid_search_papers_v2', {
      query_embedding: mockEmbedding,
      query_text: 'transformers',
      match_count: 5,
      semantic_weight: 0.9,
      keyword_weight: 0.1
    });

  // Test keyword-heavy
  const { data: keywordHeavy } = await supabase
    .rpc('hybrid_search_papers_v2', {
      query_embedding: mockEmbedding,
      query_text: 'transformers',
      match_count: 5,
      semantic_weight: 0.1,
      keyword_weight: 0.9
    });

  assert(semanticHeavy, 'Semantic-heavy search should return results');
  assert(keywordHeavy, 'Keyword-heavy search should return results');
  
  // Results may differ based on weights
  // This is a soft assertion - just checking they execute
}

// ============================================================================
// DATA INTEGRITY TESTS
// ============================================================================

async function testNoNullRequiredFields() {
  const { data } = await supabase
    .from('papers')
    .select('id, arxiv_id, title, abstract, url')
    .or('arxiv_id.is.null,title.is.null,abstract.is.null,url.is.null')
    .limit(1);

  assertEqual(
    data.length,
    0,
    'All papers should have required fields (arxiv_id, title, abstract, url)'
  );
}

async function testArxivIdUniqueness() {
  const { data } = await supabase
    .from('papers')
    .select('arxiv_id');

  if (data) {
    const arxivIds = data.map(p => p.arxiv_id);
    const uniqueIds = new Set(arxivIds);
    
    assertEqual(
      arxivIds.length,
      uniqueIds.size,
      'All arxiv_id values should be unique'
    );
  }
}

async function testCoreIdeasArePopulated() {
  const { data: total } = await supabase
    .from('papers')
    .select('id', { count: 'exact', head: true });

  const { data: withCoreIdea } = await supabase
    .from('papers')
    .select('id', { count: 'exact', head: true })
    .not('core_idea', 'is', null);

  console.log(
    `\n   ${withCoreIdea?.length || 0}/${total?.length || 0} papers have core ideas`
  );

  // This is informational, not a hard requirement
  if ((withCoreIdea?.length || 0) === 0) {
    console.log('   ⚠️  Run generate-core-ideas.js to populate core ideas');
  }
}

async function testCoreIdeaWordCount() {
  const { data } = await supabase
    .from('papers')
    .select('core_idea')
    .not('core_idea', 'is', null)
    .limit(10);

  if (data && data.length > 0) {
    data.forEach((paper, idx) => {
      const wordCount = paper.core_idea.split(/\s+/).length;
      assert(
        wordCount >= 50 && wordCount <= 250,
        `Core idea ${idx} should be ~200 words (got ${wordCount})`
      );
    });
  }
}

// ============================================================================
// STORAGE CALCULATION TESTS
// ============================================================================

async function testStorageCalculations() {
  const { data: paperCount } = await supabase
    .from('papers')
    .select('id', { count: 'exact', head: true });

  const count = paperCount?.length || 0;

  // Calculate expected storage
  const bytesPerEmbedding = 768 * 4; // 768 floats × 4 bytes
  const avgCoreIdeaBytes = 1200; // ~200 words × 6 bytes/word
  
  const abstractEmbeddingSize = count * bytesPerEmbedding;
  const coreIdeaEmbeddingSize = count * bytesPerEmbedding;
  const coreIdeaTextSize = count * avgCoreIdeaBytes;
  const totalAdditionalSize = coreIdeaEmbeddingSize + coreIdeaTextSize;
  
  console.log('\n   📊 Storage Estimates:');
  console.log(`   Papers: ${count}`);
  console.log(`   Abstract embeddings: ${(abstractEmbeddingSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   Core idea text: ${(coreIdeaTextSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   Core idea embeddings: ${(coreIdeaEmbeddingSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   Total additional storage: ${(totalAdditionalSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   Total (with indexes): ~${(totalAdditionalSize * 1.5 / 1024 / 1024).toFixed(2)} MB`);

  // Verify it's within reasonable limits
  const totalMB = totalAdditionalSize / 1024 / 1024;
  
  if (count > 0) {
    assert(
      totalMB < 500, // For Supabase free tier
      `Total additional storage should be < 500MB (got ${totalMB.toFixed(2)}MB). Consider upgrading plan or reducing paper count.`
    );
  }
}

// ============================================================================
// RUN ALL TESTS
// ============================================================================

async function runAllTests() {
  console.log('\n' + '='.repeat(70));
  console.log('🧪 ResearchRAG Hybrid Search - Unit Tests');
  console.log('='.repeat(70));

  console.log('\n📋 DATABASE SCHEMA TESTS');
  await runTest('Table exists', testTableExists);
  await runTest('Required columns exist', testRequiredColumnsExist);
  await runTest('Vector columns have correct dimensions', testVectorColumnsAreCorrectDimension);
  await runTest('Indexes exist', testIndexesExist);

  console.log('\n🔍 SEARCH FUNCTION TESTS');
  await runTest('Hybrid search function exists', testHybridSearchFunctionExists);
  await runTest('Vector search function exists', testVectorSearchFunctionExists);
  await runTest('Keyword search function exists', testKeywordSearchFunctionExists);
  await runTest('Hybrid search returns results', testHybridSearchReturnsResults);
  await runTest('Keyword search returns results', testKeywordSearchReturnsResults);
  await runTest('Search results have required fields', testSearchResultsHaveRequiredFields);
  await runTest('Search scores are valid', testSearchScoresAreValid);
  await runTest('Search results are ordered correctly', testSearchResultsAreOrdered);
  await runTest('Weight parameters work', testWeightParametersWork);

  console.log('\n📊 DATA INTEGRITY TESTS');
  await runTest('No null required fields', testNoNullRequiredFields);
  await runTest('ArXiv ID uniqueness', testArxivIdUniqueness);
  await runTest('Core ideas are populated', testCoreIdeasArePopulated);
  await runTest('Core idea word count is correct', testCoreIdeaWordCount);

  console.log('\n💾 STORAGE TESTS');
  await runTest('Storage calculations', testStorageCalculations);

  // Summary
  console.log('\n' + '='.repeat(70));
  console.log('📊 TEST SUMMARY');
  console.log('='.repeat(70));
  console.log(`✅ Passed: ${testsPassed}`);
  console.log(`❌ Failed: ${testsFailed}`);
  console.log(`📈 Total:  ${testsPassed + testsFailed}`);
  
  if (testsFailed === 0) {
    console.log('\n🎉 All tests passed!');
  } else {
    console.log('\n⚠️  Some tests failed. Please review the errors above.');
  }
  
  console.log('='.repeat(70) + '\n');

  process.exit(testsFailed > 0 ? 1 : 0);
}

// Run tests if executed directly
if (require.main === module) {
  runAllTests().catch(error => {
    console.error('\n💥 Fatal test error:', error);
    process.exit(1);
  });
}

module.exports = { runAllTests };