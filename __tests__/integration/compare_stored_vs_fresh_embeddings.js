/**
 * Compare stored embeddings vs freshly generated embeddings
 * This checks if there's a model mismatch between storage and query time
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const { generateEmbeddingServer } = require('../../src/lib/embeddings');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

function parseEmbedding(emb) {
  if (Array.isArray(emb)) {
    return emb;
  }
  if (typeof emb === 'string') {
    const cleaned = emb.replace(/[\[\]]/g, '');
    return cleaned.split(',').map(v => parseFloat(v.trim()));
  }
  return null;
}

function cosineSimilarity(a, b) {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function compareEmbeddings() {
  console.log('=== COMPARING STORED VS FRESH EMBEDDINGS ===\n');

  // Get 10 random papers with embeddings
  console.log('Fetching 10 papers from database...');

  const { data: papers, error } = await supabase
    .from('papers')
    .select('id, arxiv_id, title, core_idea, core_idea_embedding')
    .not('core_idea_embedding', 'is', null)
    .not('core_idea', 'is', null)
    .limit(10);

  if (error) {
    console.error('Error:', error);
    return;
  }

  console.log(`✓ Retrieved ${papers.length} papers\n`);

  const results = [];

  for (let i = 0; i < papers.length; i++) {
    const paper = papers[i];
    console.log(`\n[${i + 1}/${papers.length}] Paper: ${paper.arxiv_id}`);
    console.log(`Title: ${paper.title.substring(0, 60)}...`);
    console.log(`Core idea length: ${paper.core_idea.length} chars`);

    // Parse stored embedding
    const storedEmb = parseEmbedding(paper.core_idea_embedding);
    if (!storedEmb) {
      console.error('  ✗ Could not parse stored embedding');
      continue;
    }

    console.log(`  Stored embedding: ${storedEmb.length} dimensions`);

    // Generate fresh embedding from the same core_idea text (FIRST TIME)
    console.log(`  Generating fresh embedding #1 from core_idea...`);

    try {
      const freshEmb1 = await generateEmbeddingServer(paper.core_idea);
      console.log(`  ✓ Fresh embedding #1: ${freshEmb1.length} dimensions`);

      // Wait a bit, then generate AGAIN (SECOND TIME)
      await new Promise(r => setTimeout(r, 1000));
      console.log(`  Generating fresh embedding #2 from same core_idea...`);

      const freshEmb2 = await generateEmbeddingServer(paper.core_idea);
      console.log(`  ✓ Fresh embedding #2: ${freshEmb2.length} dimensions`);

      // Compare dimensions
      if (storedEmb.length !== freshEmb1.length || freshEmb1.length !== freshEmb2.length) {
        console.error(`  🚨 DIMENSION MISMATCH: stored=${storedEmb.length}, fresh1=${freshEmb1.length}, fresh2=${freshEmb2.length}`);
        continue;
      }

      // Calculate similarities
      const simStoredFresh1 = cosineSimilarity(storedEmb, freshEmb1);
      const simStoredFresh2 = cosineSimilarity(storedEmb, freshEmb2);
      const simFresh1Fresh2 = cosineSimilarity(freshEmb1, freshEmb2);

      const distStoredFresh1 = 1 - simStoredFresh1;
      const distStoredFresh2 = 1 - simStoredFresh2;
      const distFresh1Fresh2 = 1 - simFresh1Fresh2;

      console.log(`\n  === SIMILARITY COMPARISON ===`);
      console.log(`  Stored <-> Fresh #1: ${(simStoredFresh1 * 100).toFixed(2)}% (distance: ${distStoredFresh1.toFixed(6)})`);
      console.log(`  Stored <-> Fresh #2: ${(simStoredFresh2 * 100).toFixed(2)}% (distance: ${distStoredFresh2.toFixed(6)})`);
      console.log(`  Fresh #1 <-> Fresh #2: ${(simFresh1Fresh2 * 100).toFixed(2)}% (distance: ${distFresh1Fresh2.toFixed(6)})`);

      // Compare first 10 values
      console.log(`\n  === FIRST 10 VALUES ===`);
      console.log(`  Stored:   [${storedEmb.slice(0, 10).map(v => v.toFixed(4)).join(', ')}]`);
      console.log(`  Fresh #1: [${freshEmb1.slice(0, 10).map(v => v.toFixed(4)).join(', ')}]`);
      console.log(`  Fresh #2: [${freshEmb2.slice(0, 10).map(v => v.toFixed(4)).join(', ')}]`);

      results.push({
        paperId: paper.id,
        arxivId: paper.arxiv_id,
        simStoredFresh1,
        simStoredFresh2,
        simFresh1Fresh2,
        distStoredFresh1,
        distStoredFresh2,
        distFresh1Fresh2,
        hfConsistent: simFresh1Fresh2 > 0.999,
        storedMatchesFresh: simStoredFresh1 > 0.95
      });

      // Add delay to avoid rate limiting
      if (i < papers.length - 1) {
        await new Promise(r => setTimeout(r, 2000));
      }

    } catch (error) {
      console.error(`  ✗ Error generating fresh embedding: ${error.message}`);
    }
  }

  // Summary
  console.log('\n\n=== SUMMARY ===\n');

  console.log('Paper-by-paper results:');
  results.forEach(r => {
    const storedFreshEmoji = r.storedMatchesFresh ? '✓' : '🚨';
    const hfConsistentEmoji = r.hfConsistent ? '✓' : '⚠️';
    console.log(`\n${r.arxivId}:`);
    console.log(`  ${storedFreshEmoji} Stored <-> Fresh: ${(r.simStoredFresh1 * 100).toFixed(2)}%`);
    console.log(`  ${hfConsistentEmoji} HF consistency (Fresh #1 <-> Fresh #2): ${(r.simFresh1Fresh2 * 100).toFixed(2)}%`);
  });

  const avgStoredFresh = results.reduce((sum, r) => sum + r.simStoredFresh1, 0) / results.length;
  const avgHfConsistency = results.reduce((sum, r) => sum + r.simFresh1Fresh2, 0) / results.length;

  console.log(`\n=== AVERAGES ===`);
  console.log(`Average Stored <-> Fresh similarity: ${(avgStoredFresh * 100).toFixed(2)}%`);
  console.log(`Average HF consistency (Fresh #1 <-> Fresh #2): ${(avgHfConsistency * 100).toFixed(2)}%`);

  // Diagnosis
  console.log('\n=== DIAGNOSIS ===\n');

  // Check HF API consistency first
  if (avgHfConsistency < 0.999) {
    console.log('🚨 CRITICAL ISSUE #1: HuggingFace API is NOT consistent!');
    console.log(`  Generating embeddings twice for the same text gives different results.`);
    console.log(`  Average consistency: ${(avgHfConsistency * 100).toFixed(2)}%`);
    console.log(`  This should be >99.9% for the same input text.`);
    console.log('\n  Possible causes:');
    console.log('  - HuggingFace API is using different models/versions');
    console.log('  - API is applying random transformations');
    console.log('  - Network/encoding issues corrupting data');
    console.log('');
  } else {
    console.log('✓ HuggingFace API is consistent');
    console.log(`  Fresh embeddings #1 and #2 match (${(avgHfConsistency * 100).toFixed(2)}% avg).\n`);
  }

  // Check stored vs fresh
  if (avgStoredFresh > 0.99) {
    console.log('✓ GOOD: Stored embeddings match freshly generated embeddings');
    console.log('  The same embedding model is being used for storage and queries.');
  } else if (avgStoredFresh > 0.8) {
    console.log('⚠️  WARNING: Embeddings are similar but not identical');
    console.log(`  Average similarity: ${(avgStoredFresh * 100).toFixed(2)}%`);
    console.log('  Possible causes:');
    console.log('  - Different model versions (e.g., embeddinggemma v1 vs v2)');
    console.log('  - Numerical precision differences');
    console.log('  - HuggingFace API is non-deterministic (see above)');
  } else {
    console.log('🚨 CRITICAL ISSUE #2: Stored embeddings are VERY different from fresh ones!');
    console.log(`  Average similarity: ${(avgStoredFresh * 100).toFixed(2)}%`);
    console.log('  ROOT CAUSE: Different embedding models were used!');
    console.log('  Stored embeddings: Generated with one model (possibly Ollama)');
    console.log('  Query embeddings: Generated with HuggingFace API');
    console.log('\n  Solution: Regenerate ALL embeddings with HuggingFace API');
    console.log('  Command: node scripts/regenerate_embeddings_hf.js');
  }

  // Additional check: are all stored embeddings similar to each other?
  if (results.length >= 2) {
    console.log('\n=== CHECKING STORED EMBEDDING DIVERSITY ===\n');

    const storedEmbs = papers.map(p => parseEmbedding(p.core_idea_embedding)).filter(e => e);

    let totalSim = 0;
    let comparisons = 0;

    for (let i = 0; i < storedEmbs.length; i++) {
      for (let j = i + 1; j < storedEmbs.length; j++) {
        const sim = cosineSimilarity(storedEmbs[i], storedEmbs[j]);
        totalSim += sim;
        comparisons++;
      }
    }

    const avgStoredSim = totalSim / comparisons;
    console.log(`Average similarity between stored embeddings: ${(avgStoredSim * 100).toFixed(2)}%`);

    if (avgStoredSim > 0.95) {
      console.log('🚨 CRITICAL: All stored embeddings are nearly identical!');
      console.log('  This explains why searches return the same papers.');
    } else {
      console.log('✓ Stored embeddings are diverse');
    }
  }
}

compareEmbeddings().catch(console.error);
