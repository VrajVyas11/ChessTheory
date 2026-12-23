const PHASES = ['opening', 'middlegame', 'endgame'];
/** The ideas of a puzzle without the part of the game it comes from. */
export const ideasOf = (themes: readonly string[]): string[] => themes.filter((id) => !PHASES.includes(id));

/** What each idea is called and how to spot it next time. */
export const THEMES: Record<string, { name: string; tip: string }> = {
  fork: { name: 'Fork', tip: 'One piece attacks two targets, and only one of them can move away.' },
  pin: { name: 'Pin', tip: 'A piece can\'t move without exposing something more valuable behind it.' },
  skewer: { name: 'Skewer', tip: 'The valuable piece in front has to move, and the one behind it falls.' },
  discoveredAttack: { name: 'Discovered attack', tip: 'One piece steps aside and the piece behind it attacks. Both threats count.' },
  doubleCheck: { name: 'Double check', tip: 'Two pieces give check at once, so only a king move helps.' },
  sacrifice: { name: 'Sacrifice', tip: 'Material is given up for something bigger. Look at checks and captures even when they seem to lose a piece.' },
  deflection: { name: 'Deflection', tip: 'A defender is forced to leave the square or piece it guards.' },
  attraction: { name: 'Decoy', tip: 'A piece, often the king, is lured to a square where it can be hit.' },
  capturingDefender: { name: 'Remove the defender', tip: 'Take the piece that holds the position together, then take what it protected.' },
  trappedPiece: { name: 'Trapped piece', tip: 'A piece has no safe square left. Take away its exits before you attack it.' },
  clearance: { name: 'Clearance', tip: 'A piece leaves a square or line, often with a sacrifice, because another piece needs it.' },
  interference: { name: 'Interference', tip: 'A piece lands between two enemy pieces and cuts their connection.' },
  intermezzo: { name: 'In-between move', tip: 'Before the expected recapture comes a stronger threat.' },
  xRayAttack: { name: 'X-ray', tip: 'A piece works through an enemy piece on the same line.' },
  quietMove: { name: 'Quiet move', tip: 'No check and no capture, but the threat can\'t be stopped.' },
  zugzwang: { name: 'Zugzwang', tip: 'Every move makes the position worse, so having to move loses.' },
  defensiveMove: { name: 'Defence', tip: 'One exact move holds. Find your opponent\'s threat first.' },
  exposedKing: { name: 'Exposed king', tip: 'A king with few defenders is a target. Start with the checks.' },
  kingsideAttack: { name: 'Kingside attack', tip: 'Bring one more attacker than there are defenders before you strike.' },
  queensideAttack: { name: 'Queenside attack', tip: 'The king on the queenside has open lines around it. Use them first.' },
  attackingF2F7: { name: 'Weak f-pawn', tip: 'Only the king guards f2 and f7 at the start, which makes them easy targets.' },
  advancedPawn: { name: 'Advanced pawn', tip: 'A pawn close to promotion ties pieces down. Count what it takes to stop it.' },
  promotion: { name: 'Promotion', tip: 'The pawn is worth a queen in a few moves. Clear its path.' },
  underPromotion: { name: 'Underpromotion', tip: 'A knight, rook or bishop does what a queen can\'t here.' },
  backRankMate: { name: 'Back-rank mate', tip: 'The king is shut in by its own pawns. A rook or queen on the last rank ends it.' },
  smotheredMate: { name: 'Smothered mate', tip: 'The king is boxed in by its own pieces and a knight gives mate.' },
  mateIn2: { name: 'Mate in 2', tip: 'Look at every check, then at the few replies.' },
  mateIn3: { name: 'Mate in 3', tip: 'Follow the forcing moves: checks first, then captures and threats.' },
  mateIn4: { name: 'Mate in 4', tip: 'Follow the forcing moves and note which squares the king can still reach.' },
  mateIn5: { name: 'Mate in 5 or more', tip: 'Drive the king one step at a time and keep taking squares away.' },
  opening: { name: 'Opening', tip: 'It happens in the first moves, where one slip in development is enough.' },
  middlegame: { name: 'Middlegame', tip: 'Compare the pieces around both kings before you calculate.' },
  endgame: { name: 'Endgame', tip: 'Few pieces are left, so king activity and passed pawns decide.' },
};
export const themeName = (id: string): string => THEMES[id]?.name ?? id;
