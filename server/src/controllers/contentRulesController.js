import {getActiveProvider} from '../services/ai/index.js';
import {cleanRulesInput, suggestContentRules} from '../services/contentRules.js';

// POST /api/series/suggest-rules — drafts content rules from the niche (nothing is saved).
export async function suggestRules(req, res) {
  const {value, error} = cleanRulesInput(req.body || {});
  if (error) return res.status(400).json({error});
  try {
    res.json(await suggestContentRules({provider: await getActiveProvider(), profile: value}));
  } catch (e) {
    res.status(502).json({error: `Could not write the rules: ${String(e?.message || e).slice(0, 300)}. Try again, or check Settings → AI providers.`});
  }
}
