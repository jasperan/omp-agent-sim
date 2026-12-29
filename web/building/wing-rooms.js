// The east wing, across the bridge: nine rooms on three floors, in the order they are
// built, left to right from the top. A room's id is also the module that fills it.
export const wings = [
  { id: 'library', name: 'Knowledge library', about: 'Verified solutions and handover notes, kept in Oracle once you connect it.', hint: 'Shared solutions' },
  { id: 'tower', name: 'Control tower', about: 'Who waits for whom, and where work is about to collide.', hint: 'Waits and conflicts' },
  { id: 'laboratory', name: 'Oracle laboratory', about: 'Inspect Oracle requests, token savings by input, and OMP usage limits.', hint: 'Requests and savings' },
  { id: 'workshop', name: 'Evidence factory', about: 'One folder for each deliverable, with the proof on record and the gaps.', hint: 'Proof of work' },
  { id: 'museum', name: 'Museum', about: 'Releases, the project garden, trophies and the daily paper.', hint: 'Releases and garden' },
  { id: 'academy', name: 'Academy', about: 'What each regular has done well, and the pins they earned.', hint: 'Specialties and pins' },
  { id: 'treasury', name: 'Power station', about: 'What the work costs, and the limits you set.', hint: 'Costs and limits' },
  { id: 'arcade', name: 'Cartridge arcade', about: 'Recordings to play, annotate and pass on.', hint: 'Playable recordings' },
  { id: 'utilities', name: 'Utility room', about: 'Follow several agents, focus a project, check the connection.', hint: 'Views and health' },
];
export const wingInfo = new Map(wings.map((room) => [room.id, room]));
