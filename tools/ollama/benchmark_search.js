/**
 * Search Relevance Benchmarking Script
 *
 * This script benchmarks the improvement in search relevance when using
 * core_idea_embedding vs abstract embedding.
 *
 * Metrics calculated:
 * - Precision@K
 * - Mean Reciprocal Rank (MRR)
 * - Overlap in top-K results
 * - Position changes for relevant papers
 * - Similarity score improvements
 *
 * Run with: node ollama/benchmark_search.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const { generateEmbeddingLocal } = require('./embeddings');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Ollama configuration for LLM relevance evaluation
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const LLM_MODEL = process.env.OLLAMA_LLM_MODEL || 'gemma3:1b';

// Test queries covering different AI/ML topics
const TEST_QUERIES = [
  {
    id: 1,
    query: "attention mechanisms in neural networks for sequence modeling",
    category: "Architecture"
  },
  {
    id: 2,
    query: "self-supervised learning and contrastive methods",
    category: "Learning Methods"
  },
  {
    id: 3,
    query: "transformer models for natural language understanding",
    category: "NLP"
  },
  {
    id: 4,
    query: "generative adversarial networks for image synthesis",
    category: "Computer Vision"
  },
  {
    id: 5,
    query: "reinforcement learning with deep neural networks",
    category: "RL"
  },
  {
    id: 6,
    query: "few-shot learning and meta-learning approaches",
    category: "Meta-Learning"
  },
  {
    id: 7,
    query: "graph neural networks for relational reasoning",
    category: "Graph Learning"
  },
  {
    id: 8,
    query: "vision transformers for image classification",
    category: "Computer Vision"
  },
  {
    id: 9,
    query: "large language models and prompt engineering",
    category: "NLP"
  },
  {
    id: 10,
    query: "neural architecture search and autoML",
    category: "AutoML"
  }
];

/**
 * Evaluate if a paper is relevant to a query using local LLM
 */
async function evaluateRelevanceWithLLM(query, paperTitle, paperContent) {
  const prompt = `You are a research paper relevance evaluator. Given a search query and a research paper, determine if the paper is relevant to the query.

Search Query: "${query}"

Paper Title: ${paperTitle}

Paper Content: ${paperContent.substring(0, 500)}...

Is this paper relevant to the search query? Answer with ONLY one word: "RELEVANT" or "NOT_RELEVANT".`;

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
          temperature: 0.1, // Low temperature for more deterministic output
          top_p: 0.9,
          num_predict: 50, // Short response
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status}`);
    }

    const data = await response.json();
    const llmOutput = data.response.trim().toLowerCase();

    // Check if output contains "relevant" (but not "not relevant")
    const hasRelevant = llmOutput.includes('relevant');
    const hasNotRelevant = llmOutput.includes('not relevant') ||
                           llmOutput.includes('not_relevant') ||
                           llmOutput.includes('irrelevant');

    // If it says "not relevant", return false
    // If it just says "relevant", return true
    const isRelevant = hasRelevant && !hasNotRelevant;

    return {
      isRelevant,
      llmOutput: data.response.trim()
    };

  } catch (error) {
    console.error('Error evaluating relevance with LLM:', error.message);
    // On error, assume not relevant to avoid false positives
    return {
      isRelevant: false,
      llmOutput: 'ERROR',
      error: error.message
    };
  }
}

/**
 * Evaluate relevance for all results in a batch
 */
async function evaluateRelevanceBatch(query, results, useAbstract = true) {
  const evaluations = [];

  for (const result of results) {
    // Use abstract or core_idea depending on which method we're testing
    const content = useAbstract ? result.abstract : (result.core_idea || result.abstract);
    const evaluation = await evaluateRelevanceWithLLM(query, result.title, content);

    evaluations.push({
      arxiv_id: result.arxiv_id,
      title: result.title,
      similarity: result.similarity,
      isRelevant: evaluation.isRelevant,
      llmOutput: evaluation.llmOutput
    });

    // Small delay to avoid overwhelming local LLM
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  return evaluations;
}

/**
 * Search using abstract embeddings (original method)
 */
async function searchByAbstract(queryEmbedding, k = 10) {
  const { data, error } = await supabase.rpc('vector_search_papers', {
    query_embedding: queryEmbedding,
    match_count: k
  });

  if (error) {
    console.error('Error searching by abstract:', error);
    return [];
  }

  return data || [];
}

/**
 * Search using core_idea embeddings (new method)
 */
async function searchByCoreIdea(queryEmbedding, k = 10) {
  const { data, error } = await supabase.rpc('vector_search_papers_v2', {
    query_embedding: queryEmbedding,
    match_count: k
  });

  if (error) {
    console.error('Error searching by core idea:', error);
    return [];
  }

  return data || [];
}

/**
 * Calculate Mean Reciprocal Rank (MRR)
 * Higher is better (0 to 1)
 */
function calculateMRR(results, relevantIds) {
  for (let i = 0; i < results.length; i++) {
    if (relevantIds.includes(results[i].arxiv_id)) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

/**
 * Calculate Precision@K
 * Percentage of relevant papers in top-K results
 */
function calculatePrecisionAtK(results, relevantIds, k) {
  const topK = results.slice(0, k);
  const relevantCount = topK.filter(r => relevantIds.includes(r.arxiv_id)).length;
  return relevantCount / k;
}

/**
 * Calculate overlap between two result sets
 */
function calculateOverlap(results1, results2, k) {
  const ids1 = new Set(results1.slice(0, k).map(r => r.arxiv_id));
  const ids2 = new Set(results2.slice(0, k).map(r => r.arxiv_id));

  const intersection = [...ids1].filter(id => ids2.has(id));
  return intersection.length / k;
}

/**
 * Calculate average similarity score improvement
 */
function calculateAvgSimilarityImprovement(abstractResults, coreIdeaResults, k) {
  const topK = Math.min(k, abstractResults.length, coreIdeaResults.length);

  let abstractSum = 0;
  let coreIdeaSum = 0;

  for (let i = 0; i < topK; i++) {
    abstractSum += abstractResults[i].similarity || 0;
    coreIdeaSum += coreIdeaResults[i].similarity || 0;
  }

  const abstractAvg = abstractSum / topK;
  const coreIdeaAvg = coreIdeaSum / topK;

  return {
    abstractAvg,
    coreIdeaAvg,
    improvement: ((coreIdeaAvg - abstractAvg) / abstractAvg) * 100
  };
}

/**
 * Analyze position changes for specific papers
 */
function analyzePositionChanges(abstractResults, coreIdeaResults) {
  const abstractPositions = new Map();
  const coreIdeaPositions = new Map();

  abstractResults.forEach((r, idx) => {
    abstractPositions.set(r.arxiv_id, idx);
  });

  coreIdeaResults.forEach((r, idx) => {
    coreIdeaPositions.set(r.arxiv_id, idx);
  });

  const changes = [];
  const allIds = new Set([...abstractPositions.keys(), ...coreIdeaPositions.keys()]);

  for (const id of allIds) {
    const oldPos = abstractPositions.get(id);
    const newPos = coreIdeaPositions.get(id);

    if (oldPos !== undefined && newPos !== undefined) {
      const change = oldPos - newPos; // Positive means moved up
      changes.push({
        arxiv_id: id,
        oldPosition: oldPos,
        newPosition: newPos,
        change: change
      });
    }
  }

  // Sort by absolute change
  changes.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

  return changes;
}

/**
 * Benchmark a single query
 */
async function benchmarkQuery(queryObj, k = 10) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`📊 QUERY ${queryObj.id}: ${queryObj.query}`);
  console.log(`Category: ${queryObj.category}`);
  console.log(`${'='.repeat(80)}`);

  try {
    // Generate query embedding
    console.log('⏳ Generating query embedding...');
    const startTime = Date.now();
    const queryEmbedding = await generateEmbeddingLocal(queryObj.query);
    const embedTime = Date.now() - startTime;
    console.log(`✓ Embedding generated in ${embedTime}ms`);

    // Search using abstract embeddings
    console.log('\n🔍 Searching with abstract embeddings...');
    const abstractStart = Date.now();
    const abstractResults = await searchByAbstract(queryEmbedding, k);
    const abstractTime = Date.now() - abstractStart;
    console.log(`✓ Found ${abstractResults.length} results in ${abstractTime}ms`);

    // Search using core idea embeddings
    console.log('🔍 Searching with core_idea embeddings...');
    const coreIdeaStart = Date.now();
    const coreIdeaResults = await searchByCoreIdea(queryEmbedding, k);
    const coreIdeaTime = Date.now() - coreIdeaStart;
    console.log(`✓ Found ${coreIdeaResults.length} results in ${coreIdeaTime}ms`);

    // LLM-based relevance evaluation
    console.log('\n🤖 Evaluating relevance with LLM...');
    console.log('   Evaluating abstract results...');
    const abstractEvalStart = Date.now();
    const abstractEvaluations = await evaluateRelevanceBatch(queryObj.query, abstractResults, true);
    const abstractEvalTime = Date.now() - abstractEvalStart;
    const abstractRelevantCount = abstractEvaluations.filter(e => e.isRelevant).length;
    console.log(`   ✓ ${abstractRelevantCount}/${k} relevant papers found (${abstractEvalTime}ms)`);

    console.log('   Evaluating core_idea results...');
    const coreIdeaEvalStart = Date.now();
    const coreIdeaEvaluations = await evaluateRelevanceBatch(queryObj.query, coreIdeaResults, false);
    const coreIdeaEvalTime = Date.now() - coreIdeaEvalStart;
    const coreIdeaRelevantCount = coreIdeaEvaluations.filter(e => e.isRelevant).length;
    console.log(`   ✓ ${coreIdeaRelevantCount}/${k} relevant papers found (${coreIdeaEvalTime}ms)`);

    // Calculate metrics
    console.log('\n📈 METRICS:');

    // LLM relevance metrics
    const abstractPrecision = abstractRelevantCount / k;
    const coreIdeaPrecision = coreIdeaRelevantCount / k;
    const relevanceImprovement = ((coreIdeaPrecision - abstractPrecision) / abstractPrecision) * 100;

    console.log(`\n  LLM Relevance Evaluation (Top-${k}):`);
    console.log(`    Abstract:   ${abstractRelevantCount}/${k} relevant (${(abstractPrecision * 100).toFixed(1)}% precision)`);
    console.log(`    Core Idea:  ${coreIdeaRelevantCount}/${k} relevant (${(coreIdeaPrecision * 100).toFixed(1)}% precision)`);
    console.log(`    Improvement: ${relevanceImprovement > 0 ? '+' : ''}${relevanceImprovement.toFixed(2)}%`);

    // Similarity score improvement
    const simImprovement = calculateAvgSimilarityImprovement(abstractResults, coreIdeaResults, k);
    console.log(`\n  Average Similarity Scores (Top-${k}):`);
    console.log(`    Abstract:   ${simImprovement.abstractAvg.toFixed(4)}`);
    console.log(`    Core Idea:  ${simImprovement.coreIdeaAvg.toFixed(4)}`);
    console.log(`    Improvement: ${simImprovement.improvement > 0 ? '+' : ''}${simImprovement.improvement.toFixed(2)}%`);

    // Overlap analysis
    const overlap = calculateOverlap(abstractResults, coreIdeaResults, k);
    console.log(`\n  Top-${k} Overlap: ${(overlap * 100).toFixed(1)}%`);
    console.log(`    Same papers: ${Math.round(overlap * k)}/${k}`);
    console.log(`    Different:   ${k - Math.round(overlap * k)}/${k}`);

    // Position changes
    const positionChanges = analyzePositionChanges(abstractResults, coreIdeaResults);
    const avgPositionChange = positionChanges.reduce((sum, p) => sum + Math.abs(p.change), 0) / positionChanges.length;
    const improvedPositions = positionChanges.filter(p => p.change > 0).length;
    const worsenedPositions = positionChanges.filter(p => p.change < 0).length;

    console.log(`\n  Position Changes:`);
    console.log(`    Avg position shift: ${avgPositionChange.toFixed(2)} places`);
    console.log(`    Moved up:   ${improvedPositions} papers`);
    console.log(`    Moved down: ${worsenedPositions} papers`);
    console.log(`    Same:       ${positionChanges.length - improvedPositions - worsenedPositions} papers`);

    // Show top 5 results comparison
    console.log(`\n📄 TOP 5 RESULTS COMPARISON:`);
    console.log(`\n  Abstract Embedding:`);
    abstractResults.slice(0, 5).forEach((r, idx) => {
      const eval = abstractEvaluations[idx];
      const relevanceIcon = eval.isRelevant ? '✓' : '✗';
      console.log(`    ${idx + 1}. ${relevanceIcon} [${r.arxiv_id}] ${r.title.substring(0, 55)}...`);
      console.log(`       Similarity: ${r.similarity?.toFixed(4) || 'N/A'} | LLM: ${eval.llmOutput.substring(0, 30)}`);
    });

    console.log(`\n  Core Idea Embedding:`);
    coreIdeaResults.slice(0, 5).forEach((r, idx) => {
      const eval = coreIdeaEvaluations[idx];
      const relevanceIcon = eval.isRelevant ? '✓' : '✗';
      const oldPos = abstractResults.findIndex(ar => ar.arxiv_id === r.arxiv_id);
      const posChange = oldPos >= 0 ? oldPos - idx : 'NEW';
      const arrow = oldPos >= 0 ? (oldPos > idx ? '↑' : oldPos < idx ? '↓' : '→') : '★';

      console.log(`    ${idx + 1}. ${relevanceIcon} [${r.arxiv_id}] ${r.title.substring(0, 55)}...`);
      console.log(`       Similarity: ${r.similarity?.toFixed(4) || 'N/A'} ${arrow} ${posChange !== 'NEW' ? `(${posChange > 0 ? '+' : ''}${posChange})` : posChange} | LLM: ${eval.llmOutput.substring(0, 30)}`);
    });

    return {
      queryId: queryObj.id,
      query: queryObj.query,
      category: queryObj.category,
      metrics: {
        // LLM relevance metrics
        abstractRelevantCount,
        coreIdeaRelevantCount,
        abstractPrecision,
        coreIdeaPrecision,
        relevanceImprovement,
        // Similarity metrics
        abstractAvgSimilarity: simImprovement.abstractAvg,
        coreIdeaAvgSimilarity: simImprovement.coreIdeaAvg,
        similarityImprovement: simImprovement.improvement,
        // Position metrics
        overlap: overlap,
        avgPositionShift: avgPositionChange,
        movedUp: improvedPositions,
        movedDown: worsenedPositions
      },
      timing: {
        embedTime,
        abstractSearchTime: abstractTime,
        coreIdeaSearchTime: coreIdeaTime,
        abstractEvalTime,
        coreIdeaEvalTime
      },
      evaluations: {
        abstract: abstractEvaluations,
        coreIdea: coreIdeaEvaluations
      }
    };

  } catch (error) {
    console.error(`❌ Error benchmarking query: ${error.message}`);
    return null;
  }
}

/**
 * Main benchmarking function
 */
async function main() {
  console.log('🎯 SEARCH RELEVANCE BENCHMARKING\n');
  console.log('Comparing Abstract Embeddings vs Core Idea Embeddings\n');
  console.log('='.repeat(80));

  // Validate environment
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    console.error('❌ Missing required environment variables');
    process.exit(1);
  }

  // Test database connection
  console.log('\n🔍 Testing database connection...');
  const { count, error } = await supabase
    .from('papers')
    .select('id', { count: 'exact', head: true });

  if (error) {
    console.error('❌ Database connection error:', error);
    process.exit(1);
  }

  console.log(`✓ Connected to database (${count} papers)`);

  // Check if core_idea embeddings exist
  const { data: statsData } = await supabase
    .from('papers')
    .select('core_idea, core_idea_embedding')
    .not('core_idea_embedding', 'is', null)
    .limit(1);

  if (!statsData || statsData.length === 0) {
    console.error('\n❌ No core_idea embeddings found in database!');
    console.error('Please run generate_core_ideas_local.js first.');
    process.exit(1);
  }

  console.log('✓ Core idea embeddings detected');

  const K = 10; // Top-K results to analyze
  console.log(`\n📊 Running benchmark on ${TEST_QUERIES.length} queries (Top-${K} results)\n`);

  // Run benchmarks
  const results = [];
  for (let i = 0; i < TEST_QUERIES.length; i++) {
    const result = await benchmarkQuery(TEST_QUERIES[i], K);
    if (result) {
      results.push(result);
    }

    // Delay between queries
    if (i < TEST_QUERIES.length - 1) {
      console.log('\n⏳ Waiting 1s before next query...');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  // Aggregate results
  console.log('\n\n' + '='.repeat(80));
  console.log('📊 OVERALL BENCHMARK RESULTS\n');
  console.log('='.repeat(80));

  const successful = results.filter(r => r !== null).length;
  console.log(`\n✅ Successfully benchmarked: ${successful}/${TEST_QUERIES.length} queries\n`);

  if (successful === 0) {
    console.log('❌ No successful benchmarks to analyze');
    return;
  }

  // Calculate aggregate metrics
  const avgAbstractPrecision = results.reduce((sum, r) => sum + r.metrics.abstractPrecision, 0) / successful;
  const avgCoreIdeaPrecision = results.reduce((sum, r) => sum + r.metrics.coreIdeaPrecision, 0) / successful;
  const avgRelevanceImprovement = results.reduce((sum, r) => sum + r.metrics.relevanceImprovement, 0) / successful;
  const totalAbstractRelevant = results.reduce((sum, r) => sum + r.metrics.abstractRelevantCount, 0);
  const totalCoreIdeaRelevant = results.reduce((sum, r) => sum + r.metrics.coreIdeaRelevantCount, 0);
  const totalSearches = successful * K;

  const avgSimilarityImprovement = results.reduce((sum, r) => sum + r.metrics.similarityImprovement, 0) / successful;
  const avgOverlap = results.reduce((sum, r) => sum + r.metrics.overlap, 0) / successful;
  const avgPositionShift = results.reduce((sum, r) => sum + r.metrics.avgPositionShift, 0) / successful;
  const totalMovedUp = results.reduce((sum, r) => sum + r.metrics.movedUp, 0);
  const totalMovedDown = results.reduce((sum, r) => sum + r.metrics.movedDown, 0);

  console.log('📈 AGGREGATE METRICS:\n');
  console.log(`🤖 LLM Relevance Evaluation:`);
  console.log(`  Abstract Results:   ${totalAbstractRelevant}/${totalSearches} relevant (${(avgAbstractPrecision * 100).toFixed(1)}% precision)`);
  console.log(`  Core Idea Results:  ${totalCoreIdeaRelevant}/${totalSearches} relevant (${(avgCoreIdeaPrecision * 100).toFixed(1)}% precision)`);
  console.log(`  Relevance Gain:     ${avgRelevanceImprovement > 0 ? '+' : ''}${avgRelevanceImprovement.toFixed(2)}%`);
  console.log(`  Additional Relevant Papers: ${totalCoreIdeaRelevant - totalAbstractRelevant} more with core ideas\n`);

  console.log(`📊 Similarity & Position Metrics:`);
  console.log(`  Average Similarity Improvement: ${avgSimilarityImprovement > 0 ? '+' : ''}${avgSimilarityImprovement.toFixed(2)}%`);
  console.log(`  Average Top-${K} Overlap: ${(avgOverlap * 100).toFixed(1)}%`);
  console.log(`  Average Position Shift: ${avgPositionShift.toFixed(2)} places`);
  console.log(`  Total Papers Moved Up: ${totalMovedUp}`);
  console.log(`  Total Papers Moved Down: ${totalMovedDown}`);

  // Best and worst performing queries
  const sortedByRelevance = [...results].sort((a, b) => b.metrics.relevanceImprovement - a.metrics.relevanceImprovement);

  console.log('\n🏆 BEST PERFORMING QUERIES (by relevance improvement):\n');
  sortedByRelevance.slice(0, 3).forEach((r, idx) => {
    console.log(`  ${idx + 1}. Query ${r.queryId}: "${r.query}"`);
    console.log(`     Category: ${r.category}`);
    console.log(`     Relevance: ${r.metrics.abstractRelevantCount}/${K} → ${r.metrics.coreIdeaRelevantCount}/${K} (${r.metrics.relevanceImprovement > 0 ? '+' : ''}${r.metrics.relevanceImprovement.toFixed(2)}%)`);
  });

  console.log('\n⚠️  WORST PERFORMING QUERIES (by relevance improvement):\n');
  sortedByRelevance.slice(-3).reverse().forEach((r, idx) => {
    console.log(`  ${idx + 1}. Query ${r.queryId}: "${r.query}"`);
    console.log(`     Category: ${r.category}`);
    console.log(`     Relevance: ${r.metrics.abstractRelevantCount}/${K} → ${r.metrics.coreIdeaRelevantCount}/${K} (${r.metrics.relevanceImprovement > 0 ? '+' : ''}${r.metrics.relevanceImprovement.toFixed(2)}%)`);
  });

  // Performance by category
  console.log('\n📊 PERFORMANCE BY CATEGORY:\n');
  const byCategory = {};
  results.forEach(r => {
    if (!byCategory[r.category]) {
      byCategory[r.category] = {
        relevanceImprovements: [],
        similarityImprovements: [],
        abstractRelevant: [],
        coreIdeaRelevant: []
      };
    }
    byCategory[r.category].relevanceImprovements.push(r.metrics.relevanceImprovement);
    byCategory[r.category].similarityImprovements.push(r.metrics.similarityImprovement);
    byCategory[r.category].abstractRelevant.push(r.metrics.abstractRelevantCount);
    byCategory[r.category].coreIdeaRelevant.push(r.metrics.coreIdeaRelevantCount);
  });

  Object.entries(byCategory).forEach(([category, data]) => {
    const avgRelevance = data.relevanceImprovements.reduce((a, b) => a + b, 0) / data.relevanceImprovements.length;
    const avgAbstractRel = data.abstractRelevant.reduce((a, b) => a + b, 0) / data.abstractRelevant.length;
    const avgCoreIdeaRel = data.coreIdeaRelevant.reduce((a, b) => a + b, 0) / data.coreIdeaRelevant.length;
    console.log(`  ${category}:`);
    console.log(`    Relevance: ${avgAbstractRel.toFixed(1)}/${K} → ${avgCoreIdeaRel.toFixed(1)}/${K} (${avgRelevance > 0 ? '+' : ''}${avgRelevance.toFixed(2)}%)`);
  });

  // Timing analysis
  console.log('\n⏱️  TIMING ANALYSIS:\n');
  const avgEmbedTime = results.reduce((sum, r) => sum + r.timing.embedTime, 0) / successful;
  const avgAbstractTime = results.reduce((sum, r) => sum + r.timing.abstractSearchTime, 0) / successful;
  const avgCoreIdeaTime = results.reduce((sum, r) => sum + r.timing.coreIdeaSearchTime, 0) / successful;

  console.log(`  Avg Query Embedding Time: ${avgEmbedTime.toFixed(0)}ms`);
  console.log(`  Avg Abstract Search Time: ${avgAbstractTime.toFixed(0)}ms`);
  console.log(`  Avg Core Idea Search Time: ${avgCoreIdeaTime.toFixed(0)}ms`);
  console.log(`  Search Time Difference: ${(avgCoreIdeaTime - avgAbstractTime).toFixed(0)}ms`);

  // Final verdict
  console.log('\n' + '='.repeat(80));
  console.log('🎯 FINAL VERDICT:\n');

  // LLM relevance verdict
  if (avgRelevanceImprovement > 10) {
    console.log(`✅ SIGNIFICANT RELEVANCE IMPROVEMENT: Core idea embeddings found ${avgRelevanceImprovement.toFixed(2)}% more relevant papers`);
  } else if (avgRelevanceImprovement > 0) {
    console.log(`✓ MODEST RELEVANCE IMPROVEMENT: Core idea embeddings found ${avgRelevanceImprovement.toFixed(2)}% more relevant papers`);
  } else if (avgRelevanceImprovement < -10) {
    console.log(`❌ SIGNIFICANT RELEVANCE DECLINE: Core idea embeddings found ${avgRelevanceImprovement.toFixed(2)}% fewer relevant papers`);
  } else {
    console.log(`⚠️  MINIMAL RELEVANCE CHANGE: Core idea embeddings found ${avgRelevanceImprovement.toFixed(2)}% change in relevant papers`);
  }

  console.log(`\nLLM Evaluation Results:`);
  console.log(`  Abstract precision: ${(avgAbstractPrecision * 100).toFixed(1)}% (${totalAbstractRelevant}/${totalSearches} relevant)`);
  console.log(`  Core Idea precision: ${(avgCoreIdeaPrecision * 100).toFixed(1)}% (${totalCoreIdeaRelevant}/${totalSearches} relevant)`);
  console.log(`  Net gain: ${totalCoreIdeaRelevant - totalAbstractRelevant} additional relevant papers across all queries`);

  console.log(`\nSimilarity & Position:`);
  console.log(`  Similarity improvement: ${avgSimilarityImprovement > 0 ? '+' : ''}${avgSimilarityImprovement.toFixed(2)}%`);
  console.log(`  Top-${K} result overlap: ${(avgOverlap * 100).toFixed(1)}% (${((1 - avgOverlap) * 100).toFixed(1)}% new results)`);
  console.log(`  Average ranking change: ${avgPositionShift.toFixed(2)} positions per paper`);

  console.log('\n' + '='.repeat(80));
  console.log('✅ Benchmark complete!\n');
}

// Run the benchmark
if (require.main === module) {
  main().catch(error => {
    console.error('\n💥 Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { benchmarkQuery, TEST_QUERIES };
