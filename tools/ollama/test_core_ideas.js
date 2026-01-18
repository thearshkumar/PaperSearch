/**
 * Test Script for Core Ideas Generation
 *
 * This script tests the core idea generation and embedding process on the first 5 papers.
 * It will print all results to the terminal for review before running the full generation.
 *
 * Run with: node ollama/test_core_ideas.js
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

Provide ONLY the core idea summary. DO NOT add any preamble or extra text. DO NOT make it read like a conversation. ONLY provide a summary. Follow this format:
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
    throw error;
  }
}

/**
 * Process a single paper for testing
 */
async function testPaper(paper, index) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`📄 PAPER ${index + 1}: ${paper.title}`);
  console.log(`${'='.repeat(80)}`);
  console.log(`ArXiv ID: ${paper.arxiv_id}`);
  console.log(`\n📖 ABSTRACT (first 200 chars):`);
  console.log(paper.abstract.substring(0, 200) + '...\n');

  try {
    // Step 1: Generate core idea
    console.log('⏳ Generating core idea with local Gemma3...');
    const startTime = Date.now();
    const coreIdea = await generateCoreIdea(paper.abstract, paper.title);
    const llmTime = Date.now() - startTime;
    const wordCount = coreIdea.split(/\s+/).length;

    console.log(`✓ Core idea generated in ${(llmTime / 1000).toFixed(2)}s (${wordCount} words)`);
    console.log(`\n📝 GENERATED CORE IDEA:`);
    console.log(`${'-'.repeat(80)}`);
    console.log(coreIdea);
    console.log(`${'-'.repeat(80)}`);

    // Check for issues
    const hasEllipsis = coreIdea.includes('...');
    const hasPaperSummary = coreIdea.toLowerCase().includes('paper summary');

    if (hasEllipsis) {
      console.log(`⚠️  WARNING: Core idea contains "..." - may be truncated`);
    }
    if (hasPaperSummary) {
      console.log(`⚠️  WARNING: Core idea still contains "Paper Summary" text`);
    }

    // Step 2: Generate embedding
    console.log(`\n⏳ Generating embedding with Google EmbeddingGemma...`);
    const embedStartTime = Date.now();
    const embedding = await generateEmbeddingLocal(coreIdea);
    const embedTime = Date.now() - embedStartTime;

    console.log(`✓ Embedding generated in ${(embedTime / 1000).toFixed(2)}s (${embedding.length} dimensions)`);
    console.log(`\n🔢 EMBEDDING (first 10 values):`);
    console.log(embedding.slice(0, 10).map(v => v.toFixed(6)).join(', '));

    // Statistics
    const totalTime = llmTime + embedTime;
    console.log(`\n📊 STATISTICS:`);
    console.log(`   - Word count: ${wordCount} words`);
    console.log(`   - Character count: ${coreIdea.length} characters`);
    console.log(`   - LLM time: ${(llmTime / 1000).toFixed(2)}s`);
    console.log(`   - Embedding time: ${(embedTime / 1000).toFixed(2)}s`);
    console.log(`   - Total time: ${(totalTime / 1000).toFixed(2)}s`);
    console.log(`   - Embedding dimensions: ${embedding.length}`);

    return {
      success: true,
      arxiv_id: paper.arxiv_id,
      coreIdea,
      embedding,
      wordCount,
      totalTime,
      hasIssues: hasEllipsis || hasPaperSummary
    };

  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
    return {
      success: false,
      arxiv_id: paper.arxiv_id,
      error: error.message
    };
  }
}

/**
 * Main test function
 */
async function main() {
  console.log('🧪 CORE IDEAS TEST SCRIPT\n');
  console.log('This script will test core idea generation on 5 papers');
  console.log('Review the output before running the full generation script\n');
  console.log('='.repeat(80));

  // Validate environment variables
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_KEY) {
    console.error('❌ Missing required environment variables');
    console.error('Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY');
    process.exit(1);
  }

  // Test Ollama connection
  console.log('\n🔍 Testing Ollama connection...');
  const connectionStatus = await testOllamaConnection();

  if (!connectionStatus.connected) {
    console.error('❌ Cannot connect to Ollama:', connectionStatus.error);
    console.error('Make sure Ollama is running: ollama serve');
    process.exit(1);
  }

  console.log(`✓ Connected to Ollama at ${connectionStatus.baseUrl}`);
  console.log(`✓ LLM Model: ${LLM_MODEL}`);
  console.log(`✓ Embedding Model: ${connectionStatus.embeddingModel}`);

  // Verify models are available
  try {
    const testResponse = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
    const models = await testResponse.json();
    const hasLLM = models.models.some(m => m.name.startsWith(LLM_MODEL));

    if (!hasLLM) {
      console.error(`\n❌ Model "${LLM_MODEL}" not found. Please run: ollama pull ${LLM_MODEL}`);
      process.exit(1);
    }

    if (!connectionStatus.modelAvailable) {
      console.error(`\n❌ Embedding model "${connectionStatus.embeddingModel}" not found.`);
      console.error(`Please run: ollama pull ${connectionStatus.embeddingModel}`);
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Error checking models:', error.message);
    process.exit(1);
  }

  // Fetch first 5 papers
  console.log('\n📥 Fetching first 5 papers from database...');
  const { data: papers, error: fetchError } = await supabase
    .from('papers')
    .select('id, arxiv_id, title, abstract')
    .order('id')
    .limit(5);

  if (fetchError) {
    console.error('❌ Error fetching papers:', fetchError);
    process.exit(1);
  }

  console.log(`✓ Found ${papers.length} papers for testing\n`);

  // Process each paper
  const results = [];
  for (let i = 0; i < papers.length; i++) {
    const result = await testPaper(papers[i], i);
    results.push(result);

    // Small delay between papers
    if (i < papers.length - 1) {
      console.log('\n⏳ Waiting 1s before next paper...');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  // Final summary
  console.log('\n' + '='.repeat(80));
  console.log('📊 TEST SUMMARY\n');

  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  const withIssues = results.filter(r => r.success && r.hasIssues).length;

  console.log(`✅ Successful: ${successful}`);
  console.log(`❌ Failed: ${failed}`);
  console.log(`⚠️  With issues: ${withIssues}`);

  if (successful > 0) {
    const avgWordCount = results
      .filter(r => r.success)
      .reduce((sum, r) => sum + r.wordCount, 0) / successful;
    const avgTime = results
      .filter(r => r.success)
      .reduce((sum, r) => sum + r.totalTime, 0) / successful;

    console.log(`\n📈 AVERAGES:`);
    console.log(`   - Word count: ${avgWordCount.toFixed(0)} words`);
    console.log(`   - Total time: ${(avgTime / 1000).toFixed(2)}s per paper`);
  }

  if (failed > 0) {
    console.log('\n⚠️  Failed papers:');
    results
      .filter(r => !r.success)
      .forEach(r => console.log(`   - ${r.arxiv_id}: ${r.error}`));
  }

  if (withIssues > 0) {
    console.log('\n⚠️  Papers with potential issues (check output above):');
    results
      .filter(r => r.success && r.hasIssues)
      .forEach(r => console.log(`   - ${r.arxiv_id}: Contains "..." or "Paper Summary" text`));
  }

  console.log('\n' + '='.repeat(80));
  console.log('\n✅ Test complete!');
  console.log('\nReview the output above to ensure:');
  console.log('  1. Core ideas are ~350 words (not truncated)');
  console.log('  2. No "Paper Summary:" prefix in the output');
  console.log('  3. No "..." at the end');
  console.log('  4. Embeddings are 768 dimensions');
  console.log('  5. No random text before the summary');
  console.log('\nIf everything looks good, you can proceed with the full generation script.');
}

// Run the test
if (require.main === module) {
  main().catch(error => {
    console.error('\n💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { generateCoreIdea };
