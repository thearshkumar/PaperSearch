/**
 * Inspect actual embedding values to see if they're identical/similar
 * This will reveal if embeddings are broken at the data level
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

async function inspectEmbeddings() {
  console.log('=== INSPECTING EMBEDDING VALUES ===\n');

  // Get 10 random papers with embeddings
  console.log('Fetching 10 random papers...');

  const { data: papers, error } = await supabase
    .from('papers')
    .select('id, arxiv_id, title, core_idea, core_idea_embedding')
    .not('core_idea_embedding', 'is', null)
    .limit(10);

  if (error) {
    console.error('Error:', error);
    return;
  }

  console.log(`Found ${papers.length} papers\n`);

  // First, check what format embeddings are in
  console.log('Checking embedding format...');
  console.log(`Type of core_idea_embedding: ${typeof papers[0].core_idea_embedding}`);
  console.log(`Is array: ${Array.isArray(papers[0].core_idea_embedding)}`);

  if (papers[0].core_idea_embedding) {
    console.log(`First few chars: ${JSON.stringify(papers[0].core_idea_embedding).substring(0, 100)}`);
  }
  console.log('');

  // Check 1: Are core_ideas diverse?
  console.log('=== CHECKING CORE_IDEA DIVERSITY ===\n');

  const coreIdeas = papers.map(p => p.core_idea);
  const uniqueCoreIdeas = new Set(coreIdeas);

  console.log(`Unique core_ideas: ${uniqueCoreIdeas.size}/${papers.length}`);

  if (uniqueCoreIdeas.size < papers.length) {
    console.log('⚠️  WARNING: Some papers have identical core_ideas!');

    // Find duplicates
    const counts = {};
    coreIdeas.forEach(ci => {
      const key = ci ? ci.substring(0, 50) : 'NULL';
      counts[key] = (counts[key] || 0) + 1;
    });

    Object.entries(counts).forEach(([key, count]) => {
      if (count > 1) {
        console.log(`  "${key}..." appears ${count} times`);
      }
    });
  } else {
    console.log('✓ All core_ideas are unique');
  }

  console.log('\nSample core_ideas:');
  papers.slice(0, 3).forEach(p => {
    console.log(`\n${p.arxiv_id}:`);
    console.log(`  "${p.core_idea ? p.core_idea.substring(0, 100) : 'NULL'}..."`);
  });

  // Check 2: Are embeddings diverse?
  console.log('\n\n=== CHECKING EMBEDDING DIVERSITY ===\n');

  // Parse embeddings to arrays if needed
  const embeddings = papers.map(p => {
    const emb = p.core_idea_embedding;

    // If it's already an array, use it
    if (Array.isArray(emb)) {
      return emb;
    }

    // If it's a string, try to parse it
    if (typeof emb === 'string') {
      try {
        // Remove brackets and split by comma
        const cleaned = emb.replace(/[\[\]]/g, '');
        return cleaned.split(',').map(v => parseFloat(v.trim()));
      } catch (e) {
        console.error('Failed to parse embedding string:', e);
        return null;
      }
    }

    console.error('Unknown embedding format:', typeof emb);
    return null;
  }).filter(e => e !== null);

  if (embeddings.length === 0) {
    console.error('🚨 CRITICAL: Could not parse any embeddings!');
    return;
  }

  console.log(`Successfully parsed ${embeddings.length} embeddings`);
  console.log(`First embedding has ${embeddings[0].length} dimensions\n`);

  // Check if all embeddings are identical
  let allIdentical = true;
  const firstEmb = embeddings[0];

  for (let i = 1; i < embeddings.length; i++) {
    let identical = true;
    for (let j = 0; j < Math.min(10, firstEmb.length); j++) {
      if (Math.abs(firstEmb[j] - embeddings[i][j]) > 0.0001) {
        identical = false;
        break;
      }
    }
    if (!identical) {
      allIdentical = false;
      break;
    }
  }

  if (allIdentical) {
    console.log('🚨 CRITICAL: ALL EMBEDDINGS ARE IDENTICAL!');
    console.log('This explains why all searches return the same papers.');
    console.log('\nFirst embedding (all 768 dims):');
    console.log(firstEmb.slice(0, 20).map(v => v.toFixed(4)).join(', ') + '...');
  } else {
    console.log('✓ Embeddings have different values');
  }

  // Check 3: Calculate pairwise cosine similarities
  console.log('\n=== CALCULATING PAIRWISE SIMILARITIES ===\n');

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

  const similarities = [];

  for (let i = 0; i < Math.min(5, embeddings.length); i++) {
    for (let j = i + 1; j < Math.min(5, embeddings.length); j++) {
      const sim = cosineSimilarity(embeddings[i], embeddings[j]);
      similarities.push({
        paper1: papers[i].arxiv_id,
        paper2: papers[j].arxiv_id,
        similarity: sim,
        distance: 1 - sim
      });
    }
  }

  console.log('Pairwise similarities (should be < 0.9 for diverse papers):');
  similarities.forEach(s => {
    const status = s.similarity > 0.95 ? '⚠️' : '✓';
    console.log(`  ${status} ${s.paper1} <-> ${s.paper2}: ${(s.similarity * 100).toFixed(1)}%`);
  });

  const avgSim = similarities.reduce((sum, s) => sum + s.similarity, 0) / similarities.length;
  console.log(`\nAverage similarity: ${(avgSim * 100).toFixed(1)}%`);

  if (avgSim > 0.95) {
    console.log('🚨 CRITICAL: Embeddings are too similar (>95% average)');
    console.log('This indicates broken embedding generation.');
  } else if (avgSim > 0.8) {
    console.log('⚠️  WARNING: Embeddings are quite similar (>80% average)');
  } else {
    console.log('✓ Embeddings have good diversity (<80% average)');
  }

  // Check 4: Inspect embedding statistics
  console.log('\n=== EMBEDDING STATISTICS ===\n');

  for (let i = 0; i < Math.min(3, embeddings.length); i++) {
    const emb = embeddings[i];
    const mean = emb.reduce((sum, v) => sum + v, 0) / emb.length;
    const variance = emb.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / emb.length;
    const min = Math.min(...emb);
    const max = Math.max(...emb);
    const zeros = emb.filter(v => v === 0).length;

    console.log(`Paper ${papers[i].arxiv_id}:`);
    console.log(`  Mean: ${mean.toFixed(6)}`);
    console.log(`  Variance: ${variance.toFixed(6)}`);
    console.log(`  Range: [${min.toFixed(4)}, ${max.toFixed(4)}]`);
    console.log(`  Zero values: ${zeros}/${emb.length}`);
    console.log('');
  }

  // Check 5: Look for zero/empty embeddings
  const zeroEmbeddings = embeddings.filter(emb => {
    return emb && emb.every(v => Math.abs(v) < 0.0001);
  });

  if (zeroEmbeddings.length > 0) {
    console.log(`🚨 CRITICAL: Found ${zeroEmbeddings.length} zero/empty embeddings!`);
  }

  // Final diagnosis
  console.log('\n=== DIAGNOSIS ===\n');

  if (allIdentical) {
    console.log('❌ ROOT CAUSE: All embeddings are identical');
    console.log('   Solution: Regenerate all embeddings');
    console.log('   Command: node scripts/regenerate_embeddings_hf.js');
  } else if (avgSim > 0.95) {
    console.log('❌ ROOT CAUSE: Embeddings are nearly identical (>95% similar)');
    console.log('   Possible causes:');
    console.log('   - All core_ideas are very similar/generic');
    console.log('   - Embedding model is broken');
    console.log('   - Wrong embedding model was used');
  } else if (uniqueCoreIdeas.size < papers.length) {
    console.log('❌ ROOT CAUSE: Core_ideas are not unique');
    console.log('   Possible causes:');
    console.log('   - Core idea generation failed');
    console.log('   - Same generic text was used for all papers');
  } else {
    console.log('✓ Embeddings appear to be properly diverse');
    console.log('  The search issue may be elsewhere.');
  }
}

inspectEmbeddings().catch(console.error);
