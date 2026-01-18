export default function PaperCard({ paper, rank }) {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 hover:shadow-md transition">
      {/* Header: Rank only */}
      <div className="flex items-start justify-between mb-3">
        <span className="flex items-center justify-center w-8 h-8 bg-gray-100 text-gray-600 font-bold rounded-full text-sm">
          {rank}
        </span>
      </div>

      {/* Title */}
      <h3 className="text-lg font-semibold text-gray-900 mb-2 leading-tight">
        {paper.title}
      </h3>

      {/* Metadata */}
      <div className="flex flex-wrap gap-2 mb-3 text-sm">
        <span className="text-gray-500">
          📄 {paper.arxiv_id}
        </span>
        {paper.published_date && (
          <span className="text-gray-500">
            📅 {new Date(paper.published_date).toLocaleDateString()}
          </span>
        )}
      </div>

      {/* Categories */}
      {paper.categories && paper.categories.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {paper.categories.slice(0, 5).map((cat, idx) => (
            <span
              key={idx}
              className="px-2 py-0.5 bg-blue-50 text-blue-700 text-xs rounded-full"
            >
              {cat}
            </span>
          ))}
          {paper.categories.length > 5 && (
            <span className="px-2 py-0.5 text-gray-400 text-xs">
              +{paper.categories.length - 5} more
            </span>
          )}
        </div>
      )}

      {/* Core Idea (if available) */}
      {paper.core_idea && (
        <div className="mb-3 p-3 bg-amber-50 border border-amber-100 rounded-lg">
          <div className="flex items-center gap-1 text-xs font-medium text-amber-700 mb-1">
            💡 Core Idea
          </div>
          <p className="text-sm text-amber-900 leading-relaxed">
            {paper.core_idea}
          </p>
        </div>
      )}

      {/* Abstract */}
      <div className="mb-4">
        <div className="text-xs font-medium text-gray-500 mb-1">Abstract</div>
        <p className="text-sm text-gray-700 leading-relaxed line-clamp-4">
          {paper.abstract}
        </p>
      </div>

      {/* Authors */}
      {paper.authors && paper.authors.length > 0 && (
        <div className="mb-4 text-sm text-gray-600">
          <span className="font-medium">Authors: </span>
          {paper.authors.slice(0, 5).join(', ')}
          {paper.authors.length > 5 && ` +${paper.authors.length - 5} more`}
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3 pt-3 border-t border-gray-100">
        <a
          href={paper.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-blue-600 hover:text-blue-800 font-medium"
        >
          View on arXiv →
        </a>
        <a
          href={`${paper.url.replace('abs', 'pdf')}.pdf`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-green-600 hover:text-green-800 font-medium"
        >
          Download PDF
        </a>
      </div>
    </div>
  );
}