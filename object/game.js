import { Board, playSound } from "./board.js"
import { preloadAd, showAd } from "./break.js"
import { note } from "./diary.js"
import { openRound, sendMove, say } from "./player.js"
import { formatTime } from "./ranks.js"
import { WINS, FINAL_WINS, TAUNTS } from "./taunts.js"
import { EMPTY, OWN, OPPONENT, findRow } from "./rules.js"

const pick = lines => lines[Math.floor(Math.random() * lines.length)]

const winningScreen = document.getElementById('winning');
const losingScreen = document.getElementById('losing');
const winningButton = document.getElementById('winningButton')
const losingButton = document.getElementById('losingButton')
const pips = document.querySelectorAll('.pips i')

// the thumb and the confetti burst out next to the banner, then take the place of the badge just won
function celebrate(pip) {

    const from = winningScreen.getBoundingClientRect(), to = pip.getBoundingClientRect()

    pip.style.setProperty('--dx', `${from.x + from.width / 2 - to.x - to.width / 2}px`)
    // below the banner
    pip.style.setProperty('--dy', `${from.bottom + to.height * 1.1 - to.y}px`)
    pip.className = 'x won'
}

class Game {

    isOver = false
    level = +localStorage.getItem('level') || 1 // the bot gets harder with each one; the referee knows the real one
    startedAt // the player's first mark in this round, like the referee counts
    times = JSON.parse(localStorage.getItem('times') ?? '[]') // of the levels won so far

    constructor() {

        this.board = new Board(this)

        winningButton.addEventListener('click', () => this.playOn())

        // an ad, then the lost level again; level 1 is free, so newcomers are not scared off
        losingButton.addEventListener('click', () => this.retry())

        // the leaderboard closes with the level to play, if one was picked there
        const ranks = document.getElementById('ranks')
        ranks.addEventListener('close', () => ranks.returnValue && this.play(+ranks.returnValue))

        this.begin()

        setInterval(() => this.isOver || this.showTime(), 250)

    }

    // the time of this round, next to its level; it stands at 0:00 until the player's first mark
    showTime() {
        const time = this.startedAt ? Date.now() - this.startedAt : 0
        return pips[this.level - 1].firstChild.textContent = formatTime(Math.round(time / 1000))
    }

    async begin() {

        await this.restart(true) // a refresh keeps the marks

        note('visit', this.level)

        // a refresh does not skip the ad
        if (localStorage.getItem('lost')) {
            this.isOver = true
            this.endGame('o', true) // noted before the refresh
        }

    }

    async retry(chosen) {
        if (this.level > 1) {
            note('ad', ...this.ending)
            await showAd()
            note('watched', ...this.ending)
        }
        localStorage.removeItem('lost')
        this.playOn(chosen)
    }

    playOn(chosen) {
        if (!this.isOver) return // tapped twice
        note('next', ...this.ending)
        this.restart(false, chosen)
    }

    // leaves this round for another level; that does not skip the ad after a loss
    async play(level) {
        if (this.startedAt && !this.isOver && !confirm('Bỏ ván đang chơi?')) return
        // a round that went on in another tab (its button is in the message) is not waited for
        const isBusy = () => !document.querySelector('#message button')
            && (this.board.isWaiting || this.isOver && !document.querySelector('.ending-screen.show'))
        while (isBusy()) await new Promise(resolve => setTimeout(resolve, 100)) // the bot's answer belongs to this round
        if (losingScreen.matches('.show')) this.retry(level)
        else if (this.isOver) this.playOn(level)
        else this.restart(false, level)
    }

    async restart(resume, chosen) {

        this.isOver = false
        this.startedAt = undefined

        winningScreen.classList.remove('show');

        losingScreen.classList.remove('show');

        this.board.createBoard()

        this.board.isWaiting = true // the player cannot move before the round is open

        say('')
        const slow = setTimeout(say, 500, 'Đang vào ván…')

        const { level, moves, isCounted, elapsed } = await openRound(this.level, resume, chosen)
        clearTimeout(slow)

        this.level = level

        // the levels won so far show their thumb and their time
        pips.forEach((pip, i) => {
            pip.className = i < this.level - 1 ? 'x' : i === this.level - 1 ? 'now' : ''
            pip.firstChild.textContent = i < this.level - 1 ? this.times[i] ?? '' : ''
        })

        if (elapsed !== undefined) this.startedAt = Date.now() - elapsed // goes on after a refresh

        pips[0].parentElement.ariaLabel = `Level ${this.level}`

        if (moves.length) await new Promise(resolve => setTimeout(resolve, 500))

        // the player is to move, so an odd number of marks means the bot began
        const own = moves.length % 2
        this.notice = isCounted ? '' : 'Không có kết nối: ván này không được tính.' // stays all round
        const opening = `${own ? 'Bot đi trước' : 'Lượt của bạn'}. Nối 5 quân là thắng`
        say(this.notice || (moves.length > own ? '' : opening))
        moves.forEach((move, i) => this.board.displayMove(this.board.cells[move], i % 2 === own ? 'x' : 'o'))
        if (moves.length) this.board.reveal(this.board.cells[moves.at(-1)])

        this.board.isWaiting = false

    }

    // the bot plays its answer to the mark in this cell
    async playBot(cells, index) {

        const pip = pips[this.level - 1]
        pip.classList.add('thinking')

        // the easy levels answer at once: a short pause makes it feel like somebody is thinking
        const [move] = await Promise.all([
            sendMove(cells, index, this.level, false),
            new Promise(resolve => setTimeout(resolve, 500))
        ])

        pip.classList.remove('thinking')

        const cell = this.board.cells[move]

        this.board.displayMove(cell, 'o')

        this.board.reveal(cell)

        return this.checkWin('o', cell)

    }

    endGame(winner, isNoted = false) {

        let screen = winningScreen
        let title, label, notes

        const pip = pips[this.level - 1], level = this.level

        if (winner === 'x') {

            const isLast = this.level === pips.length

            title = pick(isLast ? FINAL_WINS : WINS)
            label = isLast ? 'Chơi lại' : 'Tiếp tục'
            notes = [523, 659, 784, 1047]
            this.level = isLast ? 1 : this.level + 1

        } else {

            screen = losingScreen
            title = pick(TAUNTS[this.level - 1])
            label = 'Thử lại'
            notes = [392, 330, 262]
            if (this.level > 1) preloadAd()

        }

        this.ending = [level, title]
        say(this.notice)
        if (!isNoted) note('shown', ...this.ending)

        screen.querySelector('div').textContent = title

        screen.querySelector('button').textContent = label

        screen.classList.add('show')

        if (screen === winningScreen) celebrate(pip)

        playSound(notes, .4, 1)
    }

    checkWin(mark, cell) {

        this.startedAt ??= Date.now()

        const cells = this.board.cells.map(({ classList }) =>
            classList.contains('x') ? OWN : classList.contains('o') ? OPPONENT : EMPTY)
        const index = this.board.cells.indexOf(cell)

        const line = findRow(cells, index)?.map(i => this.board.cells[i])

        if (!line) {
            if (mark === 'o') return
            // would it win without the bot's marks? then both ends are blocked; said until the next move
            const isBlocked = findRow(cells.map(cell => cell === OWN ? OWN : EMPTY), index)
            say(isBlocked ? 'Bạn không thể thắng nếu bị chặn 2 đầu' : this.notice)
            return this.playBot(cells, index)
        }

        const time = this.showTime()

        this.isOver = true

        if (mark === 'o') localStorage.setItem('lost', true)
        else {
            this.times[this.level - 1] = time
            localStorage.setItem('times', JSON.stringify(this.times))
        }

        // the referee has to hear of the last move before the next round opens
        Promise.all([
            this.board.highlightWinning(line),
            mark === 'x' && sendMove(cells, index, this.level, true)
        ]).then(() => this.endGame(mark))

    }

}

new Game()
