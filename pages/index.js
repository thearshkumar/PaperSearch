import { useState } from 'react'
import Head from 'next/head'
import SearchBar from '../src/components/SearchBar'
import PaperCard from '../src/components/PaperCard'

export default function Home() {
  const [results, setResults] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [searchPerformed, setSearchPerformed] = useState(false)
  const [searchInfo, setSearchInfo] = useState(null)

  const handleSearch = async ({ query, k, searchMode, semanticWeight, keywordWeight }) => {
    setIsLoading(true)
    setError(null)
    setSearchPerformed(true)

    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          query, 
          k, 
          searchMode,
          semanticWeight,
          keywordWeight
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || errorData.details || 'Search failed')
      }

      const data = await response.json()
      setResults(data.results)
      setSearchInfo({
        query: data.query,
        mode: data.searchMode,
        count: data.count
      })
    } catch (err) {
      console.error('Search error:', err)
      setError(err.message || 'An error occurred while searching')
      setResults([])
      setSearchInfo(null)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      <Head>
        <title>Research Paper Search - Core Idea RAG</title>
        <meta name="description" content="Search research papers using semantic similarity on core ideas" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <main className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
        {/* Header */}
        <div className="bg-white shadow-sm border-b border-gray-200">
          <div className="max-w-5xl mx-auto px-4 py-6">
            <h1 className="text-3xl font-bold text-gray-900">
              🔬 Research Paper Search
            </h1>
            <p className="text-gray-600 mt-2">
              Semantic search powered by core idea embeddings • Hybrid RAG system
            </p>
          </div>
        </div>

        {/* Search Section */}
        <div className="max-w-5xl mx-auto px-4 py-8">
          <SearchBar onSearch={handleSearch} isLoading={isLoading} />

          {/* Error Message */}
          {error && (
            <div className="mt-6 p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-800">
                <strong>Error:</strong> {error}
              </p>
            </div>
          )}

          {/* Search Info */}
          {searchInfo && !isLoading && !error && (
            <div className="mt-6 flex items-center gap-4 text-sm text-gray-600">
              <span>
                Found <strong>{searchInfo.count}</strong> results
              </span>
              <span className="text-gray-300">|</span>
              <span>
                Mode: <strong>{searchInfo.mode}</strong>
              </span>
              <span className="text-gray-300">|</span>
              <span>
                Query: "<em>{searchInfo.query}</em>"
              </span>
            </div>
          )}

          {/* Results Section */}
          {searchPerformed && !isLoading && !error && (
            <div className="mt-6">
              {results.length > 0 ? (
                <div className="space-y-4">
                  {results.map((paper, index) => (
                    <PaperCard 
                      key={paper.arxiv_id || index} 
                      paper={paper} 
                      rank={index + 1}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
                  <div className="text-4xl mb-4">🔍</div>
                  <p className="text-gray-600">No papers found matching your query.</p>
                  <p className="text-sm text-gray-400 mt-2">
                    Try different keywords or switch search modes.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Initial State */}
          {!searchPerformed && (
            <div className="mt-12 text-center py-16">
              <div className="text-6xl mb-4">📚</div>
              <h2 className="text-xl font-medium text-gray-700 mb-2">
                Search Research Papers
              </h2>
              <p className="text-gray-500 max-w-md mx-auto">
                Enter a query to find relevant papers using semantic search on core ideas,
                keyword matching, or a hybrid of both.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-2">
                <span className="text-sm text-gray-400">Try:</span>
                {[
                  'attention mechanisms in transformers',
                  'diffusion models for image generation',
                  'RLHF alignment',
                  'neural architecture search'
                ].map((suggestion, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSearch({
                      query: suggestion,
                      k: 5,
                      searchMode: 'hybrid',
                      semanticWeight: 0.6,
                      keywordWeight: 0.4
                    })}
                    className="px-3 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm rounded-full transition"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="mt-auto py-6 text-center text-sm text-gray-400">
          Core Idea RAG Search • Using hybrid semantic + keyword search
        </footer>
      </main>
    </>
  )
}