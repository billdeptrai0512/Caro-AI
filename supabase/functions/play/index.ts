// The referee: keeps every player's level and board, plays the bot and decides who won.
// The browser only sends its moves, so nobody can jump to a level or claim a win.
// Deploy: npx supabase functions deploy play --use-api --project-ref rgzhipffihdxfnklrbak

import { findBestMove, LAST_LEVEL } from '../../../object/engine.js'
import { OWN, OPPONENT, SIZE, findRow, getOpening } from '../../../object/rules.js'

const URL = Deno.env.get('SUPABASE_URL')
const SECRETS = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
const KEY = SECRETS.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') // Supabase sets these by itself

const HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'apikey, content-type',
    'Access-Control-Max-Age': '86400',
}
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const answer = (body, status = 200) => Response.json(body, { status, headers: HEADERS })

async function db(path, method = 'GET', body = undefined, prefer = 'return=representation') {
    const response = await fetch(`${URL}/rest/v1/${path}`, {
        method,
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: prefer },
        body: body && JSON.stringify(body)
    })
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`)
    return prefer.includes('representation') ? response.json() : undefined
}

// the unfinished round goes on after a refresh; the new id cuts off a move that is still on its way
async function resumeRound(player) {
    const [row] = await db(`rounds?player=eq.${player}&is_over=is.false`, 'PATCH', { round: crypto.randomUUID() })
    if (!row) return openRound(player)
    // how long ago the round began, not when: the clock of the browser may be wrong
    return answer({ ...row, elapsed: row.started_at ? Date.now() - Date.parse(row.started_at) : undefined })
}

// too many calls from one address? The table is in supabase.sql; when it is not there, nobody is stopped
const isFlooding = address => db('rpc/hit', 'POST', { address }, 'return=minimal')
    .then(() => false, error => error.message.includes(': 429 '))

// the leaderboard, after giving the player this name; everybody sees it, so no invisible characters
async function showRanks(me, name) {
    const nickname = [...String(name ?? '').replace(/\p{C}/gu, '').trim()].slice(0, 20).join('') || null
    return answer(await db('rpc/leaderboard', 'POST', { me, nickname }))
}

const note = row => db('diary', 'POST', row, 'return=minimal')

// a level opens once the one before it is won, and stays open: players come back for a better time
async function isOpen(player, level) {
    const rows = await db('rpc/leaderboard', 'POST', { me: player })
    return rows.some(row => row.is_me && row.level >= level - 1)
}

// a fresh board on the level the player has reached, or on the open level they chose
async function openRound(player, chosen) {
    const [old] = await db(`rounds?player=eq.${player}&select=level`)
    let level = old?.level ?? 1
    if (Number.isInteger(chosen) && chosen >= 1 && chosen <= LAST_LEVEL
        && (chosen <= level || await isOpen(player, chosen))) level = chosen
    const moves = getOpening(level)
    const round = crypto.randomUUID()
    await db('rounds', 'POST', { player, level, round, moves, turn: moves.length, is_over: false, started_at: null },
        'resolution=merge-duplicates,return=minimal')
    return answer({ level, round, moves })
}

// turn: how many marks were on the board before this move
async function playMove(player, round, turn, move) {

    const [row] = await db(`rounds?player=eq.${player}&round=eq.${round}`)
    if (!row) return answer({ error: 'no such round' }, 409)

    const { level, moves } = row

    // the browser did not get our answer and asks again
    if (turn < moves.length && moves[turn] === move && (moves.length - turn) <= 2) return answer({ reply: moves[turn + 1] })

    if (row.is_over || turn !== moves.length || moves.includes(move)) return answer({ error: 'not a legal move' }, 409)

    // the player is to move, so an odd number of marks means the bot began
    const cells = Array(SIZE * SIZE).fill(0)
    const botIsFirst = moves.length % 2
    moves.forEach((cell, i) => cells[cell] = i % 2 === botIsFirst ? OWN : OPPONENT)
    cells[move] = OWN

    let reply, winner
    if (findRow(cells, move)) winner = 'x'
    else {
        reply = findBestMove(cells, level)
        cells[reply] = OPPONENT
        if (findRow(cells, reply)) winner = 'o'
    }

    const played = winner === 'x' ? [...moves, move] : [...moves, move, reply]
    const startedAt = row.started_at ?? new Date().toISOString()

    // only if nobody else moved in the meantime: sending many moves at once does not let anyone pick the best answer
    const [saved] = await db(`rounds?player=eq.${player}&round=eq.${round}&turn=eq.${turn}&is_over=is.false`, 'PATCH', {
        moves: played,
        turn: played.length,
        started_at: startedAt,
        is_over: !!winner,
        level: winner === 'x' ? level % LAST_LEVEL + 1 : level,
    })
    if (!saved) return playMove(player, round, turn, move) // the check at the top answers

    if (!row.started_at) await note({ name: 'start', level, player })
    if (winner) {
        const seconds = Math.min(86400, Math.round((Date.now() - Date.parse(startedAt)) / 1000))
        await note({ name: winner === 'x' ? 'win' : 'lose', level, player, seconds })
        // a game that is not kept is no reason to stop the player
        await db('games', 'POST', { player, level, winner, moves: played }, 'return=minimal').catch(console.error)
    }

    return answer({ reply })
}

Deno.serve(async request => {

    if (request.method === 'OPTIONS') return new Response(null, { headers: HEADERS })
    if (request.method !== 'POST') return answer({ error: 'POST only' }, 405)

    const { player, round, turn, move, resume, level, top, name, stats } = await request.json().catch(() => null) ?? {}

    if (!UUID.test(player)) return answer({ error: 'bad player' }, 400)

    try {
        const address = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]
        if (address && await isFlooding(address)) return answer({ error: 'slow down' }, 429)

        if (top && stats) return answer(await db('rpc/level_stats', 'POST', {}))
        if (top) return await showRanks(player, name)

        if (round === undefined) return await (resume ? resumeRound(player) : openRound(player, level))

        const isValid = UUID.test(round) && Number.isInteger(turn) && turn >= 0
            && Number.isInteger(move) && move >= 0 && move < SIZE * SIZE
        return isValid ? await playMove(player, round, turn, move) : answer({ error: 'bad move' }, 400)
    } catch (error) {
        console.error(error)
        return answer({ error: 'server error' }, 500)
    }
})
