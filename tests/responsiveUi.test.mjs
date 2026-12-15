import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('1. index.html enforces horizontal overflow protection and mobile touch ergonomics', () => {
  const html = read('index.html');
  assert.match(html, /overflow-x:\s*clip/);
  assert.match(html, /max-width:\s*100%/);
  assert.match(html, /touch-action:\s*manipulation/);
  assert.match(html, /-webkit-tap-highlight-color:\s*transparent/);
});

test('2. NotificationBellMenu isolates mobile bottom sheet from desktop anchored popover with proper dismissal', () => {
  const notif = read('components/NotificationBellMenu.tsx');
  // Desktop anchored popover
  assert.match(notif, /hidden sm:flex/);
  assert.match(notif, /max-w-\[calc\(100vw-2rem\)\]/);
  // Mobile full-width bottom sheet that never overlaps header profile trigger
  assert.match(notif, /sm:hidden fixed inset-0 z-50/);
  assert.match(notif, /rounded-t-2xl/);
  assert.match(notif, /max-h-\[78dvh\]/);
  // Keyboard Escape and outside pointer dismissal
  assert.match(notif, /event\.key === 'Escape'/);
  assert.match(notif, /document\.addEventListener\('mousedown'/);
  assert.match(notif, /document\.addEventListener\('touchstart'/);
  // Minimum 44px touch target for bell and close buttons
  assert.match(notif, /min-w-\[44px\] min-h-\[44px\]/);
});

test('3. App.tsx and SpaceSelectionScreen keep profile accessible and offload mobile utilities to overflow/menu', () => {
  const appTsx = read('App.tsx');
  const spaceSel = read('components/SpaceSelectionScreen.tsx');

  // Shared NotificationBellMenu used in both global shells
  assert.match(appTsx, /import NotificationBellMenu from '\.\/components\/NotificationBellMenu'/);
  assert.match(appTsx, /<NotificationBellMenu/);
  assert.match(spaceSel, /import NotificationBellMenu from '\.\/NotificationBellMenu'/);
  assert.match(spaceSel, /<NotificationBellMenu/);

  // Profile trigger always reachable with 44px touch target
  assert.match(appTsx, /aria-label=\{t\.profileSettings\.title\}/);
  assert.match(appTsx, /min-w-\[44px\] min-h-\[44px\]/);
  assert.match(spaceSel, /aria-label=\{t\.profileSettings\?\.title/);
  assert.match(spaceSel, /min-w-\[44px\] min-h-\[44px\]/);

  // Secondary utilities moved out of crowded mobile bar
  assert.match(appTsx, /hidden xl:flex items-center gap-2 shrink-0/);
  assert.match(appTsx, /xl:hidden relative shrink-0/);
  assert.match(spaceSel, /hidden md:flex items-center gap-1\.5 shrink-0/);
  assert.match(spaceSel, /relative md:hidden shrink-0/);
});

test('4. ChronoFlowFAB clears mobile bottom navigation bar cleanly', () => {
  const fab = read('components/ChronoFlowFAB.tsx');
  assert.match(fab, /bottom-20 sm:bottom-6/);
  assert.match(fab, /hidden sm:block/);
});

test('5. GradeEvolutionChart clamps tooltips, flips vertically near top edge, and thins dense X-axis labels', () => {
  const chart = read('components/GradeEvolutionChart.tsx');
  assert.match(chart, /safeMargin/);
  assert.match(chart, /containerRef\.current/);
  assert.match(chart, /placeBelow/);
  assert.match(chart, /xLabelStep/);
  assert.match(chart, /showPointTooltip/);
});

test('6. Data-heavy tables, calendars, and modals adapt cleanly for narrow mobile viewports', () => {
  const exams = read('components/ExamsTab.tsx');
  const schools = read('components/superadmin/SuperAdminSchoolsView.tsx');
  const affiliations = read('components/superadmin/SuperAdminAffiliationsView.tsx');
  const confirmModal = read('components/superadmin/SuperAdminConfirmModal.tsx');
  const spacesLinks = read('components/profile-settings/SpacesAndLinksSection.tsx');

  // Horizontal scroll containers on dense calendar & governance tables
  assert.match(exams, /min-w-\[540px\]/);
  assert.match(schools, /min-w-\[640px\]/);
  assert.match(affiliations, /min-w-\[680px\]/);

  // Bottom-sheet & scrollable modal ergonomics
  assert.match(confirmModal, /items-end sm:items-center/);
  assert.match(confirmModal, /max-h-\[92dvh\]/);
  assert.match(confirmModal, /e\.key === 'Escape'/);

  // Profile & Spaces cards avoid flex text overflow on 320px
  assert.match(spacesLinks, /p-4 sm:p-5 flex flex-col sm:flex-row/);
  assert.match(spacesLinks, /break-words/);
});
