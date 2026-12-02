/**
 * Admin Page Component
 * Admin dashboard
 */

import { initAdmin } from '../components/Admin.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';
import { initAuth } from '../services/auth.js';

export async function initAdminPage() {
  initAuth();
  initNavbar();
  initChat();
  await initAdmin();
}

export default { initAdminPage };