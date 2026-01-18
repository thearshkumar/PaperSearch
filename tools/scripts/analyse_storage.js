/**
 * Storage Analysis Script
 * 
 * Analyzes current and projected database storage for researchRAG
 * Run with: node scripts/analyze-storage.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

async function analyzeStorage() {
  console.log('\n' + '='.repeat(70));
  console.log('💾 ResearchRAG Storage Analysis');
  console.log('='.repeat(70));

  // Fetch paper statistics
  console.log('\n📊 Fetching paper statistics...');
  
  const { data: papers, error } = await supabase
    .from('papers')
    .select('abstract, core_idea, embedding, core_idea_embedding');

  if (error) {
    console.error('❌ Error fetching papers:', error);
    return;
  }

  const totalPapers = papers.length;
  const papersWithCoreIdeas = papers.filter(p => p.core_idea).length;
  const papersWithCoreIdeaEmbeddings = papers.filter(p => p.core_idea_embedding).length;
  const papersWithAbstractEmbeddings = papers.filter(p => p.embedding).length;

  console.log(`\n✓ Total papers: ${totalPapers}`);
  console.log(`  - With abstracts: ${totalPapers} (100%)`);
  console.log(`  - With abstract embeddings: ${papersWithAbstractEmbeddings} (${((papersWithAbstractEmbeddings/totalPapers)*100).toFixed(1)}%)`);
  console.log(`  - With core ideas: ${papersWithCoreIdeas} (${((papersWithCoreIdeas/totalPapers)*100).toFixed(1)}%)`);
  console.log(`  - With core idea embeddings: ${papersWithCoreIdeaEmbeddings} (${((papersWithCoreIdeaEmbeddings/totalPapers)*100).toFixed(1)}%)`);

  // Calculate text sizes
  console.log('\n📝 Text Content Analysis:');
  
  const abstractSizes = papers.map(p => p.abstract?.length || 0);
  const avgAbstractSize = abstractSizes.reduce((a, b) => a + b, 0) / totalPapers;
  const totalAbstractSize = abstractSizes.reduce((a, b) => a + b, 0);

  console.log(`  Abstract sizes:`);
  console.log(`    - Average: ${Math.round(avgAbstractSize)} characters`);
  console.log(`    - Total: ${formatBytes(totalAbstractSize)}`);

  if (papersWithCoreIdeas > 0) {
    const coreIdeaSizes = papers
      .filter(p => p.core_idea)
      .map(p => p.core_idea.length);
    const avgCoreIdeaSize = coreIdeaSizes.reduce((a, b) => a + b, 0) / papersWithCoreIdeas;
    const totalCoreIdeaSize = coreIdeaSizes.reduce((a, b) => a + b, 0);
    const avgWordCount = coreIdeaSizes.map(size => size / 6).reduce((a, b) => a + b, 0) / papersWithCoreIdeas;

    console.log(`  Core idea sizes:`);
    console.log(`    - Average: ${Math.round(avgCoreIdeaSize)} characters (~${Math.round(avgWordCount)} words)`);
    console.log(`    - Total: ${formatBytes(totalCoreIdeaSize)}`);
  }

  // Calculate embedding sizes
  console.log('\n🧮 Embedding Storage:');
  
  const EMBEDDING_DIMENSION = 768;
  const BYTES_PER_FLOAT = 4;
  const bytesPerEmbedding = EMBEDDING_DIMENSION * BYTES_PER_FLOAT;

  console.log(`  Embedding specs:`);
  console.log(`    - Dimensions: ${EMBEDDING_DIMENSION}`);
  console.log(`    - Size per embedding: ${formatBytes(bytesPerEmbedding)} (${EMBEDDING_DIMENSION} × ${BYTES_PER_FLOAT} bytes)`);

  const abstractEmbeddingStorage = papersWithAbstractEmbeddings * bytesPerEmbedding;
  const coreIdeaEmbeddingStorage = papersWithCoreIdeaEmbeddings * bytesPerEmbedding;

  console.log(`\n  Current storage:`);
  console.log(`    - Abstract embeddings: ${formatBytes(abstractEmbeddingStorage)} (${papersWithAbstractEmbeddings} papers)`);
  console.log(`    - Core idea embeddings: ${formatBytes(coreIdeaEmbeddingStorage)} (${papersWithCoreIdeaEmbeddings} papers)`);

  // Index overhead estimation
  console.log('\n📑 Index Overhead (estimated):');
  const INDEX_OVERHEAD_MULTIPLIER = 0.3; // IVFFlat adds ~30% overhead
  
  const abstractEmbeddingIndexSize = abstractEmbeddingStorage * INDEX_OVERHEAD_MULTIPLIER;
  const coreIdeaEmbeddingIndexSize = coreIdeaEmbeddingStorage * INDEX_OVERHEAD_MULTIPLIER;
  const textSearchIndexSize = totalAbstractSize * 0.2; // TSVector adds ~20% overhead

  console.log(`    - Abstract embedding index: ${formatBytes(abstractEmbeddingIndexSize)}`);
  console.log(`    - Core idea embedding index: ${formatBytes(coreIdeaEmbeddingIndexSize)}`);
  console.log(`    - Text search indexes: ${formatBytes(textSearchIndexSize)}`);

  // Total storage calculation
  console.log('\n💾 Total Storage Breakdown:');
  
  const totalTextStorage = totalAbstractSize + (papersWithCoreIdeas > 0 ? papers.filter(p => p.core_idea).map(p => p.core_idea.length).reduce((a, b) => a + b, 0) : 0);
  const totalEmbeddingStorage = abstractEmbeddingStorage + coreIdeaEmbeddingStorage;
  const totalIndexStorage = abstractEmbeddingIndexSize + coreIdeaEmbeddingIndexSize + textSearchIndexSize;
  const totalStorage = totalTextStorage + totalEmbeddingStorage + totalIndexStorage;

  console.log(`    Text content:      ${formatBytes(totalTextStorage)}`);
  console.log(`    Embeddings:        ${formatBytes(totalEmbeddingStorage)}`);
  console.log(`    Indexes:           ${formatBytes(totalIndexStorage)}`);
  console.log(`    ` + '-'.repeat(50));
  console.log(`    TOTAL:             ${formatBytes(totalStorage)}`);

  // Projections
  console.log('\n📈 Storage Projections:');

  const projectionsScales = [1000, 5000, 10000, 50000, 100000];
  
  console.log('\n  Papers | Text    | Embeddings | Indexes   | Total');
  console.log('  ' + '-'.repeat(60));
  
  const avgTextPerPaper = totalTextStorage / totalPapers;
  const avgEmbeddingPerPaper = (bytesPerEmbedding * 2); // Abstract + core idea
  const avgIndexPerPaper = (abstractEmbeddingIndexSize + coreIdeaEmbeddingIndexSize + textSearchIndexSize) / totalPapers;

  projectionsScales.forEach(scale => {
    const projectedText = scale * avgTextPerPaper;
    const projectedEmbeddings = scale * avgEmbeddingPerPaper;
    const projectedIndexes = scale * avgIndexPerPaper;
    const projectedTotal = projectedText + projectedEmbeddings + projectedIndexes;

    console.log(
      `  ${scale.toLocaleString().padEnd(6)} | ` +
      `${formatBytes(projectedText).padEnd(7)} | ` +
      `${formatBytes(projectedEmbeddings).padEnd(10)} | ` +
      `${formatBytes(projectedIndexes).padEnd(9)} | ` +
      `${formatBytes(projectedTotal)}`
    );
  });

  // Supabase free tier check
  console.log('\n📦 Supabase Free Tier Analysis:');
  console.log(`  Free tier limit: 500 MB`);
  console.log(`  Current usage: ${formatBytes(totalStorage)}`);
  
  const percentUsed = (totalStorage / (500 * 1024 * 1024)) * 100;
  console.log(`  Percentage used: ${percentUsed.toFixed(2)}%`);

  if (percentUsed < 50) {
    console.log(`  ✅ Well within free tier limits`);
  } else if (percentUsed < 80) {
    console.log(`  ⚠️  Approaching free tier limit`);
  } else if (percentUsed < 100) {
    console.log(`  🚨 Near free tier limit - consider upgrading soon`);
  } else {
    console.log(`  ❌ EXCEEDS free tier - upgrade required!`);
  }

  // Recommendations
  console.log('\n💡 Recommendations:');
  
  const maxPapersForFreeTier = Math.floor((500 * 1024 * 1024) / (avgTextPerPaper + avgEmbeddingPerPaper + avgIndexPerPaper));
  console.log(`  Maximum papers for free tier: ~${maxPapersForFreeTier.toLocaleString()}`);

  if (papersWithCoreIdeas < totalPapers) {
    const remainingToGenerate = totalPapers - papersWithCoreIdeas;
    const additionalStorage = remainingToGenerate * (1200 + bytesPerEmbedding + bytesPerEmbedding * 0.3);
    console.log(`\n  ⚠️  ${remainingToGenerate} papers still need core ideas generated`);
    console.log(`     Additional storage needed: ${formatBytes(additionalStorage)}`);
    console.log(`     Final total would be: ${formatBytes(totalStorage + additionalStorage)}`);
  }

  // Cost comparison
  console.log('\n💰 Storage Cost Comparison:');
  console.log('  Strategy A: Store both abstract & core idea embeddings');
  console.log(`    - Current approach`);
  console.log(`    - Storage: ${formatBytes(totalStorage)}`);
  console.log(`    - Pros: Can compare both, fallback available`);
  console.log(`    - Cons: 2x embedding storage`);
  
  console.log('\n  Strategy B: Store only core idea embeddings');
  const strategyBStorage = totalStorage - abstractEmbeddingStorage - abstractEmbeddingIndexSize;
  console.log(`    - Storage: ${formatBytes(strategyBStorage)}`);
  console.log(`    - Savings: ${formatBytes(totalStorage - strategyBStorage)} (${(((totalStorage - strategyBStorage) / totalStorage) * 100).toFixed(1)}%)`);
  console.log(`    - Pros: Less storage, simpler`);
  console.log(`    - Cons: No fallback if core idea gen fails`);

  console.log('\n' + '='.repeat(70));
  console.log('✅ Analysis Complete');
  console.log('='.repeat(70) + '\n');
}

if (require.main === module) {
  analyzeStorage().catch(error => {
    console.error('\n💥 Error:', error);
    process.exit(1);
  });
}

module.exports = { analyzeStorage };