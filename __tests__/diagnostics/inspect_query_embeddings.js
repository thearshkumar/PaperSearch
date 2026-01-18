/**
 * Check if query embeddings are being generated correctly
 * If all query embeddings are identical, that explains the overlap
 */

require('dotenv').config({ path: '.env.local' });
const { generateEmbeddingServer } = require('../../src/lib/embeddings');

async function inspectQueryEmbeddings() {
  console.log('=== INSPECTING QUERY EMBEDDINGS ===\n');

  const testQueries = [
    'quantum computing algorithms',
    'cancer immunotherapy research',
    'climate change modeling'
  ];

  console.log('Generating embeddings for 3 diverse queries...\n');

  const embeddings = [];

  for (const query of testQueries) {
    console.log(`Query: "${query}"`);

    try {
      const embedding = await generateEmbeddingServer(query);

      console.log(`  ✓ Generated ${embedding.length}-dimensional embedding`);

      // Show first 10 values
      const preview = embedding.slice(0, 10).map(v => v.toFixed(4)).join(', ');
      console.log(`  First 10 values: [${preview}...]`);

      // Calculate stats
      const mean = embedding.reduce((sum, v) => sum + v, 0) / embedding.length;
      const min = Math.min(...embedding);
      const max = Math.max(...embedding);

      console.log(`  Mean: ${mean.toFixed(6)}, Range: [${min.toFixed(4)}, ${max.toFixed(4)}]`);

      embeddings.push({ query, embedding });

      // Delay to avoid rate limiting
      await new Promise(r => setTimeout(r, 1000));

    } catch (error) {
      console.error(`  ✗ Error: ${error.message}`);
    }

    console.log('');
  }

  if (embeddings.length < 2) {
    console.error('Not enough embeddings generated to compare');
    return;
  }

  // Check if query embeddings are identical
  console.log('\n=== CHECKING QUERY EMBEDDING DIVERSITY ===\n');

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

  // Compare all pairs
  for (let i = 0; i < embeddings.length; i++) {
    for (let j = i + 1; j < embeddings.length; j++) {
      const sim = cosineSimilarity(embeddings[i].embedding, embeddings[j].embedding);
      const distance = 1 - sim;

      console.log(`"${embeddings[i].query}" <-> "${embeddings[j].query}"`);
      console.log(`  Similarity: ${(sim * 100).toFixed(2)}%`);
      console.log(`  Distance: ${distance.toFixed(4)}`);

      if (sim > 0.99) {
        console.log('  🚨 CRITICAL: Query embeddings are nearly identical!');
      } else if (sim > 0.9) {
        console.log('  ⚠️  WARNING: Query embeddings are very similar');
      } else {
        console.log('  ✓ Good diversity');
      }
      console.log('');
    }
  }

  // Check if first 10 values are identical across queries
  console.log('=== DETAILED COMPARISON ===\n');

  const emb1 = embeddings[0].embedding;
  const emb2 = embeddings[1].embedding;

  console.log('First 20 values of each embedding:\n');
  console.log('Query 1:', emb1.slice(0, 20).map(v => v.toFixed(4)).join(', '));
  console.log('Query 2:', emb2.slice(0, 20).map(v => v.toFixed(4)).join(', '));

  // Check if they're exactly identical
  let exactlyIdentical = true;
  for (let i = 0; i < emb1.length; i++) {
    if (Math.abs(emb1[i] - emb2[i]) > 0.0001) {
      exactlyIdentical = false;
      break;
    }
  }

  if (exactlyIdentical) {
    console.log('\n🚨 CRITICAL: Query embeddings are EXACTLY IDENTICAL!');
    console.log('This means generateEmbeddingServer is broken or ignoring the query text.');
    console.log('\nPossible causes:');
    console.log('  - HuggingFace API is returning cached/default embeddings');
    console.log('  - The query text is not being sent to the API');
    console.log('  - API is returning the same embedding for all inputs');
  } else {
    console.log('\n✓ Query embeddings are different');
  }
}

inspectQueryEmbeddings().catch(console.error);
