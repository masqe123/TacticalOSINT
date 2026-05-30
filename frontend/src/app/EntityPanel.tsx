// src/app/EntityPanel.tsx
import React from 'react';

interface Entity {
  name: string;
  type: string; // PERSON, ORG, LOCATION
  frequency: number;
}

interface Props {
  entities: Entity[];
}

export default function EntityPanel({ entities }: Props) {
  if (!entities || entities.length === 0) {
    return null;
  }

  const typeColor = (type: string) => {
    switch (type) {
      case 'PERSON':
        return 'bg-purple-600';
      case 'ORG':
        return 'bg-indigo-600';
      case 'LOCATION':
        return 'bg-teal-600';
      default:
        return 'bg-gray-600';
    }
  };

  const typeDisplayName = (type: string) => {
    switch (type) {
      case 'PERSON':
        return 'KİŞİ';
      case 'ORG':
        return 'KURUM';
      case 'LOCATION':
        return 'KONUM';
      default:
        return type;
    }
  };

  return (
    <div className="entity-panel tactical-panel mt-4">
      <div className="panel-header">
        <div className="panel-title">
          <span className="indicator-dot" /> Tespit Edilen Varlıklar
        </div>
      </div>
      <div className="entity-list p-2">
        {entities.map((e, idx) => (
          <div key={idx} className="entity-item flex items-center mb-2">
            <span
              className={`entity-badge ${typeColor(e.type)} text-xs font-medium mr-2 px-2 py-1 rounded`}
            >
              {typeDisplayName(e.type)}
            </span>
            <span className="entity-name flex-1 truncate">{e.name}</span>
            <span className="entity-freq text-xs text-muted">×{e.frequency}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
