/** Moments that hands and what they hold have to agree on, in seconds. */
/** Chips travelling from a stack to the betting line under a hand; they start `BET_AFTER` seconds after it sets out. */
export const BET = 0.42, BET_AFTER = 0.34;
/** Turning cards over at the showdown: taking hold of them, and the turn itself. */
export const SHOW = { grab: 0.32, turn: 0.44 } as const;
/** The dealer getting a hand behind a pile before shoving it out. */
export const PUSH_LEAD = 0.34;
