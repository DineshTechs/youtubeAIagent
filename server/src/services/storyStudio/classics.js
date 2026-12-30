// Classic story library (30 Dec 2026): plots of ancient and folk stories that are in the
// public domain everywhere (Panchatantra, Jataka, Hitopadesha, Vikram-Betaal, Akbar-Birbal
// and Tenali Raman folk tales, Aesop). Each plot is summarised here in our own words, as a
// complete story spine, so the Studio can
//   - retell one in a new setting ("Adapt a classic"), with a proven, complete plot, and
//   - show the writer a complete story of the same kind as a reference for original stories.
// No published translation or modern retelling is copied.
//
// spine = the Pixar story spine: once upon a time / every day / one day / because of that /
// because of that / until finally / ever since then. Every step is filled, so the plot has a
// beginning, a cause-and-effect middle, a climax and a changed state at the end.

const S = (key, title, titleHi, source, categories, spine, moral) => ({key, title, titleHi, source, categories, spine: {onceUponATime: spine[0], everyDay: spine[1], oneDay: spine[2], becauseOfThat: spine[3], becauseOfThatAgain: spine[4], untilFinally: spine[5], everSinceThen: spine[6]}, moral});

export const CLASSICS = [
  // ---- Panchatantra ----
  S('monkeyCrocodile', 'The Monkey and the Crocodile', 'बंदर और मगरमच्छ', 'Panchatantra', ['panchatantra', 'friendship', 'animal', 'moral'], [
    'A monkey lives in a jamun tree by a river.', 'He shares sweet jamuns with a crocodile who becomes his friend, and the crocodile takes some home to his wife.',
    'The wife says a monkey who eats such sweet fruit must have a sweet heart, and demands it.', 'The crocodile invites the monkey home, carrying him on his back across the river.',
    'Midway, the crocodile admits his wife wants the monkey\'s heart.', 'The monkey calmly says he left his heart in the tree and must fetch it; back at the bank he leaps to safety.',
    'The monkey never trusts the crocodile again, and the crocodile has lost both the friend and the fruit.'], 'Presence of mind saves you in danger; a friend who would betray you is no friend.'),
  S('lionHare', 'The Lion and the Clever Hare', 'शेर और चतुर खरगोश', 'Panchatantra', ['panchatantra', 'animal', 'children', 'moral'], [
    'A cruel lion hunts the forest animals for fun.', 'The animals agree to send him one animal a day so he stops killing at random.',
    'It is the small hare\'s turn, and he walks slowly, thinking.', 'He arrives late and tells the angry lion another lion stopped him on the way and claims the forest.',
    'The furious lion demands to see this rival.', 'The hare shows him a deep well; the lion sees his own reflection, roars, and leaps in to fight it.',
    'The forest lives without fear, because the smallest animal used his head.'], 'Wit is stronger than strength.'),
  S('tortoiseGeese', 'The Tortoise and the Geese', 'बातूनी कछुआ', 'Panchatantra', ['panchatantra', 'animal', 'children', 'lifeLessons'], [
    'A talkative tortoise lives in a pond with two geese friends.', 'They talk every day by the water.',
    'A drought dries the pond, and the geese must fly to a new lake.', 'To take the tortoise along, they hold a stick in their beaks and he bites its middle, promising not to speak.',
    'Flying over a village, people laugh and point at the strange sight.', 'The tortoise cannot resist answering them, opens his mouth and falls.',
    'The geese reach the lake alone; one moment of talking cost everything.'], 'Know when to stay silent.'),
  S('blueJackal', 'The Blue Jackal', 'नीला सियार', 'Panchatantra', ['panchatantra', 'animal', 'moral', 'lifeLessons'], [
    'A hungry jackal wanders into a town.', 'Dogs chase him every day.',
    'Fleeing, he falls into a dyer\'s vat of blue dye.', 'Back in the forest, no animal recognises the blue creature, and he declares himself their king sent by the gods.',
    'He rules in luxury and drives away the other jackals so no one knows his secret.', 'One night jackals howl in the distance and, without thinking, he howls back; the animals see what he is.',
    'He is chased out of the forest; the disguise could not hide who he was.'], 'You cannot hide your true nature for long.'),
  S('brahminGoat', 'The Brahmin and the Three Tricksters', 'ब्राह्मण और तीन ठग', 'Panchatantra', ['panchatantra', 'lifeLessons', 'moral'], [
    'A poor Brahmin receives a fat goat as a gift.', 'He carries it home on his shoulders.',
    'Three tricksters plan to steal it without a fight.', 'One by one, at different spots on the road, each asks why he is carrying a dog.',
    'Hearing it three times, the Brahmin begins to doubt his own eyes.', 'Thinking the goat must be a demon that changes shape, he drops it and runs.',
    'The tricksters feast; the Brahmin lost his goat to words alone.'], 'Do not let repeated lies make you doubt what you know.'),
  S('lionMakers', 'The Lion Makers', 'शेर बनाने वाले', 'Panchatantra', ['panchatantra', 'moral', 'lifeLessons'], [
    'Four friends set out to earn their fortune: three are very learned, one has only common sense.', 'The learned three look down on the sensible one.',
    'In a forest they find the bones of a dead lion.', 'The learned ones decide to show off their knowledge: one joins the bones, one adds flesh and skin.',
    'The sensible friend warns that the third must not give it life, but they mock him; he climbs a tree.', 'The lion comes alive and kills the three scholars.',
    'Only the friend with common sense walks home.'], 'Knowledge without good sense is dangerous.'),
  S('mongoose', 'The Loyal Mongoose', 'वफ़ादार नेवला', 'Panchatantra', ['panchatantra', 'emotional', 'family', 'lifeLessons'], [
    'A woman raises a pet mongoose alongside her baby son.', 'She trusts it, but a little doubt stays in her heart.',
    'She goes to fetch water, leaving the baby asleep.', 'A cobra slides towards the cradle; the mongoose fights and kills it.',
    'The mongoose runs to meet her, its mouth covered in blood.', 'Thinking it has killed her baby, she throws her heavy pot on it, then runs in to find the baby safe and the dead snake.',
    'She weeps over the friend she killed in haste, and never forgets it.'], 'Do not act in haste; find out before you judge.'),
  S('crowsSerpent', 'The Crows and the Serpent', 'कौआ और साँप', 'Panchatantra', ['panchatantra', 'animal', 'children'], [
    'A pair of crows nests in a tall tree.', 'Every season a black snake climbs up and eats their eggs.',
    'Heartbroken, they ask a wise jackal for help.', 'He tells them to steal something precious and drop it near the snake\'s hole.',
    'The crow snatches a princess\'s necklace while she bathes; the guards chase it to the tree.', 'The crow drops it into the snake\'s hole; the guards dig, find the snake and kill it, and take the necklace.',
    'The crows raise their chicks in peace.'], 'Cleverness can defeat what strength cannot.'),
  S('heronCrab', 'The Heron and the Crab', 'बगुला और केकड़ा', 'Panchatantra', ['panchatantra', 'animal', 'moral'], [
    'An old heron can no longer catch fish easily.', 'He stands by the pond looking sad.',
    'He tells the fish a drought will dry the pond and offers to carry them to a big lake.', 'Each day he carries a fish away and eats it on a rock.',
    'The crab asks for its turn and, high in the air, sees the pile of fish bones.', 'The crab grips the heron\'s neck with its claws and does not let go until the heron is dead.',
    'The crab returns and tells the fish the truth; the deceiver was caught by his own trick.'], 'Those who deceive are undone in the end.'),
  S('elephantsMice', 'The Elephants and the Mice', 'हाथी और चूहे', 'Panchatantra', ['panchatantra', 'animal', 'friendship', 'children'], [
    'A colony of mice lives near a path to a lake.', 'A herd of elephants walks through every day, crushing many mice.',
    'The mouse king asks the elephant king to use another path.', 'The elephant king kindly agrees and changes the path.',
    'Later, hunters trap the elephants in strong nets.', 'The elephant king remembers the mice; they come in hundreds and gnaw through the nets.',
    'The elephants walk free, and the two kings stay friends.'], 'Kindness to the small is never wasted.'),
  S('brahminDream', 'The Brahmin\'s Dream', 'ब्राह्मण का सपना', 'Panchatantra', ['panchatantra', 'lifeLessons', 'children'], [
    'A poor man saves a pot of flour from the alms he receives.', 'Each night he hangs it above his bed and looks at it.',
    'One night he dreams of selling the flour to buy goats.', 'In his dream the goats become cows, the cows a house, and then he has a wife and son.',
    'In his dream his son misbehaves and he kicks out to scold him.', 'His foot strikes the pot; the flour spills over him.',
    'He wakes covered in flour with nothing; dreams without work stay dreams.'], 'Do not count your chickens before they hatch.'),
  S('donkeySinger', 'The Singing Donkey', 'गाने वाला गधा', 'Panchatantra', ['panchatantra', 'animal', 'children'], [
    'A donkey and a jackal steal cucumbers from a field at night.', 'They eat quietly every night.',
    'One moonlit night the full donkey wants to sing.', 'The jackal warns him the farmer will wake, but the donkey insists his song is beautiful.',
    'The jackal hides outside; the donkey brays loudly.', 'The farmer wakes and beats the donkey.',
    'The donkey learns, sore and hungry, that every thing has its time.'], 'There is a right time for everything.'),
  S('catJudge', 'The Cat Judge', 'बिल्ली का न्याय', 'Panchatantra', ['panchatantra', 'animal', 'lifeLessons'], [
    'A partridge leaves its burrow for a few days.', 'A hare moves in and makes it home.',
    'The partridge returns and they quarrel over who owns it.', 'They take their case to a cat known for being holy and wise.',
    'The cat says it is old and hard of hearing, and asks them to come close.', 'When they lean in, the cat catches and eats them both.',
    'The burrow stands empty; the dispute was lost to a cunning judge.'], 'Do not take your quarrel to someone who gains from it.'),
  // ---- Jataka ----
  S('monkeyBridge', 'The Monkey King\'s Bridge', 'वानरराज का पुल', 'Jataka', ['inspirational', 'emotional', 'animal', 'moral'], [
    'A monkey king leads eighty thousand monkeys in a mango tree by a river.', 'They eat the sweet mangoes every day.',
    'A king\'s archers surround the tree to kill them.', 'The monkey king leaps across the river and ties a vine to a tree, but it is too short.',
    'He holds the vine with his feet and the branch with his hands, making his body the bridge.', 'Every monkey crosses over his back; the last one jumps hard and breaks his back.',
    'The human king, moved, cares for him; he dies teaching that a leader serves his people.'], 'A true leader puts his people first.'),
  S('hareMoon', 'The Hare in the Moon', 'चाँद का खरगोश', 'Jataka', ['inspirational', 'emotional', 'animal', 'children'], [
    'A hare lives with a monkey, a jackal and an otter, and teaches them to be generous.', 'Each day they talk of giving.',
    'A hungry old traveller comes, and each friend brings him food: fish, meat, fruit.', 'The hare has only grass, which a man cannot eat.',
    'He asks the traveller to light a fire and leaps in to offer himself as food.', 'The fire does not burn him; the traveller is a god who was testing them.',
    'The god draws the hare on the moon, so everyone remembers his gift.'], 'True generosity gives what one has, even oneself.'),
  S('goldenSwan', 'The Golden Swan', 'सुनहरा हंस', 'Jataka', ['moral', 'family', 'lifeLessons'], [
    'A poor widow and her daughters struggle after the father dies.', 'Every day is hard.',
    'The father, reborn as a swan with golden feathers, visits them.', 'He gives them one golden feather each time, and they live well.',
    'The mother grows greedy and fears he may stop coming.', 'She grabs him and plucks all his feathers; plucked against his will, they turn ordinary.',
    'The swan flies away and never returns; greed lost them everything.'], 'Greed destroys what generosity gives.'),
  S('banyanDeer', 'The Banyan Deer', 'बरगद का हिरण', 'Jataka', ['emotional', 'inspirational', 'animal'], [
    'A king hunts deer in his park every day.', 'The deer agree that one deer will come to the cook each day by lot.',
    'The lot falls on a pregnant doe.', 'She begs to wait until her fawn is born; her own leader refuses.',
    'The Banyan Deer king goes to the cook to die in her place.', 'The human king, moved, spares him, and the deer king asks him to spare all creatures.',
    'The king forbids hunting in his land.'], 'Compassion can change even the powerful.'),
  S('quailsNet', 'The Quails and the Net', 'बटेर और जाल', 'Jataka', ['friendship', 'animal', 'moral', 'children'], [
    'A flock of quails lives in a forest.', 'A hunter catches some of them every day with his net.',
    'Their wise leader tells them: when the net falls, all push their heads up together and fly.', 'They do it and fly away with the whole net, every day.',
    'One day two quails quarrel over who pushes harder, and the flock stops working together.', 'The hunter\'s net falls and the quarrelling flock is caught.',
    'Only those who left with the wise leader stay free.'], 'Unity is strength; quarrels bring ruin.'),
  // ---- Hitopadesha ----
  S('tigerBangle', 'The Old Tiger and the Gold Bangle', 'बूढ़ा बाघ और सोने का कंगन', 'Hitopadesha', ['moral', 'lifeLessons'], [
    'An old tiger sits by a lake holding a gold bangle.', 'He calls to travellers that he wants to give it away for his sins.',
    'A greedy traveller is tempted.', 'The tiger says he is now holy and harmless, and quotes scriptures.',
    'The traveller steps into the mud of the lake to reach him.', 'He gets stuck, and the tiger catches him.',
    'The bangle stays on the bank; greed made him trust a tiger.'], 'Greed blinds us to danger.'),
  S('jackalDeerCrow', 'The Deer, the Crow and the False Friend', 'हिरण, कौआ और झूठा दोस्त', 'Hitopadesha', ['friendship', 'animal', 'moral'], [
    'A deer and a crow are old friends.', 'A jackal befriends the deer, planning to eat him.',
    'The jackal leads the deer to a farmer\'s field, where he is caught in a trap.', 'The jackal waits nearby for the farmer to kill the deer.',
    'The crow tells the deer to lie still and pretend to be dead.', 'The farmer frees the "dead" deer; the deer leaps up and runs; the farmer\'s stick hits the jackal.',
    'The deer knows now which friend was true.'], 'Know your true friends.'),
  // ---- Vikram-Betaal ----
  S('swappedHeads', 'The Swapped Heads', 'बदले हुए सिर', 'Vikram-Betaal', ['mystery', 'psychological'], [
    'A newly married woman travels with her husband and her brother.', 'They stop at a temple of the goddess.',
    'Inside, the husband, then the brother, cut off their heads in a strange trance.', 'The woman prays, and the goddess lets her bring them back by joining heads to bodies.',
    'In her panic she joins her husband\'s head to her brother\'s body, and her brother\'s head to her husband\'s.', 'Betaal asks King Vikram: who is now her husband? Vikram answers: the one with the husband\'s head, for the head rules the body.',
    'Betaal, pleased with the answer, flies back to his tree.'], 'Identity lives in the mind.'),
  // ---- Akbar-Birbal (folk) ----
  S('countingCrows', 'Counting the Crows', 'कौवों की गिनती', 'Akbar-Birbal', ['akbarBirbal', 'children'], [
    'Emperor Akbar loves testing Birbal\'s wit.', 'Every day he asks a new riddle at court.',
    'He asks: how many crows are there in the city?', 'Birbal names an exact large number at once.',
    'Akbar asks: what if there are more or fewer?', 'Birbal says more means some relatives are visiting; fewer means some have gone to visit theirs.',
    'Akbar laughs; the impossible question met an answer no one can disprove.'], 'Wit turns an impossible question into a smile.'),
  S('khichdi', 'Birbal\'s Khichdi', 'बीरबल की खिचड़ी', 'Akbar-Birbal', ['akbarBirbal', 'moral', 'social'], [
    'Akbar offers a reward to anyone who stands all night in a freezing lake.', 'A poor man needs the money badly.',
    'He stands in the cold lake all night, looking at a lamp far away on the palace wall.', 'Akbar refuses the reward: the lamp\'s warmth must have helped him.',
    'Birbal does not come to court; he says he is cooking khichdi.', 'Akbar finds the pot hung high above a small fire and asks how it can cook; Birbal asks how a far lamp could warm a man.',
    'Akbar sees his injustice and gives the poor man his reward.'], 'Justice must be fair to the poor.'),
  S('magicSticks', 'The Magic Sticks', 'जादुई छड़ियाँ', 'Akbar-Birbal', ['akbarBirbal', 'mystery', 'crime'], [
    'A merchant\'s money is stolen by one of his servants.', 'He cannot tell which one it was.',
    'Birbal gives each servant a stick of the same length.', 'He says the thief\'s stick will grow a finger longer by morning.',
    'At night, the guilty servant cuts a finger\'s length off his stick to hide it.', 'In the morning Birbal sees the one shorter stick.',
    'The thief confesses; his own fear gave him away.'], 'A guilty conscience reveals itself.'),
  S('shorterLine', 'Make the Line Shorter', 'छोटी लकीर', 'Akbar-Birbal', ['akbarBirbal', 'lifeLessons', 'motivational'], [
    'Akbar draws a line on the floor of the court.', 'His courtiers love to seem wise.',
    'He challenges them to make the line shorter without touching it.', 'No one can do it; some say it is impossible.',
    'Birbal steps up with chalk.', 'He draws a longer line beside it, and the first one now looks short.',
    'Akbar smiles; you grow by improving yourself, not by cutting others down.'], 'Grow yourself instead of reducing others.'),
  S('mangoTree', 'Whose Mango Tree?', 'आम का पेड़ किसका?', 'Akbar-Birbal', ['akbarBirbal', 'mystery'], [
    'Two neighbours both claim a mango tree full of fruit.', 'Each has a story, and no one saw who planted it.',
    'Birbal tells them to come back tomorrow.', 'That night he sends messengers to each saying thieves are stealing mangoes.',
    'One shrugs and keeps sleeping; the other runs out in the dark to save his tree.', 'Birbal reports this to the court.',
    'The tree goes to the one who cared for it.'], 'The true owner cares the most.'),
  // ---- Tenali Raman (folk) ----
  S('tenaliThieves', 'Tenali and the Thieves', 'तेनाली और चोर', 'Tenali Raman', ['children', 'mystery', 'crime'], [
    'A dry summer leaves Tenali Raman\'s garden thirsty.', 'Thieves have been robbing houses in the town.',
    'Tenali sees thieves hiding near his house.', 'Loudly, he tells his wife he has hidden their jewels in the well.',
    'All night, the thieves draw bucket after bucket from the well, pouring the water on the garden to empty it.', 'At dawn they find only stones, and Tenali thanks them for watering his garden.',
    'The thieves run away; the garden is green.'], 'A sharp mind turns trouble into help.'),
  // ---- Aesop ----
  S('boyWolf', 'The Boy Who Cried Wolf', 'झूठा चरवाहा', 'Aesop', ['moral', 'children', 'lifeLessons'], [
    'A shepherd boy watches sheep near a village.', 'He is bored every day.',
    'For fun he shouts "Wolf!" and the villagers rush up the hill.', 'He laughs at them, and does it again a few days later.',
    'Then a real wolf comes.', 'He shouts and shouts, but no one comes this time.',
    'The flock is lost; no one believes a liar even when he tells the truth.'], 'A liar is not believed even when telling the truth.'),
  S('antGrasshopper', 'The Ant and the Grasshopper', 'चींटी और टिड्डा', 'Aesop', ['motivational', 'lifeLessons', 'children'], [
    'An ant and a grasshopper live in the same field.', 'All summer the ant stores food while the grasshopper sings.',
    'The grasshopper laughs at the ant for working in fine weather.', 'Winter comes and the fields are bare.',
    'The hungry grasshopper begs the ant for food.', 'The ant shares a little but tells him the winter always comes.',
    'The next summer the grasshopper works too.'], 'Prepare today for tomorrow.'),
  S('goldenEggs', 'The Goose That Laid Golden Eggs', 'सोने का अंडा', 'Aesop', ['moral', 'lifeLessons'], [
    'A poor farmer finds his goose has laid a golden egg.', 'Every day it lays one more, and he grows rich.',
    'He grows impatient to have all the gold at once.', 'He decides the goose must be full of gold inside.',
    'He cuts the goose open.', 'There is no gold inside, and the goose is dead.',
    'He has no more eggs; greed killed his fortune.'], 'Greed loses everything.'),
  S('lionMouse', 'The Lion and the Mouse', 'शेर और चूहा', 'Aesop', ['friendship', 'animal', 'children'], [
    'A lion sleeps in the forest.', 'A little mouse runs over him and wakes him.',
    'The lion catches the mouse to eat it.', 'The mouse begs to be let go, promising to help one day; the lion laughs and lets it go.',
    'Later, the lion is caught in a hunter\'s net.', 'The mouse hears his roar and gnaws the ropes until he is free.',
    'The lion and the mouse are friends; no kindness is too small.'], 'No act of kindness is wasted.'),
  S('twoFriendsBear', 'Two Friends and the Bear', 'दो दोस्त और भालू', 'Aesop', ['friendship', 'lifeLessons'], [
    'Two friends travel through a forest, promising to stand by each other.', 'They walk and talk all day.',
    'A bear appears.', 'One friend climbs a tree alone, leaving the other.',
    'The other lies down and holds his breath; the bear sniffs his ear and walks away.', 'The friend in the tree asks what the bear whispered.',
    '"Never trust a friend who leaves you in danger," says the other, and walks on alone.'], 'A friend in need is a friend indeed.'),
  S('foxGrapes', 'The Fox and the Grapes', 'खट्टे अंगूर', 'Aesop', ['lifeLessons', 'psychological', 'children'], [
    'A hungry fox finds grapes hanging high on a vine.', 'He has not eaten all day.',
    'He jumps to reach them and misses.', 'He jumps again and again, higher each time.',
    'Tired and still hungry, he gives up.', 'Walking away, he says the grapes were sour anyway.',
    'He tells himself he never wanted them; the lie protects his pride, not his hunger.'], 'We often belittle what we cannot have.'),
  S('thirstyCrow', 'The Thirsty Crow', 'प्यासा कौआ', 'Aesop', ['motivational', 'children', 'inspirational'], [
    'A thirsty crow flies over dry land on a hot day.', 'Every pond has dried up.',
    'He finds a pot with a little water at the bottom.', 'His beak cannot reach it.',
    'He sees pebbles nearby and drops them in, one by one.', 'The water rises to the top and he drinks.',
    'He flies on; patience and thinking found a way.'], 'Where there is a will, there is a way.')
];

export const CLASSIC_SOURCES = [...new Set(CLASSICS.map(c => c.source))];
export const classicByKey = key => CLASSICS.find(c => c.key === key) || null;
export const classicsFor = categoryKey => CLASSICS.filter(c => c.categories.includes(categoryKey));
// A reference for an original story: a classic of the same kind (it shows what a complete
// story of that kind looks like), chosen by the story id so it varies between stories.
export function referenceClassic(categoryKey, seed = '') {
  const list = classicsFor(categoryKey);
  if (!list.length) return null;
  let h = 0; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}
