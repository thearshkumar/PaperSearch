// Using Transformers.js for client-side embeddings
// This runs in the browser, no server costs!

import { pipeline } from '@xenova/transformers';

let embedder = null;

export async function initEmbedder() {
  if (!embedder) {
    embedder = await pipeline(
      'feature-extraction',
      'Xenova/all-MiniLM-L6-v2'
    );
  }
  return embedder;
}

export async function generateEmbedding(text) {
  const model = await initEmbedder();
  const output = await model(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data);
}

// For server-side (API routes) - using HuggingFace Router API
export async function generateEmbeddingServer(text) {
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