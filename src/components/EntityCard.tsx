import React from 'react';
import 'katex/dist/katex.min.css';
import { BlockMath } from 'react-katex';

// Matches the database schema we discussed
export interface KnowledgeEntity {
  id: string;
  type: 'Formula' | 'Law' | 'Theory';
  title: string;
  discipline: string;
  content: string;
  expression?: string;
  variables?: { symbol: string; definition: string }[];
  constraints?: string[];
}

interface EntityCardProps {
  entity: KnowledgeEntity;
  onSolve?: (entity: KnowledgeEntity) => void;
}

export const EntityCard: React.FC<EntityCardProps> = ({ entity, onSolve }) => {
  // Dynamic styling based on the entity type
  const typeStyles = {
    Formula: 'border-blue-500 bg-blue-50 text-blue-700',
    Law: 'border-amber-500 bg-amber-50 text-amber-800',
    Theory: 'border-emerald-500 bg-emerald-50 text-emerald-800',
  };

  return (
    <div className="border border-gray-200 rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow bg-white mb-6">
      {/* Header */}
      <div className="flex justify-between items-start mb-4">
        <div>
          <span className={`text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-full border ${typeStyles[entity.type]}`}>
            {entity.type}
          </span>
          <span className="text-xs text-gray-500 ml-3 font-medium uppercase tracking-wider">
            {entity.discipline}
          </span>
          <h2 className="text-xl font-bold text-gray-900 mt-2">{entity.title}</h2>
        </div>
      </div>

      {/* Main Content (Text) */}
      <p className="text-gray-700 mb-4 leading-relaxed">
        {entity.content}
      </p>

      {/* Conditional Rendering: Theory & Law Constraints */}
      {entity.constraints && entity.constraints.length > 0 && (
        <div className="mb-4 bg-gray-50 p-3 rounded-lg border border-gray-100">
          <h4 className="text-sm font-semibold text-gray-700 mb-2">Conditions & Constraints:</h4>
          <ul className="list-disc pl-5 space-y-1">
            {entity.constraints.map((constraint, idx) => (
              <li key={idx} className="text-sm text-gray-600">{constraint}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Conditional Rendering: Formula Math & Variables */}
      {entity.type === 'Formula' && entity.expression && (
        <div className="mt-4">
          <div className="bg-slate-50 p-4 rounded-lg overflow-x-auto text-center border border-slate-100 mb-4">
            <BlockMath math={entity.expression} />
          </div>
          
          {entity.variables && (
            <div className="grid grid-cols-2 gap-2 mb-4">
              {entity.variables.map((v, idx) => (
                <div key={idx} className="text-sm text-gray-600">
                  <span className="font-semibold text-gray-800 mr-2">{v.symbol}:</span> 
                  {v.definition}
                </div>
              ))}
            </div>
          )}

          {/* Connects to your existing solver */}
          <button 
            onClick={() => onSolve && onSolve(entity)}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors"
          >
            Open in Solver
          </button>
        </div>
      )}
    </div>
  );
};