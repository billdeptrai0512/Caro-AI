// The bot's brain. No DOM in here: it runs in a Web Worker, and in node for the tests.
//
// For every empty cell, each side and each of the 4 directions, it remembers what
// a mark there would make (RANK). Everything else is read from those ranks.

import { EMPTY, OWN, OPPONENT, WALL, SIZE, findFive } from './rules.js'

const FIVE = 7      // wins now
const OPEN_FOUR = 6 // wins next turn, whatever the opponent plays
const FOUR = 5      // the opponent must answer
// 4: open three (threatens an open four), 3: closed three, 2: open two, 1: closed two, 0: nothing

// What a set up is worth, fitted on 5,000 self-played games: 100 points multiply the odds of winning by e.
// LINE: one line, by rank. CROSS: two lines meeting in the same cell, by rank * 8 + rank.
// The same shape is worth more to the side about to move, so there is one table for each.
const LINE_TO_MOVE = [0, 2, -1, 7, 17, 33, 0, 0]
const LINE_WAITING = [0, -1, 1, -7, -13, -31, -79, 0]
const CROSS_TO_MOVE = [
       0,    0,    0,    0,    0,    0,    0,    0,
       0,   -2,    2,   -2,    0,    1,    0,    0,
       0,    2,    5,    7,    8,   37,    0,    0,
       0,   -2,    7,    7,    8,   34,    0,    0,
       0,    0,    8,    8,   16,  337,    0,    0,
       0,    1,   37,   34,  337,  557,    0,    0,
       0,    0,    0,    0,    0,    0,    0,    0,
       0,    0,    0,    0,    0,    0,    0,    0,
]
const CROSS_WAITING = [
       0,    0,    0,    0,    0,    0,    0,    0,
       0,    0,   -2,    0,    2,   -4,   -9,    0,
       0,   -2,   -4,   -5,  -11,  -30,  -42,    0,
       0,    0,   -5,   -1,    0,  -19,    7,    0,
       0,    2,  -11,    0,   -5,  -88,   17,    0,
       0,   -4,  -30,  -19,  -88,   17,  102,    0,
       0,   -9,  -42,    7,   17,  102,  170,    0,
       0,    0,    0,    0,    0,    0,    0,    0,
]
const TO_MOVE = 32 // being the one to move
const LUCK = 30    // moves this close are equally good: pick any, so repeating a won game rarely works

// from easy to hard. depth: how many moves it looks ahead, slip: how often it plays any decent move without thinking
const LEVELS = [
    { depth: 1, slip: .4 },
    { depth: 1, slip: .25 },
    { depth: 2, slip: .05 },
    { depth: 4, slip: .03 }, // the boss can still slip: without any hope people stop trying
]

export const LAST_LEVEL = LEVELS.length

const ORDER = [0, 1, 6, 8, 40, 50, 1000, 100000]        // which moves to look at first
const WIN = 1e6
const SURE = WIN - 1000                                  // above this, somebody wins by force

const PAD = 5, WIDTH = SIZE + 2 * PAD                    // walls around the board save bounds checks
const STEPS = [1, WIDTH, WIDTH + 1, WIDTH - 1]
let CELLS = [] // the ones worth looking at

// ---- ranks of a line of 11 cells, the new mark in the middle ----

function countFives(line) {
    let fives = 0
    for (let i = 1; i <= 9; i++) {
        if (line[i] !== EMPTY) continue
        line[i] = OWN
        if (findFive(line)) fives++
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
    if (findFive(line)) return FIVE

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

const rankCache = new Uint8Array(1 << 20) // ranks of each line already seen: 1 + side 1's + 8 * side 2's... 0 if new
const line = new Uint8Array(11)

function getRank(key) {
    let marks = 1
    for (let i = 0; i < 11; i++) {
        if (i === 5) { line[i] = OWN; continue }
        line[i] = key & 3
        if (line[i] === OWN) marks++
        key >>= 2
    }
    return marks > 1 ? rankLine(line, marks, 2) : 0
}

// the ranks of both sides in one number: side 1 + 8 * side 2
function getRanks(key) {
    const swapped = (key & 0x55555) << 1 | key >> 1 & 0x55555 // swap 1 and 2: the line seen by side 2
    return (rankCache[key] = getRank(key) + 8 * getRank(swapped) + 1) - 1
}

// ---- position ----

const board = new Uint8Array(WIDTH * WIDTH)
const ranks = [null, new Uint8Array(board.length * 4), new Uint8Array(board.length * 4)] // by side, then cell * 4 + direction
const count = [null, new Int32Array(8), new Int32Array(8)]                               // how many of each rank
const toMove = [0, 0, 0], waiting = [0, 0, 0] // how good each side's shapes are if it moves now, or waits
const random = () => Math.random() * 2 ** 32 | 0
const hashKeys = Array.from({ length: 3 }, () => Array.from(board, () => [random(), random()]))
let hash = 0, check = 0
const changes = [] // old ranks, so taking a mark back is cheap

function setRank(side, index, rank) {
    const own = ranks[side], old = own[index], first = index & ~3
    own[index] = rank
    count[side][old]--
    count[side][rank]++
    toMove[side] += LINE_TO_MOVE[rank] - LINE_TO_MOVE[old]
    waiting[side] += LINE_WAITING[rank] - LINE_WAITING[old]
    for (let i = first; i < first + 4; i++) {
        if (i === index) continue
        toMove[side] += CROSS_TO_MOVE[rank * 8 + own[i]] - CROSS_TO_MOVE[old * 8 + own[i]]
        waiting[side] += CROSS_WAITING[rank * 8 + own[i]] - CROSS_WAITING[old * 8 + own[i]]
    }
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
        let both = 0
        if (board[at] === EMPTY) {
            const key = around & 0x3FF | around >> 12 << 10 // without the middle cell
            both = rankCache[key] ? rankCache[key] - 1 : getRanks(key)
        }
        const index = at * 4 + direction, rank1 = both & 7, rank2 = both >> 3
        if (ranks[1][index] !== rank1) { changes.push(index << 4 | 8 | ranks[1][index]); setRank(1, index, rank1) }
        if (ranks[2][index] !== rank2) { changes.push(index << 4 | ranks[2][index]); setRank(2, index, rank2) }
        if (at === to) break
        around = around >> 2 | board[at + 6 * step] << 20
    }
}

// mark = EMPTY takes the last mark back
function put(cell, mark) {
    const [h, c] = hashKeys[mark || board[cell]][cell]
    hash ^= h
    check ^= c
    board[cell] = mark
    if (mark) {
        changes.push(-1)
        for (let d = 0; d < 4; d++) updateLine(cell, d)
    } else {
        for (let old; (old = changes.pop()) >= 0;) setRank(old & 8 ? 1 : 2, old >> 4, old & 7)
    }
}

function load(cells) {
    const places = cells.map((_, i) => (Math.floor(i / SIZE) + PAD) * WIDTH + i % SIZE + PAD)
    board.fill(WALL)
    for (const cell of places) board[cell] = EMPTY
    for (const side of [1, 2]) {
        ranks[side].fill(0)
        count[side].fill(0)
        toMove[side] = waiting[side] = 0
    }
    hash = check = changes.length = 0
    cells.forEach((mark, i) => { if (mark) put(places[i], mark) })

    // a mark further than 4 cells away has nothing to do with a cell
    const near = new Set()
    for (const cell of places) {
        if (board[cell] === EMPTY) continue
        for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) near.add(cell + r * WIDTH + c)
    }
    CELLS = near.size ? places.filter(cell => near.has(cell)) : places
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
    const other = 3 - side, fives = ranks[other], blocks = new Set()
    for (let i = fives.indexOf(FIVE); i >= 0; i = fives.indexOf(FIVE, i + 1)) {
        const cell = i >> 2, step = STEPS[i & 3]
        blocks.add(cell)
        // or make the five blocked on both ends
        let start = cell - step, end = cell + step
        while (board[start] === other) start -= step
        while (board[end] === other) end += step
        if (board[start] === EMPTY && board[end] === side) blocks.add(start)
        if (board[end] === EMPTY && board[start] === side) blocks.add(end)
    }
    if (blocks.size === 1) return [...blocks]
    return [...blocks].filter(cell => {
        put(cell, side)
        const isSafe = !count[other][FIVE]
        put(cell, EMPTY)
        return isSafe
    })
}

// the only moves that stop an open four from coming: break its line, or play a four first
function getAnswers(side) {
    const threat = ranks[3 - side].indexOf(OPEN_FOUR), step = STEPS[threat & 3], line = new Set()
    for (let i = -5; i <= 5; i++) line.add((threat >> 2) + i * step)
    return getMoves(side, CELLS.length).filter(cell => line.has(cell) || hasRank(side, cell, FOUR))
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
        if (depth <= 0) return winsByFours(side, 6) ? WIN - ply - 4 : toMove[side] + waiting[other] + TO_MOVE
    }

    const slot = (hash ^ side) & TABLE - 1
    const isKnown = table.check[slot] === (check ^ side)
    if (isKnown && table.depth[slot] >= depth) {
        const score = table.score[slot], bound = table.bound[slot]
        if (bound === EXACT || bound === AT_LEAST && score >= beta || bound === AT_MOST && score <= alpha) return score
    }

    const moves = isForced ? getBlocks(side) : count[other][OPEN_FOUR] ? getAnswers(side) : getMoves(side, 14)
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

// cells: the board row after row: 0 empty, 1 and 2 the players. Returns the index of the cell player 2 picks.
// without a level it plays its very best
export function findBestMove(cells, level) {
    const side = 2, { depth: maxDepth, slip } = LEVELS[level - 1] ?? { depth: 20, slip: 0 }
    load(cells)
    const toIndex = cell => (Math.floor(cell / WIDTH) - PAD) * SIZE + cell % WIDTH - PAD
    const marks = cells.filter(Boolean).length
    if (marks < 3) table.check.fill(0) // a new game: remember nothing of the last one, so a retry is as hard as the first try
    deadline = performance.now() + 500

    const five = CELLS.find(cell => hasRank(side, cell, FIVE))
    if (five) return toIndex(five)

    // the weaker levels stay close to the marks, and only start to slip after their first 4 moves: a random opening feels lifeless
    const isOpening = marks < 8
    const isClose = cell => STEPS.some(step => [1, 2].includes(board[cell + step]) || [1, 2].includes(board[cell - step]))

    // even when it slips, it never misses a five
    if (!count[3 - side][FIVE] && !isOpening && Math.random() < slip) {
        const decent = getMoves(side, 16).filter(isClose)
        if (decent.length) return toIndex(decent[Math.floor(Math.random() * decent.length)])
    }

    let moves = count[3 - side][FIVE] ? getBlocks(side) : []
    if (!moves.length) moves = count[3 - side][OPEN_FOUR] && !count[side][OPEN_FOUR] ? getAnswers(side) : getMoves(side, 30)
    if (slip && isOpening && moves.some(isClose)) moves = moves.filter(isClose)
    let best = moves[0]
    const luck = new Map(moves.map(cell => [cell, Math.floor(Math.random() * LUCK)]))

    try {
        // look one move further each time, until its limit, time is up or the result is certain
        for (let depth = 1; depth <= maxDepth && moves.length > 1; depth++) {
            const scores = new Map()
            let alpha = -Infinity
            for (const cell of moves) {
                put(cell, side)
                let score = -search(3 - side, depth - 1, -Infinity, luck.get(cell) - alpha, 1)
                put(cell, EMPTY)
                if (Math.abs(score) < SURE) score += luck.get(cell)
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

    return toIndex(best)
}

// as a worker: a board and a level come in, a move goes out
if (typeof WorkerGlobalScope !== 'undefined') {
    self.onmessage = e => postMessage(findBestMove(e.data.cells, e.data.level))
}
