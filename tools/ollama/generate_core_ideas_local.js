/**
 * Generate Core Ideas for Research Papers using Local Ollama
 *
 * This script:
 * 1. Fetches all papers from the database
 * 2. Generates a ~350 word "core idea" summary using Gemma locally via Ollama
 * 3. Generates embeddings for each core idea using local EmbeddingGemma
 * 4. Updates the database with core_idea and core_idea_embedding
 *
 * Prerequisites:
 * - Install Ollama: https://ollama.ai
 * - Pull required models:
 *   ollama pull gemma3:1b
 *   ollama pull embeddinggemma
 *
 * Run with: node ollama/generate_core_ideas_local.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const { generateEmbeddingLocal, testOllamaConnection } = require('./embeddings');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Ollama API configuration
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const LLM_MODEL = process.env.OLLAMA_LLM_MODEL || 'gemma3:1b';

/**
 * Generate core idea using local Ollama with Gemma
 */
async function generateCoreIdea(abstract, title) {
  const prompt = `You are a research paper analyst. Given the following research paper title and abstract, extract and summarize the core idea in exactly 350 words. Focus on: (1) the main research question, (2) the key methodology or approach, (3) the primary findings or contributions.

Title: ${title}

Abstract: ${abstract}

Provide ONLY the core idea summary. DO NOT add any preamble or extra text. DO NOT make it read like a conversation. ONLY provide a summary.Follow this format:
Paper summary: {insert text}`;

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.3,
          top_p: 0.9,
          num_predict: 500, // Increased to accommodate 350 words
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    let coreIdea = data.response.trim();

    // Clean up the response
    // 1. Remove any text before "Paper summary:" (case-insensitive)
    const paperSummaryMatch = coreIdea.match(/paper\s+summary\s*:\s*/i);
    if (paperSummaryMatch) {
      // Extract everything after "Paper summary:"
      coreIdea = coreIdea.substring(paperSummaryMatch.index + paperSummaryMatch[0].length);
    }

    // 2. Remove trailing "..." if present
    coreIdea = coreIdea.replace(/\.\.\.+\s*$/g, '');

    // 3. Remove all newlines and replace with spaces
    coreIdea = coreIdea.replace(/\n+/g, ' ');

    // 4. Remove extra whitespace (multiple spaces to single space)
    coreIdea = coreIdea.replace(/\s+/g, ' ');

    // 5. Remove any leading/trailing whitespace
    coreIdea = coreIdea.trim();

    return coreIdea;

  } catch (error) {
    console.error('Error generating core idea:', error.message);
    // Fallback: use first 350 words of abstract
    const words = abstract.split(/\s+/);
    return words.slice(0, Math.min(350, words.length)).join(' ');
  }
}

/**
 * Process a single paper
 */
async function processPaper(paper) {
  console.log(`\n📄 Processing: ${paper.title.substring(0, 60)}...`);

  try {
    // Step 1: Generate core idea
    console.log('   🤖 Generating core idea with local Gemma...');
    const coreIdea = await generateCoreIdea(paper.abstract, paper.title);
    const wordCount = coreIdea.split(/\s+/).length;
    console.log(`   ✓ Core idea generated (${wordCount} words)`);

    // Step 2: Generate embedding for core idea using local Ollama
    console.log('   🧮 Generating embedding with local EmbeddingGemma...');
    const embedding = await generateEmbeddingLocal(coreIdea);
    console.log(`   ✓ Embedding generated (${embedding.length} dimensions)`);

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

/**
 * Main function
 */
async function main() {
  console.log('🚀 Starting Local Core Idea Generation (Ollama)\n');
  console.log('=' .repeat(70));

  // Validate environment variables
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_KEY) {
    console.error('❌ Missing required environment variables');
    console.error('Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY');
    process.exit(1);
  }

  // Test Ollama connection
  console.log('🔍 Testing Ollama connection...');
  const connectionStatus = await testOllamaConnection();

  if (!connectionStatus.connected) {
    console.error('❌ Cannot connect to Ollama:', connectionStatus.error);
    console.error('Make sure Ollama is running: ollama serve');
    process.exit(1);
  }

  console.log(`✓ Connected to Ollama at ${connectionStatus.baseUrl}`);
  console.log(`✓ LLM Model: ${LLM_MODEL}`);
  console.log(`✓ Embedding Model: ${connectionStatus.embeddingModel}`);

  // Verify LLM model is available
  try {
    const testResponse = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
    const models = await testResponse.json();
    const hasLLM = models.models.some(m => m.name.startsWith(LLM_MODEL));

    if (!hasLLM) {
      console.error(`\n❌ Model "${LLM_MODEL}" not found. Please run: ollama pull ${LLM_MODEL}`);
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Error checking LLM model:', error.message);
    process.exit(1);
  }

  // Verify embedding model is available
  if (!connectionStatus.modelAvailable) {
    console.error(`\n❌ Embedding model "${connectionStatus.embeddingModel}" not found.`);
    console.error(`Please run: ollama pull ${connectionStatus.embeddingModel}`);
    console.error('\nAvailable models:', connectionStatus.availableModels.join(', '));
    process.exit(1);
  }

  // Fetch all papers - NO NULL CHECKING, process all abstracts
  console.log('\n📥 Fetching ALL papers from database...');
  const { data: papers, error: fetchError } = await supabase
    .from('papers')
    .select('id, arxiv_id, title, abstract')
    .order('id');

  if (fetchError) {
    console.error('❌ Error fetching papers:', fetchError);
    process.exit(1);
  }

  console.log(`✓ Found ${papers.length} papers`);
  console.log(`📝 Processing ALL ${papers.length} papers...\n`);
  console.log('=' .repeat(70));

  // Process all papers with rate limiting
  const results = [];
  const BATCH_SIZE = 5; // Local inference can handle more concurrency
  const DELAY_MS = 1000; // 1 second delay between batches (local is faster)

  for (let i = 0; i < papers.length; i += BATCH_SIZE) {
    const batch = papers.slice(i, i + BATCH_SIZE);
    console.log(`\n📦 Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(papers.length / BATCH_SIZE)}`);

    // Process batch in parallel
    const batchResults = await Promise.all(
      batch.map(paper => processPaper(paper))
    );

    results.push(...batchResults);

    // Progress update
    const processed = Math.min(i + BATCH_SIZE, papers.length);
    const percentComplete = ((processed / papers.length) * 100).toFixed(1);
    console.log(`\n   Progress: ${processed}/${papers.length} (${percentComplete}%)`);

    // Delay between batches to avoid overloading local system
    if (i + BATCH_SIZE < papers.length) {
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

  console.log('\n✅ Local core idea generation complete!\n');
}

// Run the script
if (require.main === module) {
  main().catch(error => {
    console.error('\n💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { generateCoreIdea };
