// phones held upright start zoomed in: bigger cells, and the board fills the empty space
// touch only: a mouse cannot pinch or swipe, so it always gets the whole board
const phone = matchMedia('(pointer: coarse) and (orientation: portrait) and (max-width: 600px)')

export class Board {
    constructor(row, column, game) {
        this.cells = []
        this.createBoard(row, column)
        this.game = game
        this.isWaiting = false // the bot has not replied yet
        this.enablePinch()
        phone.addEventListener('change', () => this.resetView()) // phone was rotated
    }

    resetView() {

        this.setZoom(phone.matches ? 1.5 : 1)

        this.cells[7][7].scrollIntoView({ block: 'center', inline: 'center' })

    }

    // zoom 1 = the whole board fits; the point (x, y) of the screen stays in place
    setZoom(zoom, x = innerWidth / 2, y = innerHeight / 2) {

        const board = document.getElementById('board')
        const view = board.parentElement
        const before = board.getBoundingClientRect()

        this.zoom = Math.min(3, Math.max(1, zoom))

        board.style.setProperty('--zoom', this.zoom)

        const after = board.getBoundingClientRect()

        view.scrollLeft += after.left + (x - before.left) / before.width * after.width - x
        view.scrollTop += after.top + (y - before.top) / before.height * after.height - y

    }

    // two fingers zoom; one finger pans, which is the browser's own scrolling
    enablePinch() {

        const view = document.getElementById('board').parentElement
        let lastDistance = 0

        view.addEventListener('touchstart', () => lastDistance = 0, { passive: true })

        view.addEventListener('touchmove', (e) => {

            if (e.touches.length !== 2) return

            if (e.cancelable) e.preventDefault()

            const [a, b] = e.touches
            const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)

            if (lastDistance) {
                this.setZoom(this.zoom * distance / lastDistance, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
            }

            lastDistance = distance

        }, { passive: false })

    }

    createBoard(row, column) {

        const board = document.getElementById('board')

        board.innerHTML = ''

        for (let r = 0; r < row; r++) {

            this.cells[r] = []

            for (let c = 0; c < column; c++) {

                let cell = this.createCell(r, c)

                this.cells[r][c] = cell

                board.appendChild(cell);
                
            }
        }

        this.resetView()

    }

    createCell(row, column) {
        
        let cell = document.createElement("div")

        cell.classList.add("cell")

        cell.setAttribute("row", row);
        cell.setAttribute("column", column);

        cell.addEventListener('click', (e) => this.handleClick(e))

        return cell

    }

    cancelCells() {

        this.cells.flat().forEach(cell => cell.style.cursor = 'not-allowed')

    }

    isFull() {

        return this.cells.flat().every(cell => cell.matches('.x, .o'))

    }

    displayMove(cell, mark) {

        this.highlight(cell);        

        return cell.classList.add(mark);

    }

    highlight(cell) {

        this.cleanLastHighLight()
        
        return cell.classList.add('highlight')

    }

    cleanLastHighLight() {

        this.cells.flat().forEach(cell => cell.classList.remove('highlight'))

    }

    highlightWinning(array) {

        array.forEach((cell, i) => setTimeout(() => cell.classList.add('highlight'), 200 * (i + 1)))

    }

    async handleClick(e) {

        if (this.game.isOver || this.isWaiting) {
            return
        }

        const cell = e.target

        if (cell.classList.contains('x') || cell.classList.contains('o')) {
            return
        }

        const mark = this.game.playerOne.mark

        this.displayMove(cell, mark)

        this.isWaiting = true

        // let the browser paint the player's mark before the bot starts thinking
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)))

        await this.game.checkWin(mark, cell)

        this.isWaiting = false

    }

}
