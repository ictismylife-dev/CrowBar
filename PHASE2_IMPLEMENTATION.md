# Phase 2 Implementation Guide

## Overview
Phase 2 adds visual enhancements for elevated cards, improved empty states, status indicators, sortable headers, and dashboard components.

## New CSS Classes & Features

### 1. Elevated Cards
**Purpose**: Create visual depth and hierarchy with shadows and gradients

```html
<div class="card-elevated">
  <h3>Card Title</h3>
  <p>Content goes here</p>
</div>

<div class="card-elevated card-featured">
  <h3>Featured Card</h3>
  <p>Has a colored top border</p>
</div>
```

**Features**:
- Smooth hover animations with lift effect (`translateY(-4px)`)
- Gradient overlay on hover
- Elevated box shadow on hover

### 2. Status Badges & Indicators
**Purpose**: Visual status indicators with semantic colors and animations

```html
<!-- Status badges for project/item status -->
<span class="status-badge active">Active</span>
<span class="status-badge planned">Planned</span>
<span class="status-badge on-hold">On Hold</span>
<span class="status-badge completed">Completed</span>

<!-- Pills (used for tags/labels) -->
<span class="pill">Default</span>
<span class="pill primary">Primary</span>
<span class="pill success">Success</span>
<span class="pill warning">Warning</span>
<span class="pill error">Error</span>
```

**Status Colors**:
- `active`: Success green with pulse animation
- `planned`: Warning amber
- `on-hold`: Info blue
- `completed`: Muted gray

### 3. Sortable Column Headers
**Purpose**: Visual feedback for sortable table columns

```html
<th>
  <span class="sortable-header">
    Name
    <span class="sort-indicator"></span>
  </span>
</th>

<!-- With sort direction indicators -->
<th>
  <span class="sortable-header sorted sorted-asc">
    Name
    <span class="sort-indicator"></span>
  </span>
</th>
```

**Features**:
- Hover states with color change
- Animated indicator that shows sort direction (↑/↓)
- Smooth transitions

### 4. Enhanced Empty States
**Purpose**: Better guidance when no data exists

```html
<div class="empty-state-container">
  <div class="empty-state-icon">📊</div>
  <h2 class="empty-state-title">No projects yet</h2>
  <p class="empty-state-description">
    Get started by creating your first project or importing existing data.
  </p>
  <div class="empty-state-actions">
    <button class="empty-state-action-primary">Create Project</button>
    <button class="empty-state-action-secondary">Import Data</button>
  </div>
</div>
```

**Features**:
- Animated entrance
- Dashed border container
- Primary and secondary CTA buttons
- Icon hover scaling effect

### 5. Dashboard Hero Section
**Purpose**: Eye-catching header for dashboard

```html
<div class="dashboard-hero">
  <div class="dashboard-hero-content">
    <h1 class="dashboard-hero-title">Welcome back!</h1>
    <p class="dashboard-hero-description">
      Here's your workspace overview for the current period.
    </p>
    
    <div class="dashboard-metrics">
      <div class="metric-card">
        <span class="metric-label">Active Projects</span>
        <div class="metric-value">12</div>
        <span class="metric-change positive">↑ 2 this week</span>
      </div>
      
      <div class="metric-card">
        <span class="metric-label">Team Utilization</span>
        <div class="metric-value">87%</div>
        <span class="metric-change neutral">→ No change</span>
      </div>
      
      <div class="metric-card">
        <span class="metric-label">Bench Capacity</span>
        <div class="metric-value">13%</div>
        <span class="metric-change negative">↓ 5% less</span>
      </div>
    </div>
  </div>
</div>
```

**Features**:
- Gradient background with radial glow
- Metric cards with hover effects
- Change indicators (positive/negative/neutral)
- Responsive grid layout

### 6. Sortable Tables
**Purpose**: Tables with better visual styling and interactivity

```html
<div class="sortable-table">
  <table class="data-table">
    <thead>
      <tr>
        <th><span class="sortable-header sorted sorted-asc">Name <span class="sort-indicator"></span></span></th>
        <th><span class="sortable-header">Status <span class="sort-indicator"></span></span></th>
        <th>Actions</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Project Alpha</td>
        <td><span class="status-badge active">Active</span></td>
        <td>...</td>
      </tr>
    </tbody>
  </table>
</div>
```

**Features**:
- Gradient header background
- Row hover highlighting
- Sortable column indicators
- Smooth transitions

### 7. Loading Skeletons
**Purpose**: Progressive loading feedback

```html
<div class="skeleton skeleton-line"></div>
<div class="skeleton skeleton-line large"></div>
<div class="skeleton skeleton-avatar"></div>
```

**Features**:
- Animated shimmer effect
- Multiple size variants
- Accessible loading state

### 8. CTA Banners
**Purpose**: Promote important actions

```html
<div class="cta-banner">
  <div class="cta-content">
    <h3 class="cta-title">Get more from CrowBar</h3>
    <p class="cta-description">
      Add AlloCat to plan your team's allocation and capacity.
    </p>
    <div class="cta-action">
      <button class="cta-button">Enable AlloCat</button>
    </div>
  </div>
</div>
```

**Features**:
- Gradient background
- Radial gradient glow effect
- Prominent action button
- Smooth hover animations

### 9. Form Field Improvements
**Purpose**: Better form UX with visual feedback

```html
<div class="form-field">
  <label>Project Name</label>
  <input type="text" placeholder="Enter project name">
  <span class="form-field-hint">Give your project a memorable name</span>
</div>

<div class="form-field error">
  <label>Email</label>
  <input type="email" value="invalid-email">
  <span class="form-field-error">Please enter a valid email address</span>
</div>
```

**Features**:
- Focus states with colored shadows
- Hover border color change
- Error states with red styling
- Hint text below fields
- Smooth transitions

### 10. Notification Badges
**Purpose**: Show notification count

```html
<button class="notification-badge" data-count="5">
  <span>Notifications</span>
</button>
```

**Features**:
- Red background count indicator
- Positioned at top-right
- White text with shadow

## Implementation Steps

### Step 1: Update Components to Use New Classes

1. **WorkspaceApps.tsx**: Add `card-elevated` to app cards
2. **App.tsx**: Add `dashboard-hero` and metric cards to dashboard
3. **WorkspaceDirectory.tsx**: Add `sortable-header` to table headers
4. **Empty states**: Replace basic muted text with `empty-state-container`

### Step 2: Add Status Badges

Replace allocation status text with:
```tsx
<span className="status-badge active">Active</span>
```

### Step 3: Enhance Tables

Apply `data-table` class to all data tables and use `sortable-header` for sortable columns.

### Step 4: Add Metric Cards

Create dashboard metrics section showing:
- Active projects count
- Team utilization percentage
- Bench capacity
- Recent activity

## Component Update Examples

### Example 1: Empty State Migration
**Before:**
```jsx
{projects.length === 0 && <p className="muted">No projects found.</p>}
```

**After:**
```jsx
{projects.length === 0 && (
  <div className="empty-state-container">
    <div className="empty-state-icon">📊</div>
    <h2 className="empty-state-title">No projects yet</h2>
    <p className="empty-state-description">
      Create a new project to get started with your workspace.
    </p>
    <div className="empty-state-actions">
      <button className="empty-state-action-primary" onClick={onCreateProject}>
        Create Project
      </button>
    </div>
  </div>
)}
```

### Example 2: Status Badge Migration
**Before:**
```jsx
<span className="allocat-status-planned">Planned</span>
```

**After:**
```jsx
<span className="status-badge planned">Planned</span>
```

### Example 3: Table Header Migration
**Before:**
```jsx
<th>Project Name</th>
```

**After:**
```jsx
<th>
  <span className="sortable-header sorted sorted-asc">
    Project Name
    <span className="sort-indicator"></span>
  </span>
</th>
```

## CSS Variables Used in Phase 2

All Phase 2 styles use CSS custom properties from Phase 1:

```css
/* Colors */
--color-success, --color-warning, --color-error, --color-info
--color-success-bg, --color-warning-bg, etc.

/* Typography */
--font-xs through --font-5xl
--line-tight, --line-normal, --line-relaxed
--letter-tight, --letter-wide, --letter-wider

/* Spacing */
--space-1 through --space-10

/* Radius */
--radius-sm through --radius-2xl

/* Transitions */
--transition-fast, --transition-base, --transition-slow

/* Shadows */
--shadow-xs through --shadow-xl
```

## Browser Compatibility

Phase 2 CSS uses:
- CSS custom properties (supported in all modern browsers)
- Flexbox and CSS Grid (supported in all modern browsers)
- CSS animations and transitions (supported in all modern browsers)
- Linear and radial gradients (supported in all modern browsers)

No polyfills required for modern browsers.

## Performance Considerations

1. **Animations**: Use `--transition-fast` for quick feedback (150ms)
2. **Hover Effects**: Avoid heavy transforms; use simple `translateY(-2px)`
3. **Skeletons**: Only show during actual loading; don't add extra complexity
4. **Card Shadows**: CSS shadows are optimized; no box-shadow blur calculations needed

## Accessibility Notes

1. **Status Badges**: Ensure text is readable; use sufficient color contrast
2. **Empty States**: Provide clear CTAs with sufficient touch targets
3. **Sortable Headers**: Include `role="button"` and `aria-label` for keyboard users
4. **Form Fields**: Error states should be announced by screen readers
5. **Animations**: Respect `prefers-reduced-motion` (already in CSS)

## Next Steps (Phase 3)

Future enhancements:
- Responsive design improvements
- Mobile-optimized layouts
- Data visualization components
- Advanced filtering and search UI
- Keyboard navigation improvements
- Dark/light mode polish
