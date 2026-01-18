import { useState } from 'react';

export default function SearchBar({ onSearch, isLoading }) {
  const [query, setQuery] = useState('');
  const [k, setK] = useState(5);
  const [searchMode, setSearchMode] = useState('hybrid');
  const [semanticWeight, setSemanticWeight] = useState(0.6);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (query.trim()) {
      onSearch({
        query: query.trim(),
        k,
        searchMode,
        semanticWeight,
        keywordWeight: 1 - semanticWeight
      });
    }
  };

  const modeDescriptions = {
    hybrid: 'Combines semantic understanding with keyword matching (recommended)',
    semantic: 'Uses core idea embeddings for meaning-based search',
    keyword: 'Traditional text search on abstracts'
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Main Search Input */}
        <div className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for research papers..."
            className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || !query.trim()}
            className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition font-medium"
          >
            {isLoading ? (
              <span className="flex items-center gap-2">
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Searching...
              </span>
            ) : 'Search'}
          </button>
        </div>

        {/* Search Mode Selector */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-gray-700">Mode:</span>
          <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
            {['hybrid', 'semantic', 'keyword'].map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setSearchMode(mode)}
                className={`px-4 py-1.5 rounded-md text-sm font-medium transition ${
                  searchMode === mode
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>

          {/* Results count */}
          <div className="flex items-center gap-2 ml-auto">
            <label className="text-sm text-gray-600">Results:</label>
            <select
              value={k}
              onChange={(e) => setK(Number(e.target.value))}
              className="px-2 py-1 border border-gray-300 rounded-md text-sm text-gray-700"
            >
              {[3, 5, 10, 15, 20].map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>

          {/* Advanced toggle */}
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            {showAdvanced ? '▼ Hide options' : '▶ More options'}
          </button>
        </div>

        {/* Mode description */}
        <p className="text-xs text-gray-500 -mt-2">
          {modeDescriptions[searchMode]}
        </p>

        {/* Advanced Options */}
        {showAdvanced && searchMode === 'hybrid' && (
          <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-3">
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-2">
                Search Balance: {Math.round(semanticWeight * 100)}% Semantic / {Math.round((1 - semanticWeight) * 100)}% Keyword
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={semanticWeight}
                onChange={(e) => setSemanticWeight(Number(e.target.value))}
                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
              />
              <div className="flex justify-between text-xs text-gray-500 mt-1">
                <span>More keyword-focused</span>
                <span>More meaning-focused</span>
              </div>
            </div>
            <p className="text-xs text-gray-500">
              Tip: Use higher semantic weight for conceptual queries, higher keyword weight for specific terms/acronyms.
            </p>
          </div>
        )}
      </form>
    </div>
  );
}