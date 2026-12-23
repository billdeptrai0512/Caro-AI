export class Player {
    constructor(name, mark) {
        this.name = name
        this.mark = mark

    }
    
}

export class AIPlayer extends Player {
    constructor(name, mark) {
        super(name, mark)
        this.game = null
    }

    getGame (game) {
        return this.game = game
    }

    getPossibleMoves(board) {

        const moves = new Set()
        const directions = [
            [1, 0], [0, 1], [1, 1], [1, -1],
            [-1, 0], [0, -1], [-1, -1], [-1, 1],
        ]

        for (let r = 0; r < board.length; r++) {
            for (let c = 0; c < board[r].length; c++) {
                if (board[r][c].classList.contains('x') || 
                    board[r][c].classList.contains('o')){
                    for (const [dx, dy] of directions) {
                        const newRow = r + dx
                        const newCol = c + dy
                        if (newRow >= 0 && newRow < board.length && 
                            newCol >= 0 && newCol < board[r].length) {
                            if (!board[newRow][newCol].classList.contains('x') &&
                                !board[newRow][newCol].classList.contains('o')) {
                                moves.add(`${newRow},${newCol}`)
                            }
                        }
                    }
                }
            }
        }

        return Array.from(moves).map(move => move.split(',').map(Number));;
    }

    findBestMove(board) {

        console.time("Find Best Move Time");

        const bestMove = this.minimax(board, 2, -Infinity, Infinity, false)

        console.log(`${bestMove[1]} have ${bestMove[0]}`)

        console.timeEnd("Find Best Move Time");

        return bestMove

    }

    minimax(board, depth, alpha, beta, isMaximizingPlayer) {


        if (depth === 0 || this.game.board.isFull() || this.game.isOver) {
            const evalValue = [this.game.evaluate(), null];
            return evalValue
        }

        const possibleMoves = this.getPossibleMoves(board)

        console.log(possibleMoves)

        const mark = isMaximizingPlayer ? 'x' : 'o'
        let best = isMaximizingPlayer ? -Infinity : Infinity
        let bestMove = possibleMoves[0]

        for (const [x, y] of possibleMoves) {

            this.game.makeMove(board, x, y, mark);
            // a winning move ends the line, so the opponent never gets to "reply"
            const [evaluate] = this.game.getWinningLine(mark, x, y)
                ? [isMaximizingPlayer ? 1e12 : -1e12]
                : this.minimax(board, depth - 1, alpha, beta, !isMaximizingPlayer)
            this.game.removeMark(board, x, y, mark);

            console.log(`Depth: ${depth}, Move: [${x}, ${y}], Eval: ${evaluate}, Alpha: ${alpha}, Beta: ${beta}`);

            if (isMaximizingPlayer ? evaluate > best : evaluate < best) {
                best = evaluate
                bestMove = [x, y]
            }

            if (isMaximizingPlayer) alpha = Math.max(alpha, evaluate)
            else beta = Math.min(beta, evaluate)

            if (beta <= alpha) break;
        }

        return [best, bestMove]

    }

}
