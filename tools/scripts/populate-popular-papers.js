/**
 * Populate Database with Popular Papers from Different Research Areas
 *
 * This script fetches highly-cited papers from different arXiv categories,
 * generates core ideas and embeddings, and adds them to the database.
 *
 * Categories covered:
 * - AI/ML (cs.AI, cs.LG, cs.CL, cs.CV)
 * - Computer Science (cs.DS, cs.CR, cs.SE)
 * - Physics (quant-ph, hep-th, astro-ph)
 * - Mathematics (math.CO, math.NT, stat.ML)
 *
 * Run with: node scripts/populate-popular-papers.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const { generateEmbeddingServer } = require('../../src/lib/embeddings');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Ollama configuration for core idea generation
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const LLM_MODEL = process.env.OLLAMA_LLM_MODEL || 'gemma3:1b';

// Research categories to fetch from arXiv
const RESEARCH_AREAS = [
  {
    name: 'Artificial Intelligence',
    categories: ['cs.AI', 'cs.LG'],
    maxPapers: 50
  },
  {
    name: 'Natural Language Processing',
    categories: ['cs.CL'],
    maxPapers: 40
  },
  {
    name: 'Computer Vision',
    categories: ['cs.CV'],
    maxPapers: 40
  },
  {
    name: 'Data Structures & Algorithms',
    categories: ['cs.DS'],
    maxPapers: 30
  },
  {
    name: 'Cryptography & Security',
    categories: ['cs.CR'],
    maxPapers: 30
  },
  {
    name: 'Software Engineering',
    categories: ['cs.SE'],
    maxPapers: 25
  },
  {
    name: 'Quantum Physics',
    categories: ['quant-ph'],
    maxPapers: 30
  },
  {
    name: 'High Energy Physics',
    categories: ['hep-th', 'hep-ph'],
    maxPapers: 25
  },
  {
    name: 'Astrophysics',
    categories: ['astro-ph.CO', 'astro-ph.GA'],
    maxPapers: 25
  },
  {
    name: 'Statistics & Machine Learning',
    categories: ['stat.ML'],
    maxPapers: 30
  }
];

/**
 * Fetch papers from arXiv API
 */
async function fetchArxivPapers(category, maxResults = 50) {
  const baseUrl = 'http://export.arxiv.org/api/query';

  // Search for papers, sorted by citation count (using submittedDate as proxy)
  const searchQuery = `cat:${category}`;
  const params = new URLSearchParams({
    search_query: searchQuery,
    start: 0,
    max_results: maxResults,
    sortBy: 'submittedDate',
    sortOrder: 'descending'
  });

  const url = `${baseUrl}?${params}`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`arXiv API error: ${response.status}`);
    }

    const xmlText = await response.text();
    return parseArxivXML(xmlText);

  } catch (error) {
    console.error(`Error fetching from arXiv (${category}):`, error.message);
    return [];
  }
}

/**
 * Parse arXiv XML response
 */
function parseArxivXML(xmlText) {
  const papers = [];
  const entries = xmlText.split('<entry>').slice(1); // Skip first split (before any entry)

  for (const entry of entries) {
    try {
      // Extract ID
      const idMatch = entry.match(/<id>([^<]+)<\/id>/);
      if (!idMatch) continue;

      const fullId = idMatch[1];
      const arxivId = fullId.split('/abs/')[1]?.replace(/v\d+$/, '') || fullId;

      // Must have valid arXiv link
      if (!fullId.includes('arxiv.org')) continue;

      // Extract title
      const titleMatch = entry.match(/<title>([^<]+)<\/title>/);
      const title = titleMatch ? titleMatch[1].trim().replace(/\n/g, ' ') : '';

      // Extract abstract
      const summaryMatch = entry.match(/<summary>([^<]+)<\/summary>/);
      const abstract = summaryMatch ? summaryMatch[1].trim().replace(/\n/g, ' ') : '';

      // Extract authors
      const authors = [];
      const authorMatches = entry.matchAll(/<author>.*?<name>([^<]+)<\/name>.*?<\/author>/gs);
      for (const match of authorMatches) {
        authors.push(match[1].trim());
      }

      // Extract published date
      const publishedMatch = entry.match(/<published>([^<]+)<\/published>/);
      const publishedDate = publishedMatch ? new Date(publishedMatch[1]) : new Date();

      // Extract categories
      const categories = [];
      const categoryMatches = entry.matchAll(/<category\s+term="([^"]+)"/g);
      for (const match of categoryMatches) {
        categories.push(match[1]);
      }

      // Build URL
      const url = `https://arxiv.org/abs/${arxivId}`;

      // Only include if we have essential fields
      if (title && abstract && authors.length > 0) {
        papers.push({
          arxiv_id: arxivId,
          title,
          authors,
          abstract,
          url,
          published_date: publishedDate.toISOString(),
          categories
        });
      }

    } catch (error) {
      console.error('Error parsing entry:', error.message);
      continue;
    }
  }

  return papers;
}

/**
 * Generate core idea using Ollama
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
          num_predict: 500,
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status}`);
    }

    const data = await response.json();
    let coreIdea = data.response.trim();

    // Clean up the response
    const paperSummaryMatch = coreIdea.match(/paper\s+summary\s*:\s*/i);
    if (paperSummaryMatch) {
      coreIdea = coreIdea.substring(paperSummaryMatch.index + paperSummaryMatch[0].length);
    }

    coreIdea = coreIdea.replace(/\.\.\.+\s*$/g, '');
    coreIdea = coreIdea.replace(/\n+/g, ' ');
    coreIdea = coreIdea.replace(/\s+/g, ' ');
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
  try {
    // Check if paper already exists
    const { data: existing } = await supabase
      .from('papers')
      .select('id')
      .eq('arxiv_id', paper.arxiv_id)
      .single();

    if (existing) {
      console.log(`   ⏭️  Already exists: ${paper.arxiv_id}`);
      return { success: true, skipped: true, arxiv_id: paper.arxiv_id };
    }

    console.log(`   📄 Processing: ${paper.title.substring(0, 60)}...`);

    // Generate core idea
    console.log(`      🤖 Generating core idea...`);
    const coreIdea = await generateCoreIdea(paper.abstract, paper.title);
    const wordCount = coreIdea.split(/\s+/).length;
    console.log(`      ✓ Core idea: ${wordCount} words`);

    // Generate core idea embedding
    console.log(`      🧮 Generating embedding...`);
    const coreIdeaEmbedding = await generateEmbeddingServer(coreIdea);
    console.log(`      ✓ Embedding: ${coreIdeaEmbedding.length} dimensions`);

    // Insert into database (no abstract embedding)
    console.log(`      💾 Inserting to database...`);
    const { error } = await supabase
      .from('papers')
      .insert({
        arxiv_id: paper.arxiv_id,
        title: paper.title,
        authors: paper.authors,
        abstract: paper.abstract,
        url: paper.url,
        published_date: paper.published_date,
        categories: paper.categories,
        core_idea: coreIdea,
        core_idea_embedding: coreIdeaEmbedding,
        embedding: null // Don't generate abstract embedding
      });

    if (error) throw error;

    console.log(`      ✅ Complete!`);
    return { success: true, skipped: false, arxiv_id: paper.arxiv_id };

  } catch (error) {
    console.error(`      ❌ Error: ${error.message}`);
    return { success: false, arxiv_id: paper.arxiv_id, error: error.message };
  }
}

/**
 * Main function
 */
async function main() {
  console.log('🚀 Populating Database with Popular Papers\n');
  console.log('=' .repeat(80));

  // Validate environment
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_KEY ||
      !process.env.HUGGINGFACE_API_TOKEN) {
    console.error('❌ Missing required environment variables');
    console.error('Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY, HUGGINGFACE_API_TOKEN');
    process.exit(1);
  }

  // Test Ollama connection
  console.log('\n🔍 Testing Ollama connection...');
  try {
    const testResponse = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
    if (!testResponse.ok) throw new Error('Ollama not responding');
    console.log(`✓ Connected to Ollama at ${OLLAMA_BASE_URL}`);
    console.log(`✓ LLM Model: ${LLM_MODEL}`);
  } catch (error) {
    console.error('❌ Cannot connect to Ollama:', error.message);
    console.error('Make sure Ollama is running: ollama serve');
    process.exit(1);
  }

  // Process each research area
  const allResults = [];

  for (const area of RESEARCH_AREAS) {
    console.log(`\n${'='.repeat(80)}`);
    console.log(`📚 ${area.name.toUpperCase()}`);
    console.log(`${'='.repeat(80)}`);

    for (const category of area.categories) {
      console.log(`\n📥 Fetching from ${category}...`);

      const papers = await fetchArxivPapers(category, area.maxPapers);
      console.log(`✓ Found ${papers.length} papers`);

      if (papers.length === 0) continue;

      // Process papers with delay
      for (let i = 0; i < papers.length; i++) {
        const result = await processPaper(papers[i]);
        allResults.push(result);

        // Delay between papers to avoid rate limiting
        if (i < papers.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
    }
  }

  // Summary
  console.log('\n' + '='.repeat(80));
  console.log('📊 SUMMARY\n');

  const successful = allResults.filter(r => r.success && !r.skipped).length;
  const skipped = allResults.filter(r => r.skipped).length;
  const failed = allResults.filter(r => !r.success).length;

  console.log(`✅ Added: ${successful} papers`);
  console.log(`⏭️  Skipped (already exist): ${skipped} papers`);
  console.log(`❌ Failed: ${failed} papers`);

  if (failed > 0) {
    console.log('\n⚠️  Failed papers:');
    allResults
      .filter(r => !r.success)
      .forEach(r => console.log(`   - ${r.arxiv_id}: ${r.error}`));
  }

  // Database stats
  console.log('\n📈 Database Statistics:');
  const { count } = await supabase
    .from('papers')
    .select('id', { count: 'exact', head: true });

  console.log(`   Total papers in database: ${count}`);

  console.log('\n✅ Population complete!\n');
}

// Run the script
if (require.main === module) {
  main().catch(error => {
    console.error('\n💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { fetchArxivPapers, generateCoreIdea };
