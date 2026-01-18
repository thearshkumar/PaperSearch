// Script to populate Supabase with arxiv papers
// Run with: node scripts/populate-db.js

// Load environment variables from .env.local
require('dotenv').config({ path: '.env.local' });

const https = require('https');
const { createClient } = require('@supabase/supabase-js');

// Configuration
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY; // Use service key for write access
const HF_TOKEN = process.env.HUGGINGFACE_API_TOKEN;

// Categories to fetch (adjust as needed)
const CATEGORIES = [
  'cs.AI',    // Artificial Intelligence
  'cs.LG',    // Machine Learning
  'cs.CL',    // Computation and Language
  'cs.CV',    // Computer Vision
  'cs.NE',    // Neural and Evolutionary Computing
  'stat.ML',  // Machine Learning (Statistics)
];

const MAX_PAPERS_PER_CATEGORY = 200; // Adjust based on your needs

// Initialize Supabase client
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// Fetch papers from arXiv API
async function fetchArxivPapers(category, maxResults) {
  return new Promise((resolve, reject) => {
    const query = `cat:${category}`;
    const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(query)}&start=0&max_results=${maxResults}&sortBy=submittedDate&sortOrder=descending`;

    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const papers = parseArxivXML(data);
          resolve(papers);
        } catch (error) {
          reject(error);
        }
      });
    }).on('error', reject);
  });
}

// Parse arXiv XML response
function parseArxivXML(xml) {
  const papers = [];
  const entryMatches = xml.match(/<entry>([\s\S]*?)<\/entry>/g) || [];

  for (const entry of entryMatches) {
    try {
      const id = entry.match(/<id>(.*?)<\/id>/)?.[1] || '';
      const arxivId = id.split('/abs/')[1] || '';
      const title = entry.match(/<title>(.*?)<\/title>/s)?.[1]?.trim().replace(/\s+/g, ' ') || '';
      const abstract = entry.match(/<summary>(.*?)<\/summary>/s)?.[1]?.trim().replace(/\s+/g, ' ') || '';
      const published = entry.match(/<published>(.*?)<\/published>/)?.[1] || '';
      
      const authorMatches = entry.match(/<author>[\s\S]*?<name>(.*?)<\/name>[\s\S]*?<\/author>/g) || [];
      const authors = authorMatches.map(a => a.match(/<name>(.*?)<\/name>/)?.[1] || '').filter(Boolean);
      
      const categoryMatches = entry.match(/<category term="(.*?)"/g) || [];
      const categories = categoryMatches.map(c => c.match(/term="(.*?)"/)?.[1] || '').filter(Boolean);

      if (arxivId && title && abstract) {
        papers.push({
          arxiv_id: arxivId,
          title,
          authors,
          abstract,
          url: `https://arxiv.org/abs/${arxivId}`,
          published_date: published,
          categories
        });
      }
    } catch (error) {
      console.error('Error parsing entry:', error);
    }
  }

  return papers;
}

// Generate embeddings using HuggingFace Router API
async function generateEmbedding(text) {
  const response = await fetch(
    'https://router.huggingface.co/hf-inference/models/google/embeddinggemma-300m/pipeline/feature-extraction',
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${HF_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: text
      })
    }
  );

  if (!response.ok) {
    throw new Error(`HuggingFace API error: ${response.status}`);
  }

  const result = await response.json();
  
  // Handle both nested array [[...]] and flat array [...] formats
  if (Array.isArray(result)) {
    if (Array.isArray(result[0])) {
      return result[0]; // Nested format: [[embedding]]
    }
    return result; // Flat format: [embedding]
  }
  
  throw new Error('Unexpected embedding format from API');
}

// Insert papers into Supabase
async function insertPapers(papers) {
  console.log(`Processing ${papers.length} papers...`);
  
  for (let i = 0; i < papers.length; i++) {
    const paper = papers[i];
    
    try {
      // Generate embedding for abstract
      console.log(`[${i + 1}/${papers.length}] Generating embedding for: ${paper.title.substring(0, 60)}...`);
      const embedding = await generateEmbedding(paper.abstract);
      
      // Insert into database
      const { error } = await supabase
        .from('papers')
        .upsert({
          ...paper,
          embedding
        }, {
          onConflict: 'arxiv_id'
        });

      if (error) {
        console.error(`Error inserting paper ${paper.arxiv_id}:`, error);
      } else {
        console.log(`✓ Inserted: ${paper.arxiv_id}`);
      }

      // Rate limiting: wait 1 second between requests to HuggingFace
      await new Promise(resolve => setTimeout(resolve, 1000));
      
    } catch (error) {
      console.error(`Error processing paper ${paper.arxiv_id}:`, error);
    }
  }
}

// Main execution
async function main() {
  console.log('Starting arXiv paper population...\n');

  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !HF_TOKEN) {
    console.error('Missing environment variables!');
    console.error('Required: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY, HUGGINGFACE_API_TOKEN');
    process.exit(1);
  }

  for (const category of CATEGORIES) {
    console.log(`\nFetching papers from category: ${category}`);
    
    try {
      const papers = await fetchArxivPapers(category, MAX_PAPERS_PER_CATEGORY);
      console.log(`Found ${papers.length} papers in ${category}`);
      
      await insertPapers(papers);
      
    } catch (error) {
      console.error(`Error processing category ${category}:`, error);
    }
  }

  console.log('\n✓ Population complete!');
}

// Run the script
main().catch(console.error);