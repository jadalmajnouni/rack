// Turns what people paste into the part of a Pinterest address that matters:
// 'name/board', 'name' for a whole profile, or 'pin.it/code' for a short link
// from the phone app. Anything else gives null. Used by the page and the Worker.

const NOT_PEOPLE = ['pin', 'search', 'ideas', 'today', 'settings', 'business', 'explore', 'login', 'oauth', 'resource', 'topics', 'videos', '_'];

export function boardPath(text) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`); } catch { return null; }
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.hostname === 'pin.it') return /^\w{3,20}$/.test(parts[0] || '') ? `pin.it/${parts[0]}` : null;
  if (!/^([\w-]+\.)?pinterest\.(com|[a-z]{2}|com?\.[a-z]{2})$/.test(url.hostname)) return null;
  const [name, board] = parts;
  if (!/^[\w-]{2,60}$/.test(name || '') || NOT_PEOPLE.includes(name.toLowerCase())) return null;
  // Profile tabs such as /name/_saved/ are not boards.
  return board && !board.startsWith('_') && /^[\w%.~-]{1,300}$/.test(board) ? `${name}/${board}` : name;
}
