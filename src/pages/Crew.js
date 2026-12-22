/**
 * Crew/Friends Page Component
 * Team members display
 */

import { initCrew } from '../components/Crew.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';

export async function initCrewPage() {
  initNavbar();
  initChat();
  await initCrew();
}

export default { initCrewPage };