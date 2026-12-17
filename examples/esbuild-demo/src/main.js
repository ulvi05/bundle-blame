import { formatDate } from './components/DateCell.js';
import { renderNavbar } from './components/Navbar.js';

const app = document.querySelector('#app');
app.append(renderNavbar(), formatDate('2026-01-01'));

// Loaded on demand: ends up in its own chunk.
document.querySelector('#admin')?.addEventListener('click', async () => {
  const { renderAdmin } = await import('./pages/admin.js');
  app.append(renderAdmin());
});
