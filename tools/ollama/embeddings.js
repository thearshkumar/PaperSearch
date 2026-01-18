/**
 * Local Embeddings Generation using Ollama
 *
 * This module provides embedding generation using Google's EmbeddingGemma
 * running locally via Ollama, eliminating the need for HuggingFace API calls.
 *
 * Prerequisites:
 * - Ollama installed and running
 * - EmbeddingGemma model pulled: ollama pull embeddinggemma
 *
 * Usage:
 *   const { generateEmbeddingLocal } = require('./ollama/embeddings');
 *   const embedding = await generateEmbeddingLocal('your text here');
 */

// Ollama API configuration
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'embeddinggemma';

/**
 * Generate embedding using local Ollama with EmbeddingGemma
 *
 * @param {string} text - The text to embed
 * @returns {Promise<number[]>} - 768-dimensional embedding vector
 *
 * Note: Google's EmbeddingGemma produces 768-dimensional vectors, matching the database schema.
 * This is the official Google embedding model optimized for semantic search tasks.
 */
async function generateEmbeddingLocal(text) {
  if (!text || typeof text !== 'string') {
    throw new Error('Text must be a non-empty string');
  }

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        prompt: text,
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Ollama embeddings API error: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const data = await response.json();

    if (!data.embedding || !Array.isArray(data.embedding)) {
      throw new Error('Invalid embedding response from Ollama');
    }

    return data.embedding;

  } catch (error) {
    if (error.message.includes('ECONNREFUSED')) {
      throw new Error(`Cannot connect to Ollama at ${OLLAMA_BASE_URL}. Make sure Ollama is running: ollama serve`);
    }
    throw error;
  }
}

/**
 * Generate embeddings for multiple texts in batch
 *
 * @param {string[]} texts - Array of texts to embed
 * @param {Object} options - Options for batch processing
 * @param {number} options.batchSize - Number of texts to process at once (default: 5)
 * @param {number} options.delayMs - Delay between batches in milliseconds (default: 100)
 * @returns {Promise<number[][]>} - Array of embedding vectors
 */
async function generateEmbeddingsBatch(texts, options = {}) {
  const { batchSize = 5, delayMs = 100 } = options;
  const results = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);

    // Process batch in parallel
    const batchResults = await Promise.all(
      batch.map(text => generateEmbeddingLocal(text))
    );

    results.push(...batchResults);

    // Delay between batches to avoid overloading local system
    if (i + batchSize < texts.length) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

/**
 * Test Ollama connection and embedding model availability
 *
 * @returns {Promise<Object>} - Status object with connection and model info
 */
async function testOllamaConnection() {
  try {
    // Test connection
    const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`);

    if (!response.ok) {
      return {
        connected: false,
        error: `Ollama API returned ${response.status} ${response.statusText}`
      };
    }

    const data = await response.json();

    // Check if embedding model is available
    const hasModel = data.models.some(m =>
      m.name.startsWith(EMBEDDING_MODEL) ||
      m.name === EMBEDDING_MODEL
    );

    return {
      connected: true,
      baseUrl: OLLAMA_BASE_URL,
      embeddingModel: EMBEDDING_MODEL,
      modelAvailable: hasModel,
      availableModels: data.models.map(m => m.name)
    };

  } catch (error) {
    return {
      connected: false,
      error: error.message
    };
  }
}

/**
 * Get embedding dimensions for the current model
 *
 * @returns {Promise<number>} - Number of dimensions in the embedding vector
 */
async function getEmbeddingDimensions() {
  try {
    // Generate a test embedding to determine dimensions
    const testEmbedding = await generateEmbeddingLocal('test');
    return testEmbedding.length;
  } catch (error) {
    throw new Error(`Failed to determine embedding dimensions: ${error.message}`);
  }
}

module.exports = {
  generateEmbeddingLocal,
  generateEmbeddingsBatch,
  testOllamaConnection,
  getEmbeddingDimensions,
  OLLAMA_BASE_URL,
  EMBEDDING_MODEL
};
