/**
 * What the page looks like while the room is showing. The flat table is put away without
 * being taken apart: it keeps its layout (so it can still be read) and every control keeps
 * working. Cards are clipped rather than faded, because a faded card would read as absent.
 */
export const SCENE_ATTRIBUTE = 'data-pnc-scene';
/** Repeated on purpose: these rules must outrank the skin's own, which stays on for the controls. */
export const ROOT = `html[${SCENE_ATTRIBUTE}="salon"]${`[${SCENE_ATTRIBUTE}]`.repeat(4)}`;
/** The row of small signals under a plate: how much smaller than on the flat table, and how far it reaches up over the plate's edge, in rem. */
export const BADGE = { scale: 0.78, lap: 0.16 } as const;
const PUT_AWAY = 'clip-path:inset(50%) !important;pointer-events:none !important;animation:none !important';

export const hudCss = (): string => `
${ROOT},${ROOT} body,${ROOT} body *:has(.table){background:transparent !important;box-shadow:none !important}
${ROOT} #canvas,${ROOT} .game-main-container{overflow:visible !important}
/* A box that shows its overflow also refuses to shrink: without this PokerNow's wide table would hang over both sides of a narrower window. */
${ROOT} #main-container,${ROOT} #canvas{min-width:0 !important;min-height:0 !important}
/* Labels and the cards put away here may stand past the edge of the window. PokerNow's outermost box is exactly the window, so cutting there gives the page nothing to scroll to, while a page that PokerNow itself makes longer still scrolls. */
${ROOT} #main-container{overflow:clip !important}
${ROOT} .table{background-image:none !important;pointer-events:none}
${ROOT} .table::before,${ROOT} .table::after,${ROOT} .seats::before,${ROOT} .seats::after{display:none !important}
${ROOT} .table .table-cards,${ROOT} .table .table-player-cards,${ROOT} .table .dealer-button-ctn{${PUT_AWAY}}
${ROOT} .seats{pointer-events:none}
${ROOT}[data-pnc-salon-hover],${ROOT}[data-pnc-salon-hover] body{cursor:pointer}

/* Name plates: small, quiet, and pinned to the people. */
${ROOT} .table .table-player{left:0 !important;top:0 !important;right:auto !important;bottom:auto !important;width:8px !important;height:8px !important;margin:0 !important;transition:none !important;border:0 !important;background:none !important;outline:0 !important;box-shadow:none !important;pointer-events:none;will-change:transform;filter:none;opacity:var(--pnc-seen,1) !important}
${ROOT} .table .table-player::before,${ROOT} .table .table-player::after{display:none !important}
${ROOT} .table .table-player .table-player-infos-ctn{position:absolute;left:4px;bottom:0;top:auto;width:max-content !important;height:auto !important;min-width:3.4rem;max-width:calc(9rem + var(--pnc-emoji,0)*1.16rem);translate:-50% 0;padding:.2rem .5rem .24rem calc(.5rem + var(--pnc-emoji,0)*1.16rem);border-radius:.42rem;overflow:visible;pointer-events:auto;cursor:pointer;outline:0 !important;
background:linear-gradient(180deg,rgba(20,13,10,.62),rgba(10,7,6,.74)) !important;box-shadow:inset 0 0 0 .03rem rgba(226,184,110,.26),0 .2rem .7rem rgba(0,0,0,.45) !important;backdrop-filter:blur(5px);transition:box-shadow .3s ease,background .3s ease}
${ROOT} .table .table-player .table-player-infos-ctn::before,${ROOT} .table .table-player .table-player-infos-ctn::after{display:none !important}
${ROOT} .table .infos-ctn-container{position:static !important;display:flex !important;flex-direction:column;align-items:center;gap:.04rem;width:auto !important;height:auto !important;padding:0 !important;margin:0 !important;background:none !important}
${ROOT} .table .table-player-name,${ROOT} .table .table-player-stack{position:static !important;width:auto !important;height:auto !important;max-width:8rem;margin:0 !important;padding:0 !important;line-height:1.2 !important;text-align:center !important;justify-content:center;background:none !important;transform:none !important}
${ROOT} .table .table-player-name,${ROOT} .table .table-player-name a,${ROOT} .table .table-player-name .table-player-name-text{font-size:.46rem !important;font-weight:600;letter-spacing:.02em;color:rgba(244,230,208,.82) !important;text-decoration:none;border:0}
${ROOT} .table .table-player-stack{font-size:.56rem !important;font-weight:700;color:#ffe6b4 !important;font-variant-numeric:tabular-nums;display:flex;gap:.3rem}
${ROOT} .table .time-to-talk{position:absolute !important;left:.35rem !important;right:.35rem !important;bottom:-.02rem !important;width:auto !important;height:.11rem !important;border-radius:1rem;overflow:hidden;background:rgba(255,255,255,.14) !important}
${ROOT} .table .table-player.decision-current .table-player-infos-ctn{background:linear-gradient(180deg,rgba(74,45,18,.82),rgba(38,22,10,.86)) !important;box-shadow:inset 0 0 0 .055rem rgba(255,206,126,.9),0 0 1.1rem rgba(255,178,84,.42) !important}
/* Who has won shows once every hand has been turned over: --pnc-won is 0 until then, for the glow and for the figure beside the stack. */
${ROOT} .table .table-player.winner .table-player-infos-ctn{box-shadow:inset 0 0 0 .055rem rgba(255,224,150,var(--pnc-won,1)),inset 0 0 0 .03rem rgba(226,184,110,.26),0 0 1.5rem rgba(255,206,110,calc(var(--pnc-won,1)*.6)),0 .2rem .7rem rgba(0,0,0,.45) !important}
${ROOT} .table .table-player .table-player-stack-prize{box-sizing:border-box;overflow:hidden;white-space:nowrap;animation:none;opacity:var(--pnc-won,1);scale:calc(.6 + var(--pnc-won,1)*.4);max-width:calc(var(--pnc-won,1)*7rem) !important;padding-inline:calc(var(--pnc-won,1)*.26rem) !important;margin-left:calc((var(--pnc-won,1) - 1)*.3rem) !important;transition:opacity .3s ease,scale .45s cubic-bezier(.2,1.5,.4,1)}
${ROOT} .table .table-player.fold:not(.winner) .table-player-infos-ctn{opacity:.55}
/* Shown cards stand beside their owner's name, the way a broadcast has them, once they have been turned over on the table. */
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards{clip-path:none !important;display:flex !important;gap:.08rem;align-items:flex-end;position:absolute !important;left:4px !important;right:auto !important;top:auto !important;bottom:0 !important;translate:calc(-50% + var(--pnc-in,1) * (50% + var(--pnc-half,1.9rem) + .1rem)) 0;width:max-content !important;height:auto !important;transform:none !important;opacity:var(--pnc-open,1);transition:opacity calc(var(--pnc-open,1)*.25s) ease;filter:none}
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards .card-container{position:relative !important;left:0 !important;top:0 !important;margin:0 !important;transform:none !important;rotate:0deg;width:1.2rem !important;height:1.66rem !important}
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards:has(.card-container:nth-of-type(4)) .card-container{width:.96rem !important;height:1.33rem !important}
/* They are part of the plate, not cards on the table: one dark panel holds both, open on the side where the name is. */
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards::before{content:"";position:absolute;inset:-.13rem;border-radius:.3rem;background:linear-gradient(180deg,rgba(20,13,10,.8),rgba(10,7,6,.88));box-shadow:inset 0 0 0 .03rem rgba(226,184,110,.34),0 .2rem .7rem rgba(0,0,0,.4);z-index:-1;transition:box-shadow .3s ease}
${ROOT} .table .table-player.winner:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards::before{box-shadow:inset 0 0 0 .055rem rgba(255,224,150,var(--pnc-won,1)),inset 0 0 0 .03rem rgba(226,184,110,.34),0 0 1.1rem rgba(255,206,110,calc(var(--pnc-won,1)*.45)),0 .2rem .7rem rgba(0,0,0,.4)}
/* Somebody whose cards have left the table (--pnc-gone is 1: they folded, or everyone else did) may still show them. Nobody acts that out: they slide out from behind the name, one after another, and turn over beside it. While --pnc-gone is 0 all of this takes no time. */
@keyframes pnc-late-behind{0%,100%{z-index:1}}
@keyframes pnc-late-panel{0%{opacity:0;scale:.35 1}}
@keyframes pnc-late-card{0%{opacity:0;translate:calc(var(--pnc-in,1)*-1.3rem) 0}}
@keyframes pnc-late-turn{0%{transform:rotateY(0)}100%{transform:rotateY(180deg)}}
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards{z-index:3;animation:pnc-late-behind calc(var(--pnc-gone,0)*.5s) linear backwards !important}
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards::before{transform-origin:calc(50% - var(--pnc-in,1)*50%) 50%;animation:pnc-late-panel calc(var(--pnc-gone,0)*.34s) cubic-bezier(.2,.8,.2,1) backwards}
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards .card-container{animation:pnc-late-card calc(var(--pnc-gone,0)*.42s) cubic-bezier(.2,.8,.2,1) calc(var(--pnc-gone,0)*(.06s + var(--late,0s))) backwards}
${ROOT} .table .table-player:not(.you-player):has(.table-player-cards:not(.hide-cards) .card-container.flipped) .table-player-cards .card-container.flipped .card-flipper-animated{animation:pnc-late-turn calc(var(--pnc-gone,0)*.46s) cubic-bezier(.45,.05,.2,1) calc(var(--pnc-gone,0)*(.36s + var(--late,0s))) backwards}
/* What is shown is there to be read, whether its owner has folded or not. */
${ROOT} .table .table-player:not(.you-player) .table-player-cards.hide :is(.card,.front){filter:none}
${ROOT} .table .table-player.you-player .table-player-cards.hide :is(.card,.front){filter:brightness(calc(.72 + var(--pnc-shared,0)*.28))}
${[2, 3, 4, 5].map((nth) => `${ROOT} .table .table-player-cards .card-container:nth-of-type(${nth}){--late:${((nth - 1) * 0.09).toFixed(2)}s}`).join('\n')}
/* What somebody holds, and their chances, are said when the table has seen the cards that say so. */
${ROOT} .table .table-player:not(.you-player) :is(.player-hand-message-ctn,.win-odds-container){opacity:var(--pnc-told,1);transition:opacity calc(var(--pnc-told,1)*.25s) ease}
${ROOT} .table .player-hand-message-ctn{left:4px !important;top:auto !important;bottom:1.72rem !important;translate:-50% 0;width:max-content;min-width:0;max-width:none;pointer-events:none}
${ROOT} .table .you-player .player-hand-message-ctn{bottom:2.12rem !important}
${ROOT} .table .table-player-chat-message{left:4px !important;right:auto !important;top:auto !important;bottom:1.95rem !important;translate:-50% 0;width:max-content;max-width:12rem}

/* PokerNow gives the two sides of a card a size of their own; here they fill the small frame. */
${ROOT} .table .table-player-cards .card-container .card-flipper{width:100% !important;height:100% !important}
${ROOT} .table .table-player-cards .card-container .card,${ROOT} .table .table-player-cards .card-container .front{width:100% !important;height:100% !important}

/* Once you fold, or win because everyone else did, your cards have left the table; the page still shows you what they were, so your plate does too. They come up a little when you show them to everybody. */
${ROOT} .table .table-player.you-player:is(.fold,.winner) .table-player-cards:not(.hide-cards){clip-path:inset(calc(50% - var(--pnc-gone,0)*75%)) !important;display:flex !important;gap:.12rem;position:absolute !important;left:4px !important;right:auto !important;top:auto !important;bottom:2.6rem !important;width:max-content !important;height:auto !important;transform:none !important;opacity:calc(.72 + var(--pnc-shared,0)*.28);translate:-50% calc(var(--pnc-shared,0)*-.16rem);transition:opacity .3s ease,translate .3s cubic-bezier(.2,.8,.2,1);filter:none}
${ROOT} .table .table-player.you-player:is(.fold,.winner) .table-player-cards .card-container{position:relative !important;left:0 !important;top:0 !important;margin:0 !important;transform:none !important;rotate:0deg;width:1.34rem !important;height:1.86rem !important}

/* What PokerNow says about a player (Fold, Away, Waiting) sits over their name, and its small signals hang under it: a row of their own, so that no plate is wider for them. */
${ROOT} .table .table-player .table-player-status-icon{position:absolute !important;left:4px !important;right:auto !important;top:auto !important;bottom:1.6rem !important;translate:-50% 0;width:max-content !important;height:auto !important;margin:0 !important;padding:.06rem .34rem !important;border:0;border-radius:1rem;transform:none !important;font-size:.36rem !important;line-height:1.35 !important;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:rgba(255,232,192,.86) !important;background:rgba(12,8,6,.62) !important;pointer-events:none;animation:none !important}
${ROOT} .table .table-player .table-player-status-icon::before,${ROOT} .table .table-player .table-player-status-icon::after{display:none !important}
${ROOT} .table .table-player.you-player .table-player-status-icon{bottom:1.95rem !important}
${ROOT} .table .table-player .player-table-signals-container{position:absolute !important;left:4px !important;right:auto !important;top:auto !important;bottom:0 !important;translate:-50% calc(100% - ${BADGE.lap}rem);scale:${BADGE.scale};transform-origin:50% 0;display:flex;gap:.2rem;width:max-content !important;height:auto !important;margin:0 !important;transform:none !important;z-index:1}
${ROOT} .table .table-player.fold:not(.winner) .player-table-signals-container{opacity:.6}
${ROOT} .table .table-player .player-table-signals-container .signal{margin:0 !important}
${ROOT} .table .table-player .player-table-signals-container .numbers-signal{background-color:rgba(22,15,11,.94) !important;box-shadow:inset 0 0 0 .05rem rgba(226,184,110,.34);color:#e2d3b8 !important}
${ROOT} .table .table-player .player-table-signals-container .numbers-signal.green{color:#93dfb1 !important}
${ROOT} .table .table-player .player-table-signals-container .numbers-signal.red{color:#f4aa99 !important}

/* The emoji a player wears is part of their plate, before the name. PokerNow hangs it under a seat's flat box, which here is over the person's face, and for you below the window. It is made smaller whole, so it does not matter what it is drawn with; --pnc-emoji is 1 while there is one. */
${ROOT} .table .table-player .emoji-container{position:absolute !important;left:4px !important;right:auto !important;top:auto !important;bottom:0 !important;margin:0 !important;transform:none !important;transform-origin:0 100%;translate:calc(.26rem - var(--pnc-half,1.9rem)) -.15rem;scale:.7;transition:opacity .3s ease}
${ROOT} .table .table-player.fold:not(.winner) .emoji-container{opacity:.55}
${ROOT} .table .table-player.you-player .emoji-container{translate:calc(.42rem - var(--pnc-half,2.2rem)) -.34rem;pointer-events:auto}
/* The list you choose yours from opens above the plate, at its full size. */
${ROOT} .table .emoji-selector-cotainer{pointer-events:auto;transform-origin:0 100%}
${ROOT} .table .emoji-container .emoji-selector-cotainer{scale:1.4286}
${ROOT} .table .table-player>.emoji-selector-cotainer{top:auto !important;bottom:2.6rem !important}
/* The chances PokerNow shows once everyone is all in: beside the plate. */
${ROOT} .table .table-player .win-odds-container{left:4px !important;right:auto !important;top:auto !important;bottom:.3rem !important;margin:0 !important;transform:none !important;translate:calc(-50% + var(--pnc-in,1) * (50% + var(--pnc-half,1.9rem) + var(--pnc-shown,0px) + .3rem)) 0;pointer-events:none}

/* Your own plate stays put at the foot of the view; you do not need to look at yourself. */
${ROOT} .table .table-player.you-player .table-player-infos-ctn{min-width:4.4rem;padding:.28rem .7rem .34rem calc(.7rem + var(--pnc-emoji,0)*1.16rem)}
${ROOT} .table .table-player.you-player .table-player-name a,${ROOT} .table .table-player.you-player .table-player-name .table-player-name-text{font-size:.5rem !important}
${ROOT} .table .table-player.you-player .table-player-stack{font-size:.68rem !important}

/* Bets and the pot: a figure over the chips it counts. */
${ROOT} .table .table-player .table-player-bet-value{position:absolute !important;left:0 !important;top:0 !important;right:auto !important;bottom:auto !important;margin:0 !important;padding:.1rem .34rem !important;border:0;border-radius:1rem;font-size:.5rem !important;line-height:1.25;font-weight:700;font-variant-numeric:tabular-nums;color:#ffedc8 !important;background:rgba(12,8,6,.66) !important;box-shadow:0 0 0 .03rem rgba(226,184,110,.3) !important;pointer-events:none;transition:none !important;animation:none !important;will-change:transform}
${ROOT} .table .table-player-bet-value::before{display:none !important}
${ROOT} .table .table-player-bet-value.check{color:rgba(244,230,208,.8) !important;font-weight:600;text-transform:capitalize}
${ROOT} .table .table-pot-size{left:0 !important;top:0 !important;right:auto !important;bottom:auto !important;width:max-content !important;height:auto !important;margin:0 !important;padding:.14rem .55rem .16rem !important;border-radius:1rem;background:rgba(12,8,6,.66) !important;box-shadow:0 0 0 .03rem rgba(226,184,110,.34),0 .2rem .8rem rgba(0,0,0,.4) !important;pointer-events:none;transition:none !important;will-change:transform}
${ROOT} .table .table-pot-size::before,${ROOT} .table .table-pot-size::after{display:none !important}
${ROOT} .table .table-pot-size .main-value{height:auto !important;line-height:1.15 !important;padding:0 !important;font-size:.74rem !important;background:none !important;-webkit-text-fill-color:#ffedc8;color:#ffedc8 !important;filter:none !important}
/* PokerNow's bomb pot flag stands over the pot figure on its flat table; here the figure is smaller, so the flag goes above it. */
${ROOT} .table .table-pot-size .bomb-pot-signal{position:static !important;width:max-content !important;height:auto !important;margin:0 auto .08rem !important;padding:.02rem .3rem !important;border-radius:1rem;background:linear-gradient(180deg,#ffe07a,#e9a92c) !important;color:#2a1604 !important;font-size:.36rem !important;line-height:1.4 !important;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
${ROOT} .table .table-pot-size .add-on-container{position:static !important;width:auto;height:auto;justify-content:center;font-size:.42rem}
${ROOT} .table .table-pot-size .add-on-container.hidden{display:none !important}

/* An upright window has the game's name across the middle of the flat table, which is where the board lies here. */
${ROOT}.portrait .game-infos{top:46px !important;left:50% !important;right:auto !important;translate:-50% 0;width:max-content !important;max-width:52%;align-items:center !important}

/* An empty chair offers itself. */
${ROOT} .table .table-player-seat .table-player-seat-button{position:absolute;left:4px;top:auto;bottom:0;translate:-50% 0;width:max-content !important;height:auto !important;padding:.24rem .7rem;border-radius:1rem;font-size:.46rem;font-weight:600;letter-spacing:.08em;color:#ffe9c2;background:rgba(16,11,8,.6);box-shadow:inset 0 0 0 .035rem rgba(226,184,110,.5);pointer-events:auto;cursor:pointer;transition:background .2s ease,box-shadow .2s ease}
${ROOT} .table .table-player-seat .table-player-seat-button:hover,${ROOT} .table .table-player-seat .table-player-seat-button:focus-visible{background:rgba(120,78,30,.85);box-shadow:inset 0 0 0 .05rem #ffd896}
${ROOT} .table .table-player-seat-position-number{display:none}
`;
