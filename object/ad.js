const dialog = document.getElementById('ad')
const timer = dialog.querySelector('b')

// shows an ad and resolves when it is gone
// ponytail: a stand-in with a countdown, swap the inside for the ad network's full screen ad when there is an account
export function showAd() {

    let seconds = 7

    return new Promise(resolve => {

        const tick = setInterval(() => {
            timer.textContent = --seconds
            if (seconds === 0) dialog.close()
        }, 1000)

        dialog.onclose = () => {
            clearInterval(tick)
            resolve()
        }

        timer.textContent = seconds
        dialog.showModal()

    })

}
