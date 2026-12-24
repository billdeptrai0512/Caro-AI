// Talks to the referee (supabase/functions/play), who keeps the level and plays the bot.
// Without it, the bot in this browser takes over so the game goes on, but that round does not count.

import { SERVER, KEY, isLocal, getPlayer } from "./diary.js"
import { getOpening } from "./rules.js"

let worker // the bot of this browser, in its own thread so the page never freezes
let round  // undefined: the referee is not in this round

async function ask(body) {

    for (let tries = 3; tries; tries--) {
        const response = await fetch(`${SERVER}/functions/v1/play`, {
            method: 'POST',
            headers: { apikey: KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ player: getPlayer(), ...body }),
            signal: AbortSignal.timeout(5000)
        }).catch(() => {})

        if (response?.ok) return response.json()
        if (!response && !body.round || response?.status < 500) break // not there, or it said no
        await new Promise(resolve => setTimeout(resolve, 1000))
    }

    throw new Error('no referee')
}

// level: only used without the referee, who knows the real one. moves: the marks already on the board
// resume: go on with the unfinished round, if there is one
export async function openRound(level, resume) {

    round = undefined

    if (!isLocal) try {
        const opened = await ask({ resume })
        round = opened.round
        return opened
    } catch {}

    return { level, moves: getOpening(level) }
}

// cells: the board after this move, row after row. Resolves to the cell the bot picks, or undefined after a win
export async function sendMove(cells, move, level, isWon) {

    if (round) try {
        return (await ask({ round, turn: cells.filter(Boolean).length - 1, move })).reply
    } catch {
        round = undefined
    }

    if (isWon) return

    if (!worker) {
        worker = new Worker(new URL('./engine.js', import.meta.url), { type: 'module' })
        // without the bot the game would wait forever
        worker.onerror = () => confirm('Bot gặp lỗi. Tải lại trang?') && location.reload()
    }

    return new Promise(resolve => {
        worker.onmessage = ({ data }) => resolve(data)
        worker.postMessage({ cells, level })
    })

}
