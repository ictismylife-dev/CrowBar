import { useState } from 'react';
import { Button, Input, Select } from '@fluentui/react-components';
import { CloudDownloadRegular, CloudUploadRegular, DocumentRegular, DeleteRegular } from '@fluentui/react-icons';
import type { WorkspaceBackup } from '../utils/backupRestore';

interface DataManagementProps {
  workspaceId: string;
  workspaceName: string;
  userRole: string | null;
  onExport?: (format: 'json' | 'csv') => Promise<void>;
  onImport?: (file: File) => Promise<void>;
  onBackup?: () => Promise<WorkspaceBackup>;
  onRestoreBackup?: (backup: WorkspaceBackup) => Promise<void>;
  storedBackups?: Array<{ timestamp: number; backup: WorkspaceBackup }>;
  onDeleteBackup?: (timestamp: number) => void;
  isLoading?: boolean;
}

export function DataManagement({
  workspaceId,
  workspaceName,
  userRole,
  onExport,
  onImport,
  onBackup,
  onRestoreBackup,
  storedBackups = [],
  onDeleteBackup,
  isLoading = false
}: DataManagementProps) {
  const [exportFormat, setExportFormat] = useState<'json' | 'csv'>('json');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);

  const canExport = userRole && ['editor', 'owner', 'admin'].includes(userRole);
  const canImport = userRole && ['editor', 'owner', 'admin'].includes(userRole);
  const canBackup = userRole && ['owner', 'admin'].includes(userRole);

  async function handleExport() {
    if (!onExport || !canExport) return;
    setExporting(true);
    setError('');
    setSuccess('');

    try {
      await onExport(exportFormat);
      setSuccess(`Workspace exported as ${exportFormat.toUpperCase()}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  async function handleImport() {
    if (!onImport || !importFile || !canImport) return;
    setImporting(true);
    setError('');
    setSuccess('');

    try {
      await onImport(importFile);
      setSuccess('Data imported successfully');
      setImportFile(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  async function handleBackup() {
    if (!onBackup || !canBackup) return;
    setBackingUp(true);
    setError('');
    setSuccess('');

    try {
      await onBackup();
      setSuccess('Backup created successfully');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Backup failed');
    } finally {
      setBackingUp(false);
    }
  }

  async function handleRestoreBackup(backup: WorkspaceBackup) {
    if (!onRestoreBackup) return;
    if (!window.confirm('Restore this backup? This will overwrite current data.')) return;

    setError('');
    setSuccess('');

    try {
      await onRestoreBackup(backup);
      setSuccess('Backup restored successfully');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Restore failed');
    }
  }

  return (
    <div className="data-management">
      <h3>Data Management</h3>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {/* Export Section */}
      {canExport && (
        <section className="management-section">
          <h4>Export Workspace Data</h4>
          <div className="form-row">
            <Select
              disabled={exporting || isLoading}
              onChange={(e) => setExportFormat(e.target.value as 'json' | 'csv')}
              value={exportFormat}
            >
              <option value="json">JSON Format</option>
              <option value="csv">CSV Format</option>
            </Select>
            <Button
              appearance="primary"
              disabled={exporting || isLoading}
              icon={<CloudDownloadRegular />}
              onClick={handleExport}
              type="button"
            >
              {exporting ? 'Exporting...' : 'Export'}
            </Button>
          </div>
          <p className="text-muted text-sm">
            Download a snapshot of your workspace data for backup or analysis.
          </p>
        </section>
      )}

      {/* Import Section */}
      {canImport && (
        <section className="management-section">
          <h4>Import Workspace Data</h4>
          <div className="form-row">
            <Input
              accept=".json,.csv"
              disabled={importing || isLoading}
              onChange={(e) => setImportFile(e.target.files?.[0] || null)}
              type="file"
            />
            <Button
              appearance="primary"
              disabled={!importFile || importing || isLoading}
              icon={<CloudUploadRegular />}
              onClick={handleImport}
              type="button"
            >
              {importing ? 'Importing...' : 'Import'}
            </Button>
          </div>
          <p className="text-muted text-sm">
            Upload a previously exported workspace file to merge or restore data.
          </p>
        </section>
      )}

      {/* Backup Section */}
      {canBackup && (
        <section className="management-section">
          <h4>Automatic Backups</h4>
          <Button
            appearance="secondary"
            disabled={backingUp || isLoading}
            onClick={handleBackup}
            type="button"
          >
            {backingUp ? 'Creating backup...' : 'Create Backup Now'}
          </Button>

          {storedBackups.length > 0 && (
            <div className="backups-list">
              <h5>Stored Backups</h5>
              <table className="backups-table">
                <thead>
                  <tr>
                    <th>Created</th>
                    <th>Projects</th>
                    <th>Members</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {storedBackups.slice(0, 10).map((item) => (
                    <tr key={item.timestamp}>
                      <td>{new Date(item.timestamp).toLocaleString()}</td>
                      <td>{item.backup.metadata.projectCount}</td>
                      <td>{item.backup.metadata.memberCount}</td>
                      <td>
                        <Button
                          appearance="subtle"
                          disabled={isLoading}
                          onClick={() => handleRestoreBackup(item.backup)}
                          size="small"
                          type="button"
                        >
                          Restore
                        </Button>
                        {onDeleteBackup && (
                          <Button
                            appearance="subtle"
                            disabled={isLoading}
                            icon={<DeleteRegular />}
                            onClick={() => onDeleteBackup(item.timestamp)}
                            size="small"
                            type="button"
                          >
                            Delete
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
