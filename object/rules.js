// The winning rule, shared by the game and the bot.

export const EMPTY = 0, OWN = 1, OPPONENT = 2, WALL = 3

export const SIZE = 40 // rows and columns of the board; the screen shows a part of it (style.css knows this number too)

export const MIDDLE = SIZE * (SIZE + 1) / 2

// the marks on a fresh board: the player opens levels 1 and 3, the bot levels 2 and 4
export const getOpening = level => level % 2 ? [] : [MIDDLE]

const DIRECTIONS = [
    [0, 1],  // Horizontal
    [1, 0],  // Vertical
    [1, -1], // Diagonal down-left
    [1, 1]   // Diagonal down-right
]

// line: 11 cells, the new mark in the middle. Returns the first and last index of the winning row, or null
// five or more win, unless an opponent mark sits on both ends (the board edge is not a block)
export function findFive(line) {
    let start = 5, end = 5
    while (line[start - 1] === OWN) start--
    while (line[end + 1] === OWN) end++
    const isBlocked = line[start - 1] === OPPONENT && line[end + 1] === OPPONENT
    return end - start >= 4 && !isBlocked ? [start, end] : null
}

// cells: the board row after row, 0 empty, 1 and 2 the players
// returns the cells of the winning row through the mark at index, or null
export function findRow(cells, index) {
    const row = Math.floor(index / SIZE), col = index % SIZE, mark = cells[index]

    for (const [dRow, dCol] of DIRECTIONS) {
        const places = Array.from({ length: 11 }, (_, i) => [row + (i - 5) * dRow, col + (i - 5) * dCol])
        const five = findFive(places.map(([r, c]) => {
            if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return WALL
            const cell = cells[r * SIZE + c]
            return cell === mark ? OWN : cell ? OPPONENT : EMPTY
        }))
        if (five) return places.slice(five[0], five[1] + 1).map(([r, c]) => r * SIZE + c)
    }

    return null
}
