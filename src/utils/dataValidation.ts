/**
 * Data validation utilities for CrowBar workspace data
 */

export interface ValidationError {
  field: string;
  message: string;
  value?: unknown;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

export const DataValidation = {
  /**
   * Validate workspace data
   */
  validateWorkspace(data: unknown): ValidationResult {
    const errors: ValidationError[] = [];

    if (!data || typeof data !== 'object') {
      errors.push({ field: 'root', message: 'Data must be an object' });
      return { valid: false, errors };
    }

    const ws = data as Record<string, unknown>;

    // Required fields
    if (!ws.id || typeof ws.id !== 'string') {
      errors.push({ field: 'id', message: 'Workspace ID must be a non-empty string', value: ws.id });
    }

    if (!ws.name || typeof ws.name !== 'string') {
      errors.push({ field: 'name', message: 'Workspace name must be a non-empty string', value: ws.name });
    }

    // Optional fields with type checking
    if (ws.description && typeof ws.description !== 'string') {
      errors.push({ field: 'description', message: 'Description must be a string', value: ws.description });
    }

    return { valid: errors.length === 0, errors };
  },

  /**
   * Validate project data
   */
  validateProject(data: unknown): ValidationResult {
    const errors: ValidationError[] = [];

    if (!data || typeof data !== 'object') {
      errors.push({ field: 'root', message: 'Data must be an object' });
      return { valid: false, errors };
    }

    const proj = data as Record<string, unknown>;

    if (!proj.id || typeof proj.id !== 'string') {
      errors.push({ field: 'id', message: 'Project ID must be a non-empty string', value: proj.id });
    }

    if (!proj.name || typeof proj.name !== 'string') {
      errors.push({ field: 'name', message: 'Project name must be a non-empty string', value: proj.name });
    }

    if (!proj.workspaceId || typeof proj.workspaceId !== 'string') {
      errors.push({ field: 'workspaceId', message: 'Workspace ID is required', value: proj.workspaceId });
    }

    if (proj.status && !['planned', 'active', 'completed'].includes(proj.status as string)) {
      errors.push({ field: 'status', message: 'Invalid project status', value: proj.status });
    }

    return { valid: errors.length === 0, errors };
  },

  /**
   * Validate member data
   */
  validateMember(data: unknown): ValidationResult {
    const errors: ValidationError[] = [];

    if (!data || typeof data !== 'object') {
      errors.push({ field: 'root', message: 'Data must be an object' });
      return { valid: false, errors };
    }

    const member = data as Record<string, unknown>;

    if (!member.email || typeof member.email !== 'string') {
      errors.push({ field: 'email', message: 'Email must be a valid non-empty string', value: member.email });
      return { valid: false, errors };
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(member.email as string)) {
      errors.push({ field: 'email', message: 'Email must be a valid email address', value: member.email });
    }

    if (member.role && !['owner', 'editor', 'viewer'].includes(member.role as string)) {
      errors.push({ field: 'role', message: 'Invalid member role', value: member.role });
    }

    return { valid: errors.length === 0, errors };
  },

  /**
   * Validate entire export file structure
   */
  validateExportFile(data: unknown): ValidationResult {
    const errors: ValidationError[] = [];

    if (!data || typeof data !== 'object') {
      errors.push({ field: 'root', message: 'Export data must be an object' });
      return { valid: false, errors };
    }

    const file = data as Record<string, unknown>;

    // Metadata
    if (!file.exportDate || typeof file.exportDate !== 'string') {
      errors.push({ field: 'exportDate', message: 'Export date is required', value: file.exportDate });
    }

    if (!file.version || typeof file.version !== 'string') {
      errors.push({ field: 'version', message: 'Version is required', value: file.version });
    }

    if (!file.workspace || typeof file.workspace !== 'object') {
      errors.push({ field: 'workspace', message: 'Workspace data is required', value: file.workspace });
    } else {
      const wsValidation = this.validateWorkspace(file.workspace);
      if (!wsValidation.valid) {
        errors.push(...wsValidation.errors.map(e => ({ ...e, field: `workspace.${e.field}` })));
      }
    }

    // Projects array
    if (file.projects) {
      if (!Array.isArray(file.projects)) {
        errors.push({ field: 'projects', message: 'Projects must be an array', value: file.projects });
      } else {
        file.projects.forEach((proj: unknown, idx: number) => {
          const projValidation = this.validateProject(proj);
          if (!projValidation.valid) {
            errors.push(...projValidation.errors.map(e => ({ ...e, field: `projects[${idx}].${e.field}` })));
          }
        });
      }
    }

    // Members array
    if (file.members) {
      if (!Array.isArray(file.members)) {
        errors.push({ field: 'members', message: 'Members must be an array', value: file.members });
      } else {
        file.members.forEach((member: unknown, idx: number) => {
          const memberValidation = this.validateMember(member);
          if (!memberValidation.valid) {
            errors.push(...memberValidation.errors.map(e => ({ ...e, field: `members[${idx}].${e.field}` })));
          }
        });
      }
    }

    return { valid: errors.length === 0, errors };
  },

  /**
   * Get human-readable error message
   */
  formatErrors(errors: ValidationError[]): string {
    return errors.map(e => `${e.field}: ${e.message}`).join('\n');
  }
};
