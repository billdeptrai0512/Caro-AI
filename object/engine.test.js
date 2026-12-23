// node object/engine.test.js
import assert from 'node:assert'
import { findBestMove } from './engine.js'
import { SIZE, findFive, findRow } from './rules.js'

// 11 cells, the new mark in the middle: x is its owner, o the opponent, # the wall
const five = line => findFive([...line].map(mark => '.xo#'.indexOf(mark)))
assert.deepEqual(five('...xxxxx...'), [3, 7], 'five in a row win')
assert.deepEqual(five('..xxxxxx...'), [2, 7], 'so do six')
assert.equal(five('....xxxx...'), null, 'four do not')
assert.equal(five('.xx.xxxx...'), null, 'nor with a gap')
assert.deepEqual(five('..oxxxxx...'), [3, 7], 'one blocked end still wins')
assert.equal(five('..oxxxxxo..'), null, 'two blocked ends do not')
assert.deepEqual(five('##oxxxxx###'), [3, 7], 'the board edge is not a block')

// the same on a whole board
const board = Array(SIZE * SIZE).fill(0)
for (let i = 0; i < 5; i++) board[i * (SIZE - 1) + 4] = 2 // down-left from 0,4 to 4,0
assert.deepEqual(findRow(board, 82), [4, 43, 82, 121, 160], 'a diagonal in the corner')
board[160] = 1
assert.equal(findRow(board, 82), null, 'four and an opponent')
const wrapped = Array(SIZE * SIZE).fill(0).fill(1, 37, 42) // 0,37 to 1,1
assert.equal(findRow(wrapped, 39), null, 'a row does not go around the edge')

// each row is drawn from the left, the rest of the board is empty: x is the player, o is the bot
function play(rows) {
    const cells = Array(SIZE * SIZE).fill(0)
    for (const [r, row] of Object.entries(rows)) [...row].forEach((mark, c) => { cells[r * SIZE + c] = '.xo'.indexOf(mark) })
    const move = findBestMove(cells)
    assert.equal(cells[move], 0, 'plays on an empty cell')
    return [Math.floor(move / SIZE), move % SIZE].join()
}
function expect(name, rows, ...moves) {
    const move = play(rows)
    assert.ok(moves.includes(move), `${name}: played ${move}, wanted ${moves.join(' or ')}`)
}

expect('wins', { 7: '...oooo', 9: '...xxxx' }, '7,2', '7,7')
expect('wins a split four', { 7: '...oo.oo' }, '7,5')
expect('blocks a closed four', { 7: '..oxxxx' }, '7,7', '7,8')
expect('blocks a split four', { 7: '...xx.xx' }, '7,5')
expect('blocks an open three', { 7: '....xxx' , 8: '....o' }, '7,2', '7,3', '7,7', '7,8')
expect('blocks a split three', { 7: '....xx.x', 9: '....o' }, '7,3', '7,6', '7,8')
expect('a five blocked on both ends does not win', { 7: '..xoo.oox', 9: '...oooo' }, '9,2', '9,7')
expect('ignores a dead four', { 7: '..oxx.xxo', 9: '.....xxxx' }, '9,4', '9,9')
expect('makes an open four', { 7: '.....ooo', 9: '....xxx' }, '7,4', '7,8')
// a closed three and an open two that meet in 7,6: a mark there would make a four and an open three
expect('breaks a set up before it is complete', { 7: '..oxxx', 8: '.....oxo', 9: '....o.x' }, '7,6', '7,7', '6,6', '10,6', '5,6')
play({})
// the edges are in play too
assert.ok(['39,2', '39,7'].includes(play({ 39: '...oooo' })), 'wins on the last row')
assert.equal(play({ 35: '.......o', 36: '.......o', 37: '.......o', 38: '.......o', 34: '.......x' }), '39,7', 'wins down to the last row')
assert.ok(['20,34', '20,39'].includes(play({ 20: '.'.repeat(35) + 'oooo' })), 'wins on the last column')

// the easiest bot still takes a five and stops one
for (let i = 0; i < 20; i++) {
    const cells = Array(SIZE * SIZE).fill(0)
    cells.fill(1, 283, 287)
    assert.ok([282, 287].includes(findBestMove(cells, 1)), 'level 1 blocks a four')
    cells.fill(2, 363, 367)
    assert.ok([362, 367].includes(findBestMove(cells, 1)), 'level 1 wins')
}
// and opens right next to the player
for (let i = 0; i < 20; i++) {
    const cells = Array(SIZE * SIZE).fill(0)
    cells[287] = 1
    const move = findBestMove(cells, 1)
    assert.ok(Math.abs(Math.floor(move / SIZE) - 7) <= 1 && Math.abs(move % SIZE - 7) <= 1, 'level 1 answers next to the first mark')
}
console.log('ok')
