/** Moments that hands and what they hold have to agree on, in seconds. */
/** Chips travelling from a stack to the betting line under a hand; they start `BET_AFTER` seconds after it sets out. */
export const BET = 0.42, BET_AFTER = 0.34;
/** Turning cards over at the showdown: taking hold of them, and the turn itself. */
export const SHOW = { grab: 0.32, turn: 0.44, /** From one player's hand to the next one's, and time to read the last of them before the pot goes. */ stagger: 0.3, read: 0.6 } as const;
/** Checking: how long the hand is busy, and when the fingers come down, how loudly. */
export const TAP = { length: 0.79, taps: [[0.42, 1], [0.625, 0.7]] } as const;
/** Taking back chips that nobody called: reaching over them, and drawing them in. */
export const BACK = { reach: 0.36, draw: 0.5 } as const;
/** The dealer getting a hand behind a pile before shoving it out. */
export const PUSH_LEAD = 0.34;
