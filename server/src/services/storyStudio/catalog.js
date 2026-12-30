// Hindi Story Studio (30 Dec 2026): the built-in story categories, narrative structures and
// templates. They are copied into the database the first time the Studio is opened
// (see seed.js), where they can be edited; a built-in is never overwritten after that.

// Narrative structures: the order of beats a story follows. Each beat has a short label and
// guidance for the writer. A template may use one of these or list its own beats.
export const STRUCTURES = [
  {key: 'classic', name: 'Hook → Setup → Conflict → Climax → Resolution', beats: [
    ['hook', 'Hook', 'one line that makes the viewer need to know what happens'],
    ['setup', 'Setup', 'who, where and what they want, with one concrete detail'],
    ['conflict', 'Conflict', 'what stands in the way, and why it matters to them'],
    ['climax', 'Climax', 'the moment everything is decided'],
    ['resolution', 'Resolution', 'what changed, shown in one short scene']]},
  {key: 'mystery', name: 'Mystery → Investigation → Revelation → Ending', beats: [
    ['mystery', 'Mystery', 'a strange question the viewer wants answered'],
    ['investigation', 'Investigation', 'clues found one by one, each fair to the viewer'],
    ['revelation', 'Revelation', 'the answer, which the clues make sense of'],
    ['ending', 'Ending', 'what the answer means for the people in it']]},
  {key: 'transformation', name: 'Problem → Struggle → Discovery → Transformation', beats: [
    ['problem', 'Problem', 'what is wrong in their life'],
    ['struggle', 'Struggle', 'what they try, and how it fails'],
    ['discovery', 'Discovery', 'what they realise or find'],
    ['transformation', 'Transformation', 'how they are different now, shown not told']]},
  {key: 'emotional', name: 'Emotional Setup → Conflict → Emotional Peak → Resolution', beats: [
    ['emotionalSetup', 'Emotional setup', 'a person and the bond or need we will care about'],
    ['conflict', 'Conflict', 'what threatens that bond or need'],
    ['peak', 'Emotional peak', 'the moment it hurts most or means most, with a specific detail'],
    ['resolution', 'Resolution', 'how it settles, quietly']]},
  {key: 'suspense', name: 'Suspense → Escalation → Twist → Payoff', beats: [
    ['suspense', 'Suspense', 'a danger or unknown the viewer feels at once'],
    ['escalation', 'Escalation', 'it gets worse step by step'],
    ['twist', 'Twist', 'a turn the story has fairly set up (never from nowhere)'],
    ['payoff', 'Payoff', 'the final beat that pays off the suspense']]},
  {key: 'question', name: 'Question → Story → Explanation → Lesson', beats: [
    ['question', 'Question', 'a question the viewer has wondered about'],
    ['story', 'Story', 'a short story that shows the answer happening'],
    ['explanation', 'Explanation', 'why it happened, in plain words'],
    ['lesson', 'Lesson', 'what the viewer can take from it, said once']]}
];

// Templates: a ready storytelling format with its own beats (admins can add more).
export const TEMPLATES = [
  {key: 'moral', name: 'Moral story', structureKey: 'classic', beats: [
    ['hook', 'Hook', 'make the viewer curious; do not give the ending away'],
    ['character', 'Character', 'who they are, with one concrete detail'],
    ['problem', 'Problem', 'the situation they face'],
    ['wrongDecision', 'Wrong decision', 'the choice they make and why it feels right to them'],
    ['consequence', 'Consequence', 'what the choice costs them, shown in a scene'],
    ['lesson', 'Lesson', 'the truth that follows from what happened, said once and plainly']]},
  {key: 'horror', name: 'Horror story', structureKey: 'suspense', beats: [
    ['atmosphere', 'Atmosphere', 'a place and a feeling of wrongness, using sound and small details'],
    ['strangeEvent', 'Strange event', 'something that should not happen'],
    ['escalation', 'Escalation', 'it happens again, closer, worse'],
    ['reveal', 'Reveal', 'what is really going on, set up by earlier details'],
    ['finalScare', 'Final scare', 'one last image that stays with the viewer']]},
  {key: 'mystery', name: 'Mystery story', structureKey: 'mystery', beats: [
    ['question', 'Question', 'the puzzle'],
    ['clues', 'Clues', 'two or three fair clues'],
    ['suspicion', 'Suspicion', 'who or what seems guilty, and why'],
    ['investigation', 'Investigation', 'how the truth is found'],
    ['revelation', 'Revelation', 'the answer that all the clues point to']]},
  {key: 'emotional', name: 'Emotional story', structureKey: 'emotional', beats: [
    ['character', 'Character', 'a person we care about quickly'],
    ['situation', 'Emotional situation', 'what they hold dear or need'],
    ['conflict', 'Conflict', 'what puts it at risk'],
    ['sacrifice', 'Sacrifice', 'what someone gives up, shown with one specific detail'],
    ['resolution', 'Resolution', 'what it means in the end']]},
  {key: 'motivational', name: 'Motivational story', structureKey: 'transformation', beats: [
    ['struggle', 'Struggle', 'where they start and what is hard'],
    ['failure', 'Failure', 'a real failure, with what it cost'],
    ['turningPoint', 'Turning point', 'what makes them try differently'],
    ['effort', 'Effort', 'the work, shown with concrete details'],
    ['achievement', 'Achievement', 'what they reach, believable, not magic']]},
  {key: 'fable', name: 'Fable (Panchatantra style)', structureKey: 'classic', beats: [
    ['setting', 'Setting', 'the forest, river or village and its animals'],
    ['problem', 'Problem', 'a danger or need'],
    ['cleverness', 'Clever plan', 'how one character uses wit, or how pride or greed leads someone wrong'],
    ['outcome', 'Outcome', 'what happens because of it'],
    ['moral', 'Moral', 'one line of wisdom that follows from the story']]},
  {key: 'wit', name: 'Wit story (Akbar–Birbal style)', structureKey: 'question', beats: [
    ['challenge', 'Challenge', 'a tricky question, test or complaint at court or in the village'],
    ['puzzle', 'Why it is hard', 'why nobody can answer it'],
    ['answer', 'The witty answer', 'the clever solution, surprising but fair'],
    ['ending', 'Ending', 'how everyone reacts, with a light touch']]}
];

// The 20 main categories. structureKey/templateKey are only defaults; the AI may pick a
// better structure for a story when "auto" is chosen.
const C = (key, name, nameHi, structureKey, templateKey, tone, notes = '') => ({key, name, nameHi, structureKey, templateKey, tone, notes});
export const CATEGORIES = [
  C('moral', 'Moral Stories', 'नैतिक कहानियाँ', 'classic', 'moral', 'warm, thoughtful', 'The lesson must follow from what happens; never preach.'),
  C('inspirational', 'Inspirational Stories', 'प्रेरणादायक कहानियाँ', 'transformation', 'motivational', 'hopeful, uplifting'),
  C('emotional', 'Emotional Stories', 'भावनात्मक कहानियाँ', 'emotional', 'emotional', 'tender, moving'),
  C('horror', 'Horror Stories', 'डरावनी कहानियाँ', 'suspense', 'horror', 'eerie, tense', 'Fear from atmosphere and detail, not gore.'),
  C('mystery', 'Mystery Stories', 'रहस्यमयी कहानियाँ', 'mystery', 'mystery', 'curious, intriguing', 'Clues must be fair; the answer must be findable.'),
  C('thriller', 'Suspense and Thriller Stories', 'सस्पेंस और थ्रिलर कहानियाँ', 'suspense', '', 'tense, fast'),
  C('psychological', 'Psychological Stories', 'मनोवैज्ञानिक कहानियाँ', 'suspense', '', 'unsettling, inward', 'The tension is in the mind; keep it grounded and believable.'),
  C('motivational', 'Motivational Stories', 'प्रेरक कहानियाँ', 'transformation', 'motivational', 'determined, energetic'),
  C('friendship', 'Friendship Stories', 'दोस्ती की कहानियाँ', 'emotional', 'emotional', 'warm, honest'),
  C('family', 'Family Stories', 'परिवार की कहानियाँ', 'emotional', 'emotional', 'warm, real'),
  C('love', 'Love and Relationship Stories', 'प्यार और रिश्तों की कहानियाँ', 'emotional', 'emotional', 'tender, bittersweet', 'Keep it suitable for a general audience.'),
  C('children', "Children's Stories", 'बच्चों की कहानियाँ', 'classic', 'fable', 'gentle, playful', 'Simple words, no fear or violence, a kind ending.'),
  C('panchatantra', 'Panchatantra-style Stories', 'पंचतंत्र शैली की कहानियाँ', 'classic', 'fable', 'wise, simple', 'Original fables in the classic style; do not retell a known tale word for word.'),
  C('akbarBirbal', 'Akbar-Birbal-style Stories', 'अकबर-बीरबल शैली की कहानियाँ', 'question', 'wit', 'witty, light', 'Original wit stories in the classic style; invent the puzzle.'),
  C('mythological', 'Mythological Fiction', 'पौराणिक कथा (काल्पनिक)', 'classic', '', 'reverent, grand', 'Fiction inspired by myth: respectful, never presented as scripture, never mocking any faith.'),
  C('historical', 'Historical Fiction', 'ऐतिहासिक कथा (काल्पनिक)', 'classic', '', 'vivid, grounded', 'Invented people in a real period; do not invent facts about real people or present it as true.'),
  C('animal', 'Animal Stories', 'जानवरों की कहानियाँ', 'classic', 'fable', 'gentle, lively'),
  C('lifeLessons', 'Life Lessons', 'ज़िंदगी के सबक', 'classic', 'moral', 'honest, direct', 'Show the lesson through what happens; the moral is said once.'),
  C('social', 'Social Awareness Stories', 'सामाजिक जागरूकता कहानियाँ', 'question', 'moral', 'sincere, respectful', 'No stereotypes; show the issue through people, not lectures.'),
  C('crime', 'Crime Fiction', 'अपराध कथा', 'mystery', 'mystery', 'gritty, tense', 'No how-to detail for crimes; focus on people, motive and consequence.')
];

export const LANGUAGES = [
  {key: 'hi', name: 'Hindi (Devanagari)', script: 'devanagari'},
  {key: 'en', name: 'English', script: 'latin'},
  {key: 'mr', name: 'Marathi', script: 'devanagari'},
  {key: 'bn', name: 'Bengali', script: 'bengali'},
  {key: 'ta', name: 'Tamil', script: 'tamil'},
  {key: 'te', name: 'Telugu', script: 'telugu'},
  {key: 'gu', name: 'Gujarati', script: 'gujarati'},
  {key: 'pa', name: 'Punjabi', script: 'gurmukhi'},
  {key: 'ur', name: 'Urdu', script: 'arabic'}
];
export const languageName = key => LANGUAGES.find(l => l.key === key)?.name || 'Hindi (Devanagari)';

// How the Hindi should sound.
export const STYLES = {
  simple: 'simple conversational Hindi, the way a good storyteller talks to a friend: short sentences, everyday words',
  standard: 'standard, clean Hindi (शुद्ध पर सहज): correct and a little more formal, still easy to follow by ear',
  hinglish: 'natural Hindi narration where people speak the way urban Indians do, with common English words in their dialogue (phone, office, sorry), written in Devanagari'
};

export const ENDINGS = {
  auto: 'the ending that fits the story best',
  happy: 'a happy, satisfying ending',
  bittersweet: 'a bittersweet ending',
  sad: 'a sad but meaningful ending',
  twist: 'a twist ending that the story has fairly set up',
  open: 'an open ending that leaves one question with the viewer',
  lesson: 'an ending where the lesson lands clearly'
};
