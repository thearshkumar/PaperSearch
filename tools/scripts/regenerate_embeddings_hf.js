/**
 * Regenerate Core Idea Embeddings with HuggingFace API
 *
 * This script regenerates embeddings for existing core_idea fields using
 * HuggingFace API instead of local Ollama. This is needed for Vercel deployment.
 *
 * Run with: node scripts/regenerate_embeddings_hf.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const { generateEmbeddingServer } = require('../../src/lib/embeddings');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

/**
 * Process a single paper - regenerate embedding using HF API
 */
async function regenerateEmbedding(paper) {
  try {
    // Generate embedding for existing core_idea using HuggingFace API
    const embedding = await generateEmbeddingServer(paper.core_idea);

    // Update only the embedding
    const { error } = await supabase
      .from('papers')
      .update({
        core_idea_embedding: embedding
      })
      .eq('id', paper.id);

    if (error) throw error;

    return { success: true, paper: paper.arxiv_id };

  } catch (error) {
    console.error(`   ❌ Error: ${error.message}`);
    return { success: false, paper: paper.arxiv_id, error: error.message };
  }
}

/**
 * Main function
 */
async function main() {
  console.log('🔄 Regenerating Core Idea Embeddings with HuggingFace API\n');
  console.log('This will replace Ollama embeddings with HuggingFace API embeddings');
  console.log('for Vercel deployment compatibility.\n');

  // Fetch all papers that have core ideas
  console.log('📊 Fetching papers with core ideas...');
  const { data: papers, error } = await supabase
    .from('papers')
    .select('id, arxiv_id, title, core_idea')
    .not('core_idea', 'is', null)
    .order('id');

  if (error) {
    console.error('❌ Error fetching papers:', error);
    process.exit(1);
  }

  console.log(`✓ Found ${papers.length} papers with core ideas\n`);

  // Process papers with rate limiting
  const results = {
    success: 0,
    failed: 0,
    errors: []
  };

  const BATCH_SIZE = 5;
  const DELAY_MS = 1000; // 1 second delay between batches to avoid rate limits

  for (let i = 0; i < papers.length; i += BATCH_SIZE) {
    const batch = papers.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(papers.length / BATCH_SIZE);

    console.log(`\n📦 Processing batch ${batchNum}/${totalBatches} (papers ${i + 1}-${Math.min(i + BATCH_SIZE, papers.length)})`);

    // Process batch in parallel
    const batchResults = await Promise.all(
      batch.map(async (paper) => {
        console.log(`   🔄 ${paper.title.substring(0, 60)}...`);
        const result = await regenerateEmbedding(paper);
        if (result.success) {
          console.log(`   ✅ Complete!`);
          results.success++;
        } else {
          results.failed++;
          results.errors.push({
            paper: paper.arxiv_id,
            error: result.error
          });
        }
        return result;
      })
    );

    // Progress update
    console.log(`\n   Progress: ${results.success + results.failed}/${papers.length} papers processed`);
    console.log(`   ✅ Success: ${results.success} | ❌ Failed: ${results.failed}`);

    // Delay between batches (except for last batch)
    if (i + BATCH_SIZE < papers.length) {
      console.log(`   ⏸️  Waiting ${DELAY_MS}ms before next batch...`);
      await new Promise(resolve => setTimeout(resolve, DELAY_MS));
    }
  }

  // Final summary
  console.log('\n' + '='.repeat(60));
  console.log('📊 FINAL SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total papers processed: ${papers.length}`);
  console.log(`✅ Successful: ${results.success}`);
  console.log(`❌ Failed: ${results.failed}`);

  if (results.errors.length > 0) {
    console.log('\n❌ Errors:');
    results.errors.forEach(e => {
      console.log(`   - ${e.paper}: ${e.error}`);
    });
  }

  console.log('\n✅ Embeddings regenerated! Your app is now ready for Vercel deployment.');
  console.log('   Next step: Update pages/api/search.js to use HuggingFace API embeddings.');
}

main().catch(console.error);
