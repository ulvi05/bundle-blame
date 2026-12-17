import dayjs from 'dayjs';

export function renderAdmin() {
  const p = document.createElement('p');
  p.textContent = `Admin · ${dayjs().format('YYYY-MM-DD')}`;
  return p;
}
