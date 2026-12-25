/**
 * Main Application Entry Point
 * Initializes the appropriate page based on the current route
 */

import { initHome } from './pages/Home.js';
import { initGalleryPage } from './pages/Gallery.js';
import { initCrewPage } from './pages/Crew.js';
import { initAdminPage } from './pages/Admin.js';
import { initProfilePage } from './pages/Profile.js';
import { initAuth } from './services/auth.js';

// Initialize auth first
initAuth();

// Determine current page and initialize
function initApp() {
  const path = window.location.pathname;
  const page = path.split('/').pop() || 'index.html';

  switch (page) {
    case 'index.html':
    case '':
      initHome();
      break;
    case 'gallery.html':
      initGalleryPage();
      break;
    case 'friends.html':
      initCrewPage();
      break;
    case 'admin.html':
      initAdminPage();
      break;
    case 'profile.html':
      initProfilePage();
      break;
    default:
      initHome();
  }
}

// Run on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

// Global error handler
window.addEventListener('error', (e) => {
  console.error('Global error:', e.error);
});

window.addEventListener('unhandledrejection', (e) => {
  console.error('Unhandled rejection:', e.reason);
});

export default { initApp };