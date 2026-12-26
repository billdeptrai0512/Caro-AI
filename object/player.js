// Talks to the referee (supabase/functions/play), who keeps the level and plays the bot.
// When it is away as a round opens, the bot in this browser plays it, but that round does not count.

import { SERVER, KEY, isLocal, getPlayer } from "./diary.js"
import { getOpening } from "./rules.js"

let worker // the bot of this browser, in its own thread so the page never freezes
let round  // undefined: the referee is not in this round

const message = document.getElementById('message')
export const say = text => message.textContent = text

// the same, with a button to answer
export function offer(text, label, action) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = action
    say(text)
    message.append(button)
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// undefined when there is no answer, or only half of one
export const ask = body => fetch(`${SERVER}/functions/v1/play`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: getPlayer(), ...body }),
    signal: AbortSignal.timeout(5000)
}).then(async response => ({ status: response.status, body: response.ok && await response.json() })).catch(() => {})

// level: only used without the referee, who knows the real one. moves: the marks already on the board
// resume: go on with the unfinished round, if there is one. chosen: another level the player wants
export async function openRound(level, resume, chosen) {

    round = undefined

    for (let tries = isLocal ? 0 : 3; tries; tries--) {
        const response = await ask({ resume, level: chosen })
        if (response?.body) {
            const opened = response.body
            round = opened.round
            localStorage.setItem('level', opened.level) // where to go on when the referee is away
            return { ...opened, isCounted: true }
        }
        if (!response) break // not there
        await sleep(1000)
    }

    level = chosen ?? level
    return { level, moves: getOpening(level), isCounted: false }
}

// cells: the board after this move, row after row. Resolves to the cell the bot picks, or undefined after a win
export async function sendMove(cells, move, level, isWon) {

    const said = message.textContent // the game's own words, back after a lost connection

    // the referee keeps the round, so a lost connection only means waiting
    while (round) {
        const response = await ask({ round, turn: cells.filter(Boolean).length - 1, move })
        if (response?.body) {
            if (message.textContent !== said) say(said)
            return response.body.reply
        }
        if (response?.status === 409) return stop()
        say('Mất mạng, đang thử lại…')
        await sleep(1500)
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

// the round went on in another tab: this one waits until the player takes it back
function stop() {
    offer('Mở ở tab khác', 'Chơi ở đây', () => location.reload())
    return new Promise(() => {})
}
