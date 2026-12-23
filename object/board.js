let audio

// phones can leave the sound stuck after a call or another app: start afresh when the player comes back
document.addEventListener('visibilitychange', () => {

    if (document.hidden) return

    audio?.close()
    audio = undefined

})

// notes one after the other; by default each one drops an octave, like a wooden "tock"
export async function playSound(notes, length = .1, drop = 2) {

    audio ??= new AudioContext() // browsers only allow sound after a first tap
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

export class Board {
    constructor(row, column, game) {
        this.cells = []
        this.createBoard(row, column)
        this.game = game
        this.isWaiting = false // the bot has not replied yet
        this.enablePinch()
        matchMedia('(orientation: portrait)').addEventListener('change', () => this.setZoom(1)) // phone was rotated
    }

    // zoom 1 = the whole board fits; the point (x, y) of the screen stays in place
    setZoom(zoom, x = innerWidth / 2, y = innerHeight / 2) {

        const board = document.getElementById('board')
        const view = board.parentElement
        const before = board.getBoundingClientRect()

        this.zoom = Math.min(3, Math.max(1, zoom))

        board.style.setProperty('--zoom', this.zoom)

        const after = board.getBoundingClientRect()

        view.scrollLeft += after.left + (x - before.left) / before.width * after.width - x
        view.scrollTop += after.top + (y - before.top) / before.height * after.height - y

    }

    // two fingers zoom; one finger pans, which is the browser's own scrolling
    enablePinch() {

        const view = document.getElementById('board').parentElement
        let lastDistance = 0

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

    createBoard(row, column) {

        const board = document.getElementById('board')

        board.innerHTML = ''

        document.documentElement.style.setProperty('--rows', row)

        for (let r = 0; r < row; r++) {

            this.cells[r] = []

            for (let c = 0; c < column; c++) {

                let cell = this.createCell(r, c)

                this.cells[r][c] = cell

                board.appendChild(cell);
                
            }
        }

        this.setZoom(1)

    }

    createCell(row, column) {
        
        let cell = document.createElement("div")

        cell.classList.add("cell")

        cell.addEventListener('click', () => this.handleClick(row, column))

        return cell

    }

    cancelCells() {

        this.cells.flat().forEach(cell => cell.style.cursor = 'not-allowed')

    }

    isFull() {

        return this.cells.flat().every(cell => cell.matches('.x, .o'))

    }

    displayMove(cell, mark) {

        document.querySelector('.highlight')?.classList.remove('highlight')

        cell.classList.add(mark, 'highlight')

        playSound([mark === 'x' ? 800 : 500])

    }

    highlightWinning(array) {

        array.forEach((cell, i) => setTimeout(() => {

            cell.classList.add('highlight')

            playSound([500 + 100 * i]) // climbs with every mark

        }, 200 * (i + 1)))

    }

    async handleClick(row, column) {

        const cell = this.cells[row][column]

        if (this.game.isOver || this.isWaiting || cell.matches('.x, .o')) return

        const mark = this.game.playerOne.mark

        this.displayMove(cell, mark)

        this.isWaiting = true

        await this.game.checkWin(mark, row, column)

        this.isWaiting = false

    }

}
