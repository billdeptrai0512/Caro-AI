const DIRECTIONS = [
    [0, 1],  // Horizontal
    [1, 0],  // Vertical
    [1, -1], // Diagonal down-left
    [1, 1]   // Diagonal down-right
]

const winningScreen = document.getElementById('winning');
const losingScreen = document.getElementById('losing');
const winningButton = document.getElementById('winningButton')
const losingButton = document.getElementById('losingButton')
const roundNumber = document.querySelector('#number.round')
const pointsNumber = document.querySelector('#number.points')

export class Game {

    isOver = false

    setBoard(board) {

        this.board = board

        this.cells = board.cells

    }

    setPlayer(playerOne, playerTwo) {   

        this.playerOne = playerOne

        this.playerTwo = playerTwo

        this.currentPlayer = playerOne

        this.firstPlayer2Move = playerOne

    }

    getWinningItem() {

        this.round = parseInt(roundNumber.innerHTML)
        
        this.points = parseInt(pointsNumber.innerHTML)

        winningButton.addEventListener('click', () => this.restart())

        losingButton.addEventListener('click', () => this.restart())

    }

    restart() {

        if (this.round === 0) return location.reload()

        winningScreen.classList.remove('show');

        losingScreen.classList.remove('show');

        this.isOver = false

        this.board.createBoard(15, 15);

        this.startGame()

    }

    async switchTurn() {

        this.currentPlayer = this.currentPlayer === this.playerOne ? this.playerTwo : this.playerOne

        if (this.currentPlayer === this.playerTwo) {

            const mark = this.playerTwo.mark

            const [row, col] = await this.playerTwo.findBestMove(this.cells)

            const cell = this.cells[row][col]

            this.board.displayMove(cell, mark)

            // when zoomed in, bring the bot's move into sight
            cell.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })

            this.checkWin(mark, cell)

        } 

    }

    startGame() {

        this.firstPlayer2Move = this.firstPlayer2Move === this.playerOne ? this.playerTwo : this.playerOne;

        this.currentPlayer = this.firstPlayer2Move

        if (this.firstPlayer2Move === this.playerTwo) {

            this.board.displayMove(this.cells[7][7], this.firstPlayer2Move.mark)

            return this.switchTurn()

        }

    }

    endGame(winningPlayer) {

        let screen = winningScreen, button = winningButton
        let points = 0, title = 'Hoà rồi!', subtitle = 'Ngang cơ', label = 'Chơi Tiếp'

        if (winningPlayer === this.playerOne) {

            points = 10
            title = 'Ghê đó fen!'
            subtitle = 'Respect'

        } else if (winningPlayer === this.playerTwo) {

            screen = losingScreen
            button = losingButton
            points = -2
            title = 'Thua mất tiu...'
            subtitle = 'UwU'
            label = 'Thử lại'

        }

        this.round -= 1

        this.points += points

        roundNumber.textContent = this.round

        pointsNumber.textContent = this.points

        const isLastRound = this.round === 0

        const [titleElement, subtitleElement] = screen.querySelectorAll('.winning-message > div, .losing-message > div')

        titleElement.textContent = title

        subtitleElement.textContent = isLastRound ? `Tổng điểm: ${this.points}` : subtitle

        button.textContent = isLastRound ? 'Chơi lại từ đầu' : label

        screen.classList.add('show')
    }

    checkWin(mark, cell) {

        const row = parseInt(cell.getAttribute('row'))
        const col = parseInt(cell.getAttribute('column'))
        const line = this.getWinningLine(mark, row, col)

        if (!line && !this.board.isFull()) {
            return this.switchTurn()
        }

        this.isOver = true

        this.board.cancelCells()

        this.board.setZoom(1) // show the whole board

        if (line) this.board.highlightWinning(line)

        const winner = line ? this.currentPlayer : 'tie'

        return setTimeout(() => this.endGame(winner), 1500);

    }

    // the 5+ marks in a row through (row, col), or null
    // a row with an opponent mark on both ends does not win (the board edge is not a block)
    getWinningLine(mark, row, col) {

        const opponent = mark === 'x' ? 'o' : 'x'

        for (const [dRow, dCol] of DIRECTIONS) {

            const before = this.collectMarks(mark, row, col, -dRow, -dCol).reverse()
            const after = this.collectMarks(mark, row, col, dRow, dCol)
            const line = [...before, this.cells[row][col], ...after]

            const isBlocked = steps => this.cells[row + steps * dRow]?.[col + steps * dCol]?.classList.contains(opponent)

            if (line.length >= 5 && !(isBlocked(-before.length - 1) && isBlocked(after.length + 1))) return line
        }

        return null
    }

    collectMarks(mark, row, col, dRow, dCol) {

        const marks = []

        row += dRow;
        col += dCol;

        while (this.cells[row]?.[col]?.classList.contains(mark)) {
            marks.push(this.cells[row][col])
            row += dRow;
            col += dCol;
        }

        return marks;
    }

}
