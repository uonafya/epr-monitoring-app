// Shared layout constants — single source of truth for load-bearing dimensions
// used by App.tsx, Sidebar, and Abbreviations. Keeping these in one place avoids
// the CR-02 class of bug where the shell and the fixed sidebar disagree about the
// host-header offset (see 03-REVIEW.md CR-02 / IN-03).

export const HEADER_HEIGHT = 48      // px — DHIS2 host header height
export const SIDEBAR_HEADER_HEIGHT = 60 // px — sidebar branding header; PageHeader bar matches this so their bottom borders align
export const SIDEBAR_EXPANDED = 220  // px — expanded desktop width
export const SIDEBAR_COLLAPSED = 64  // px — collapsed icon-only mini-rail
export const BREAKPOINT_MOBILE = 768 // px — below this, sidebar becomes a drawer
