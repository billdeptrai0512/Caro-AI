// node object/engine.test.js
import assert from 'node:assert'
import { findBestMove } from './engine.js'
import { findFive } from './rules.js'

// 11 cells, the new mark in the middle: x is its owner, o the opponent, # the wall
const five = line => findFive([...line].map(mark => '.xo#'.indexOf(mark)))
assert.deepEqual(five('...xxxxx...'), [3, 7], 'five in a row win')
assert.deepEqual(five('..xxxxxx...'), [2, 7], 'so do six')
assert.equal(five('....xxxx...'), null, 'four do not')
assert.equal(five('.xx.xxxx...'), null, 'nor with a gap')
assert.deepEqual(five('..oxxxxx...'), [3, 7], 'one blocked end still wins')
assert.equal(five('..oxxxxxo..'), null, 'two blocked ends do not')
assert.deepEqual(five('##oxxxxx###'), [3, 7], 'the board edge is not a block')

// each row is drawn from the left, the rest of the board is empty: x is the player, o is the bot
function play(rows, height = 15) {
    const cells = Array(height * 15).fill(0)
    for (const [r, row] of Object.entries(rows)) [...row].forEach((mark, c) => { cells[r * 15 + c] = '.xo'.indexOf(mark) })
    const move = findBestMove(cells)
    assert.equal(cells[move], 0, 'plays on an empty cell')
    return [Math.floor(move / 15), move % 15].join()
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
// the tall board of upright phones: the last rows are in play too
assert.ok(['19,2', '19,7'].includes(play({ 19: '...oooo' }, 20)), 'wins on the last row')
assert.equal(play({ 15: '.......o', 16: '.......o', 17: '.......o', 18: '.......o', 14: '.......x' }, 20), '19,7', 'wins down to the last row')
// the easiest bot still takes a five and stops one
for (let i = 0; i < 20; i++) {
    const cells = Array(225).fill(0)
    cells.fill(1, 108, 112)
    assert.ok([107, 112].includes(findBestMove(cells, 1)), 'level 1 blocks a four')
    cells.fill(2, 138, 142)
    assert.ok([137, 142].includes(findBestMove(cells, 1)), 'level 1 wins')
}
// and opens right next to the player
for (let i = 0; i < 20; i++) {
    const cells = Array(225).fill(0)
    cells[112] = 1
    const move = findBestMove(cells, 1)
    assert.ok(Math.abs(Math.floor(move / 15) - 7) <= 1 && Math.abs(move % 15 - 7) <= 1, 'level 1 answers next to the first mark')
}
console.log('ok')
