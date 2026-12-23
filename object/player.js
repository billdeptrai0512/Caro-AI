export class AIPlayer {
    constructor(mark) {
        this.mark = mark
        // thinks in its own thread, so the page never freezes
        this.worker = new Worker(new URL('./engine.js', import.meta.url), { type: 'module' })
    }

    findBestMove(board) {

        const cells = board.flat().map(({ classList }) =>
            classList.contains('o') ? 2 : classList.contains('x') ? 1 : 0)

        return new Promise((resolve, reject) => {
            this.worker.onmessage = ({ data }) => resolve([Math.floor(data / 15), data % 15])
            this.worker.onerror = reject
            this.worker.postMessage(cells)
        })

    }

}
