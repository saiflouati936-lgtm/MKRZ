/**
 * Admin Page Component
 * Admin dashboard
 */

import { initAdmin } from '../components/Admin.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';

export async function initAdminPage() {
  initNavbar();
  initChat();
  await initAdmin();
}

export default { initAdminPage };