// The winning rule, shared by the game and the bot.

export const EMPTY = 0, OWN = 1, OPPONENT = 2, WALL = 3

export const SIZE = 40 // rows and columns of the board; the screen shows a part of it (style.css knows this number too)

// line: 11 cells, the new mark in the middle. Returns the first and last index of the winning row, or null
// five or more win, unless an opponent mark sits on both ends (the board edge is not a block)
export function findFive(line) {
    let start = 5, end = 5
    while (line[start - 1] === OWN) start--
    while (line[end + 1] === OWN) end++
    const isBlocked = line[start - 1] === OPPONENT && line[end + 1] === OPPONENT
    return end - start >= 4 && !isBlocked ? [start, end] : null
}
