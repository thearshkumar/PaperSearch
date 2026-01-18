/**
 * Supabase Vector Search Diagnostic Tool
 *
 * Tests if Supabase vector search functions are working correctly by:
 * 1. Generating embeddings for 5 diverse queries
 * 2. Saving embeddings locally for reproducibility
 * 3. Running searches with each embedding
 * 4. Analyzing overlap to detect broken vector search
 *
 * Run with: node tests/diagnose_supabase_search.js
 */

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const { generateEmbeddingServer } = require('../../src/lib/embeddings');
const fs = require('fs');
const path = require('path');

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// 5 diverse queries that should return different papers
const TEST_QUERIES = [
  'attention mechanisms in transformers',
  'quantum computing algorithms',
  'cancer immunotherapy research',
  'climate change modeling',
  'blockchain consensus protocols'
];

const EMBEDDINGS_FILE = path.join(__dirname, 'diagnostic_embeddings.json');
const RESULTS_FILE = path.join(__dirname, 'diagnostic_results.json');

/**
 * Generate embeddings for all test queries
 */
async function generateEmbeddings() {
  console.log('=== GENERATING EMBEDDINGS ===\n');

  const embeddings = {};

  for (let i = 0; i < TEST_QUERIES.length; i++) {
    const query = TEST_QUERIES[i];
    console.log(`Query ${i + 1}: "${query}"`);

    try {
      const embedding = await generateEmbeddingServer(query);
      console.log(`  ✓ Generated ${embedding.length}-dimensional embedding`);

      embeddings[query] = {
        embedding: embedding,
        dimension: embedding.length,
        generatedAt: new Date().toISOString()
      };

      // Small delay to avoid rate limiting
      if (i < TEST_QUERIES.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`  ✗ Failed: ${error.message}`);
      process.exit(1);
    }
  }

  // Save embeddings to file
  fs.writeFileSync(EMBEDDINGS_FILE, JSON.stringify(embeddings, null, 2));
  console.log(`\n✓ Saved embeddings to ${EMBEDDINGS_FILE}\n`);

  return embeddings;
}

/**
 * Run vector search for each embedding
 */
async function runSearches(embeddings) {
  console.log('=== RUNNING VECTOR SEARCHES ===\n');

  const results = {};

  for (const [query, data] of Object.entries(embeddings)) {
    console.log(`Searching: "${query}"`);

    try {
      const { data: papers, error } = await supabase.rpc('vector_search_papers_v2', {
        query_embedding: data.embedding,
        match_count: 10
      });

      if (error) {
        console.error(`  ✗ Search failed: ${error.message}`);
        process.exit(1);
      }

      console.log(`  ✓ Found ${papers.length} papers`);

      if (papers.length > 0) {
        const distances = papers.map(p => p.distance);
        const minDist = Math.min(...distances);
        const maxDist = Math.max(...distances);
        console.log(`  ✓ Distance range: ${minDist.toFixed(3)} - ${maxDist.toFixed(3)}`);
      }

      results[query] = {
        count: papers.length,
        papers: papers.map(p => ({
          id: p.id,
          arxiv_id: p.arxiv_id,
          title: p.title,
          distance: p.distance
        })),
        distances: {
          min: Math.min(...papers.map(p => p.distance)),
          max: Math.max(...papers.map(p => p.distance)),
          avg: papers.reduce((sum, p) => sum + p.distance, 0) / papers.length
        }
      };

    } catch (error) {
      console.error(`  ✗ Error: ${error.message}`);
      process.exit(1);
    }
  }

  console.log('');
  return results;
}

/**
 * Analyze overlap between search results
 */
function analyzeOverlap(results) {
  console.log('=== OVERLAP ANALYSIS ===\n');

  const queries = Object.keys(results);
  const paperSets = queries.map(q => new Set(results[q].papers.map(p => p.id)));

  // Count how many queries each paper appears in
  const paperCounts = new Map();
  queries.forEach((query, qIdx) => {
    results[query].papers.forEach(paper => {
      if (!paperCounts.has(paper.id)) {
        paperCounts.set(paper.id, {
          count: 0,
          title: paper.title,
          arxiv_id: paper.arxiv_id,
          queries: []
        });
      }
      const entry = paperCounts.get(paper.id);
      entry.count++;
      entry.queries.push(query);
    });
  });

  // Papers appearing in all queries (RED FLAG)
  const inAll = Array.from(paperCounts.values()).filter(p => p.count === queries.length);
  console.log(`Papers in ALL ${queries.length} queries: ${inAll.length}`);
  if (inAll.length > 0) {
    console.log('  ⚠️  WARNING: Same papers appearing for all queries!');
    inAll.forEach(p => {
      console.log(`     - ${p.arxiv_id}: ${p.title.substring(0, 60)}...`);
    });
  } else {
    console.log('  ✓ GOOD: No papers appear in all queries');
  }
  console.log('');

  // Papers appearing in 4+ queries
  const inMost = Array.from(paperCounts.values()).filter(p => p.count >= 4);
  console.log(`Papers in 4+ queries: ${inMost.length}`);
  if (inMost.length > 3) {
    console.log('  ⚠️  WARNING: Too many papers appearing frequently');
  } else {
    console.log('  ✓ ACCEPTABLE: Low frequency of common papers');
  }
  console.log('');

  // Papers appearing in 3 queries
  const inThree = Array.from(paperCounts.values()).filter(p => p.count === 3);
  console.log(`Papers in exactly 3 queries: ${inThree.length}`);
  console.log('');

  // Calculate pairwise overlap
  console.log('Pairwise Overlap Matrix:');
  console.log('(Shows number of common papers between each pair of queries)\n');

  // Header
  const header = '         ' + queries.map((q, i) => `Q${i + 1}`.padEnd(5)).join('');
  console.log(header);
  console.log('         ' + '-'.repeat(queries.length * 5));

  const overlapMatrix = [];
  queries.forEach((q1, i) => {
    const row = [];
    let rowStr = `  Q${i + 1}     `;

    queries.forEach((q2, j) => {
      if (i === j) {
        row.push(results[q1].count);
        rowStr += `${results[q1].count}`.padEnd(5);
      } else {
        const set1 = paperSets[i];
        const set2 = paperSets[j];
        const overlap = [...set1].filter(id => set2.has(id)).length;
        row.push(overlap);
        rowStr += `${overlap}`.padEnd(5);
      }
    });

    overlapMatrix.push(row);
    console.log(rowStr);
  });
  console.log('');

  // Calculate average overlap percentage
  let totalOverlap = 0;
  let comparisons = 0;
  for (let i = 0; i < queries.length; i++) {
    for (let j = i + 1; j < queries.length; j++) {
      totalOverlap += overlapMatrix[i][j];
      comparisons++;
    }
  }
  const avgOverlap = (totalOverlap / comparisons);
  const avgOverlapPct = (avgOverlap / 10) * 100; // Out of 10 papers each

  console.log(`Average pairwise overlap: ${avgOverlap.toFixed(1)} papers (${avgOverlapPct.toFixed(1)}%)`);

  return {
    inAll: inAll.length,
    inMost: inMost.length,
    inThree: inThree.length,
    avgOverlap,
    avgOverlapPct,
    overlapMatrix
  };
}

/**
 * Check for suspicious patterns
 */
function detectIssues(results, overlapAnalysis) {
  console.log('\n=== DIAGNOSTIC RESULTS ===\n');

  const issues = [];

  // Check 1: Same papers in all queries
  if (overlapAnalysis.inAll > 0) {
    issues.push({
      severity: 'CRITICAL',
      issue: 'Same papers appearing for all queries',
      description: 'Vector search may not be using embeddings correctly',
      count: overlapAnalysis.inAll
    });
  }

  // Check 2: Too much overlap
  if (overlapAnalysis.avgOverlapPct > 50) {
    issues.push({
      severity: 'CRITICAL',
      issue: 'Excessive overlap between unrelated queries',
      description: 'Average overlap >50% indicates broken vector search',
      value: `${overlapAnalysis.avgOverlapPct.toFixed(1)}%`
    });
  } else if (overlapAnalysis.avgOverlapPct > 20) {
    issues.push({
      severity: 'WARNING',
      issue: 'High overlap between queries',
      description: 'Overlap >20% may indicate embedding diversity issues',
      value: `${overlapAnalysis.avgOverlapPct.toFixed(1)}%`
    });
  }

  // Check 3: Distance values
  const allDistances = Object.values(results).flatMap(r =>
    r.papers.map(p => p.distance)
  );
  const allSame = allDistances.every(d => Math.abs(d - allDistances[0]) < 0.0001);

  if (allSame) {
    issues.push({
      severity: 'CRITICAL',
      issue: 'All distance values are identical',
      description: 'Vector index may not be in use (sequential scan)',
      value: allDistances[0]
    });
  }

  const allZero = allDistances.every(d => d < 0.01);
  if (allZero) {
    issues.push({
      severity: 'CRITICAL',
      issue: 'All distance values near zero',
      description: 'Distance calculation may be broken',
      value: 'All < 0.01'
    });
  }

  // Check 4: Embedding dimensions
  const queries = Object.keys(results);
  const firstQuery = queries[0];

  // Display results
  if (issues.length === 0) {
    console.log('✅ STATUS: HEALTHY');
    console.log('Vector search is working correctly.\n');
    console.log('Summary:');
    console.log(`  - No papers appear in all ${queries.length} queries`);
    console.log(`  - Average overlap: ${overlapAnalysis.avgOverlapPct.toFixed(1)}% (acceptable)`);
    console.log(`  - Distance values vary appropriately`);
  } else {
    console.log('❌ STATUS: ISSUES DETECTED\n');
    issues.forEach((issue, idx) => {
      console.log(`${idx + 1}. [${issue.severity}] ${issue.issue}`);
      console.log(`   ${issue.description}`);
      if (issue.value) console.log(`   Value: ${issue.value}`);
      if (issue.count !== undefined) console.log(`   Count: ${issue.count}`);
      console.log('');
    });
  }

  return issues;
}

/**
 * Main diagnostic routine
 */
async function main() {
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║   SUPABASE VECTOR SEARCH DIAGNOSTIC TOOL                  ║');
  console.log('╚════════════════════════════════════════════════════════════╝\n');

  try {
    // Step 1: Generate embeddings
    const embeddings = await generateEmbeddings();

    // Step 2: Run searches
    const results = await runSearches(embeddings);

    // Save results
    fs.writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2));
    console.log(`✓ Saved search results to ${RESULTS_FILE}\n`);

    // Step 3: Analyze overlap
    const overlapAnalysis = analyzeOverlap(results);

    // Step 4: Detect issues
    const issues = detectIssues(results, overlapAnalysis);

    // Save diagnostic report
    const report = {
      timestamp: new Date().toISOString(),
      queries: TEST_QUERIES,
      embeddings: Object.fromEntries(
        Object.entries(embeddings).map(([q, d]) => [q, { dimension: d.dimension }])
      ),
      results: Object.fromEntries(
        Object.entries(results).map(([q, r]) => [q, {
          count: r.count,
          distances: r.distances
        }])
      ),
      overlap: overlapAnalysis,
      issues: issues,
      status: issues.length === 0 ? 'HEALTHY' : 'ISSUES_DETECTED'
    };

    const reportFile = path.join(__dirname, 'diagnostic_report.json');
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    console.log(`\n✓ Full diagnostic report saved to ${reportFile}`);

    // Exit with appropriate code
    process.exit(issues.filter(i => i.severity === 'CRITICAL').length > 0 ? 1 : 0);

  } catch (error) {
    console.error('\n❌ DIAGNOSTIC FAILED');
    console.error(error);
    process.exit(1);
  }
}

main();
