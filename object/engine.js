// The bot's brain. No DOM in here: it runs in a Web Worker, and in node for the tests.
//
// For every empty cell, each side and each of the 4 directions, it remembers what
// a mark there would make (RANK). Everything else is read from those ranks.

const FIVE = 7      // wins now
const OPEN_FOUR = 6 // wins next turn, whatever the opponent plays
const FOUR = 5      // the opponent must answer
// 4: open three (threatens an open four), 3: closed three, 2: open two, 1: closed two, 0: nothing

const POSITION = [0, 1, 4, 5, 18, 24, 80, 0]            // value of a position, per rank
const ORDER = [0, 1, 6, 8, 40, 50, 1000, 100000]        // which moves to look at first
const WIN = 1e6
const SURE = WIN - 1000                                  // above this, somebody wins by force

const SIZE = 15, PAD = 5, WIDTH = SIZE + 2 * PAD         // walls around the board save bounds checks
const EMPTY = 0, OWN = 1, OPPONENT = 2, WALL = 3
const STEPS = [1, WIDTH, WIDTH + 1, WIDTH - 1]
const CELLS = []
for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) CELLS.push((r + PAD) * WIDTH + c + PAD)

// ---- ranks of a line of 11 cells, the new mark in the middle ----

// same rule as Game.getWinningLine: five or more, not blocked by the opponent on both ends
function isFive(line) {
    let start = 5, end = 5
    while (line[start - 1] === OWN) start--
    while (line[end + 1] === OWN) end++
    return end - start >= 4 && !(line[start - 1] === OPPONENT && line[end + 1] === OPPONENT)
}

function countFives(line) {
    let fives = 0
    for (let i = 1; i <= 9; i++) {
        if (line[i] !== EMPTY) continue
        line[i] = OWN
        if (isFive(line)) fives++
        line[i] = EMPTY
    }
    return fives
}

// no single answer stops the five (with the blocked rule, an answer further out can stop it too)
function isOpenFour(line) {
    for (let i = 0; i <= 10; i++) {
        if (line[i] !== EMPTY) continue
        line[i] = OPPONENT
        const fives = countFives(line)
        line[i] = EMPTY
        if (!fives) return false
    }
    return true
}

function rankLine(line, marks, depth) {
    if (isFive(line)) return FIVE

    const fives = marks < 4 ? 0 : countFives(line)
    if (fives) return fives > 1 && isOpenFour(line) ? OPEN_FOUR : FOUR
    if (depth === 0) return 0

    // the best this line becomes with one more mark: open four -> open three, four -> closed three...
    let best = 0
    for (let i = 1; i <= 9 && best < OPEN_FOUR; i++) {
        if (line[i] !== EMPTY) continue
        line[i] = OWN
        best = Math.max(best, rankLine(line, marks + 1, depth - 1))
        line[i] = EMPTY
    }
    return Math.max(0, best - 2)
}

const rankCache = new Uint8Array(1 << 20) // rank + 1 of each line already seen
const line = new Uint8Array(11)

function getRank(key) {
    if (!rankCache[key]) {
        let marks = 1
        for (let i = 0, k = key; i < 11; i++) {
            if (i === 5) { line[i] = OWN; continue }
            line[i] = k & 3
            if (line[i] === OWN) marks++
            k >>= 2
        }
        rankCache[key] = (marks > 1 ? rankLine(line, marks, 2) : 0) + 1
    }
    return rankCache[key] - 1
}

// ---- position ----

const board = new Uint8Array(WIDTH * WIDTH).fill(WALL)
const ranks = [null, new Uint8Array(board.length * 4), new Uint8Array(board.length * 4)] // by side, then cell * 4 + direction
const count = [null, new Int32Array(8), new Int32Array(8)]                               // how many of each rank
const value = [0, 0, 0]
const random = () => Math.random() * 2 ** 32 | 0
const hashKeys = Array.from({ length: 3 }, () => Array.from(board, () => [random(), random()]))
let hash = 0, check = 0

function setRank(side, index, rank) {
    const old = ranks[side][index]
    if (old === rank) return
    ranks[side][index] = rank
    count[side][old]--
    count[side][rank]++
    value[side] += POSITION[rank] - POSITION[old]
}

// refresh the cells of one line that can see this cell
function updateLine(cell, direction) {
    const step = STEPS[direction]
    let from = cell, to = cell
    while (from > cell - 5 * step && board[from - step] !== WALL) from -= step
    while (to < cell + 5 * step && board[to + step] !== WALL) to += step

    // the 11 cells around `from`, 2 bits each, then slide along the line
    let around = 0
    for (let i = 5; i >= -5; i--) around = around << 2 | board[from + i * step]

    for (let at = from; ; at += step) {
        let rank1 = 0, rank2 = 0
        if (board[at] === EMPTY) {
            const key = around & 0x3FF | around >> 12 << 10 // without the middle cell
            rank1 = getRank(key)
            rank2 = getRank((key & 0x55555) << 1 | key >> 1 & 0x55555) // swap 1 and 2: the line seen by side 2
        }
        setRank(1, at * 4 + direction, rank1)
        setRank(2, at * 4 + direction, rank2)
        if (at === to) break
        around = around >> 2 | board[at + 6 * step] << 20
    }
}

// mark = EMPTY takes the mark back
function put(cell, mark) {
    const [h, c] = hashKeys[mark || board[cell]][cell]
    hash ^= h
    check ^= c
    board[cell] = mark
    for (let d = 0; d < 4; d++) updateLine(cell, d)
}

function load(cells) {
    for (const cell of CELLS) board[cell] = EMPTY
    for (const side of [1, 2]) {
        ranks[side].fill(0)
        count[side].fill(0)
        value[side] = 0
    }
    hash = check = 0
    cells.forEach((mark, i) => { if (mark) put(CELLS[i], mark) })
}

// ---- moves ----

const hasRank = (side, cell, rank) => {
    const r = ranks[side], i = cell * 4
    return r[i] >= rank || r[i + 1] >= rank || r[i + 2] >= rank || r[i + 3] >= rank
}

// most promising first
function getMoves(side, limit) {
    const own = ranks[side], other = ranks[3 - side], scored = []
    for (const cell of CELLS) {
        if (board[cell] !== EMPTY) continue
        let score = 0
        for (let i = cell * 4; i < cell * 4 + 4; i++) score += 2 * ORDER[own[i]] + ORDER[other[i]]
        if (score) scored.push([score, cell])
    }
    if (!scored.length) return CELLS.filter(cell => board[cell] === EMPTY).slice(0, limit)
    return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, cell]) => cell)
}

// every move that leaves the opponent without a five
function getBlocks(side) {
    const other = 3 - side, blocks = new Set()
    for (const cell of CELLS) {
        for (let d = 0; d < 4; d++) {
            if (ranks[other][cell * 4 + d] !== FIVE) continue
            blocks.add(cell)
            for (const step of [STEPS[d], -STEPS[d]]) { // or make the five blocked on both ends
                let end = cell + step
                while (board[end] === other) end += step
                if (board[end] === EMPTY) blocks.add(end)
            }
        }
    }
    return [...blocks].filter(cell => {
        put(cell, side)
        const isSafe = !count[other][FIVE]
        put(cell, EMPTY)
        return isSafe
    })
}

// ---- search ----

const TIME_UP = Symbol()
let deadline = 0, nodes = 0

function tick() {
    if ((++nodes & 255) === 0 && performance.now() > deadline) throw TIME_UP
}

// can side, to move, win by playing nothing but fours?
function winsByFours(side, depth) {
    tick()
    const other = 3 - side
    if (count[side][FIVE]) return true

    let moves
    if (count[other][FIVE]) {
        moves = getBlocks(side).filter(cell => hasRank(side, cell, FOUR))
    } else {
        if (count[side][OPEN_FOUR]) return true
        if (!count[side][FOUR]) return false
        moves = CELLS.filter(cell => hasRank(side, cell, FOUR))
    }
    if (depth === 0) return false

    return moves.some(cell => {
        put(cell, side)
        const wins = !count[other][FIVE] && getBlocks(other).every(block => {
            put(block, other)
            const stillWins = winsByFours(side, depth - 1)
            put(block, EMPTY)
            return stillWins
        })
        put(cell, EMPTY)
        return wins
    })
}

// positions already searched
const TABLE = 1 << 19
const EXACT = 1, AT_LEAST = 2, AT_MOST = 3
const table = { check: new Int32Array(TABLE), score: new Int32Array(TABLE), depth: new Int8Array(TABLE), bound: new Uint8Array(TABLE), move: new Uint16Array(TABLE) }

// score of the position for side, who is to move
function search(side, depth, alpha, beta, ply) {
    tick()
    const other = 3 - side

    if (count[side][FIVE]) return WIN - ply
    const isForced = count[other][FIVE] > 0
    if (!isForced) {
        if (count[side][OPEN_FOUR]) return WIN - ply - 2
        if (depth <= 0) return winsByFours(side, 6) ? WIN - ply - 4 : value[side] * 1.2 - value[other] | 0
    }

    const slot = (hash ^ side) & TABLE - 1
    const isKnown = table.check[slot] === (check ^ side)
    if (isKnown && table.depth[slot] >= depth) {
        const score = table.score[slot], bound = table.bound[slot]
        if (bound === EXACT || bound === AT_LEAST && score >= beta || bound === AT_MOST && score <= alpha) return score
    }

    const moves = isForced ? getBlocks(side) : getMoves(side, 14)
    if (!moves.length) return isForced ? ply + 1 - WIN : 0
    if (isKnown && moves.includes(table.move[slot])) moves.unshift(table.move[slot])

    const start = alpha
    let best = -Infinity, bestMove = 0
    // a forced answer is not a choice: it costs no depth
    const next = isForced ? depth : depth - 1

    for (let i = 0; i < moves.length; i++) {
        put(moves[i], side)
        let score = -search(other, next, i ? -alpha - 1 : -beta, -alpha, ply + 1)
        if (i && score > alpha && score < beta) score = -search(other, next, -beta, -alpha, ply + 1)
        put(moves[i], EMPTY)

        if (score > best) {
            best = score
            bestMove = moves[i]
        }
        alpha = Math.max(alpha, best)
        if (alpha >= beta) break
    }

    table.check[slot] = check ^ side
    table.score[slot] = best
    table.depth[slot] = depth
    table.bound[slot] = best >= beta ? AT_LEAST : best > start ? EXACT : AT_MOST
    table.move[slot] = bestMove
    return best
}

// cells: 225 numbers, row by row: 0 empty, 1 and 2 the players. Returns the index of the best cell for player 2.
export function findBestMove(cells, timeLimit = 1000) {
    const side = 2
    load(cells)
    deadline = performance.now() + timeLimit

    const five = CELLS.find(cell => hasRank(side, cell, FIVE))
    if (five) return CELLS.indexOf(five)

    let moves = count[3 - side][FIVE] ? getBlocks(side) : []
    if (!moves.length) moves = getMoves(side, 30)
    let best = moves[0]

    try {
        // look one move further each time, until time is up or the result is certain
        for (let depth = 1; depth <= 20 && moves.length > 1; depth++) {
            const scores = new Map()
            let alpha = -Infinity
            for (const cell of moves) {
                put(cell, side)
                const score = -search(3 - side, depth - 1, -Infinity, -alpha, 1)
                put(cell, EMPTY)
                scores.set(cell, score)
                if (score > alpha) {
                    alpha = score
                    // when every move loses, keep the one that looked best before: people miss long wins
                    if (score > -SURE || depth === 1) best = cell
                }
            }
            if (Math.abs(alpha) > SURE) break
            moves.sort((a, b) => scores.get(b) - scores.get(a))
        }
    } catch (error) {
        if (error !== TIME_UP) throw error
    }

    return CELLS.indexOf(best)
}

// as a worker: a board comes in, a move goes out
if (typeof WorkerGlobalScope !== 'undefined') {
    onmessage = e => postMessage(findBestMove(e.data))
}
