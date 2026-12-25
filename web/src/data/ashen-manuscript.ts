import type { Chapter, Part, SceneStatus } from '@/utils/types'
import { countWords, toHtml } from '@/utils/text'

type SceneSeed = [
  title: string,
  place: string,
  who: string[],
  when: string,
  paragraphs: string[],
]

/**
 * Finished chapters carry a real opening plus the word count of the full
 * scene. Chapter 31, the one being written, is complete and counted live.
 */
function chapter(
  no: number,
  title: string,
  words: number,
  summary: string,
  scenes: SceneSeed[],
  status: SceneStatus = 'done',
): Chapter {
  const share = scenes.length ? Math.floor(words / scenes.length) : 0
  return {
    id: `c${no}`,
    title,
    summary,
    goal: 2400,
    scenes: scenes.map(([sceneTitle, place, who, when, paragraphs], i) => ({
      id: `c${no}s${i + 1}`,
      title: sceneTitle,
      place,
      who,
      when,
      html: toHtml(paragraphs),
      words:
        status === 'done'
          ? i === scenes.length - 1
            ? words - share * (scenes.length - 1)
            : share
          : countWords(paragraphs.join(' ')),
      status:
        status !== 'done'
          ? paragraphs.length
            ? 'drafting'
            : 'outline'
          : 'done',
    })),
  }
}

const partOne: Chapter[] = [
  chapter(
    1,
    'The Map Room',
    2410,
    'Nine days after the King dies, Emily receives her brother’s journal without her brother.',
    [
      [
        'Nine days',
        'Harrowgate',
        ['emily'],
        'Spring 1042, day 1',
        [
          'The King had been dead nine days when the parcel came, and nobody in the map room had yet been told to stop drawing his borders.',
          'Emily Carter inked the north road in the same brown her father had used. It was the only colour that did not fade toward anything. Around her the other copyists bent to their tables, and the pens went on, and the bells went on, and she thought that grief in a great house must be a matter of keeping still until somebody told you where to stand.',
        ],
      ],
      [
        'The parcel',
        'Harrowgate',
        ['emily', 'tobin'],
        'Spring 1042, day 1',
        [
          'The boy who brought it would not give his name. He put the parcel on her table, on top of a wet coastline, and was gone before the ink had finished spreading.',
          'It was Daniel’s journal. She knew it by the burn on the cover. She sat with it shut in front of her for the length of a bell, because Daniel would have come himself. If he could have come, he would have come himself.',
        ],
      ],
    ],
  ),
  chapter(
    2,
    'A Letter Without a Hand',
    2180,
    'The journal’s last entry is not in Daniel’s writing. Emily decides to go north.',
    [
      [
        'The last entry',
        'Harrowgate',
        ['emily'],
        'Spring 1042, day 1',
        [
          'Daniel wrote the way he walked, leaning forward. Every line in the journal climbed toward the corner of its page as if it meant to leave.',
          'The last entry was level. She read it four times before she understood that this was what frightened her.',
        ],
      ],
    ],
  ),
  chapter(
    3,
    'The Long Ford',
    2560,
    'Emily travels with a carter’s family and admits how little of the world she has seen outside her own maps.',
    [
      [
        'Carter’s fire',
        'The Long Ford',
        ['emily', 'tobin'],
        'Spring 1042, day 4',
        [
          'Emily had never seen the sea. She had drawn it eleven times, and been praised for it, and she did not mention this to the carter’s children when they asked what it was like.',
          '“Big,” she said. “Blue at the edges.”',
          'It was six days by road from Harrowgate to Saltmere, the carter told her, and four of them were mud. Blackwood was nearer. Nobody went to Blackwood.',
        ],
      ],
      [
        'Crossing',
        'The Long Ford',
        ['emily', 'tobin'],
        'Spring 1042, day 5',
        [
          'They crossed at first light with the oxen blindfolded. Tobin Reed walked in front with a pole, calling the depth, and Emily wrote down each number because it settled her stomach to have something to be accurate about.',
        ],
      ],
    ],
  ),
  chapter(
    4,
    'Blackwood',
    2740,
    'Emily reaches Blackwood Castle and meets Marcus Vane, who tells her Daniel was never there.',
    [
      [
        'The gate',
        'Blackwood Castle',
        ['emily', 'fenn'],
        'Spring 1042, day 7',
        [
          'Blackwood Castle did not loom. It leaned, like a man at the end of a shift, over a village that had stopped looking up at it. Half the roof was sky. Grass had taken the outer wall and was starting on the inner one.',
          'The gatekeeper let her stand in the rain while he considered her boots.',
        ],
      ],
      [
        'The captain',
        'Blackwood Castle',
        ['emily', 'marcus'],
        'Spring 1042, day 7',
        [
          'Marcus Vane had grey eyes and a coat that had been mended by somebody who loved him, a long time ago. He offered her a chair. He did not offer her his name until she asked for it.',
          '“Your brother was never here,” he said. He said it kindly. It was the kindness she wrote down that night, under the date, because it was the only part of the sentence that did not fit.',
        ],
      ],
    ],
  ),
  chapter(
    5,
    'The Gatekeeper’s Supper',
    2090,
    'Old Fenn feeds Emily and lets slip that three people have slept in the east tower since winter.',
    [
      [
        'Onions',
        'Blackwood Castle',
        ['emily', 'fenn'],
        'Spring 1042, day 7',
        [
          'Fenn cooked the way other men kept watch. He stood over the pan and dared it to try something.',
          '“Three plates,” he said, and then looked at the shelf, and at her, and put one of them back.',
        ],
      ],
    ],
  ),
  chapter(
    6,
    'Rooms Nobody Swept',
    2230,
    'Searching the east tower, Emily finds her brother’s chalk marks and learns to read the tunnels under the castle.',
    [
      [
        'Chalk',
        'Blackwood Castle',
        ['emily'],
        'Spring 1042, day 8',
        [
          'Dust keeps better records than clerks do. In the east tower it lay thick on the sills, thick on the bed frame, and on the floor it was worn to the boards in a line that ran from the door to the window and back.',
          'Somebody had paced here. Somebody had chalked a small arrow low on the wall, where only a person sitting on the floor would think to look.',
        ],
      ],
    ],
  ),
  chapter(
    7,
    'Under the Chapel',
    2480,
    'Fenn shows Emily the Warden’s Door and tells her the one rule everyone in Blackwood knows about it.',
    [
      [
        'Forty-one steps',
        'The Undercroft',
        ['emily', 'fenn'],
        'Spring 1042, day 9',
        [
          'There were forty-one steps under the chapel. Emily counted them aloud, and Fenn, two behind her, counted them under his breath, and they arrived at the bottom with the same number and did not discuss it.',
        ],
      ],
      [
        'The rule',
        'The Undercroft',
        ['emily', 'fenn'],
        'Spring 1042, day 9',
        [
          'The door had no handle. Where a handle should have been there was a plate of dark iron, worn hollow.',
          '“Only blood opens it,” Fenn said. “Not the key. Not the hand. Blood.”',
          '“Whose?”',
          'He looked at her as if she had asked him what water was for. “It doesn’t mind whose,” he said.',
        ],
      ],
    ],
  ),
  chapter(
    8,
    'The Silver Ring',
    2650,
    'Emily finds a silver ring sewn into the spine of the journal. It fits her, and it is warm.',
    [
      [
        'The spine',
        'Blackwood Castle',
        ['emily'],
        'Spring 1042, day 10',
        [
          'The journal had always been too heavy for its pages. She slit the spine with a pen knife, along the stitching, and a silver ring rolled out onto the blanket and lay there, turning.',
          'It should have been cold. The window was open and there was frost on the sill, and the ring was as warm as if somebody had only now taken it off.',
        ],
      ],
      [
        'What it kept',
        'Blackwood Castle',
        ['emily', 'marcus'],
        'Spring 1042, day 10',
        [
          'Marcus saw it at breakfast. He put down his cup with great care, the way a person does when they would rather have dropped it.',
          '“Where did you get that?” he said, and Emily’s green eyes went to the cup and stayed there, because it was easier than letting him watch her decide to lie.',
        ],
      ],
    ],
  ),
  chapter(
    9,
    'What Fenn Saw',
    1980,
    'Fenn describes the night the wardens left: a crown carried out in a feed sack.',
    [
      [
        'The feed sack',
        'Blackwood Castle',
        ['emily', 'fenn'],
        'Spring 1042, day 12',
        [
          '“It was raining, so I was looking down,” Fenn said. “That’s the only reason I saw it. Men who carry oats don’t mind the wet.”',
          'He held his hands apart to show her the size of the thing in the sack. Then he brought them closer together, and closer, until they made a circle.',
        ],
      ],
    ],
  ),
  chapter(
    10,
    'Snow in April',
    2120,
    'A late storm shuts the road. Marcus uses magic to keep the household warm, and Emily sees what it takes from him.',
    [
      [
        'The price of a fire',
        'Blackwood Castle',
        ['emily', 'marcus', 'fenn'],
        'Spring 1042, day 15',
        [
          'The wood ran out on the second night. Marcus closed his hand over the dead grate, and the stones took light from underneath, and the whole room breathed.',
          'He kept the hand in his pocket through supper. When he reached for the salt she saw that two of the nails had gone black. “It always wants something,” he said. “Warmth is one of the cheap ones.”',
        ],
      ],
    ],
  ),
  chapter(
    11,
    'The Captain’s Account',
    2390,
    'Marcus tells Emily a version of the battle in which he tried to save Daniel. She believes him.',
    [
      [
        'By the well',
        'Blackwood Castle',
        ['emily', 'marcus'],
        'Spring 1042, day 18',
        [
          'He told it to the well, mostly. Now and then he told a line of it to her.',
          '“He went back for the others,” Marcus said. “I had him by the sleeve.” He opened his hand and looked into it, and Emily, who had measured things all her life, did not think to measure that.',
        ],
      ],
    ],
  ),
  chapter(
    12,
    'A Table by the Fire',
    2870,
    'In the Blackwood tavern, a stranger’s story contradicts Marcus’s. Emily stops trusting him.',
    [
      [
        'The stranger',
        'Blackwood Tavern',
        ['emily', 'iris'],
        'Spring 1042, day 21',
        [
          'The Blackwood tavern had one good table and a woman was already sitting at it. She had a physician’s bag between her feet and she had ordered two cups.',
          '“You’re the sister,” said Iris Hale. “Sit down. I’m going to tell you something, and then you’re going to be angry with a man you’ve started to like.”',
        ],
      ],
      [
        'The sleeve',
        'Blackwood Tavern',
        ['emily', 'marcus', 'iris'],
        'Spring 1042, day 21',
        [
          'Marcus entered the tavern and found Emily waiting beside the fire with both cups in front of her, empty.',
          '“Which sleeve?” she said.',
          'He did not ask what she meant. That was how she knew. She wondered what Daniel was eating tonight, and whether the place had a fire, and she looked at the captain of the wardens and thought: I will never again believe you the first time.',
        ],
      ],
    ],
  ),
]

const partTwo: Chapter[] = [
  chapter(
    13,
    'Roads After Rain',
    2050,
    'Emily leaves Blackwood alone, following the arrows in the journal toward the coast.',
    [
      [
        'Leaving',
        'The Long Ford',
        ['emily'],
        'Summer 1042, day 40',
        [
          'She left before the kitchen was lit, so that nobody would have to be polite about it. The road had been washed down to its bones. She walked on the bones.',
        ],
      ],
    ],
  ),
  chapter(
    14,
    'The Choice at Saltmere',
    2610,
    'The River Guild offers Emily passage to safety. She turns it down and gives them the map instead.',
    [
      [
        'Dawn to supper',
        'Saltmere',
        ['emily', 'tobin'],
        'Summer 1042, day 46',
        [
          'They left Harrowgate at dawn and were in Saltmere for supper, with the dust still on them and Tobin talking the whole way about herring.',
        ],
      ],
      [
        'Passage',
        'Saltmere',
        ['emily', 'tobin'],
        'Summer 1042, day 46',
        [
          'The guildmaster slid the token across the table. One berth, one way, no questions at the other end.',
          'Emily thought about it honestly. She gave it the whole of a breath. Then she took out the map of the northern tunnels, the only copy, and laid it on top of the token until she could no longer see it.',
          '“I’d rather you had this,” she said. “In case I’m the kind of person who changes her mind.”',
        ],
      ],
    ],
  ),
  chapter(
    15,
    'The Battle of Blackwood',
    3120,
    'Told out of order: the summer of 1041, the fall of the castle, and Daniel’s disappearance.',
    [
      [
        'The wall',
        'Blackwood Castle',
        ['daniel', 'marcus'],
        'Summer 1041',
        [
          'A year before his sister drew the north road in brown, Daniel Carter stood on the wall at Blackwood and tried to remember the names of the men on either side of him.',
          'He had been told that battles were loud. Nobody had mentioned the waiting, or that he would spend it thinking about soup.',
        ],
      ],
      [
        'The sleeve, again',
        'The Undercroft',
        ['daniel', 'marcus'],
        'Summer 1041',
        [
          'Marcus had him by the sleeve. That part was true.',
          '“Give me the ring,” Marcus said, “and I’ll swear I never saw you.” Behind them the stair was filling with smoke, and Daniel understood that he was being offered something, and that it was not his life.',
        ],
      ],
    ],
  ),
  chapter(
    16,
    'Ash Reading',
    2240,
    'Iris teaches Emily how the Order reads ash, and what the readers give up to do it.',
    [
      [
        'The bowl',
        'Saltmere',
        ['emily', 'iris'],
        'Summer 1042, day 52',
        [
          'Iris burned a letter in a bowl and told her not to blow on it. “Every fire keeps a copy,” she said. “The Order learned to read them. It costs a memory for each page.”',
          '“Which memory?”',
          '“That,” said Iris, “is why they write everything down.”',
        ],
      ],
    ],
  ),
  chapter(
    17,
    'Harbour Lights',
    2380,
    'Waiting for a guild boat, Emily remembers childhood and nearly forgives Marcus in his absence.',
    [
      [
        'The wall at night',
        'Saltmere',
        ['emily'],
        'Summer 1042, day 55',
        [
          'The harbour was all lamps at that hour, each one standing on its own reflection. Emily sat with her boots off and her feet over the edge.',
          'She had learned to swim off this harbour wall, the summer she was nine, with Daniel holding the back of her shirt and lying to her about when he had let go.',
        ],
      ],
    ],
  ),
  chapter(
    18,
    'The Regent’s Terms',
    2460,
    'Queen Maren offers Emily a post in exchange for the journal. Emily asks for a day.',
    [
      [
        'Audience',
        'Harrowgate',
        ['emily', 'maren'],
        'Summer 1042, day 61',
        [
          'The Regent received her standing up, which was either an honour or a way of keeping it short.',
          '“I had a husband who collected secrets,” said Queen Maren. “I have spent the summer finding out how many of them are people.”',
        ],
      ],
    ],
  ),
  chapter(
    19,
    'A Map of Nobody’s Making',
    1940,
    'Two journals’ worth of drawings line up into one map. There is a room on it that does not exist.',
    [
      [
        'Tracing',
        'Harrowgate',
        ['emily'],
        'Summer 1042, day 62',
        [
          'She laid his drawings against the window and hers on top of them. The sun came through both. For a moment the paper was one paper, and there, between two walls she had measured herself, was a room she had never been in.',
        ],
      ],
    ],
  ),
  chapter(
    20,
    'Alive',
    2780,
    'A coded line in the journal, dated after the battle, proves Daniel survived.',
    [
      [
        'The date',
        'Harrowgate',
        ['emily', 'iris'],
        'Summer 1042, day 63',
        [
          'It was the date that did it. Not the words, which were only a list of tides. The date was eleven weeks after the battle, in handwriting that climbed.',
          '“He’s alive,” said Emily. It was the first time she had let herself think it, and she said it again to find out whether it would hold her weight.',
        ],
      ],
    ],
  ),
  chapter(
    21,
    'The Second Journal',
    2150,
    'Emily learns Daniel kept another book, and that he left it with the Ashen Order.',
    [
      [
        'Tides',
        'Saltmere',
        ['emily', 'iris'],
        'Summer 1042, day 70',
        [
          'There were no tides at Blackwood. There were no tides within sixty miles of Blackwood. It took them until evening to see that he had not been writing about water.',
        ],
      ],
    ],
  ),
  chapter(
    22,
    'Crane',
    2690,
    'Emily bargains with Ysolde Crane, head of the Ashen Order, and leaves the ring as surety.',
    [
      [
        'Surety',
        'The Ash House',
        ['emily', 'ysolde'],
        'Summer 1042, day 78',
        [
          'Mother Ysolde Crane had the patience of someone who had forgotten what she was waiting for. She wore her own name on a card around her neck.',
          'Emily set the ring on Crane’s table and did not pick it up again. It rocked twice and was still. “Until the first snow,” said Crane, and wrote that down too.',
        ],
      ],
    ],
  ),
  chapter(
    23,
    'Small Fires',
    1870,
    'On the road back, Emily practises reading ash and loses the sound of her father’s voice.',
    [
      [
        'Practice',
        'The Long Ford',
        ['emily', 'tobin'],
        'Autumn 1042, day 84',
        [
          'The ring was cold on her finger for the first time since spring. She burned a page of nothing, a laundry list, and leaned over the bowl.',
          'Six shirts. Two sheets. One tablecloth, stained. She sat back pleased with herself and reached, out of habit, for the way her father used to say her name, and there was nothing there.',
        ],
      ],
    ],
  ),
  chapter(
    24,
    'The Bridge at Harrow',
    2510,
    'The Order and the wardens meet on the bridge. Tobin is hurt. Emily sends for Marcus.',
    [
      [
        'Three words',
        'Harrowgate',
        ['emily', 'tobin', 'iris'],
        'Autumn 1042, day 90',
        [
          'It took her an hour to write three words to him. She tried it angry, and she tried it formal, and in the end she wrote it the way you would write a depth on a chart. Come if able.',
        ],
      ],
    ],
  ),
]

const partThree: Chapter[] = [
  chapter(
    25,
    'Return to Blackwood',
    2420,
    'Marcus comes. He and Emily travel north without discussing anything that matters.',
    [
      [
        'The north road',
        'Blackwood Castle',
        ['emily', 'marcus'],
        'Autumn 1042, day 97',
        [
          'He was thinner. He had brought his own horse and somebody else’s saddle. They agreed about the weather for eleven miles.',
        ],
      ],
    ],
  ),
  chapter(
    26,
    'The Physician’s Debt',
    2160,
    'Iris admits she treated the King the week he died, and what she found under his nails.',
    [
      [
        'Under the nails',
        'Blackwood Castle',
        ['emily', 'iris'],
        'Autumn 1042, day 99',
        [
          '“Ash,” said Iris. “Packed in, like a gardener’s soil. I washed it out before they came to look at him.” She held her own clean hands up to the candle. “I thought I was being kind.”',
        ],
      ],
    ],
  ),
  chapter(
    27,
    'Three Keys',
    2350,
    'Fenn produces the last of the wardens’ keys. None of them fits anything in the castle.',
    [
      [
        'The tin',
        'Blackwood Castle',
        ['emily', 'fenn', 'marcus'],
        'Autumn 1042, day 100',
        [
          'Fenn kept them in a tea tin, wrapped in a sock. He set them in a row and stood back like a man showing a litter of something.',
          '“And what do they open?” said Emily. Fenn looked hurt. “They’re the keys,” he said.',
        ],
      ],
    ],
  ),
  chapter(
    28,
    'A Fair Price',
    2280,
    'Marcus offers to pay the cost of the door himself. Emily almost lets him.',
    [
      [
        'Offer',
        'Blackwood Castle',
        ['emily', 'marcus'],
        'Autumn 1042, day 103',
        [
          'His brown eyes had gone past her to the window, where the light was failing over the village. “It ought to be me,” said Marcus. “I’ve had more use out of the lie than anyone.”',
          'It was the closest he had come to saying it. She found she was holding her breath, the way you do near an animal.',
        ],
      ],
    ],
  ),
  chapter(
    29,
    'The Order Comes North',
    2330,
    'Crane’s people camp in the valley. They light no fires, which frightens Fenn more than an army would.',
    [
      [
        'No smoke',
        'Blackwood Castle',
        ['emily', 'fenn', 'ysolde'],
        'Autumn 1042, day 106',
        [
          'By noon there were sixty of them in the lower field and not one thread of smoke. “They’re being careful what they leave,” said Fenn. He went inside and, for the first time since she had known him, locked the gate.',
        ],
      ],
    ],
  ),
  chapter(
    30,
    'Water in the Walls',
    2140,
    'The undercroft is flooding from below. Whatever is behind the door, there is not much time left to reach it.',
    [
      [
        'The mark',
        'The Undercroft',
        ['emily', 'marcus', 'fenn'],
        'Autumn 1042, day 108',
        [
          'Fenn had scratched a line on the wall at breakfast. By supper it was under water, and he stood on the stair with the nail still in his hand, looking for somewhere to put the next one.',
        ],
      ],
    ],
  ),
  chapter(
    31,
    'The Undercroft',
    0,
    'Emily and Marcus go down to the Warden’s Door and find it has already been opened from the other side.',
    [
      [
        'Forty-two',
        'The Undercroft',
        ['emily', 'marcus'],
        'Autumn 1042, day 109',
        [
          'The stair under the chapel had forty-one steps. Emily counted them going down, the way she had counted them in spring, and came to forty-two.',
          'She stopped with one hand on the wall. Above her, Marcus stopped too. He had learned that much about her, at least. When she stood still, something had failed to add up.',
          '“What is it?”',
          '“Nothing,” she said. “A step.”',
          'He waited. When she gave him no more he shifted the lantern to his other hand, and the light swung out over the well of the stair and came back. The stone was wet. In spring the walls had been dry enough to chalk. Now water ran down them in threads, finding the old mason’s marks and filling them, so that each small carved star and arrow shone as she passed.',
          'Somebody had cut a new step. Or somebody had raised the floor, and the water was only now showing her how far.',
          '“Forty-one,” Marcus said from above her, under his breath. Then, after a moment, “Huh.”',
          'It was the first honest sound he had made all week. She found she did not want to look round and see what his face was doing with it.',
        ],
      ],
      [
        'At the Warden’s Door',
        'The Undercroft',
        ['emily', 'marcus'],
        'Autumn 1042, day 109',
        [
          'The door was smaller than she remembered. It sat at the end of the passage like something left behind by a careful tenant, its iron gone brown, its lock plate worn smooth in the shape of a palm.',
          '“You said it was sealed,” said Emily.',
          '“It was.” Marcus held the lantern lower. “I sealed it.”',
          'The draught came from under it. She could feel it on her ankles, cold and steady, carrying the smell of river mud and, beneath that, candle smoke. Somebody had been burning tallow on the other side, and not long ago.',
          'She knelt and took the journal from her coat. Daniel had drawn this passage twice. In the first drawing the door was shut. In the second he had drawn only the frame, with a single line of pencil running through it and off the edge of the page.',
          '“He knew,” she said. “He knew it could be opened from inside.”',
          'Marcus did not answer. When she looked up he was watching her left hand, where the silver ring had turned on her finger so that the stone faced her palm. She had not turned it.',
          '“Take it off,” he said.',
          'Emily walked slowly toward the door. She laid her bare palm against the lock plate, and the iron warmed.',
          'Behind her, the lantern went out.',
        ],
      ],
      [
        'What answers',
        'The Undercroft',
        ['emily', 'daniel'],
        'Autumn 1042, day 109',
        [],
      ],
    ],
    'drafting',
  ),
  chapter(
    32,
    'The Cost',
    0,
    'Planned. Emily learns what Daniel paid to stay alive for a year behind the door.',
    [['The room that isn’t there', 'The Undercroft', ['emily', 'daniel'], 'Autumn 1042, day 109', []]],
    'outline',
  ),
]

export const ashenParts: Part[] = [
  { id: 'p1', title: 'The Road North', chapters: partOne },
  { id: 'p2', title: 'The Warden’s Door', chapters: partTwo },
  { id: 'p3', title: 'What the Ash Keeps', chapters: partThree },
]
