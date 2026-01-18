# PaperSearch - Intelligent Research Paper Search

> A semantic search engine for academic papers powered by AI-generated core ideas, vector embeddings, and hybrid search. Find research papers by meaning, not just keywords. This is 
the public facing repo for the research rag project.

> To see a live demo: https://research-rag-kohl.vercel.app/

[![Next.js](https://img.shields.io/badge/Next.js-14-black)](https://nextjs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Vector-green)](https://supabase.com/)
[![Ollama](https://img.shields.io/badge/Ollama-Local_AI-blue)](https://ollama.ai/)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## 🌟 Key Features

### 🧠 **AI-Powered Core Ideas**
- Automatically generates 350-word summaries of research papers using local LLMs (Gemma3)
- Core ideas capture the essence: research question, methodology, and findings
- Better semantic understanding than raw abstracts

### 🔍 **Triple Search Modes**
- **Semantic Search**: Find papers by concept using 768-dim vector embeddings
- **Keyword Search**: Traditional full-text search across title, abstract, authors, categories
- **Hybrid Search**: Best of both worlds with configurable weights

### ⚡ **100% Local AI Processing**
- Uses Ollama for local LLM inference (no API costs)
- Privacy-first: your data never leaves your machine
- Models: Gemma3 1B (LLM) + EmbeddingGemma (embeddings)

### 🎯 **Smart Features**
- LLM-based relevance evaluation for search quality benchmarking
- Weighted keyword search (title > abstract > authors > categories)
- Real-time search with millisecond query times
- Full core idea display (no truncation)

## 📋 Prerequisites

1. **Node.js 18+**
2. **Supabase Account**
3. **HuggingFace Account**
4. **Ollama**

## 🚀 Quick Start

### 1. Install Ollama & Models

```bash
# Install Ollama (macOS)
brew install ollama

# Start Ollama server
ollama serve

# Pull required models (~1.4GB total)
ollama pull gemma3:1b         # LLM for core ideas
ollama pull embeddinggemma    # For embeddings
```

### 2. Setup Supabase

1. Create a new project at [supabase.com](https://supabase.com)
2. Run the SQL migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_core_ideas.sql`
   - `supabase/migrations/003_improved_keyword_search.sql`

3. Get your API credentials from Settings → API

### 3. Clone & Install

```bash
git clone https://github.com/yourusername/PaperSearch.git
cd PaperSearch
npm install
```

### 4. Configure Environment

```bash
# Copy example env file
cp .env.example .env.local

# Edit with your credentials
nano .env.local
```

Required variables:
```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_KEY=your-service-role-key
HUGGINGFACE_API_TOKEN=hf_your-token
```

### 5. Populate Database

```bash
# Option 1: Fetch popular papers from multiple research areas
npm run populate-popular

# Option 2: Fetch from specific arXiv categories
npm run populate

# Generate core ideas for existing papers
node tools/ollama/generate_core_ideas_local.js

# Or use HuggingFace API for core ideas (no Ollama needed)
npm run generate-core-ideas
```

### 6. Run Development Server

**IMPORTANT: Ollama must be running for search to work!**

```bash
# Terminal 1: Start Ollama (required for embeddings)
ollama serve

# Terminal 2: Start Next.js dev server
npm run dev
# Visit http://localhost:3000
```

> **Note**: The app uses Ollama's local embeddinggemma for both generating core idea embeddings and processing search queries. This ensures embedding space compatibility and accurate semantic search.

## 🧪 Testing & Benchmarking

```bash
# Run unit tests
npm run test

# Test core idea generation on 5 papers
node tools/ollama/test_core_ideas.js

# Benchmark search quality improvement
node tools/ollama/benchmark_search.js

# Analyze database storage
npm run analyze-storage

# Test search API
curl -X POST http://localhost:3000/api/search \
  -H "Content-Type: application/json" \
  -d '{"query": "transformers", "k": 5}'
```

## 🛠️ Tech Stack

- **Frontend**: Next.js 14, React, TailwindCSS
- **Backend**: Next.js API Routes
- **Database**: Supabase (PostgreSQL + pgvector)
- **Local AI**: Ollama (Gemma3 1B + EmbeddingGemma)
- **Embeddings**: HuggingFace API (google/embeddinggemma-300m)
- **Search**: Hybrid (vector similarity + full-text)
- **Deployment**: Vercel

## 📁 Project Structure

```
PaperSearch/
├── src/                    # Source code
│   ├── components/         # React components
│   │   ├── PaperCard.js   # Paper result display
│   │   └── SearchBar.js   # Search interface
│   ├── lib/               # Core libraries
│   │   ├── supabase.js    # Database client
│   │   ├── embeddings.js  # Embedding generation
│   │   └── embeddings-unified.js
│   └── utils/             # Utility functions (future)
├── pages/                 # Next.js pages
│   ├── api/
│   │   ├── search.js      # Search API endpoint
│   │   └── search-vercel.js # Vercel-compatible search
│   └── index.js           # Main page
├── __tests__/             # Organized test suite
│   ├── unit/              # Unit tests
│   ├── integration/       # Integration tests
│   └── diagnostics/       # Debug & diagnostic tools
├── tools/                 # Development tools
│   ├── scripts/           # Database & build scripts
│   │   ├── populate-db.js
│   │   ├── populate-popular-papers.js
│   │   ├── generate_core_ideas.js
│   │   ├── regenerate_embeddings_hf.js
│   │   └── analyse_storage.js
│   └── ollama/            # Ollama-specific utilities
│       ├── generate_core_ideas_local.js
│       ├── embeddings.js
│       ├── test_core_ideas.js
│       └── benchmark_search.js
├── styles/                # Global styles
│   └── globals.css
├── supabase/              # Database migrations (if exists)
└── README.md
```

## 🚢 Deployment

### Vercel (Recommended)

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel

# Add environment variables in dashboard
```

### Docker (Alternative)

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

## 📚 Documentation

- [Search Improvements](SEARCH_IMPROVEMENTS.md) - Detailed feature documentation
- [Quick Setup](QUICK_SETUP.md) - Fast start guide
- [Ollama Guide](ollama/README.md) - Local AI setup
- [Architecture](ARCHITECTURE.md) - System design

## 🤝 Contributing

Contributions welcome! Please:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

MIT License - see [LICENSE](LICENSE) file for details

## 🙏 Acknowledgments

- Built with Claude and Claude Code
- Powered by [Ollama](https://ollama.ai/) for local LLMs
- Database by [Supabase](https://supabase.com/)
- Embeddings via [HuggingFace](https://huggingface.co/)
- Models: Google Gemma 3 & EmbeddingGemma

## 💡 Tips

**For developers:**
- Local Ollama = no API costs
- Core ideas > abstracts for semantic search
- Multi-field keyword search captures more matches
- Benchmark script shows concrete improvements

---