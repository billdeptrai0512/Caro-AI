// node supabase/functions/play/index.test.js
// The real referee, with a database in memory
import assert from 'node:assert'

let handler, row, status = 204
const games = []
globalThis.Deno = { env: { get: name => name === 'SUPABASE_URL' ? 'http://db' : undefined }, serve: f => handler = f }
globalThis.fetch = async (url, { method, body }) => {
    const { pathname, searchParams } = new URL(url)
    body = body && JSON.parse(body)
    await new Promise(resolve => setTimeout(resolve, 5))
    if (pathname.endsWith('hit')) return new Response(null, { status })
    if (pathname.endsWith('leaderboard')) return Response.json([{ ...body, level: 2, is_me: true }]) // has won level 2
    if (pathname.endsWith('games')) games.push(body)
    if (!pathname.endsWith('rounds')) return new Response(null, { status: 201 })
    if (method === 'POST') { row = body; return new Response(null, { status: 201 }) }
    const isHit = row && ['round', 'turn', 'is_over'].every(name =>
        !searchParams.has(name) || searchParams.get(name).split('.')[1] === String(row[name]))
    if (isHit && method === 'PATCH') Object.assign(row, body)
    return Response.json(isHit ? [structuredClone(row)] : [])
}
await import('./index.ts')

const player = '00000000-0000-4000-8000-000000000001'
async function call(body) {
    const headers = { 'cf-connecting-ip': '1.2.3.4' }
    const response = await handler(new Request('http://x', { method: 'POST', headers, body: JSON.stringify({ player, ...body }) }))
    return { status: response.status, ...await response.json() }
}

let { round } = await call({})
const twice = await Promise.all([821, 821].map(move => call({ round, turn: 1, move })))
assert.equal(twice[0].status, 200)
assert.deepEqual(twice[0], twice[1], 'the same move twice gets the same answer')

const old = round
let resumed = await call({ resume: true })
round = resumed.round
assert.deepEqual(resumed.moves, [820, 821, twice[0].reply], 'a refresh keeps the marks')
assert.ok(resumed.elapsed >= 0 && resumed.elapsed < 5000, 'and the clock')
assert.equal((await call({ round: old, turn: 3, move: 0 })).status, 409, 'and stops the other tab')

;({ round } = await call({}))
const both = await Promise.all([821, 822].map(move => call({ round, turn: 1, move })))
assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409], 'only one of two different moves counts')
assert.equal(games.length, 0, 'an unfinished round is not kept')

;({ round } = await call({}))
const moves = [820, 0, 821, 3, 822, 6, 823, 9]
Object.assign(row, { moves, turn: 8 })
await call({ round, turn: 8, move: 824 })
assert.deepEqual(games, [{ player, level: 1, winner: 'x', moves: [...moves, 824] }], 'a finished one is')
resumed = await call({ resume: true })
assert.deepEqual([resumed.level, resumed.moves.length], [2, 0], 'then the next level opens, and the player begins')

const getLevel = async level => (await call({ level })).level
assert.equal(await getLevel(1), 1, 'back to a level that is won')
assert.equal(await getLevel(3), 3, 'and on to the one that is open')
assert.equal(await getLevel(4), 3, 'but no further')
assert.equal(await getLevel(99), 3, 'nor to one that does not exist')

const getName = async name => (await call({ top: true, name }))[0].nickname
assert.equal(await getName(undefined), null, 'looking at the leaderboard keeps the name')
assert.equal(await getName(' \u202e\u200b '), null, 'no invisible names')
assert.equal(await getName(' Tí\u0000 ' + '😀'.repeat(30)), 'Tí ' + '😀'.repeat(17), 'a name is short')

status = 429
assert.equal((await call({})).status, 429, 'too many calls')
status = 404
assert.equal((await call({})).status, 200, 'without the table of calls nobody is stopped')
console.log('ok')
