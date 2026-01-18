import { supabase } from '../../src/lib/supabase'
import { generateEmbeddingServer } from '../../src/lib/embeddings'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { 
      query, 
      k = 5,
      searchMode = 'hybrid', // 'hybrid', 'semantic', 'keyword'
      semanticWeight = 0.6,
      keywordWeight = 0.4
    } = req.body;

    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }

    if (k < 1 || k > 20) {
      return res.status(400).json({ error: 'k must be between 1 and 20' });
    }

    let results;

    if (searchMode === 'keyword') {
      // Pure keyword search across title, abstract, authors, categories
      // Try improved function first
      let { data, error } = await supabase.rpc('keyword_search_papers_improved', {
        query_text: query,
        match_count: k
      });

      // Fallback to original function
      if (error && error.message.includes('function')) {
        const fallback = await supabase.rpc('keyword_search_papers', {
          query_text: query,
          match_count: k
        });
        data = fallback.data;
        error = fallback.error;
      }

      if (error) throw error;

      // Remove score fields - don't expose match percentages to UI
      results = data.map(paper => {
        const { rank, ...paperWithoutScore } = paper;
        return paperWithoutScore;
      });

    } else if (searchMode === 'semantic') {
      // Pure vector search using ONLY core_idea_embedding (NOT abstract embedding)
      const embedding = await generateEmbeddingServer(query);

      // Use v2 function which uses core_idea_embedding
      const { data, error } = await supabase.rpc('vector_search_papers_v2', {
        query_embedding: embedding,
        match_count: k
      });

      if (error) {
        throw new Error(`Semantic search failed. Make sure vector_search_papers_v2 function exists and core_idea embeddings are generated. Error: ${error.message}`);
      }

      // Remove score fields - don't expose match percentages to UI
      results = data.map(paper => {
        const { distance, ...paperWithoutScore } = paper;
        return paperWithoutScore;
      });

    } else {
      // Hybrid search (core_idea_embedding for semantic + keyword on title/abstract/authors/categories)
      const embedding = await generateEmbeddingServer(query);

      // Use v2 hybrid function with improved keyword search
      const { data, error } = await supabase.rpc('hybrid_search_papers_v2', {
        query_embedding: embedding,
        query_text: query,
        match_count: k,
        semantic_weight: semanticWeight,
        keyword_weight: keywordWeight
      });

      if (error) {
        throw new Error(`Hybrid search failed. Make sure hybrid_search_papers_v2 function exists and core_idea embeddings are generated. Error: ${error.message}`);
      }

      // Remove score fields - don't expose match percentages to UI
      results = data.map(paper => {
        const { distance, combined_score, semantic_score, keyword_score, ...paperWithoutScore } = paper;
        return paperWithoutScore;
      });
    }

    return res.status(200).json({
      query,
      searchMode,
      count: results.length,
      results
    });

  } catch (error) {
    console.error('Search error:', error);
    return res.status(500).json({ 
      error: 'Search failed',
      details: error.message 
    });
  }
}