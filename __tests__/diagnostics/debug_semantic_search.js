import { supabase } from '../../src/lib/supabase.js';
import { generateEmbeddingServer } from '../../src/lib/embeddings.js';

async function debugSemanticSearch() {
  console.log('=== Debugging Semantic Search ===\n');

  const query = 'attention mechanism in transformers';
  console.log(`Query: "${query}"\n`);

  // Step 1: Generate query embedding
  console.log('Step 1: Generating query embedding...');
  const queryEmbedding = await generateEmbeddingServer(query);
  console.log(`Query embedding dimension: ${queryEmbedding.length}`);
  console.log(`First 5 values: [${queryEmbedding.slice(0, 5).join(', ')}]`);
  console.log(`Sum of squares: ${queryEmbedding.reduce((sum, val) => sum + val * val, 0)}`);
  console.log();

  // Step 2: Check if papers have embeddings
  console.log('Step 2: Checking papers with core_idea embeddings...');
  const { data: papersWithEmbeddings, error: countError } = await supabase
    .from('papers')
    .select('id, title, core_idea')
    .not('core_idea_embedding', 'is', null)
    .limit(5);

  if (countError) {
    console.error('Error checking embeddings:', countError);
    return;
  }

  console.log(`Found ${papersWithEmbeddings.length} papers with embeddings`);
  papersWithEmbeddings.forEach(p => {
    console.log(`  - ${p.title.substring(0, 60)}...`);
  });
  console.log();

  // Step 3: Call the vector search function
  console.log('Step 3: Calling vector_search_papers_v2...');
  const { data: results, error: searchError } = await supabase.rpc('vector_search_papers_v2', {
    query_embedding: queryEmbedding,
    match_count: 5
  });

  if (searchError) {
    console.error('Search error:', searchError);
    console.log('\nThe function might not exist. Did you run supabase_refactor.sql?');
    return;
  }

  console.log(`Returned ${results.length} results\n`);

  // Step 4: Analyze results
  console.log('Step 4: Analyzing results...\n');
  results.forEach((paper, idx) => {
    const score = 1 - paper.distance;
    console.log(`Result ${idx + 1}:`);
    console.log(`  Title: ${paper.title}`);
    console.log(`  Distance: ${paper.distance}`);
    console.log(`  Score (1-distance): ${score.toFixed(4)} (${(score * 100).toFixed(2)}%)`);
    console.log(`  Core idea: ${paper.core_idea ? paper.core_idea.substring(0, 100) + '...' : 'NULL'}`);
    console.log();
  });

  // Step 5: Manual distance check on first result
  if (results.length > 0) {
    console.log('Step 5: Manual verification of first result...');
    const firstPaperId = results[0].id;

    const { data: paperData, error: fetchError } = await supabase
      .from('papers')
      .select('id, title, core_idea_embedding')
      .eq('id', firstPaperId)
      .single();

    if (!fetchError && paperData.core_idea_embedding) {
      const paperEmbedding = paperData.core_idea_embedding;
      console.log(`Paper embedding dimension: ${paperEmbedding.length}`);
      console.log(`First 5 values: [${paperEmbedding.slice(0, 5).join(', ')}]`);

      // Manual cosine distance calculation
      let dotProduct = 0;
      let queryMagnitude = 0;
      let paperMagnitude = 0;

      for (let i = 0; i < queryEmbedding.length; i++) {
        dotProduct += queryEmbedding[i] * paperEmbedding[i];
        queryMagnitude += queryEmbedding[i] * queryEmbedding[i];
        paperMagnitude += paperEmbedding[i] * paperEmbedding[i];
      }

      queryMagnitude = Math.sqrt(queryMagnitude);
      paperMagnitude = Math.sqrt(paperMagnitude);

      const cosineSimilarity = dotProduct / (queryMagnitude * paperMagnitude);
      const cosineDistance = 1 - cosineSimilarity;

      console.log(`Manual cosine similarity: ${cosineSimilarity.toFixed(6)}`);
      console.log(`Manual cosine distance: ${cosineDistance.toFixed(6)}`);
      console.log(`DB reported distance: ${results[0].distance}`);
      console.log(`Match: ${Math.abs(cosineDistance - results[0].distance) < 0.0001 ? '✅ YES' : '❌ NO'}`);
    }
  }
}

debugSemanticSearch().catch(console.error);
