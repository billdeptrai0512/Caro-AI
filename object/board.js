import { SIZE, MIDDLE } from './rules.js'

let audio

// phones can leave the sound stuck after a call or another app: start afresh when the player comes back
document.addEventListener('visibilitychange', () => {

    if (document.hidden) return

    audio?.close()
    audio = undefined

})

// notes one after the other; by default each one drops an octave, like a wooden "tock"
export async function playSound(notes, length = .1, drop = 2) {

    if (navigator.userActivation?.hasBeenActive === false) return // browsers only allow sound after a first tap

    audio ??= new AudioContext()
    await audio.resume() // it needs a moment to start, and phones pause it in the background

    notes.forEach((pitch, i) => {

        const start = audio.currentTime + i * .15
        const tone = audio.createOscillator()
        const volume = audio.createGain()

        tone.frequency.setValueAtTime(pitch, start)
        tone.frequency.exponentialRampToValueAtTime(pitch / drop, start + length)
        volume.gain.setValueAtTime(.4, start)
        volume.gain.exponentialRampToValueAtTime(.001, start + length)

        tone.connect(volume).connect(audio.destination)
        tone.start(start)
        tone.stop(start + length)

    })

}

const MIN_ZOOM = .5, MAX_ZOOM = 2

export class Board {
    constructor(game) {
        this.board = document.getElementById('board')
        this.view = this.board.parentElement // the window onto the board
        this.zoom = 1
        this.game = game
        this.isWaiting = false // the bot has not replied yet
        this.board.addEventListener('click', ({ target }) => target.matches('.cell') && this.handleClick(target))
        this.enableZoom()
        this.enableDrag()
        matchMedia('(orientation: portrait)').addEventListener('change', () => { // phone was rotated
            const row = document.querySelectorAll('.highlight')
            row.length > 1 ? this.clear(row[2]) : this.show(row[0] ?? this.middle)
        })
    }

    get middle() {
        return this.cells[MIDDLE]
    }

    // the point (x, y) of the screen stays in place
    setZoom(zoom, x = innerWidth / 2, y = innerHeight / 2) {

        const { board, view } = this
        const before = board.getBoundingClientRect()

        // never so small that the board leaves a gap in the window
        const fit = Math.max(view.clientWidth, view.clientHeight) / before.width * this.zoom

        this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit, zoom))

        board.style.setProperty('--zoom', this.zoom)

        const after = board.getBoundingClientRect()

        view.scrollLeft += after.left + (x - before.left) / before.width * after.width - x
        view.scrollTop += after.top + (y - before.top) / before.height * after.height - y

    }

    // back to the normal size with this cell in the middle, and only whole cells in sight
    show(cell) {

        this.setZoom(1)

        const index = this.cells.indexOf(cell)
        const size = cell.getBoundingClientRect().width

        this.view.scrollLeft = (index % SIZE - (Math.round(this.view.clientWidth / size) >> 1)) * size
        this.view.scrollTop = (Math.floor(index / SIZE) - (Math.round(this.view.clientHeight / size) >> 1)) * size

    }

    // glides to a cell that is out of sight; the board stays still when it can be seen
    reveal(cell) {
        cell.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    }

    // glides the winning row, by its middle cell, out of the way of the ending banner in the middle of the window
    clear(cell) {

        const { board, view } = this
        const getSize = () => cell.getBoundingClientRect().width

        // at least 15 cells in sight, or five in a column do not fit next to the banner
        this.setZoom(Math.min(this.zoom, this.zoom * view.clientHeight / getSize() / 15))

        const size = getSize(), index = this.cells.indexOf(cell)
        const left = (index % SIZE + .5) * size - view.clientWidth / 2
        const middle = (Math.floor(index / SIZE) + .5) * size - view.clientHeight / 2
        const away = size * 2.7 + Math.max(40, size / this.zoom * 1.5) // half the row and half the banner, which does not zoom

        // above the banner; below it when the board ends too soon
        const isLow = middle + away > board.offsetHeight - view.clientHeight
        view.scrollTo({ left, top: middle + (isLow ? -away : away), behavior: 'smooth' })

    }

    // two fingers or the mouse wheel zoom; one finger pans, which is the browser's own scrolling
    enableZoom() {

        const { view } = this
        let lastDistance = 0

        view.addEventListener('wheel', (e) => {

            e.preventDefault()

            this.setZoom(this.zoom * Math.exp(-e.deltaY / 1000), e.clientX, e.clientY)

        }, { passive: false })

        view.addEventListener('touchstart', () => lastDistance = 0, { passive: true })

        view.addEventListener('touchmove', (e) => {

            if (e.touches.length !== 2) return

            if (e.cancelable) e.preventDefault()

            const [a, b] = e.touches
            const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)

            if (lastDistance) {
                this.setZoom(this.zoom * distance / lastDistance, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
            }

            lastDistance = distance

        }, { passive: false })

    }

    // the mouse drags the board; fingers already do, by scrolling
    enableDrag() {

        const { view } = this
        let last, isDragging

        view.addEventListener('pointerdown', (e) => {
            last = e
            isDragging = false
        })

        view.addEventListener('pointermove', (e) => {

            if (e.pointerType !== 'mouse' || e.buttons !== 1 || !last) return

            // a hand that shakes a little still plays a move
            if (!isDragging && Math.hypot(e.clientX - last.clientX, e.clientY - last.clientY) < 5) return

            isDragging = true
            view.setPointerCapture(e.pointerId) // keeps going outside the frame
            view.scrollBy(last.clientX - e.clientX, last.clientY - e.clientY)
            last = e

        })

        // letting go is not a move
        view.addEventListener('click', e => isDragging && e.stopPropagation(), true)

    }

    createBoard() {

        this.board.innerHTML = '<div class="cell"></div>'.repeat(SIZE * SIZE)
        this.cells = [...this.board.children] // row after row
        this.show(this.middle)

    }

    displayMove(cell, mark) {

        document.querySelector('.highlight')?.classList.remove('highlight')

        cell.classList.add(mark, 'highlight')

        playSound([mark === 'x' ? 800 : 500])

    }

    // counts the marks one by one, then resolves
    async highlightWinning(cells) {

        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

        for (const [i, cell] of cells.entries()) {

            await sleep(350)

            cell.classList.add('highlight')

            playSound([500 + 100 * i]) // climbs with every mark

        }

        await sleep(500)

    }

    async handleClick(cell) {

        if (this.game.isOver || this.isWaiting || cell.matches('.x, .o')) return

        this.displayMove(cell, 'x')

        this.isWaiting = true

        await this.game.checkWin('x', cell)

        this.isWaiting = false

    }

}
