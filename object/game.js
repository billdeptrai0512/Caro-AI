import { Board, playSound } from "./board.js"
import { showAd } from "./ad.js"
import { AIPlayer } from "./player.js"
import { TAUNTS } from "./taunts.js"
import { EMPTY, OWN, OPPONENT, findFive } from "./rules.js"

const DIRECTIONS = [
    [0, 1],  // Horizontal
    [1, 0],  // Vertical
    [1, -1], // Diagonal down-left
    [1, 1]   // Diagonal down-right
]

// upright screens get a taller board; it keeps its shape if the phone is rotated later
const ROWS = matchMedia('(orientation: portrait)').matches ? 20 : 15
const COLUMNS = 15

const winningScreen = document.getElementById('winning');
const losingScreen = document.getElementById('losing');
const winningButton = document.getElementById('winningButton')
const losingButton = document.getElementById('losingButton')
const levelNumber = document.querySelector('#level .number')
const pips = document.querySelectorAll('.pips i')

export class Game {

    isOver = false
    level = 1 // the bot gets harder with each one
    playerOne = { mark: 'x' }
    playerTwo = new AIPlayer('o')

    constructor() {

        this.board = new Board(ROWS, COLUMNS, this)

        this.cells = this.board.cells

        winningButton.addEventListener('click', () => this.restart())

        // an ad, then the lost level again; level 1 is free, so newcomers are not scared off
        losingButton.addEventListener('click', async () => {
            if (this.level > 1) await showAd()
            this.restart()
        })

    }

    restart() {

        // only the levels won so far keep their cup
        pips.forEach((pip, i) => {
            if (i >= this.level - 1) pip.className = i === this.level - 1 ? 'now' : ''
        })

        levelNumber.textContent = this.level

        winningScreen.classList.remove('show');

        losingScreen.classList.remove('show');

        this.isOver = false

        this.board.createBoard(ROWS, COLUMNS);

        this.startGame()

    }

    async playBot() {

        // the easy levels answer at once: a short pause makes it feel like somebody is thinking
        const [[row, col]] = await Promise.all([
            this.playerTwo.findBestMove(this.cells, this.level),
            new Promise(resolve => setTimeout(resolve, 500))
        ])

        const cell = this.cells[row][col]

        this.board.displayMove(cell, this.playerTwo.mark)

        // when zoomed in, bring the bot's move into sight
        cell.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })

        this.checkWin(this.playerTwo.mark, row, col)

    }

    // the player opens levels 1, 3 and 5, the bot the others
    startGame() {

        if (this.level % 2) return

        this.board.isWaiting = true // the player cannot move first

        setTimeout(() => {

            this.board.displayMove(this.cells[ROWS >> 1][COLUMNS >> 1], this.playerTwo.mark)

            this.board.isWaiting = false

        }, 500)

    }

    endGame(winner) {

        // a draw: play the same level again
        let screen = winningScreen, button = winningButton
        let title = 'Hoà rồi!', subtitle = 'Ngang cơ', label = 'Chơi lại', notes = [523, 523]

        if (winner) pips[this.level - 1].className = winner

        if (winner === this.playerOne.mark) {

            const isLast = this.level === pips.length

            title = isLast ? 'Phá đảo rồi!' : 'Ghê đó fen!'
            subtitle = isLast ? `Vượt hết ${pips.length} level` : 'Respect'
            notes = [523, 659, 784, 1047]
            this.level = isLast ? 1 : this.level + 1
            if (!isLast) label = 'Tiếp tục'

        } else if (winner === this.playerTwo.mark) {

            screen = losingScreen
            button = losingButton
            title = TAUNTS[Math.floor(Math.random() * TAUNTS.length)]
            label = 'Thử lại'
            notes = [392, 330, 262]

        }

        const [titleElement, subtitleElement] = screen.querySelectorAll('.winning-message > div, .losing-message > div')

        titleElement.textContent = title

        if (subtitleElement) subtitleElement.textContent = subtitle // the losing banner has one line

        button.textContent = label

        screen.classList.add('show')

        playSound(notes, .4, 1)
    }

    checkWin(mark, row, col) {

        const line = this.getWinningLine(mark, row, col)

        if (!line && !this.board.isFull()) {
            return mark === this.playerOne.mark ? this.playBot() : undefined
        }

        this.isOver = true

        this.board.cancelCells()

        this.board.setZoom(1) // show the whole board

        if (line) this.board.highlightWinning(line)

        setTimeout(() => this.endGame(line && mark), 1500)

    }

    // the cells of the winning row through (row, col), or null
    getWinningLine(mark, row, col) {

        const toCode = cell => cell?.classList.contains(mark) ? OWN : cell?.matches('.x, .o') ? OPPONENT : EMPTY

        for (const [dRow, dCol] of DIRECTIONS) {

            const cells = Array.from({ length: 11 }, (_, i) => this.cells[row + (i - 5) * dRow]?.[col + (i - 5) * dCol])
            const five = findFive(cells.map(toCode))

            if (five) return cells.slice(five[0], five[1] + 1)
        }

        return null
    }

}
