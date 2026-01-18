/**
 * Unified Embeddings Module
 *
 * Automatically uses:
 * - Ollama (local) in development
 * - HuggingFace API in production (Vercel)
 *
 * This allows the same code to work in both environments.
 */

// Server-side embedding generation with environment-based switching
export async function generateEmbeddingUnified(text) {
  const isProduction = process.env.NODE_ENV === 'production';
  const useOllama = process.env.USE_OLLAMA_EMBEDDINGS === 'true';

  // Use Ollama if explicitly enabled OR in development mode
  if (useOllama || !isProduction) {
    try {
      const { generateEmbeddingLocal } = require('../ollama/embeddings');
      return await generateEmbeddingLocal(text);
    } catch (error) {
      console.warn('Ollama embedding failed, falling back to HuggingFace:', error.message);
      // Fall back to HuggingFace if Ollama fails
      return await generateEmbeddingHF(text);
    }
  }

  // Use HuggingFace API in production
  return await generateEmbeddingHF(text);
}

// HuggingFace API embedding generation
async function generateEmbeddingHF(text) {
  const HF_TOKEN = process.env.HUGGINGFACE_API_TOKEN;

  if (!HF_TOKEN) {
    throw new Error('HuggingFace API token not configured');
  }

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
    const errorText = await response.text();
    throw new Error(`HuggingFace API error: ${response.status} - ${errorText}`);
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

module.exports = {
  generateEmbeddingUnified,
  generateEmbeddingHF
};
