// A profile can say "male" or "female" narrator. When the main narration provider
// fails and a backup records the video, the backup then uses a voice of the same
// gender instead of its default (which is usually female).
export const GENDER_VOICES = {
  google: {hi: {male: 'hi-IN-Wavenet-B', female: 'hi-IN-Wavenet-A'}, en: {male: 'en-IN-Wavenet-B', female: 'en-IN-Wavenet-A'}},
  azure: {hi: {male: 'hi-IN-MadhurNeural', female: 'hi-IN-SwaraNeural'}, en: {male: 'en-IN-PrabhatNeural', female: 'en-IN-NeerjaNeural'}},
  groq: {any: {male: 'daniel', female: 'hannah'}},
  openai: {any: {male: 'onyx', female: 'nova'}},
  gemini: {any: {male: 'Charon', female: 'Kore'}}
};
export function genderVoice(provider, gender, language = '') {
  const g = String(gender || '').toLowerCase();
  if (g !== 'male' && g !== 'female') return '';
  const p = GENDER_VOICES[provider];
  if (!p) return '';
  const lang = /hindi|हिन्दी|हिंदी|^hi/i.test(String(language)) ? 'hi' : 'en';
  return (p[lang] || p.any || p.en || {})[g] || '';
}
export const providerKnowsGender = provider => Boolean(GENDER_VOICES[provider]);
