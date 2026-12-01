// Audio bytes → {mime, base64} for the dashboard's Test player (null when too large).
export function audioSample(buf) {
  const b = Buffer.from(buf);
  const head = b.subarray(0, 4).toString('latin1');
  const mime = head === 'RIFF' ? 'audio/wav' : head === 'OggS' ? 'audio/ogg' : head === 'fLaC' ? 'audio/flac' : 'audio/mpeg';
  return b.length <= 3 * 1024 * 1024 ? { mime, data: b.toString('base64') } : null;
}
