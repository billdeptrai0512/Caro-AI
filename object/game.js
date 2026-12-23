import { Board, playSound } from "./board.js"
import { AIPlayer } from "./player.js"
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
const roundNumber = document.querySelector('#round .number')
const pips = document.querySelectorAll('.pips i')
const pointsNumber = document.querySelector('#points .number')

export class Game {

    isOver = false
    round = pips.length // rounds left, this one included
    points = 0
    playerOne = { mark: 'x' }
    playerTwo = new AIPlayer('o')

    constructor() {

        this.board = new Board(ROWS, COLUMNS, this)

        this.cells = this.board.cells

        winningButton.addEventListener('click', () => this.restart())

        losingButton.addEventListener('click', () => this.restart())

    }

    restart() {

        if (this.round === 0) return location.reload()

        winningScreen.classList.remove('show');

        losingScreen.classList.remove('show');

        this.isOver = false

        this.board.createBoard(ROWS, COLUMNS);

        this.startGame()

    }

    async playBot() {

        const [row, col] = await this.playerTwo.findBestMove(this.cells)

        const cell = this.cells[row][col]

        this.board.displayMove(cell, this.playerTwo.mark)

        // when zoomed in, bring the bot's move into sight
        cell.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })

        this.checkWin(this.playerTwo.mark, row, col)

    }

    // the player opens the first round, then they take turns
    startGame() {

        if ((pips.length - this.round) % 2 === 0) return

        this.board.isWaiting = true // the player cannot move first

        setTimeout(() => {

            this.board.displayMove(this.cells[ROWS >> 1][COLUMNS >> 1], this.playerTwo.mark)

            this.board.isWaiting = false

        }, 500)

    }

    endGame(winner) {

        let screen = winningScreen, button = winningButton
        let points = 0, title = 'Hoà rồi!', subtitle = 'Ngang cơ', label = 'Chơi Tiếp', notes = [523, 523]

        if (winner === this.playerOne.mark) {

            points = 10
            title = 'Ghê đó fen!'
            subtitle = 'Respect'
            notes = [523, 659, 784, 1047]

        } else if (winner === this.playerTwo.mark) {

            screen = losingScreen
            button = losingButton
            points = -2
            title = 'Thua mất tiu...'
            subtitle = 'UwU'
            label = 'Thử lại'
            notes = [392, 330, 262]

        }

        pips[pips.length - this.round].className = winner || 'draw'

        this.round -= 1

        this.points += points

        roundNumber.textContent = Math.min(pips.length - this.round + 1, pips.length) // this.round counts down, people count up

        pointsNumber.textContent = this.points

        const isLastRound = this.round === 0

        const [titleElement, subtitleElement] = screen.querySelectorAll('.winning-message > div, .losing-message > div')

        titleElement.textContent = title

        subtitleElement.textContent = isLastRound ? `Tổng điểm: ${this.points}` : subtitle

        button.textContent = isLastRound ? 'Chơi lại từ đầu' : label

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
