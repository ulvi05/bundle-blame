import { slugify } from '../utils/helpers.js';

export function renderNavbar() {
  const nav = document.createElement('nav');
  nav.textContent = slugify('Hello World');
  return nav;
}
