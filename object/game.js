import { Board, playSound } from "./board.js"
import { preloadAd, showAd } from "./break.js"
import { AIPlayer } from "./player.js"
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
const levelNumber = document.querySelector('#level .number')
const pips = document.querySelectorAll('.pips i')

// the thumb and the confetti burst out above the banner, then take the place of the badge just won
function celebrate(pip) {

    const from = winningScreen.getBoundingClientRect(), to = pip.getBoundingClientRect()

    pip.style.setProperty('--dx', `${from.x + from.width / 2 - to.x - to.width / 2}px`)
    pip.style.setProperty('--dy', `${from.y - to.y - to.height * 2.1}px`)
    pip.className = 'x won'
}

export class Game {

    isOver = false
    level = Math.min(pips.length, Math.max(1, localStorage.getItem('level') | 0)) // the bot gets harder with each one
    playerOne = { mark: 'x' }
    playerTwo = new AIPlayer('o')

    constructor() {

        this.board = new Board(this)

        winningButton.addEventListener('click', () => this.restart())

        // an ad, then the lost level again; level 1 is free, so newcomers are not scared off
        losingButton.addEventListener('click', async () => {
            if (this.level > 1) await showAd()
            localStorage.removeItem('lost')
            this.restart()
        })

        this.restart()

        // a refresh does not skip the ad
        if (localStorage.getItem('lost')) {
            this.isOver = true
            this.endGame(this.playerTwo.mark)
        }

    }

    restart() {

        // the levels won so far show their thumb
        pips.forEach((pip, i) => pip.className = i < this.level - 1 ? 'x' : i === this.level - 1 ? 'now' : '')

        levelNumber.textContent = this.level

        winningScreen.classList.remove('show');

        losingScreen.classList.remove('show');

        this.isOver = false

        this.board.createBoard()

        this.startGame()

    }

    async playBot() {

        // the easy levels answer at once: a short pause makes it feel like somebody is thinking
        const [move] = await Promise.all([
            this.playerTwo.findBestMove(this.board.cells, this.level),
            new Promise(resolve => setTimeout(resolve, 500))
        ])

        const cell = this.board.cells[move]

        this.board.displayMove(cell, this.playerTwo.mark)

        // bring the bot's move into sight
        cell.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })

        this.checkWin(this.playerTwo.mark, cell)

    }

    // the player opens levels 1 and 3, the bot level 2
    startGame() {

        if (this.level % 2) return

        this.board.isWaiting = true // the player cannot move first

        setTimeout(() => {

            this.board.displayMove(this.board.middle, this.playerTwo.mark)

            this.board.isWaiting = false

        }, 500)

    }

    endGame(winner) {

        let screen = winningScreen
        let title, label, notes

        const pip = pips[this.level - 1]

        if (winner === this.playerOne.mark) {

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

        screen.querySelector('div').textContent = title

        screen.querySelector('button').textContent = label

        screen.classList.add('show')

        if (screen === winningScreen) celebrate(pip)

        playSound(notes, .4, 1)
    }

    checkWin(mark, cell) {

        const line = this.getWinningLine(mark, this.board.cells.indexOf(cell))

        if (!line) return mark === this.playerOne.mark ? this.playBot() : undefined

        this.isOver = true

        if (mark === this.playerTwo.mark) localStorage.setItem('lost', true)

        this.board.show(line[2])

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
