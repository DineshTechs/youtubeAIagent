// Example scripts for the script writer (28 Dec 2026). Examples teach tone far better than
// rules: these two are original, written for this channel's style (life's harsh truths, spoken
// Hindi). Each shows a curious hook, a mistake that causes the turning point, a contrast
// person, the human "why", a consequence, one plain lesson and one practical action, with at
// most two numbers. The writer copies the tone and shape, never the story, names or lines.
// (The channel's subscribe line is added by the app after the last scene.)
export const HINDI_STORY_EXAMPLES = [
  {
    hook: 'दफ़्तर में सबसे अच्छा, घर में सबसे बुरा पिता।',
    scenes: [
      'दफ़्तर में सबसे अच्छा, घर में सबसे बुरा पिता।',
      'सुरेश कभी किसी को मना नहीं करता था; कोई देर तक रुकने को कहे या अपना काम थमा दे, वह मुस्कुराकर हाँ कह देता।',
      'उसे डर था कि मना करेगा तो लोग उसे बुरा समझेंगे, और यही डर उसे हर शाम दफ़्तर में रोक लेता था।',
      'उसी दफ़्तर में विकास भी था, जो विनम्रता से कह देता, "आज नहीं, आज बेटी का जन्मदिन है", और समय पर घर चला जाता।',
      'फिर बेटी के स्कूल का सालाना कार्यक्रम आया; बेटी ने स्टेज से पापा को ढूँढा, पर उनकी कुर्सी खाली थी, क्योंकि बॉस ने एक और रिपोर्ट थमा दी थी।',
      'घर पहुँचा तो बेटी ने बस इतना पूछा, "पापा, आपके दफ़्तर वाले मुझसे ज़्यादा ज़रूरी हैं?" और चुपचाप सो गई।',
      'उस साल प्रमोशन भी विकास को मिला, क्योंकि बॉस को हर बात मानने वाला नहीं, अपनी बात रखने वाला आदमी चाहिए था।',
      'कड़वा सच यह है: जो हर किसी को हाँ कहता है, वह अपनों को ना कहता है।',
      'आज से हर दिन एक ऐसी हाँ पहचानिए जो सिर्फ़ डर से निकलती है, और उसे प्यार से ना कहना सीखिए।'
    ]
  },
  {
    hook: 'शादी में सबसे ज़्यादा तारीफ़, फिर बिक गया घर।',
    scenes: [
      'शादी में सबसे ज़्यादा तारीफ़, फिर बिक गया घर।',
      'रमेश जी ने बेटी की शादी में कोई कमी नहीं छोड़ी: बड़ा हॉल, महँगा खाना, और हर मेहमान के लिए तोहफ़ा।',
      'पैसे कम पड़े तो उन्होंने बैंक से कर्ज़ ले लिया, क्योंकि उन्हें डर था कि रिश्तेदार कहेंगे, "रमेश ने बेटी की शादी सस्ते में निपटा दी।"',
      'उनके छोटे भाई ने अपनी बेटी की शादी सादगी से की, और बचा पैसा बेटी के नाम जमा कर दिया; लोगों ने उस पर खूब बातें बनाईं।',
      'शादी के बाद हर महीने की किश्त रमेश जी की आधी तनख़्वाह खा जाने लगी, और घर का राशन भी गिनकर आने लगा।',
      'जिन मेहमानों ने शादी में तारीफ़ों के पुल बाँधे थे, उनमें से एक भी मुश्किल में हाल पूछने नहीं आया।',
      'किश्तें टूटती गईं, ब्याज़ बढ़ता गया, और आख़िर में रमेश जी को अपना पुश्तैनी घर बेचना पड़ा।',
      'कड़वा सच यह है: दिखावा एक दिन का होता है, लेकिन उसका कर्ज़ सालों तक चुकाना पड़ता है।',
      'अगली बार कोई बड़ा खर्च करने से पहले खुद से पूछिए, "यह मैं अपने लिए कर रहा हूँ, या लोगों के लिए?"'
    ]
  }
];

// For the script writer: examples only where they fit (Hindi story channels).
export function exampleDirective(profile = {}) {
  const lang = String(profile.language || '').toLowerCase();
  if (!/hindi|हिन्दी|हिंदी/.test(lang)) return '';
  if (profile.useStoryExamples === false || profile?.content?.videoStyle === 'facts') return '';
  const blocks = HINDI_STORY_EXAMPLES.map((e, i) => `EXAMPLE ${i + 1}:\n${e.scenes.map((s, n) => `${n + 1}. ${s}`).join('\n')}`).join('\n\n');
  return `STYLE EXAMPLES — two scripts in the tone this channel wants: everyday spoken Hindi, every scene a full spoken sentence, a hook that makes you curious, a mistake that causes what happens, the human reason, a consequence, one plain lesson and one practical action. Copy the TONE and SHAPE only; never reuse their stories, names, situations or lines.\n${blocks}`;
}
