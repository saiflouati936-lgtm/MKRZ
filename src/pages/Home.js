/**
 * Home Page Component
 * Initializes the shared navigation, chat, lightbox and home content.
 */
import { initHome } from '../components/Home.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';
import { initLightbox } from '../components/Lightbox.js';

export async function initHomePage() {
  initNavbar();
  initChat();
  initLightbox();
  await initHome();
}

export default { initHomePage };
