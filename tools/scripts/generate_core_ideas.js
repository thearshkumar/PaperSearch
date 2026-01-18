/**
 * Generate Core Ideas for Research Papers
 * 
 * This script:
 * 1. Fetches all papers from the database
 * 2. Generates a ~200 word "core idea" summary using Gemma-3-27B via HF Router
 * 3. Generates embeddings for each core idea
 * 4. Updates the database with core_idea and core_idea_embedding
 * 
 * Run with: node scripts/generate-core-ideas.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const { OpenAI } = require('openai');
const { generateEmbeddingServer } = require('../../src/lib/embeddings');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Initialize HuggingFace Router client
const hfClient = new OpenAI({
  baseURL: "https://router.huggingface.co/v1",
  apiKey: process.env.HUGGINGFACE_API_TOKEN,
});

// Generate core idea using Gemma-3-27B via HuggingFace Router
async function generateCoreIdea(abstract, title) {
  const prompt = `You are a research paper analyst. Given the following research paper title and abstract, extract and summarize the core idea in exactly 200 words. Focus on: (1) the main research question, (2) the key methodology or approach, (3) the primary findings or contributions.

Title: ${title}

Abstract: ${abstract}

Provide ONLY the core idea summary, no preamble or extra text. Start directly with the summary.`;

  try {
    const chatCompletion = await hfClient.chat.completions.create({
      model: "google/gemma-2-2b-it",
      messages: [
        {
          role: "user",
          content: prompt
        }
      ],
      max_tokens: 300,
      temperature: 0.3,
      top_p: 0.9,
    });

    let coreIdea = chatCompletion.choices[0].message.content.trim();

    // Ensure it's around 200 words (truncate if too long)
    const words = coreIdea.split(/\s+/);
    if (words.length > 220) {
      coreIdea = words.slice(0, 200).join(' ') + '...';
    }

    return coreIdea;

  } catch (error) {
    console.error('Error generating core idea:', error.message);
    // Fallback: use first 200 words of abstract
    const words = abstract.split(/\s+/);
    return words.slice(0, Math.min(200, words.length)).join(' ');
  }
}



// Process a single paper
async function processPaper(paper) {
  console.log(`\n📄 Processing: ${paper.title.substring(0, 60)}...`);
  
  try {
    // Step 1: Generate core idea
    console.log('   🤖 Generating core idea...');
    const coreIdea = await generateCoreIdea(paper.abstract, paper.title);
    const wordCount = coreIdea.split(/\s+/).length;
    console.log(`   ✓ Core idea generated (${wordCount} words)`);

    // Step 2: Generate embedding for core idea
    console.log('   🧮 Generating embedding...');
    const embedding = await generateEmbeddingServer(coreIdea);
    console.log('   ✓ Embedding generated');

    // Step 3: Update database
    console.log('   💾 Updating database...');
    const { error } = await supabase
      .from('papers')
      .update({
        core_idea: coreIdea,
        core_idea_embedding: embedding
      })
      .eq('id', paper.id);

    if (error) throw error;

    console.log('   ✅ Complete!');
    return { success: true, paper: paper.arxiv_id };

  } catch (error) {
    console.error(`   ❌ Error: ${error.message}`);
    return { success: false, paper: paper.arxiv_id, error: error.message };
  }
}

// Main function
async function main() {
  console.log('🚀 Starting Core Idea Generation\n');
  console.log('=' .repeat(70));

  // Validate environment variables
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || 
      !process.env.SUPABASE_SERVICE_KEY ||
      !process.env.HUGGINGFACE_API_TOKEN) {
    console.error('❌ Missing required environment variables');
    console.error('Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY, HUGGINGFACE_API_TOKEN');
    process.exit(1);
  }

  // Fetch all papers
  console.log('📥 Fetching papers from database...');
  const { data: papers, error: fetchError } = await supabase
    .from('papers')
    .select('id, arxiv_id, title, abstract, core_idea')
    .order('id');

  if (fetchError) {
    console.error('❌ Error fetching papers:', fetchError);
    process.exit(1);
  }

  console.log(`✓ Found ${papers.length} papers\n`);

  // Filter papers that don't have core ideas yet
  const papersToProcess = papers.filter(p => !p.core_idea);
  const alreadyProcessed = papers.length - papersToProcess.length;

  if (alreadyProcessed > 0) {
    console.log(`ℹ️  ${alreadyProcessed} papers already have core ideas`);
  }

  if (papersToProcess.length === 0) {
    console.log('\n✅ All papers already processed!');
    return;
  }

  console.log(`📝 Processing ${papersToProcess.length} papers...\n`);
  console.log('=' .repeat(70));

  // Process papers with rate limiting
  const results = [];
  const BATCH_SIZE = 3; // Process 3 at a time (lower for LLM calls)
  const DELAY_MS = 3000; // 3 second delay between batches

  for (let i = 0; i < papersToProcess.length; i += BATCH_SIZE) {
    const batch = papersToProcess.slice(i, i + BATCH_SIZE);
    console.log(`\n📦 Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(papersToProcess.length / BATCH_SIZE)}`);
    
    // Process batch in parallel
    const batchResults = await Promise.all(
      batch.map(paper => processPaper(paper))
    );
    
    results.push(...batchResults);

    // Progress update
    const processed = Math.min(i + BATCH_SIZE, papersToProcess.length);
    const percentComplete = ((processed / papersToProcess.length) * 100).toFixed(1);
    console.log(`\n   Progress: ${processed}/${papersToProcess.length} (${percentComplete}%)`);

    // Delay between batches to avoid rate limits
    if (i + BATCH_SIZE < papersToProcess.length) {
      console.log(`   ⏳ Waiting ${DELAY_MS / 1000}s before next batch...`);
      await new Promise(resolve => setTimeout(resolve, DELAY_MS));
    }
  }

  // Summary
  console.log('\n' + '='.repeat(70));
  console.log('📊 SUMMARY\n');
  
  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;

  console.log(`✅ Successful: ${successful}`);
  console.log(`❌ Failed: ${failed}`);
  
  if (failed > 0) {
    console.log('\n⚠️  Failed papers:');
    results
      .filter(r => !r.success)
      .forEach(r => console.log(`   - ${r.paper}: ${r.error}`));
  }

  // Database stats
  console.log('\n📈 Database Statistics:');
  const { data: stats } = await supabase
    .from('papers')
    .select('core_idea, core_idea_embedding')
    .not('core_idea', 'is', null);

  console.log(`   Papers with core ideas: ${stats?.length || 0}/${papers.length}`);

  console.log('\n✅ Core idea generation complete!\n');
}

// Run the script
if (require.main === module) {
  main().catch(error => {
    console.error('\n💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { generateCoreIdea };