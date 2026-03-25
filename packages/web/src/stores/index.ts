/**
 * Zustand stores — barrel export.
 *
 * All client-side UI state is managed here using Zustand.
 * Server state (API data) is managed by TanStack Query (to be added).
 *
 * Stores will be added as features are built:
 *   - uiStore: sidebar open/closed, theme preference, modal state
 *   - builderStore: visual builder undo/redo stack, unsaved changes flag
 *   - notificationStore: toast queue (used alongside Sonner)
 *
 * zustand is added as a dependency in TASK-010+ once client interactivity
 * is built. This file acts as the module boundary placeholder.
 */

// Placeholder exports — will be replaced with real stores.
export {};
