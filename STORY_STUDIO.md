# Hindi Story Studio

A dashboard tab (**Story Studio**) for writing original short stories in stages, checking them, editing every part, exporting them and sending a finished story to the video pipeline. It is separate from Fact Videos and from Autopilot: nothing about how Autopilot makes videos changes.

Phase 1 (30 Dec 2026) is built. Phase 2 (reusable character profiles across stories, multi-part stories, similarity/duplicate warnings) and phase 3 (library imports from JSON/CSV, outside datasets after a licence check, a separate factual-story mode) are still to do.

## How a story is made

| Stage | What happens | AI calls |
|---|---|---|
| 1. Concept | Title, premise, characters (name, age, gender, role, personality, appearance, clothing, speaking style, relationships, background), conflict, emotional impact, expected ending, structure. The 15 latest Studio premises are passed so it does not repeat them. | 1 |
| 2. Outline | The opening hook, plus one beat for each step of the template (or of the structure). | 1 |
| 3. Story | The full narration, about one paragraph per beat, aimed at the word budget. | 1 |
| 4. Checks | An **AI story critic** scores 11 areas. A separate **AI Hindi language check** lists each mistake with its fix. The **app's own checks** run without AI. Below the quality bar, the story is revised and checked again, up to 3 times (a setting). The best version is kept. | 2 (+3 per revision) |
| 5. Scenes | The **app** splits the narration into scenes by sentence, so every word is spoken once and in order. The AI then writes, for each scene, who is in it, the location, a visual description, an image prompt, the camera angle, the mood and the background. Each character's look is added to every prompt they appear in, and pictures are 9:16. | 1 |

So a story that passes first time takes 6 AI calls, and one that needs three revisions takes up to 15.

**Saving and retrying.** Each stage is saved as it finishes. If a stage fails, the story stops there with the AI's error. **Retry** continues from that stage, and **Run again from…** reruns any stage and the ones after it.

**Bad AI answers.** Every AI answer must match a Zod schema (`services/storyStudio/schemas.js`). A wrong answer is sent back once with the exact problems. If it is wrong a second time, the stage fails with a clear message; a bad answer never crashes the server.

**Queue.** Stories are made one at a time in the server process. A batch of 1–5 is queued in order. If the server restarts while a story is being made, the story is marked failed after 15 minutes so you can press Retry.

### Score

The score is out of 100:

> 70% × critic score + 30% × language score − the app's own findings (3 per error, 0.5 per warning, at most −15)

A story passes when the score is at or above the bar (85 by default). It also needs to be in Devanagari (for Hindi) and not too long for its time. An AI score is a guide, not a guarantee of correct grammar or facts; the dashboard says so next to the score.

### The app's own checks (no AI)

These are in `services/storyStudio/hindiChecks.js`:

- **Script:** the share of Devanagari letters.
- **English words:** words written in Latin letters (common spoken words are allowed).
- **Matra order:** a word starting with a matra, two matras in a row, a halant followed by a matra, a nukta after a matra, or the same bindu twice.
- **Punctuation:** `.` instead of `।`, a space before punctuation, `।।`, or mixed digit systems.
- **Repetition:**
  - doubled function words (है है);
  - the same sentence twice in a row;
  - a sentence used twice in the story (the hook may come back once at the end, but not straight after itself);
  - 5-word phrases used twice;
  - three or more sentences starting with the same word.
- **Length:** very long sentences (over 28 words), and the word count against the time.

Gender agreement, verb forms, plural agreement and natural phrasing need understanding, so the AI language check covers them.

### Edits

- **AI edits (one call each):**
  - rewrite one paragraph;
  - improve the hook;
  - change the ending (happy, bittersweet, sad, twist, open or lesson);
  - shorten;
  - expand;
  - a new picture prompt for one scene.
- **Manual edits:** the title, hook, paragraphs, characters, image prompts and tags.

Any change to the text marks the checks and scenes as out of date. **Check again** and **Rebuild scenes** then update them, so no AI calls are made until you ask.

## Making stories complete (30 Dec 2026)

- **Story spine.** Every outline fills the story spine before its beats:
  - once upon a time;
  - every day;
  - one day;
  - because of that;
  - because of that;
  - until finally (the climax);
  - ever since then (the new normal).

  Each step is caused by the one before it. The outline also lists every **set-up and its pay-off**. The writer must show the climax as a scene, end on the new normal (never on a single reaction line), and pay off every set-up.
- **Classic story library** (`services/storyStudio/classics.js`). It holds 34 plots, summarised in our own words, from public-domain sources: Panchatantra, Jataka, Hitopadesha, Vikram-Betaal, Akbar-Birbal and Tenali Raman folk tales, and Aesop. It's used two ways:
  - **Adapt a classic:** retell one with the same plot logic and moral, set in today's India or in its traditional setting. This gives a proven, complete plot.
  - **Original:** a classic of the same category is shown to the writer as a reference for what a complete story looks like (it is not retold). A story from your library in that category that scored 85 or more is also shown as an example of the quality you liked.
- **Completeness is checked.** The critic scores a new **completeness** area. Every area must reach a minimum (80 by default, a setting), so a weak logic or completeness score cannot hide behind a good overall score. A hook over 15 words is an error. Sentences over 20 words are cut at a comma or dash, so no scene drags.
- **Rules from the review of "मुन्ना का शौक़"** (30 Dec 2026):
  - The narration must open with the hook. A revision that drops it gets the hook put back, and a text that doesn't open with it fails.
  - Scene 1 shows the main person.
  - People are never excused or rewarded for wrongdoing. An adaptation swaps an unpunished wrong act (animals stealing food) for a harmless one with the same moral.
  - Every person who appears gets a profile with a fixed look. Missing ones are added automatically after the outline and after the scenes.
  - A scene never crosses a paragraph or a time jump ("अगली रात", "कुछ दिन बाद").
  - The critic traces objects, places and knowledge scene by scene, and always lists the three weakest points, which go into the revision.
- **Outside datasets** (checked 30 Dec 2026). None were good enough to import:
  - **BHAAV** (CC BY 4.0) is 20,304 emotion-labelled sentences, not whole stories.
  - **Simple-Stories-Hindi** (MIT) and TinyStories-Hindi are translated simple stories made to train small models (the translated Hindi the Studio avoids), and are 6.7 GB.

## Durations

The presets are 30 s, 45 s, 60 s, 90 s, 2 min and 3 min, or a custom length of 15–600 s.

- **Word budget:** about seconds × wpm ÷ 60. The default speed is 135 words a minute, and it's a setting (80–200).
- **Accepted range:** 80% to 110% of the target. The writer is told not to pad.
- **Scenes:** about one every 7 seconds, between 4 and 24.

## Categories, templates, structures

- **20 built-in categories.** These cover moral, inspirational, emotional, horror, mystery, thriller, psychological, motivational, friendship, family, love, children, Panchatantra-style, Akbar-Birbal-style, mythological fiction, historical fiction, animal, life lessons, social awareness and crime fiction. Each one has a Hindi name, a default structure and template, a tone, and rules for the writer.
- **6 structures:**
  - Hook → Setup → Conflict → Climax → Resolution
  - Mystery → Investigation → Revelation → Ending
  - Problem → Struggle → Discovery → Transformation
  - Emotional Setup → Conflict → Emotional Peak → Resolution
  - Suspense → Escalation → Twist → Payoff
  - Question → Story → Explanation → Lesson
- **7 built-in templates:** moral, horror, mystery, emotional, motivational, fable (Panchatantra style) and wit (Akbar–Birbal style).

The built-ins are copied into the database the first time the Studio opens and are never overwritten after that. You can add or edit categories and templates (with beats) in **Categories & templates**, with no code changes. A built-in, or anything a story uses, is hidden rather than deleted.

## Settings (Story Studio → Studio settings)

These are stored in `AISettings.studio`:

| Setting | Default | Notes |
|---|---|---|
| Quality bar | 85 | 50–100 |
| Automatic revisions | 3 | 0–3 |
| Narration speed | 135 wpm | 80–200 |
| AI per stage | Automatic | Stages: concept + outline, writing, critic, language check, revision, scenes. Each can be "Automatic" or a provider, with an optional model for that stage only, and whether to fall back to the other AIs. |

**Automatic** uses Settings → AI providers. Writing uses the **Script AI** order. The critic and language check use the **Script check** order, with the AI that wrote the story last, so a different AI reviews the writer.

## Send to video

This needs a finished story whose scenes are up to date. You pick a story channel profile, and the app then:

1. Creates a normal `Story` and `Video` from the Studio story (its scenes become the video's scene narration and picture prompts).
2. Queues a job the same way a resumed video is queued.

The worker therefore skips script writing and goes straight to pictures, voice, captions, render and approval with that profile. If the story's language and the profile's narration language differ, it asks first.

## Exports

- **JSON:** the structured shape (title, category, language, duration, premise, characters, structure beats, script, quality, scenes with image prompts).
- **TXT:** the script and the scenes.
- **CSV:** one row per scene, saved with a byte-order mark so Excel shows Hindi correctly. Formula-like cells are made safe.

There is also **Copy script**, and **Copy all prompts** in the Image prompts section.

## Token use

Studio AI calls are labelled `Story Studio …`. They show as **Story Studio** in the AI Usage tab, are counted on each story (calls and tokens), and are saved in `AiUsage` with `studioId`.

## Database changes (backward compatible; nothing existing is changed)

| New collection | Model file | Holds |
|---|---|---|
| `studiostories` | `StudioStory.js` | The Studio stories (separate from the `stories` of made videos) |
| `storycategories` | `StoryCategory.js` | Categories |
| `storytemplates` | `StoryTemplate.js` | Templates with beats |
| `storyvalidations` | `StoryValidation.js` | Every check: critic, language and app checks, with the score |
| `storygenerationhistories` | `StoryGenerationHistory.js` | Every AI step (stage, AI, ok or error, time); kept 180 days |

These fields were added to existing collections:

- `AISettings.studio`
- `AiUsage.studioId`
- `StudioStory.lastWriter`

## API (`/api/studio`, login required)

| Method and path | What it does |
|---|---|
| `GET /options` | Categories, templates, structures, languages, styles, endings, durations, settings, providers and profiles |
| `PUT /settings` | Saves the Studio settings |
| `POST /categories`, `PUT /categories/:key`, `DELETE /categories/:key` | Add, edit, or hide/delete a category |
| `POST /templates`, `PUT /templates/:key`, `DELETE /templates/:key` | Add, edit, or hide/delete a template |
| `GET /stories?q=&category=&status=&library=1` | Lists stories |
| `POST /stories` | Generates stories (`count` 1–5) |
| `GET /stories/:id`, `PUT /stories/:id`, `DELETE /stories/:id` | Opens, edits or deletes a story |
| `POST /stories/:id/retry {stage?}` | Runs a stage again |
| `POST /stories/:id/action {action, …}` | One of `rewrite-paragraph`, `improve-hook`, `change-ending`, `shorten`, `expand`, `regenerate-scene`, `check`, `rebuild-scenes` |
| `GET /stories/:id/export?format=json\|txt\|csv` | Downloads an export |
| `POST /stories/:id/send {seriesId, force?}` | Sends the story to video |

## Files

**New:**
- `server/src/services/storyStudio/` (`catalog.js`, `durations.js`, `schemas.js`, `hindiChecks.js`, `prompts.js`, `engine.js`, `seed.js`, `settings.js`, `exporter.js`, `sendToVideo.js`)
- `server/src/routes/studioRoutes.js`
- The five models listed above
- `client/src/StoryStudio.jsx`
- `server/test/storyStudio.test.js`
- This file

**Changed:**
- `server/src/app.js` (the route)
- `services/ai/index.js` (`getStageProvider`)
- `services/ai/aiEvents.js` (`studioScope`)
- `services/ai/tokenUsage.js` and `usageLog.js` (studio usage)
- `utils/skillTokens.js` (output limits for Studio answers)
- `workers/worker.js` (a video job's log ignores Studio progress lines)
- `models/AISettings.js`, `models/AiUsage.js`
- `client/src/App.jsx` (the tab), `client/src/styles.css`

## Tests

`npm test` in `server`. `test/storyStudio.test.js` covers:

- durations and the word budget;
- the Hindi checks (Devanagari and Unicode);
- the JSON schemas, and malformed AI answers with the retry;
- the full pipeline with a fake AI: revisions until it passes, the 3-revision limit, keeping the best version, a failing AI and Retry;
- the AI edits and manual edits;
- scene splitting and character looks;
- the score;
- the exports;
- Send to video, including the language check.

## Limitations

- Scores and the language check come from AI and can be wrong. The app's own checks catch formatting problems, not grammar.
- Stories are made one at a time per server process. If both the PC and the server run, each makes the stories you started on it.
- Not done yet:
  - similarity and duplicate warnings, and reusable characters across stories (phase 2; the concept stage already avoids the last 15 premises);
  - library imports, outside datasets and the factual-story mode (phase 3).
