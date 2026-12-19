// The strip under the reply box: the session's backdrop, a thin band of the
// place's color along the foot of the conversation. Pure, so tests read it.

/** The color of a place: amber in the cloud, green on your machine. */
export const placeColor = (isCloud: boolean): string => (isCloud ? '#b45309' : '#15803d')

/** The strip's height in pixels: the row under the reply box, so no chat text runs over it. */
const HEIGHT = 40

/**
 * The backdrop's drawing: transparent but for the strip. The desktop app draws
 * neither <text> nor <use> in a backdrop, so the words stay in the pane.
 */
export const stripScene = (color: string): string =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">' +
  `<rect x="0" y="100%" width="100%" height="${HEIGHT}" transform="translate(0 -${HEIGHT})" ` +
  `fill="${color}" fill-opacity="0.5"/></svg>`
