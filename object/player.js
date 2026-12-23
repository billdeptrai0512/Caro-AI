// the bot thinks in its own thread, so the page never freezes
const worker = new Worker(new URL('./engine.js', import.meta.url), { type: 'module' })

// without the bot the game would wait forever
worker.onerror = () => confirm('Bot gặp lỗi. Tải lại trang?') && location.reload()

// resolves to the index of the cell the bot picks
export function findBestMove(board, level) {

    const cells = board.map(({ classList }) =>
        classList.contains('o') ? 2 : classList.contains('x') ? 1 : 0)

    return new Promise(resolve => {
        worker.onmessage = ({ data }) => resolve(data)
        worker.postMessage({ cells, level })
    })

}
