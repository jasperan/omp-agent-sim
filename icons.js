// Toolbar art, one character per pixel. Drawn at twice this size to match the wordmark.
const colors = {
  k: '#15112a', w: '#f6e3bb', g: '#ffc071', o: '#b8704a', d: '#70423a', j: '#78d6ae', m: '#a6ffdc',
  c: '#ff8f7c', b: '#7fa2c4', s: '#4a6284', v: '#5a5280',
};

const icons = {
  resume: `
............
..jj........
..jmjj......
..jmmmjj....
..jmmmmmjj..
..jmmmmmmmj.
..jmmmmmmmj.
..jmmmmmjj..
..jmmmjj....
..jmjj......
..jj........
............`,
  follow: `
.www..www...
w.g.ww.g.w..
w...ww...w..
.www..www...
bbbbbbbbb..b
bsssssssb.bb
bsggsssssbbb
bsggsssssbbb
bsssssssb.bb
bbbbbbbbb..b
..d...d.....
.dd...dd....`,
  team: `
............
....gggg....
....gwwg....
....gggg....
.....oo.....
.oooooooooo.
.o...oo...o.
jjj.jjjj.jjj
jmj.jmmj.jmj
jjj.jjjj.jjj
............
............`,
  board: `
oooooooooooo
owwwwwwwwwwo
owggwwwwjjwo
owggwccwjjwo
owwwwccwwwwo
owwwwwwwwwwo
owbbbbwwccwo
owwwwwwwccwo
owbbbwwwwwwo
oooooooooooo
.dd......dd.
.d........d.`,
  building: `
.....cc.....
.....bb.....
..bbbbbbbb..
..bggssggb..
..bggssggb..
..bbbbbbbb..
..bssggssb..
..bssggssb..
..bbbbbbbb..
..bggkkssb..
..bggkkssb..
oooooooooooo`,
  shift: `
....bbbb....
.oooobboooo.
.owwwwwwwwo.
.owwwwwwcwo.
.owwwwwwcwo.
.owwwwgwcwo.
.owwwwgwcwo.
.owjwwgwcwo.
.owjwwgwcwo.
.owwwwwwwwo.
.oooooooooo.
............`,
  scrapbook: `
.dccccccccc.
.dcccccccccw
.dcwwwwwwccw
.dcwbbbbwccw
.dcwbgbbwccw
.dcwjjjjwccw
.dcwwwwwwccw
.dcccccccccw
.dccgggggccw
.dcccccccccw
.dwwwwwwwwww
.ddddddddddd`,
  fit: `
ggg......ggg
g..........g
g....cc....g
....cccc....
...cccccc...
...wwwwww...
...wbwwow...
...wbwwow...
g..wwwwow..g
g..........g
ggg......ggg
............`,
  crew: `
............
..oo....dd..
.oooo..dddd.
.owwo..dwwd.
.wwww..wwww.
..ww....ww..
.jjjj..gggg.
jjjjjjgggggg
jjjjjjgggggg
jwjjwjgwggwg
............
............`,
  settings: `
............
..b...b...b.
..b...b..ggg
..b..ccc.ggg
.jjj.ccc..b.
.jjj..b...b.
..b...b...b.
..b...b...b.
..b...b...b.
oooooooooooo
dddddddddddd
............`,
  full: `
wwww....wwww
w..........w
w..........w
w..ssssss..w
...sggsjs...
...sggsjs...
...sssssjs..
...sjjjjs...
w..ssssss..w
w..........w
w..........w
wwww....wwww`,
  attention: `
.....gg.....
....gggg....
...gwwggg...
...gwgggg...
..ggwggggg..
..gwgggggg..
..gwgggggg..
..gggggggg..
.gggggggggg.
.oooooooooo.
.....cc.....
............`,
  // L is the lamp, D the dial glass behind the needle.
  radio: `
..............b...
.............b....
............b.....
.oooooooooooooooo.
oooooooooooooooooo
ookkkkkooDDDDDDDoo
okvkvkvkoDDDDDDDoo
okkvkvkkoDDDDDDDoo
okvkvkvkoooooooooo
ookkkkkoowoowooLoo
oooooooooooooooooo
.dd............dd.`,
  sun: `
.....gg.....
.g...gg...g.
..g......g..
....wwww....
...wggggw...
gg.wggggw.gg
gg.wggggw.gg
...wggggw...
....wwww....
..g......g..
.g...gg...g.
.....gg.....`,
  moon: `
............
...www...g..
..www.......
.www........
.www.....w..
.www........
.wwww.......
.wwwww....w.
..wwwwwwww..
...wwwwww...
............
............`,
  rain: `
....bbbb....
..bbwwwwbb..
.bwwwwwwwwb.
bbwwwwwwwwbb
bbbbbbbbbbbb
............
..m..m..m...
..m..m..m...
............
...m..m..m..
...m..m..m..
............`,
  storm: `
....ssss....
..ssbbbbss..
.sbbbbbbbbs.
ssbbbbbbbbss
ssssssssssss
.....ggg....
.m..ggg..m..
.m.ggggg.m..
.....gg.....
..m.gg..m...
..m.g...m...
............`,
  snow: `
....bbbb....
..bbwwwwbb..
.bwwwwwwwwb.
bbwwwwwwwwbb
bbbbbbbbbbbb
............
..w...w...w.
............
....w...w...
............
..w...w...w.
............`,
  fog: `
............
...bbbbbb...
............
.wwwwwwwww..
............
bbbbbbbbbbbb
............
..wwwwwwwww.
............
bbbbbbbb....
............
...wwwwww...`,
  wind: `
............
......www...
.........w..
.wwwwwwww...
............
bbbbbbbbbbb.
...........b
.wwwww..bbb.
......w.....
...www......
............
............`,
  heat: `
.....cc.....
.c...cc...c.
..c.gggg.c..
...gwwwwg...
cc.gwwwwg.cc
...gwwwwg...
....gggg....
............
.cc..cc..cc.
c..cc..cc..c
............
.oo..oo..oo.`,
};
export const art = Object.fromEntries(Object.entries(icons).map(([name, rows]) => [name, rows.trim().split('\n')]));

export function draw(canvas, name, tint) {
  const rows = art[name], ctx = canvas.getContext('2d');
  canvas.width = rows[0].length;
  canvas.height = rows.length;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = tint?.[row[x]] ?? colors[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return ctx;
}
