/**
 * Gallery Page Component
 * Media gallery with filters, search, upload, lightbox
 */

import { initGallery } from '../components/Gallery.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';
import { initLightbox } from '../components/Lightbox.js';

export async function initGalleryPage() {
  // Initialize core services
  
  // Initialize components
  initNavbar();
  initChat();
  initLightbox();
  await initGallery();
}

export default { initGalleryPage };