/**
 * Home Page Component
 * Initializes the shared navigation, chat, lightbox and home content.
 */
import { initHome as loadHomeContent } from '../components/Home.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';
import { initLightbox } from '../components/Lightbox.js';

export async function initHome() {
  initNavbar();
  initChat();
  initLightbox();
  await loadHomeContent();
}

export default { initHome };
