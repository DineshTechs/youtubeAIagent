// Profile → Content rules → "Write rules from niche": the script AI drafts the creator
// rules, never-mention list, call to action and (if the queue is empty) topic ideas for
// the profile's niche. Nothing is saved here: the dashboard fills the form and the
// creator checks it and presses Save profile.

const one = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const RULES_LIMITS = {rules: 10, rule: 160, avoid: 10, avoidItem: 60, cta: 120, topics: 10, topic: 120};

// What the dashboard sends: the profile form as it is now (it may not be saved yet).
export function cleanRulesInput(body = {}) {
  const v = {
    niche: one(body.niche, 200), name: one(body.name, 80), premise: one(body.premise, 600),
    audience: one(body.targetAge || body.audience, 120), language: one(body.language, 40) || 'English',
    tone: one(body.tone, 120), format: one(body.contentFormat || body.format, 60)
  };
  if (!v.niche) return {error: 'Type the niche first (Channel tab), then write the rules from it.'};
  return {value: v};
}

export function contentRulesInstruction() {
  return `You set up a YouTube Shorts channel. From the channel's niche, write the CONTENT RULES the script writer follows for every video of this channel.
Return JSON only: {"rules":[""],"avoidTopics":[""],"callToAction":"","topicIdeas":[""]}
- rules: 5 to 8 short, concrete rules in ENGLISH, one idea each, specific to THIS niche: what every script must contain (e.g. a real example, a fact, a practical takeaway), how to explain, accuracy and honesty for this subject, what style fits the audience. No generic filler like "be engaging". Do not set a length, a sign-off, a catchphrase, a named narrator or character, or anything about another niche.
- avoidTopics: 3 to 8 topics or words this channel must never mention (risky, off-topic or misleading for this niche), each 1 to 4 words, in English.
- callToAction: one short line spoken at the end of a video, written in the channel language (inputs.language), natural for this niche, at most 12 words.
- topicIdeas: 8 specific, different video topics for this niche, written in the channel language, each at most 12 words.`;
}

// Accepts arrays or newline text; strips bullets/numbering; removes repeats; applies limits.
const list = (v, maxItems, maxLen) => {
  const raw = Array.isArray(v) ? v : String(v ?? '').split(/\r?\n/);
  const seen = new Set(), out = [];
  for (const item of raw) {
    const t = one(typeof item === 'object' && item ? (item.rule || item.topic || item.text || '') : item, maxLen + 40)
      .replace(/^(?:[-*•–]|\d{1,2}[.)])\s*/, '').replace(/^["'“]|["'”]$/g, '').trim().slice(0, maxLen);
    const key = t.toLowerCase();
    if (t.length >= 2 && !seen.has(key)) { seen.add(key); out.push(t); }
    if (out.length >= maxItems) break;
  }
  return out;
};

export function cleanSuggestion(r = {}) {
  const out = {
    rules: list(r.rules, RULES_LIMITS.rules, RULES_LIMITS.rule),
    avoidTopics: list(r.avoidTopics || r.neverMention, RULES_LIMITS.avoid, RULES_LIMITS.avoidItem),
    callToAction: one(r.callToAction || r.cta, RULES_LIMITS.cta).replace(/^["'“]|["'”]$/g, ''),
    topicIdeas: list(r.topicIdeas || r.topics, RULES_LIMITS.topics, RULES_LIMITS.topic)
  };
  if (out.rules.length < 2) throw new Error('the AI did not return usable rules');
  return out;
}

export async function suggestContentRules({provider, profile, timeoutMs = 55000}) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('the script AI took too long')), timeoutMs); });
  try {
    const r = await Promise.race([provider.generateJson(contentRulesInstruction(), profile, 'content-rules'), timeout]);
    return cleanSuggestion(r || {});
  } finally { clearTimeout(timer); }
}
