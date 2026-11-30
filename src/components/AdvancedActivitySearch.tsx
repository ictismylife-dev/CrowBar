import { useState } from 'react';
import { Button, Input, Select } from '@fluentui/react-components';
import { SearchRegular, FilterRegular } from '@fluentui/react-icons';
import type { ActivityType, ActivityLog } from '../utils/activityLogging';

interface AdvancedActivitySearchProps {
  onSearch?: (filters: {
    keywords?: string;
    activityTypes?: ActivityType[];
    startDate?: Date;
    endDate?: Date;
  }) => Promise<void>;
  results?: ActivityLog[];
  isLoading?: boolean;
  total?: number;
}

const ACTIVITY_TYPES: ActivityType[] = [
  'member_added',
  'member_removed',
  'member_role_changed',
  'project_created',
  'project_updated',
  'project_deleted',
  'data_exported',
  'data_imported',
  'backup_created',
  'workspace_updated'
];

export function AdvancedActivitySearch({
  onSearch,
  results = [],
  isLoading = false,
  total = 0
}: AdvancedActivitySearchProps) {
  const [keywords, setKeywords] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<Set<ActivityType>>(new Set());
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searching, setSearching] = useState(false);

  async function handleSearch() {
    if (!onSearch) return;
    setSearching(true);

    try {
      await onSearch({
        keywords: keywords || undefined,
        activityTypes: selectedTypes.size > 0 ? Array.from(selectedTypes) : undefined,
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined
      });
    } finally {
      setSearching(false);
    }
  }

  function toggleActivityType(type: ActivityType) {
    const newSelected = new Set(selectedTypes);
    if (newSelected.has(type)) {
      newSelected.delete(type);
    } else {
      newSelected.add(type);
    }
    setSelectedTypes(newSelected);
  }

  return (
    <div className="advanced-search">
      <h4>Search Activities</h4>

      <div className="search-filters">
        {/* Keywords */}
        <div className="filter-group">
          <label>Keywords</label>
          <Input
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="Search description..."
            value={keywords}
          />
        </div>

        {/* Date Range */}
        <div className="filter-group">
          <label>From</label>
          <Input
            onChange={(e) => setStartDate(e.target.value)}
            type="date"
            value={startDate}
          />
        </div>

        <div className="filter-group">
          <label>To</label>
          <Input
            onChange={(e) => setEndDate(e.target.value)}
            type="date"
            value={endDate}
          />
        </div>

        {/* Activity Types */}
        <div className="filter-group">
          <label>Activity Types</label>
          <div className="activity-type-select">
            {ACTIVITY_TYPES.map(type => (
              <label key={type} className="checkbox-label">
                <input
                  checked={selectedTypes.has(type)}
                  onChange={() => toggleActivityType(type)}
                  type="checkbox"
                />
                <span>{type.replace(/_/g, ' ')}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <Button
        appearance="primary"
        disabled={searching || isLoading}
        icon={<SearchRegular />}
        onClick={handleSearch}
        type="button"
      >
        {searching ? 'Searching...' : 'Search'}
      </Button>

      {total > 0 && (
        <div className="search-results-info">
          Found {total} activities
        </div>
      )}

      {results.length > 0 && (
        <div className="search-results">
          <table className="results-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Type</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {results.map((activity, idx) => (
                <tr key={activity.id || idx}>
                  <td className="result-time">
                    {activity.timestamp.toLocaleString()}
                  </td>
                  <td className="result-type">
                    {activity.activityType.replace(/_/g, ' ')}
                  </td>
                  <td className="result-description">
                    {activity.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
