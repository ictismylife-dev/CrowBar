# Phase 3: Component Migration Guide

## Overview
Phase 3 involves updating React components to use the new Phase 2 CSS classes. All changes are backward compatible—existing components will display the old styles until updated.

## Priority Updates (Highest Impact)

### 1. App.tsx - Dashboard Page

#### Change 1: Dashboard Hero Section
**Location**: Line ~598 (replace `overview-grid`)

**Current**:
```jsx
{activeWorkspace && workspaceRole && <div className="overview-grid" aria-label="Workspace overview">
  <div className="overview-card"><span>WORKSPACE</span><strong>{activeWorkspace.name}</strong>...</div>
  <div className="overview-card"><span>PROJECTS</span><strong>{projects.length}</strong>...</div>
  <div className="overview-card"><span>ACTIVE</span><strong>{projects.filter(...).length}</strong>...</div>
</div>}
```

**New**:
```jsx
{activeWorkspace && workspaceRole && (
  <div className="dashboard-hero">
    <div className="dashboard-hero-content">
      <h2 className="dashboard-hero-title">Welcome back!</h2>
      <p className="dashboard-hero-description">
        Here's your workspace overview for {activeWorkspace.name}.
      </p>
      <div className="dashboard-metrics">
        <div className="metric-card">
          <span className="metric-label">Total Projects</span>
          <div className="metric-value">{projects.length}</div>
          <span className="metric-change neutral">{projects.filter((p) => p.status === 'active').length} active</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Active Projects</span>
          <div className="metric-value">{projects.filter((p) => p.status === 'active').length}</div>
          <span className="metric-change positive">In progress</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Your Role</span>
          <div className="metric-value" style={{ fontSize: 'var(--font-lg)' }}>
            {workspaceRole[0].toUpperCase() + workspaceRole.slice(1)}
          </div>
          <span className="metric-change neutral">
            {workspaceRole === 'owner' ? 'Full control' : workspaceRole === 'editor' ? 'Can edit' : 'View only'}
          </span>
        </div>
      </div>
    </div>
  </div>
)}
```

**Impact**: Visual transformation of dashboard overview from plain cards to hero section with metrics

---

#### Change 2: Empty State - No Workspace
**Location**: Line ~624 (first empty state)

**Current**:
```jsx
!activeWorkspace ? (
  <div className="empty-state">
    <div className="empty-icon">⌂</div>
    <h2>Start with a workspace</h2>
    <p>Create a workspace to keep projects and tools together.</p>
    <Button appearance="primary" onClick={openWorkspaceForm} type="button">Create workspace</Button>
  </div>
)
```

**New**:
```jsx
!activeWorkspace ? (
  <div className="empty-state-container">
    <div className="empty-state-icon">🏢</div>
    <h2 className="empty-state-title">Start with a workspace</h2>
    <p className="empty-state-description">
      Create a workspace to bring your projects, people, and tools together.
    </p>
    <div className="empty-state-actions">
      <button className="empty-state-action-primary" onClick={openWorkspaceForm} type="button">
        Create Workspace
      </button>
    </div>
  </div>
)
```

**Impact**: Better empty state with animated entrance and improved visual hierarchy

---

#### Change 3: Empty State - No Projects
**Location**: Line ~630 (second empty state)

**Current**:
```jsx
projects.length === 0 ? (
  <div className="empty-state">
    <div className="empty-icon">▦</div>
    <h2>No projects yet</h2>
    <p>{workspaceRole === 'viewer' ? 'There are no projects to view...' : 'Create the first project...'}</p>
    {(workspaceRole === 'owner' || workspaceRole === 'editor') && 
      <Button appearance="primary" onClick={openProjectForm} type="button">Create project</Button>}
  </div>
)
```

**New**:
```jsx
projects.length === 0 ? (
  <div className="empty-state-container">
    <div className="empty-state-icon">📊</div>
    <h2 className="empty-state-title">No projects yet</h2>
    <p className="empty-state-description">
      {workspaceRole === 'viewer' 
        ? 'There are no projects to view in this workspace yet.' 
        : 'Create your first project to start organizing this workspace.'}
    </p>
    <div className="empty-state-actions">
      {(workspaceRole === 'owner' || workspaceRole === 'editor') && (
        <>
          <button className="empty-state-action-primary" onClick={openProjectForm} type="button">
            Create Project
          </button>
          <button className="empty-state-action-secondary" onClick={openAppShop} type="button">
            Explore Apps
          </button>
        </>
      )}
    </div>
  </div>
)
```

**Impact**: Enhanced guidance with multiple CTAs for viewers vs editors

---

#### Change 4: Projects Table with Status Badges
**Location**: Line ~638 (projects table)

**Current**:
```jsx
<div className="directory-table-scroll dashboard-projects">
  <table className="directory-table">
    <thead><tr><th scope="col">Project</th><th scope="col">Status</th></tr></thead>
    <tbody>{projects.map((project) => <tr key={project.id}>
      <th scope="row">{project.name}</th>
      <td><Badge appearance="tint" color={...}>{project.status.replace('_', ' ')}</Badge></td>
    </tr>)}</tbody>
  </table>
</div>
```

**New**:
```jsx
<div className="sortable-table">
  <table className="data-table dashboard-projects">
    <thead>
      <tr>
        <th scope="col">
          <span className="sortable-header">
            Project Name
            <span className="sort-indicator"></span>
          </span>
        </th>
        <th scope="col">
          <span className="sortable-header">
            Status
            <span className="sort-indicator"></span>
          </span>
        </th>
      </tr>
    </thead>
    <tbody>
      {projects.map((project) => (
        <tr key={project.id}>
          <th scope="row">{project.name}</th>
          <td>
            <span className={`status-badge ${project.status}`}>
              {project.status.replace('_', ' ')}
            </span>
          </td>
        </tr>
      ))}
    </tbody>
  </table>
</div>
```

**Impact**: Sortable headers with indicators, semantic status badges with colors and animations

---

### 2. WorkspaceDirectory.tsx - Directory Tables

#### Change: Enhance Table Styling
**Location**: Directory table rendering (lines ~200+)

**Current**:
```jsx
<div className="directory-table-scroll">
  <table className="directory-table">
    {/* headers and rows */}
  </table>
</div>
```

**New**:
```jsx
<div className="sortable-table">
  <table className="data-table">
    <thead>
      <tr>
        <th>
          <span className="sortable-header">
            Column Name
            <span className="sort-indicator"></span>
          </span>
        </th>
        {/* other headers */}
      </tr>
    </thead>
    {/* tbody remains same */}
  </table>
</div>
```

**Impact**: Better table styling with sortable header indicators and improved row hover effects

---

### 3. WorkspaceApps.tsx - App Cards

**Current State**: The app cards already have the `app-card` class which has been enhanced in Phase 2.

**Current Badges**:
```jsx
<Badge appearance="tint" color="success">Added</Badge>
```

**Recommendation**: No immediate changes needed. The enhanced `card-elevated` and `app-card` classes will automatically apply to all cards. When more styling is desired, consider:

```jsx
<span className="pill primary">Added</span>
```

---

### 4. WorkspaceSettings.tsx - Form Fields

#### Add Form Field Styling
**Current**:
```jsx
<label>
  Field name
  <Input ... />
</label>
```

**New** (wrap with form-field for better styling):
```jsx
<div className="form-field">
  <label>Field name</label>
  <Input ... />
  <span className="form-field-hint">Optional hint text</span>
</div>
```

For error states:
```jsx
<div className={`form-field ${hasError ? 'error' : ''}`}>
  <label>Field name</label>
  <Input ... />
  {hasError && <span className="form-field-error">Error message</span>}
</div>
```

---

## Implementation Steps

### Step 1: Update App.tsx (Most Visible)
1. Replace overview-grid with dashboard-hero + metrics
2. Replace empty-state divs with empty-state-container
3. Update projects table with sortable-table and status-badge

**File**: `src/App.tsx`
**Lines to Update**: ~598, ~624, ~630, ~638
**Complexity**: Medium (mostly class name changes, some structure)
**Impact**: Very High (dashboard immediately looks modern)

### Step 2: Update WorkspaceDirectory.tsx
1. Add sortable-header to all table headers
2. Wrap tables with sortable-table div
3. Update table class to data-table

**File**: `src/WorkspaceDirectory.tsx`
**Lines to Update**: Table rendering sections
**Complexity**: Low (mostly class name changes)
**Impact**: Medium (improves directory tables)

### Step 3: Optional Enhancements
1. Update form fields with form-field wrapper
2. Add status badge classes to any status displays
3. Update empty states in other components

---

## CSS Classes Reference

### Component Classes Used in Phase 3

| Class | Purpose | File |
|-------|---------|------|
| `dashboard-hero` | Hero section wrapper | App.tsx |
| `dashboard-hero-content` | Hero content container | App.tsx |
| `dashboard-hero-title` | Hero title styling | App.tsx |
| `dashboard-hero-description` | Hero description text | App.tsx |
| `dashboard-metrics` | Metrics grid container | App.tsx |
| `metric-card` | Individual metric card | App.tsx |
| `metric-label` | Metric label text | App.tsx |
| `metric-value` | Metric large number | App.tsx |
| `metric-change` | Metric change indicator | App.tsx |
| `metric-change.positive` | Positive change (green) | App.tsx |
| `metric-change.negative` | Negative change (red) | App.tsx |
| `metric-change.neutral` | Neutral change (gray) | App.tsx |
| `empty-state-container` | Enhanced empty state | App.tsx |
| `empty-state-icon` | Empty state icon | App.tsx |
| `empty-state-title` | Empty state title | App.tsx |
| `empty-state-description` | Empty state description | App.tsx |
| `empty-state-actions` | Empty state buttons container | App.tsx |
| `empty-state-action-primary` | Primary CTA button | App.tsx |
| `empty-state-action-secondary` | Secondary CTA button | App.tsx |
| `sortable-table` | Table wrapper | App.tsx |
| `data-table` | Table element | App.tsx |
| `sortable-header` | Sortable header cell | App.tsx |
| `sort-indicator` | Sort direction indicator | App.tsx |
| `status-badge` | Status badge wrapper | App.tsx |
| `status-badge.active` | Active status (green pulse) | App.tsx |
| `status-badge.planned` | Planned status (amber) | App.tsx |
| `status-badge.on-hold` | On-hold status (blue) | App.tsx |
| `status-badge.completed` | Completed status (gray) | App.tsx |

---

## Testing Checklist

After updating each component, test:

- [ ] Hover states on cards and buttons
- [ ] Empty states appear with animations
- [ ] Status badges display correct colors
- [ ] Sortable headers show on hover
- [ ] Dashboard metrics display correctly
- [ ] Table rows have proper hover effect
- [ ] Mobile/responsive layout (Phase 4)
- [ ] Dark mode appearance
- [ ] Keyboard navigation
- [ ] Screen reader compatibility

---

## Rollout Strategy

**Option A: Big Bang** (Recommended)
- Update all files at once
- Deploy with comprehensive testing
- Faster visual transformation

**Option B: Gradual** (Safe)
- Update App.tsx first (most visible)
- Update WorkspaceDirectory.tsx next
- Other components last
- Easier to identify any issues

**Recommendation**: Option A - all CSS is non-breaking, so a complete rollout is safe.

---

## Notes

1. All changes use existing CSS classes (no new HTML needed)
2. Fluent UI components (Button, Badge, Card) continue to work
3. No breaking changes—old classes still work
4. Status badge classes use the HTML element directly (no Fluent Badge component)
5. Empty state action buttons are plain HTML buttons (can be styled to match)

---

## Next Phase (Phase 4)

After Phase 3 is complete:
1. Responsive design improvements
2. Mobile-optimized layouts
3. Data visualization components
4. Advanced filtering UI

