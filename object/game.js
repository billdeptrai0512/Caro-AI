import { Board, playSound } from "./board.js"
import { preloadAd, showAd } from "./break.js"
import { note } from "./diary.js"
import { findBestMove } from "./player.js"
import { WINS, FINAL_WINS, TAUNTS } from "./taunts.js"
import { EMPTY, OWN, OPPONENT, SIZE, findFive } from "./rules.js"

const DIRECTIONS = [
    [0, 1],  // Horizontal
    [1, 0],  // Vertical
    [1, -1], // Diagonal down-left
    [1, 1]   // Diagonal down-right
]

const pick = lines => lines[Math.floor(Math.random() * lines.length)]

const winningScreen = document.getElementById('winning');
const losingScreen = document.getElementById('losing');
const winningButton = document.getElementById('winningButton')
const losingButton = document.getElementById('losingButton')
const pips = document.querySelectorAll('.pips i')

// the thumb and the confetti burst out above the banner, then take the place of the badge just won
function celebrate(pip) {

    const from = winningScreen.getBoundingClientRect(), to = pip.getBoundingClientRect()

    pip.style.setProperty('--dx', `${from.x + from.width / 2 - to.x - to.width / 2}px`)
    pip.style.setProperty('--dy', `${from.y - to.y - to.height * 2.1}px`)
    pip.className = 'x won'
}

class Game {

    isOver = false
    level = Math.min(pips.length, Math.max(1, localStorage.getItem('level') | 0)) // the bot gets harder with each one

    constructor() {

        this.board = new Board(this)

        winningButton.addEventListener('click', () => this.playOn())

        // an ad, then the lost level again; level 1 is free, so newcomers are not scared off
        losingButton.addEventListener('click', async () => {
            if (this.level > 1) {
                note('ad', ...this.ending)
                await showAd()
                note('watched', ...this.ending)
            }
            localStorage.removeItem('lost')
            this.playOn()
        })

        this.restart()

        note('visit', this.level)

        // a refresh does not skip the ad
        if (localStorage.getItem('lost')) {
            this.isOver = true
            this.endGame('o')
        }

    }

    playOn() {
        note('next', ...this.ending)
        this.restart()
    }

    restart() {

        // the levels won so far show their thumb
        pips.forEach((pip, i) => pip.className = i < this.level - 1 ? 'x' : i === this.level - 1 ? 'now' : '')

        pips[0].parentElement.ariaLabel = `Level ${this.level}`

        winningScreen.classList.remove('show');

        losingScreen.classList.remove('show');

        this.isOver = false

        this.board.createBoard()

        this.startGame()

    }

    async playBot() {

        // the easy levels answer at once: a short pause makes it feel like somebody is thinking
        const [move] = await Promise.all([
            findBestMove(this.board.cells, this.level),
            new Promise(resolve => setTimeout(resolve, 500))
        ])

        const cell = this.board.cells[move]

        this.board.displayMove(cell, 'o')

        this.board.reveal(cell)

        this.checkWin('o', cell)

    }

    // the player opens levels 1 and 3, the bot level 2
    startGame() {

        if (this.level % 2) return

        this.board.isWaiting = true // the player cannot move first

        setTimeout(() => {

            this.board.displayMove(this.board.middle, 'o')

            this.board.isWaiting = false

        }, 500)

    }

    endGame(winner) {

        let screen = winningScreen
        let title, label, notes

        const pip = pips[this.level - 1], level = this.level

        if (winner === 'x') {

            const isLast = this.level === pips.length

            title = pick(isLast ? FINAL_WINS : WINS)
            label = isLast ? 'Chơi lại' : 'Tiếp tục'
            notes = [523, 659, 784, 1047]
            this.level = isLast ? 1 : this.level + 1
            localStorage.setItem('level', this.level) // survives a refresh

        } else {

            screen = losingScreen
            title = pick(TAUNTS[this.level - 1])
            label = 'Thử lại'
            notes = [392, 330, 262]
            pip.className = 'o'
            if (this.level > 1) preloadAd()

        }

        this.ending = [level, title]
        // no time: the page was refreshed on the losing banner, this round is noted already
        if (this.seconds !== undefined) note(screen === winningScreen ? 'win' : 'lose', ...this.ending, this.seconds)

        screen.querySelector('div').textContent = title

        screen.querySelector('button').textContent = label

        screen.classList.add('show')

        if (screen === winningScreen) celebrate(pip)

        playSound(notes, .4, 1)
    }

    checkWin(mark, cell) {

        if (mark === 'x' && document.querySelectorAll('.cell.x').length === 1) {
            this.startedAt = Date.now()
            note('start', this.level)
        }

        const line = this.getWinningLine(mark, this.board.cells.indexOf(cell))

        if (!line) return mark === 'x' ? this.playBot() : undefined

        this.isOver = true

        this.seconds = Math.round((Date.now() - this.startedAt) / 1000)

        if (mark === 'o') localStorage.setItem('lost', true)

        line[2].style.scrollMargin = 'calc(var(--cell-size) * 3.5)' // its neighbours have to be in sight too
        this.board.reveal(line[2])

        this.board.highlightWinning(line).then(() => this.endGame(mark))

    }

    // the cells of the winning row through this one, or null
    getWinningLine(mark, index) {

        const row = Math.floor(index / SIZE), col = index % SIZE
        const cellAt = (r, c) => c >= 0 && c < SIZE ? this.board.cells[r * SIZE + c] : undefined

        const toCode = cell => cell?.classList.contains(mark) ? OWN : cell?.matches('.x, .o') ? OPPONENT : EMPTY

        for (const [dRow, dCol] of DIRECTIONS) {

            const cells = Array.from({ length: 11 }, (_, i) => cellAt(row + (i - 5) * dRow, col + (i - 5) * dCol))
            const five = findFive(cells.map(toCode))

            if (five) return cells.slice(five[0], five[1] + 1)
        }

        return null
    }

}

new Game()
