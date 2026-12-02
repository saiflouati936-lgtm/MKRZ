/**
 * Crew/Friends Page Component
 * Team members display
 */

import { initCrew } from '../components/Crew.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';
import { initAuth } from '../services/auth.js';

export async function initCrewPage() {
  initAuth();
  initNavbar();
  initChat();
  await initCrew();
}

export default { initCrewPage };