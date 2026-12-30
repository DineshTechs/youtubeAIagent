// Unsplash real photos (31 Dec 2026): picking a photo from a search answer, the picture URL
// (Unsplash's own image URL, sized for a 9:16 Short) and the credit line for the description.
// Unsplash's API rules: call the photo's download endpoint each time a photo is used, and
// credit the photographer and Unsplash.

// The best photo not used yet in this video: portrait first, big enough for 1080x1920.
export function pickPhoto(answer, used = new Set()) {
  const list = (answer?.results || []).filter(p => p?.id && p?.urls?.raw && !used.has(`unsplash:${p.id}`) && Number(p.width) >= 1000 && Number(p.height) >= 1000);
  const portrait = list.filter(p => Number(p.height) >= Number(p.width));
  const p = portrait[0] || list[0];
  if (!p) return null;
  return {
    id: `unsplash:${p.id}`, source: 'unsplash', width: Number(p.width), height: Number(p.height),
    url: photoUrl(p.urls.raw), downloadLocation: p.links?.download_location || '',
    page: p.links?.html ? `${p.links.html}?utm_source=youtube_ai_agent&utm_medium=referral` : '',
    author: String(p.user?.name || '').trim(), authorUrl: p.user?.links?.html ? `${p.user.links.html}?utm_source=youtube_ai_agent&utm_medium=referral` : '',
    description: String(p.alt_description || p.description || '').slice(0, 200)
  };
}
// Unsplash image URLs take size parameters; the photo is cropped to fill 9:16.
export function photoUrl(raw) {
  const u = new URL(raw);
  for (const [k, v] of Object.entries({w: '1080', h: '1920', fit: 'crop', crop: 'entropy', fm: 'jpg', q: '85'})) u.searchParams.set(k, v);
  return u.toString();
}
// "Photos: Unsplash (A, B)" for the YouTube description, once.
export function photoCredits(assets = []) {
  const names = [...new Set((assets || []).map(a => a?.photo?.author).filter(Boolean))];
  if (!names.length) return '';
  return `📷 Photos: Unsplash (${names.slice(0, 8).join(', ')}${names.length > 8 ? ' and others' : ''})`;
}
export function withPhotoCredits(description = '', assets = [], max = 5000) {
  const line = photoCredits(assets);
  const d = String(description || '');
  if (!line || d.includes('Photos: Unsplash')) return d;
  const out = `${d.trim()}\n\n${line}`;
  return out.length <= max ? out : `${d.slice(0, Math.max(0, max - line.length - 2)).trim()}\n\n${line}`;
}
