// score of a 5-cell window holding only one mark, indexed by how many marks it has
const SCORE = [0, 1, 10, 100, 10000, 1e9]
const DEFENSE = 1.2 // > 1: blocking x matters more than building o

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

    constructor() {   
        this.isOver = false
    }

    setBoard(board) {

        this.board = board

        this.cells = board.cells

        return 

    }

    setPlayer(playerOne, playerTwo) {   

        this.playerOne = playerOne

        this.playerTwo = playerTwo

        this.currentPlayer = playerOne

        this.firstPlayer2Move = playerOne

        return 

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

    makeMove(board, row, col, mark) {

        const cell = board[row][col]

        if (!cell.classList.contains('x') && !cell.classList.contains('o')) {

            this.board.highlight(cell)

            return cell.classList.add(mark);
        }

    }

    removeMark(board, row, col, mark) {

        const cell = board[row][col]

        return cell.classList.remove(mark);

    }

    async switchTurn() {

        this.currentPlayer = this.currentPlayer === this.playerOne ? this.playerTwo : this.playerOne

        if (this.currentPlayer === this.playerTwo) {

            const mark = this.playerTwo.mark

            const bestMove = await this.playerTwo.findBestMove(this.cells)

            if (bestMove) {

                const cell = this.cells[bestMove[1][0]][bestMove[1][1]]

                this.board.displayMove(cell, mark)

                this.checkWin(mark, cell)

            }

        } 

    }

    startGame() {

        this.firstPlayer2Move = this.firstPlayer2Move === this.playerOne ? this.playerTwo : this.playerOne;

        this.currentPlayer = this.firstPlayer2Move

        if (this.firstPlayer2Move === this.playerTwo) {

            this.makeMove(this.cells, 7, 7, this.firstPlayer2Move.mark)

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

    // assumes it is o's turn at the leaf (even search depth)
    evaluate() {
        const marks = this.cells.map(row => row.map(({ classList }) =>
            classList.contains('x') ? 'x' : classList.contains('o') ? 'o' : '.'))
        let x = 0, o = 0

        for (let r = 0; r < marks.length; r++) {
            for (let c = 0; c < marks[r].length; c++) {
                for (const [dRow, dCol] of DIRECTIONS) {

                    if (!marks[r + 4 * dRow]?.[c + 4 * dCol]) continue // runs off the board

                    let nx = 0, no = 0
                    for (let i = 0; i < 5; i++) {
                        const mark = marks[r + i * dRow][c + i * dCol]
                        if (mark === 'x') nx++
                        if (mark === 'o') no++
                    }

                    if (!nx === !no) continue // empty, or nobody can win inside this window

                    // filling this window makes a row from start to end: worthless if both ends are blocked
                    const mark = nx ? 'x' : 'o', opponent = nx ? 'o' : 'x'
                    const at = i => marks[r + i * dRow]?.[c + i * dCol]
                    let start = -1, end = 5
                    while (at(start) === mark) start--
                    while (at(end) === mark) end++
                    if (at(start) === opponent && at(end) === opponent) continue

                    if (no === 4) return -1e11 // o moves next and wins

                    x += SCORE[nx]
                    o += SCORE[no]
                }
            }
        }

        return x * DEFENSE - o
    }

}
