// Learns how players play: which cell do they pick next? No library, so every step can be read here.
//
// 1. Supabase > SQL Editor: select player, level, winner, moves from games;  then Export > JSON
// 2. save it as learn/games.json
// 3. node learn/train.js
//
// The model gives each cell a score: the sum of the weights of what is true for that cell ("stops a row of 3"...).
// The higher the score, the more likely the player picks it. Training looks for the weights that make the
// moves the players really made the most likely ones. Its name: softmax regression.

import { readFileSync } from 'node:fs'
import { SIZE } from '../object/rules.js'

const ROUNDS = 15     // how often it goes through all moves
const SPEED = .02     // how far each move pulls the weights: too high and they jump around, too low and they hardly move
const SHRINK = 1e-5   // pulls weights back to 0, so a rare move does not get a huge one

const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]]
const PLAYER = 1, BOT = 2

// ---- what the model sees of a cell ----

const NAMES = []
for (const side of ['Nối hàng mình', 'Chặn hàng bot'])
    for (const marks of [1, 2, 3, 4])
        for (const open of [0, 1, 2]) NAMES.push(`${side}: ${marks} quân, hở ${open} đầu`)
const NEAR_BOT = NAMES.push('Sát nước bot vừa đánh') - 1
const NEAR_OWN = NAMES.push('Sát nước mình vừa đánh') - 1

const isNear = (a, b) => b !== undefined
    && Math.max(Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE)), Math.abs(a % SIZE - b % SIZE)) === 1

// the numbers (in NAMES) of what is true for this cell
function describe(board, cell, moves) {
    const row = Math.floor(cell / SIZE), col = cell % SIZE, found = []
    const at = (r, c) => r < 0 || r >= SIZE || c < 0 || c >= SIZE ? -1 : board[r * SIZE + c]

    for (const side of [PLAYER, BOT]) for (const [dr, dc] of DIRECTIONS) {
        let marks = 0, open = 0
        for (const way of [1, -1]) {
            let step = way
            while (at(row + step * dr, col + step * dc) === side) { marks++; step += way }
            if (at(row + step * dr, col + step * dc) === 0) open++
        }
        if (marks) found.push((side - 1) * 12 + (Math.min(marks, 4) - 1) * 3 + open)
    }

    if (isNear(cell, moves.at(-1))) found.push(NEAR_BOT)
    if (isNear(cell, moves.at(-2))) found.push(NEAR_OWN)
    return found
}

// ---- from games to examples: the cells a player could pick, and the one they did ----

function getExamples({ winner, moves }) {
    const board = new Uint8Array(SIZE * SIZE), examples = []
    // the winner made the last move; not from the level, as older games began the other way round
    const botIsFirst = (moves.length - (winner === 'x')) % 2

    moves.forEach((move, i) => {
        const isPlayer = i % 2 === botIsFirst
        if (isPlayer && i) {
            // only cells within 2 of a mark: hardly anybody plays further away
            const cells = new Set()
            for (const mark of moves.slice(0, i)) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
                const row = Math.floor(mark / SIZE) + r, col = mark % SIZE + c
                if (row >= 0 && row < SIZE && col >= 0 && col < SIZE && !board[row * SIZE + col]) cells.add(row * SIZE + col)
            }
            const choices = [...cells], picked = choices.indexOf(move)
            if (picked >= 0) examples.push({ picked, choices: choices.map(cell => describe(board, cell, moves.slice(0, i))) })
        }
        board[move] = isPlayer ? PLAYER : BOT
    })
    return examples
}

// ---- the model ----

const weights = new Float64Array(NAMES.length)

// how likely each choice is, all together 1
function predict(choices) {
    const scores = choices.map(found => found.reduce((sum, i) => sum + weights[i], 0))
    const top = Math.max(...scores)
    const odds = scores.map(score => Math.exp(score - top))
    const total = odds.reduce((a, b) => a + b)
    return odds.map(odd => odd / total)
}

// one example: raise the weights of the cell they picked, lower those of the cells the model expected
function learn({ choices, picked }) {
    const chances = predict(choices)
    choices.forEach((found, c) => {
        const pull = (c === picked) - chances[c]
        for (const i of found) weights[i] += SPEED * pull
    })
    for (let i = 0; i < weights.length; i++) weights[i] *= 1 - SHRINK
}

function test(examples) {
    let first = 0, five = 0, guess = 0
    for (const { choices, picked } of examples) {
        const chances = predict(choices)
        // cells the model likes just as much count as half before it
        const before = chances.reduce((n, chance, c) => n + (c === picked ? 0 : chance > chances[picked] ? 1 : chance === chances[picked] ? .5 : 0), 0)
        first += before < 1
        five += before < 5
        guess += 1 / choices.length
    }
    const percent = n => (100 * n / examples.length).toFixed(1) + '%'
    return { first: percent(first), five: percent(five), guess: percent(guess) }
}

// ---- train ----

const file = process.argv[2] ?? new URL('games.json', import.meta.url)
const games = JSON.parse(readFileSync(file, 'utf8'))
// some exports write the list as text: {820,780}
for (const game of games) if (typeof game.moves === 'string') game.moves = game.moves.match(/\d+/g).map(Number)

// one player in five is kept apart: the model has to do well on people it has never seen
const players = [...new Set(games.map(game => game.player))]
const unseen = new Set(players.filter((_, i) => i % 5 === 4))
if (!unseen.size) {
    console.log(`Mới có ${players.length} người chơi, cần ít nhất 5 để kiểm tra được.`)
    process.exit(1)
}
const training = games.filter(game => !unseen.has(game.player)).flatMap(getExamples)
const testing = games.filter(game => unseen.has(game.player)).flatMap(getExamples)

console.log(`${games.length} ván của ${players.length} người: học ${training.length} nước, kiểm tra ${testing.length} nước của người chưa từng thấy\n`)

for (let round = 1; round <= ROUNDS; round++) {
    // another order each time, or the last games would count more
    for (let i = training.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [training[i], training[j]] = [training[j], training[i]]
    }
    training.forEach(learn)
    if (round % 5 === 0) console.log(`Lượt ${round}: đoán trúng ${test(training).first} nước đã học, ${test(testing).first} nước chưa thấy`)
}

const { first, five, guess } = test(testing)
console.log(`\nĐoán trúng ngay: ${first} · trúng trong 5 ô đầu: ${five} · đoán bừa: ${guess}`)

const seen = new Set(training.flatMap(({ choices }) => choices.flat()))
console.log('\nNgười chơi để ý gì (số càng lớn càng hay chọn):')
for (const i of [...seen].sort((a, b) => weights[b] - weights[a])) console.log(weights[i].toFixed(2).padStart(6), NAMES[i])
