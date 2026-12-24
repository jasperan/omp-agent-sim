export const animals = ['Fox', 'Tree frog', 'Raccoon', 'Hare', 'Kingfisher', 'Honey bear',
  'Red panda', 'Calico cat', 'Otter', 'Panda', 'Koala', 'Axolotl',
  'Tawny owl', 'Shiba', 'Lamb', 'Penguin', 'Mouse', 'Fawn'];
const names = [
  ['Ruby', 'Felix', 'Kit', 'Penny', 'Archie', 'Hazel', 'Rory', 'Scarlett', 'Rufus', 'Rosie', 'Piper', 'Reed', 'Ginger', 'Jasper', 'Sunny', 'Mae'],
  ['Finn', 'Lily', 'Oliver', 'Ivy', 'Pip', 'Fern', 'Basil', 'Clover', 'Percy', 'Milo', 'Eric', 'Louis', 'Ellie', 'Willa', 'Remy', 'Nell'],
  ['Maggie', 'Robin', 'Mika', 'Nico', 'Lucy', 'Riley', 'Scout', 'Otto', 'Minnie', 'Theo', 'Mira', 'Lou', 'Zoe', 'Arlo', 'Jamie', 'Rae'],
  ['Maisie', 'Hugo', 'Daisy', 'Poppy', 'Coco', 'Benny', 'Belle', 'Emmy', 'Flora', 'Mia', 'Bonnie', 'Millie', 'Eve', 'Alice', 'Chloe', 'Timmy'],
  ['Sky', 'Kai', 'Iris', 'River', 'Jules', 'Indigo', 'Isla', 'Ollie', 'Marina', 'Wren', 'Iggy', 'Sora', 'Avery', 'Noah', 'Cleo', 'Luca'],
  ['Mabel', 'Teddy', 'Bruno', 'Bea', 'Winnie', 'Charlie', 'Benji', 'Nora', 'Gus', 'Molly', 'Bailey', 'Hattie', 'Henry', 'Rose', 'Max', 'Bo'],
  ['Autumn', 'Maple', 'Rumi', 'Roux', 'Amber', 'Erin', 'Rowan', 'Kiko', 'Momo', 'Sienna'],
  ['Cathy', 'Milly', 'Cali', 'Tilly', 'Tess', 'Cora', 'Cody', 'Maya', 'Lulu', 'Sylvie'],
  ['Oscar', 'Otis', 'Brooke', 'Toby', 'Dylan', 'Joy', 'Shelby', 'Lenny', 'Nelson', 'Finnley'],
  ['Bao', 'Mei', 'Po', 'Ping', 'Min', 'Lian', 'Ming', 'Tao', 'Jin', 'Annie'],
  ['Kirby', 'Kira', 'Joey', 'Kayla', 'Addie', 'Blair', 'Darcy', 'Keira', 'Matilda', 'Billie'],
  ['Axel', 'Lottie', 'Pearl', 'Lexi', 'Lola', 'Coral', 'Ella', 'Xavi', 'Lila', 'Dot'],
  ['Olive', 'Athena', 'Holly', 'Owen', 'Hugh', 'Edie', 'Ada', 'Luna', 'Harriet', 'Otto'],
  ['Kenji', 'Yuki', 'Kota', 'Nana', 'Hana', 'Ren', 'Kimi', 'Maki', 'Taro', 'Nao'],
  ['Wendy', 'Dolly', 'Belle', 'Mary', 'Lilac', 'Elsie', 'Willa', 'Susie', 'Anya', 'Eden'],
  ['Perry', 'Nina', 'Pippa', 'Pablo', 'Emil', 'Pia', 'Pierre', 'Alfie', 'Louie', 'Iggy'],
  ['Mimi', 'Minnie', 'Ansel', 'Mindy', 'Gilly', 'Tim', 'Holly', 'Maxie', 'Stu', 'Meg'],
  ['Fauna', 'Dawn', 'Willow', 'Fern', 'Juno', 'Faye', 'Glen', 'Briar', 'Juniper', 'Laurel'],
];

export function nickname(look, seed, taken) {
  const pool = names[look];
  for (let i = 0; ; i++) {
    const first = pool[(seed + i) % pool.length];
    const batch = Math.floor(i / pool.length);
    const candidate = batch ? `${first} ${batch}` : first;
    if (!taken?.has(candidate)) return candidate;
  }
}
