// The leaderboards, one per level: who won it fastest. The referee keeps the times.
import { isLocal } from "./diary.js"
import { ask } from "./player.js"

export const formatTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, 0)}`

const dialog = document.getElementById('ranks')
const levels = [...dialog.querySelectorAll('[name=level]')]
const table = dialog.querySelector('tbody')
const status = dialog.querySelector('[role=status]')
const form = document.getElementById('naming')
const input = form.querySelector('input')
const rename = document.getElementById('rename')
const pill = dialog.querySelector('output')
const replay = document.getElementById('replay')

const crowd = document.getElementById('stats')

let stats = [] // per level: how many played, how many tried again, how many gave up
let rows // of all levels, once they are here
let asked = 0
let isNaming // the player's own row holds the form

// the leaderboard of the level that is picked
function show() {

    if (!rows) return

    const level = levels.findIndex(({ checked }) => checked) + 1
    const lines = rows.filter(row => row.level === level)

    table.replaceChildren(...lines.map(({ place, name, seconds, is_me }) => {
        const line = document.createElement('tr')
        line.className = !is_me ? '' : place > 11 ? 'me far' : 'me' // far: others stand in between
        for (const text of [place, name ?? 'Ẩn danh', formatTime(seconds)])
            line.insertCell().textContent = text // names come from strangers: never as HTML
        if (is_me) {
            rename.firstChild.textContent = name ?? 'Bạn (đặt tên)'
            line.cells[1].replaceChildren(isNaming ? form : rename, pill)
        } else if (!name) line.cells[1].className = 'nameless'
        return line
    }))

    table.parentElement.hidden = !lines.length
    status.textContent = lines.length ? '' : 'Chưa ai thắng level này.'

    const stat = stats.find(stat => stat.level === level)
    crowd.innerHTML = stat ? `<b>${stat.played}</b> đã chơi · <b>${stat.retried}</b> thử lại · <b>${stat.quit}</b> bỏ cuộc` : '' // only numbers of our own

    // a level opens once the one before it is won
    const best = Math.max(0, ...rows.filter(row => row.is_me).map(row => row.level))
    const [button] = replay
    button.value = level // game.js reads it when the dialog closes
    button.textContent = `${level > best ? 'Chơi' : 'Chơi lại'} level ${level}`
    replay.hidden = level > best + 1

}

// about saving the name: shows up, then fades away
function tell(text) {
    pill.textContent = text
    pill.animate({ opacity: [1, 1, 0] }, 2500)
}

// name: the player's new name, or undefined to only look
async function load(name) {

    if (isLocal) return status.textContent = 'Đang chạy thử trên máy: ván ở đây không được tính, bảng xếp hạng chỉ có trên trang thật.'

    if (name) tell('Đang lưu…')
    else if (!rows) status.textContent = 'Đang tải…'

    const turn = ++asked
    const [answer, counts] = (await Promise.all([ask({ top: true, name }), ask({ top: true, stats: true })])).map(a => a?.body)
    if (turn !== asked) return // a later question knows better

    if (!answer) return name ? tell('Lưu lỗi, thử lại nhé') : status.textContent = 'Chưa tải được bảng xếp hạng.'

    const isTyping = document.activeElement === input
    rows = answer
    stats = counts || stats
    if (name) isNaming = false
    show()
    if (isNaming && isTyping) input.focus() // it was moved to the new row
    if (name) tell('Đã lưu tên')

}

function startNaming() {
    isNaming = true
    input.value = rows.find(row => row.is_me).name ?? ''
    show()
    input.focus()
}

function open() {
    // on the level being played, or just won
    const now = [...document.querySelectorAll('.pips i')].findIndex(pip => pip.matches('.now, .won'))
    levels[Math.max(0, now)].checked = true
    isNaming = false
    dialog.returnValue = ''
    dialog.showModal()
    show()
}

// after a win: the player's place on this level, if they have no name yet
export async function getNamelessPlace(level) {
    rows = (await ask({ top: true }))?.body || rows
    return rows?.find(row => row.is_me && !row.name && row.level === level)?.place
}

export function askName() {
    open()
    startNaming()
}

for (const level of levels) level.addEventListener('change', show)

document.getElementById('ranksButton').addEventListener('click', () => {
    open()
    load()
})

rename.addEventListener('click', startNaming)

// a tap outside closes it; the frame and the empty space inside are the dialog too
const isOutside = ({ target, clientX: x, clientY: y }) => {
    const { left, right, top, bottom } = dialog.getBoundingClientRect()
    return target === dialog && (x < left || x > right || y < top || y > bottom)
}
let startsOutside // selecting the name with the mouse may end outside
dialog.addEventListener('pointerdown', e => startsOutside = isOutside(e))
dialog.addEventListener('click', e => startsOutside && isOutside(e) && dialog.close())

form.addEventListener('submit', e => {
    e.preventDefault()
    if (input.value.trim()) load(input.value)
})
